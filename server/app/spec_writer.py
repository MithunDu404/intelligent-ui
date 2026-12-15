"""Spec writers: turn (component, intent, data) into a stream of JSON text.

Two implementations share one signature, so the voice bot and the text API never care which runs:

- `demo_write_spec` needs no keys. It streams a canned spec per component, chunk by chunk,
  so the whole pipeline (patches, store, registry, sandbox) can be seen working offline.
- `OpenRouterSpecWriter` asks any model on OpenRouter for the spec with structured outputs,
  so every chunk is a prefix of JSON that validates against that component's schema.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
from collections.abc import AsyncIterator, Callable

from loguru import logger

from schemas.components import COMPONENTS, Widget
from schemas.strict_check import to_strict

from app import decide, keys, model_settings
from app.guides import guide_for
from app.model_settings import DEFAULT_MODEL  # noqa: F401  (re-exported)
from app.spending import spent

WIDGET = "widget"

# --------------------------------------------------------------------------- data refs


class DocStore:
    """Text the spec writer may draw on, keyed by id (tool results, pasted text, documents).
    Unknown ids are passed through as literal text, so a voice model can put facts in a ref."""

    def __init__(self) -> None:
        self._docs: dict[str, str] = {}

    def put(self, ref: str, text: str) -> str:
        self._docs[ref] = text
        return ref

    def resolve(self, refs: list[str]) -> str:
        parts = [f"[{r}]\n{self._docs[r]}" if r in self._docs else r for r in refs]
        return "\n\n".join(parts)


# --------------------------------------------------------------------------- schemas


def component_schema(component: str) -> dict:
    """The strict JSON Schema for one component (Tier 1) or the widget (Tier 2)."""
    model = Widget if component == WIDGET else COMPONENTS[component]
    return to_strict(model.model_json_schema(), for_model=True)


# --------------------------------------------------------------------------- demo writer

DEMO_SPECS: dict[str, dict] = {
    "bar_chart": {"component": "bar_chart", "title": "Monthly active users by region", "unit": "thousand",
                  "bars": [{"label": "India", "value": 412}, {"label": "US", "value": 288},
                           {"label": "Brazil", "value": 131}, {"label": "Germany", "value": 97},
                           {"label": "Japan", "value": 76}]},
    "line_chart": {"component": "line_chart", "title": "Signups over time", "unit": "signups",
                   "series": [{"name": "Web", "points": [{"x": "2026-07", "y": 120}, {"x": "2026-08", "y": 180},
                                                         {"x": "2026-09", "y": 240}, {"x": "2026-10", "y": 310},
                                                         {"x": "2026-11", "y": 390}]},
                              {"name": "Mobile", "points": [{"x": "2026-07", "y": 80}, {"x": "2026-08", "y": 150},
                                                            {"x": "2026-09", "y": 260}, {"x": "2026-10", "y": 340},
                                                            {"x": "2026-11", "y": 470}]}]},
    "table": {"component": "table", "title": "Phone plans compared",
              "columns": [{"key": "plan", "label": "Plan"}, {"key": "data", "label": "Data"},
                          {"key": "price", "label": "Price"}],
              "rows": [["Basic", "2 GB/day", "Rs 299"], ["Plus", "3 GB/day", "Rs 449"],
                       ["Max", "Unlimited", "Rs 699"]]},
    "diagram": {"component": "diagram", "title": "How a voice turn flows",
                "mermaid": "flowchart LR\n  Mic --> STT --> LLM --> TTS --> Speaker\n  LLM -- show_visual --> UI[Visual on screen]"},
    "map": {"component": "map", "title": "Places in Kolkata",
            "markers": [{"name": "Victoria Memorial", "lat": 22.5448, "lon": 88.3426},
                        {"name": "Howrah Bridge", "lat": 22.5851, "lon": 88.3468},
                        {"name": "IIEST Shibpur", "lat": 22.5550, "lon": 88.3070}]},
    "pie_chart": {"component": "pie_chart", "title": "Where a month's salary goes", "unit": "₹",
                  "slices": [{"label": "Rent", "value": 18000}, {"label": "Food", "value": 11000}, {"label": "Savings", "value": 9000},
                             {"label": "Travel", "value": 4500}, {"label": "Fun", "value": 3500}]},
    "scatter_chart": {"component": "scatter_chart", "title": "Study time and marks", "x_label": "Hours a week", "y_label": "Marks",
                      "size_label": None, "points": [{"label": n, "group": None, "x": x, "y": y, "size": None} for n, x, y in
                                                     [("Asha", 4, 52), ("Ravi", 7, 61), ("Meera", 10, 74), ("Kabir", 12, 71), ("Tara", 15, 88)]]},
    "heatmap": {"component": "heatmap", "title": "Visits by day and time", "unit": "visits", "columns": ["Morning", "Noon", "Evening", "Night"],
                "rows": [{"label": d, "values": v} for d, v in
                         [("Mon", [12, 30, 44, 18]), ("Wed", [15, 28, 51, 20]), ("Fri", [10, 35, 72, 41]), ("Sun", [34, 60, 58, 22])]]},
    "radar_chart": {"component": "radar_chart", "title": "Two phones compared", "unit": None,
                    "axes": [{"label": a, "max": 10} for a in ("Camera", "Battery", "Speed", "Screen", "Price")],
                    "rows": [{"label": "Phone A", "values": [9, 6, 8, 9, 5]}, {"label": "Phone B", "values": [6, 9, 7, 7, 9]}]},
    "gauge": {"component": "gauge", "title": "Savings goal", "unit": "%", "value": 62, "min": 0, "max": 100},
    "funnel": {"component": "funnel", "title": "From visit to order", "unit": None,
               "stages": [{"label": "Visited", "value": 8200}, {"label": "Added to cart", "value": 2400}, {"label": "Started checkout", "value": 1300},
                          {"label": "Paid", "value": 940}]},
    "sankey": {"component": "sankey", "title": "Where the electricity goes", "unit": "units",
               "flows": [{"source": "Solar", "target": "Home", "value": 120}, {"source": "Grid", "target": "Home", "value": 210},
                         {"source": "Home", "target": "Cooling", "value": 160}, {"source": "Home", "target": "Kitchen", "value": 110},
                         {"source": "Home", "target": "Lights", "value": 60}]},
    "treemap": {"component": "treemap", "title": "What fills the disk", "unit": "GB",
                "items": [{"label": "Media", "parent": None, "value": None}, {"label": "Videos", "parent": "Media", "value": 180},
                          {"label": "Photos", "parent": "Media", "value": 95}, {"label": "Work", "parent": None, "value": None},
                          {"label": "Projects", "parent": "Work", "value": 70}, {"label": "Documents", "parent": "Work", "value": 22},
                          {"label": "System", "parent": None, "value": 60}]},
    "box_plot": {"component": "box_plot", "title": "Delivery time by city", "unit": "minutes",
                 "groups": [{"label": "Delhi", "min": 18, "q1": 27, "median": 34, "q3": 43, "max": 62},
                            {"label": "Mumbai", "min": 22, "q1": 33, "median": 41, "q3": 52, "max": 75},
                            {"label": "Kolkata", "min": 15, "q1": 24, "median": 29, "q3": 37, "max": 51}]},
    "candlestick": {"component": "candlestick", "title": "A share's week", "unit": "₹",
                    "candles": [{"date": f"2026-11-{d:02}", "open": o, "high": h, "low": lo, "close": c} for d, o, h, lo, c in
                                [(2, 410, 422, 405, 418), (3, 418, 431, 415, 428), (4, 428, 430, 411, 414), (5, 414, 420, 402, 406), (6, 406, 425, 404, 423)]]},
    "code": {"component": "code", "title": "Binary search", "language": "python",
             "lines": ["def binary_search(items, wanted):", "    low, high = 0, len(items) - 1", "    while low <= high:",
                       "        middle = (low + high) // 2", "        if items[middle] == wanted:", "            return middle",
                       "        if items[middle] < wanted:", "            low = middle + 1", "        else:", "            high = middle - 1", "    return None"],
             "notes": [{"line": 4, "text": "Looks at the middle of what is left, so each step halves the work."}]},
    "timeline": {"component": "timeline", "title": "The race to the Moon", "events": [
        {"label": "Sputnik 1", "start": "1957-10-04", "end": None, "lane": "Soviet Union", "note": "The first satellite."},
        {"label": "Gagarin orbits the Earth", "start": "1961-04-12", "end": None, "lane": "Soviet Union", "note": "The first person in space."},
        {"label": "Luna 9 lands on the Moon", "start": "1966-02-03", "end": None, "lane": "Soviet Union", "note": "The first soft landing there."},
        {"label": "Gemini", "start": "1965-03-23", "end": "1966-11-15", "lane": "United States", "note": "Ten crewed flights to practise for the Moon."},
        {"label": "Apollo", "start": "1968-10-11", "end": "1972-12-19", "lane": "United States", "note": "Eleven crewed flights, six of them landed."},
        {"label": "First steps on the Moon", "start": "1969-07-20", "end": None, "lane": "United States", "note": "Armstrong and Aldrin, from Apollo 11."}]},
    "plot": {"component": "plot", "title": "What a and b do to a sine wave", "x_label": "x", "y_label": None, "x_min": -6.2832, "x_max": 6.2832,
             "y_min": -3, "y_max": 3, "curves": [{"label": None, "kind": "y", "formula": "a sin(b x)", "formula_y": None, "start": None, "end": None, "dashed": False},
                                                 {"label": "plain sine", "kind": "y", "formula": "sin(x)", "formula_y": None, "start": None, "end": None, "dashed": True}],
             "marks": [{"kind": "point", "curve": 1, "x": "pi/(2b)", "to": None, "y": None, "label": "the first peak"}],
             "sliders": [{"name": "a", "label": "height", "min": 0.5, "max": 3, "step": 0.1, "value": 2},
                         {"name": "b", "label": "speed", "min": 0.5, "max": 4, "step": 0.1, "value": 1}]},
    "geometry": {"component": "geometry", "title": "The angle in a half circle", "axes": False, "note": "Drag C around the circle: its angle stays 90°.",
                 "points": [{"name": "O", "x": 5, "y": 4, "rule": "fixed", "of": []}, {"name": "A", "x": 1, "y": 4, "rule": "free", "of": []},
                            {"name": "B", "x": 9, "y": 4, "rule": "parallelogram", "of": ["A", "O", "O"]},
                            {"name": "C", "x": 7, "y": 7.46, "rule": "on_circle", "of": ["O", "A"]}],
                 "shapes": [{"kind": "circle", "points": ["O", "A"], "label": None, "measure": False, "dashed": True},
                            {"kind": "polygon", "points": ["A", "B", "C"], "label": None, "measure": False, "dashed": False},
                            {"kind": "angle", "points": ["A", "C", "B"], "label": None, "measure": True, "dashed": False},
                            {"kind": "angle", "points": ["B", "A", "C"], "label": None, "measure": True, "dashed": False},
                            {"kind": "angle", "points": ["C", "B", "A"], "label": None, "measure": True, "dashed": False}]},
    "drawing": {"component": "drawing", "title": "Parts of a plant cell", "alt": "A plant cell cut open, with a wall, a large vacuole, a nucleus and chloroplasts.",
                "width": 800, "height": 500, "parts": [
                    {"name": "Cell wall", "x": 120, "y": 120, "note": "Stiff, and keeps the cell in shape.",
                     "svg": '<rect x="90" y="50" width="620" height="400" rx="60" fill="#9cc27a" stroke="var(--ink)" stroke-width="3"/>'},
                    {"name": "Cell membrane", "x": 690, "y": 170, "note": "Decides what goes in and out.",
                     "svg": '<rect x="108" y="68" width="584" height="364" rx="46" fill="#cfe3b4" stroke="#5f8a3f" stroke-width="3"/>'},
                    {"name": "Vacuole", "x": 470, "y": 250, "note": "A store of water that presses the cell firm.",
                     "svg": '<path d="M330 130 C420 90 600 110 630 200 C660 300 600 390 480 385 C380 380 330 330 345 260 C352 220 300 170 330 130Z" fill="#a9d3e6" stroke="#3f7f9c" stroke-width="3"/>'},
                    {"name": "Nucleus", "x": 215, "y": 300, "note": "Holds the DNA.",
                     "svg": '<circle cx="225" cy="300" r="66" fill="#c9a3d1" stroke="#7a4d85" stroke-width="3"/><circle cx="243" cy="286" r="22" fill="#8d5c99"/>'},
                    {"name": "Chloroplast", "x": 250, "y": 135, "note": "Makes sugar from light.",
                     "svg": '<g fill="#4f9a45" stroke="#2f6a2b" stroke-width="3"><ellipse cx="235" cy="140" rx="48" ry="24" transform="rotate(-14 235 140)"/>'
                            '<ellipse cx="590" cy="408" rx="44" ry="17"/><ellipse cx="300" cy="402" rx="44" ry="18"/></g>'},
                    {"name": "Mitochondrion", "x": 650, "y": 110, "note": "Turns sugar into energy.",
                     "svg": '<g transform="rotate(20 645 112)"><ellipse cx="645" cy="112" rx="36" ry="18" fill="#e79a6b" stroke="#a3562a" stroke-width="3"/>'
                            '<path d="M618 112 q9 -14 18 0 t18 0 t18 0" fill="none" stroke="#a3562a" stroke-width="3"/></g>'}]},
    "animation": {"component": "animation", "title": "How a bicycle pump works", "alt": "A pump cut open: a piston moves down a tube and pushes air out through a valve.",
                  "width": 800, "height": 450, "loop": True, "parts": [
                      {"name": "Tube", "x": 340, "y": 300, "note": None,
                       "svg": '<rect x="330" y="230" width="140" height="180" rx="10" fill="var(--surface)" stroke="var(--ink)" stroke-width="3"/>'},
                      {"name": "Air", "x": 400, "y": 406, "note": None, "svg": '<rect x="334" y="270" width="132" height="136" rx="6" fill="#8fc7de"/>'},
                      {"name": "Valve", "x": 560, "y": 385, "note": None,
                       "svg": '<rect x="468" y="371" width="150" height="28" fill="var(--soft)" stroke="var(--ink)" stroke-width="3"/>'},
                      {"name": "Flap", "x": 478, "y": 373, "note": None, "svg": '<rect x="474" y="372" width="8" height="26" rx="3" fill="var(--mark)"/>'},
                      {"name": "Piston", "x": 400, "y": 260, "note": None,
                       "svg": '<rect x="392" y="80" width="16" height="170" fill="var(--muted)"/><rect x="334" y="250" width="132" height="22" rx="4" fill="var(--ink)"/>'
                              '<rect x="340" y="66" width="120" height="18" rx="9" fill="var(--ink)"/>'},
                      {"name": "Air going out", "x": 520, "y": 385, "note": None, "svg": '<path d="M500 385 h30 m-10 -8 l10 8 l-10 8" fill="none" stroke="var(--mark)" stroke-width="5"/>'}],
                  "steps": [
                      {"caption": "You push the handle down, and the air below the piston is squeezed.", "moves": [
                          {"part": "Air going out", "x": None, "y": None, "rotate": None, "scale": None, "scale_y": None, "opacity": 0, "along": None, "start": 0, "seconds": 0.01},
                          {"part": "Piston", "x": 0, "y": 60, "rotate": None, "scale": None, "scale_y": None, "opacity": None, "along": None, "start": 0.2, "seconds": 1.4},
                          {"part": "Air", "x": None, "y": None, "rotate": None, "scale": None, "scale_y": 0.55, "opacity": None, "along": None, "start": 0.2, "seconds": 1.4}]},
                      {"caption": "The pressure opens the flap, and the air rushes out into the tyre.", "moves": [
                          {"part": "Flap", "x": None, "y": None, "rotate": -70, "scale": None, "scale_y": None, "opacity": None, "along": None, "start": 0, "seconds": 0.4},
                          {"part": "Piston", "x": 0, "y": 120, "rotate": None, "scale": None, "scale_y": None, "opacity": None, "along": None, "start": 0.3, "seconds": 1.4},
                          {"part": "Air", "x": None, "y": None, "rotate": None, "scale": None, "scale_y": 0.11, "opacity": None, "along": None, "start": 0.3, "seconds": 1.4},
                          {"part": "Air going out", "x": None, "y": None, "rotate": None, "scale": None, "scale_y": None, "opacity": 1, "along": None, "start": 0.3, "seconds": 0.3},
                          {"part": "Air going out", "x": 80, "y": 0, "rotate": None, "scale": None, "scale_y": None, "opacity": None, "along": None, "start": 0.3, "seconds": 1.4}]},
                      {"caption": "You pull the handle up. The flap shuts, and fresh air fills the tube.", "moves": [
                          {"part": "Flap", "x": None, "y": None, "rotate": 0, "scale": None, "scale_y": None, "opacity": None, "along": None, "start": 0, "seconds": 0.3},
                          {"part": "Air going out", "x": None, "y": None, "rotate": None, "scale": None, "scale_y": None, "opacity": 0, "along": None, "start": 0, "seconds": 0.2},
                          {"part": "Piston", "x": 0, "y": 0, "rotate": None, "scale": None, "scale_y": None, "opacity": None, "along": None, "start": 0.3, "seconds": 1.4},
                          {"part": "Air", "x": None, "y": None, "rotate": None, "scale": None, "scale_y": 1, "opacity": None, "along": None, "start": 0.3, "seconds": 1.4}]}]},
    "photos": {"component": "photos", "title": "Three kinds of cloud", "photos": [
        {"query": "cumulus cloud", "caption": "Cumulus: white heaps with a flat base, on a fine day."},
        {"query": "cirrus cloud", "caption": "Cirrus: thin streaks of ice, very high up."},
        {"query": "cumulonimbus cloud", "caption": "Cumulonimbus: the tall one that brings thunder."}]},
    "video": {"component": "video", "title": "A hummingbird at a flower", "query": "hummingbird feeding", "caption": "Watch how still the head stays while the wings blur.", "start": None},
    "sound": {"component": "sound", "title": "A C major chord, note by note", "query": None, "caption": "C, E and G, and then all three together.", "tones": [
        {"note": n, "hz": None, "wave": "triangle", "start": s, "seconds": d, "volume": 0.5}
        for n, s, d in (("C4", 0, 0.6), ("E4", 0.7, 0.6), ("G4", 1.4, 0.6), ("C4", 2.2, 1.6), ("E4", 2.2, 1.6), ("G4", 2.2, 1.6))]},
    "network": {"component": "network", "title": "Who eats what in a pond", "directed": True,
                "nodes": [{"name": n, "group": g, "size": None, "note": t} for n, g, t in (
                    ("Algae", "Plants", "Lives on sunlight."), ("Water plants", "Plants", None), ("Tadpole", "Plant eaters", "Turns to insects once it is a frog."), ("Snail", "Plant eaters", None),
                    ("Water flea", "Plant eaters", None), ("Small fish", "Hunters", None), ("Frog", "Hunters", None), ("Heron", "Hunters", "Nothing in the pond eats it."), ("Pike", "Hunters", None))],
                "links": [{"source": a, "target": b, "label": None, "weight": None} for a, b in (
                    ("Algae", "Tadpole"), ("Algae", "Snail"), ("Algae", "Water flea"), ("Water plants", "Snail"), ("Water flea", "Small fish"), ("Tadpole", "Small fish"), ("Tadpole", "Pike"),
                    ("Small fish", "Pike"), ("Small fish", "Heron"), ("Frog", "Heron"), ("Snail", "Small fish"), ("Frog", "Pike"))]},
    "scene3d": {"component": "scene3d", "title": "A water molecule", "alt": "A large oxygen atom with two smaller hydrogen atoms joined to it at an angle.", "axes": False, "view": {"x": 1, "y": -3, "z": 1},
                "solids": [{"name": "Oxygen", "note": "Pulls the shared electrons towards itself.", "kind": "sphere", "at": {"x": 0, "y": 0, "z": 0}, "to": None, "size": None, "radius": 1.5, "turn": None, "points": None, "formula": None, "color": "#d8403a", "opacity": None, "around": None, "around_seconds": None, "spin_seconds": None},
                    {"name": "Hydrogen", "note": "One of two, 104.5 degrees apart.", "kind": "sphere", "at": {"x": 2.27, "y": 0, "z": -1.76}, "to": None, "size": None, "radius": 1, "turn": None, "points": None, "formula": None, "color": "#c9d3d8", "opacity": None, "around": None, "around_seconds": None, "spin_seconds": None},
                    {"name": "Hydrogen", "note": None, "kind": "sphere", "at": {"x": -2.27, "y": 0, "z": -1.76}, "to": None, "size": None, "radius": 1, "turn": None, "points": None, "formula": None, "color": "#c9d3d8", "opacity": None, "around": None, "around_seconds": None, "spin_seconds": None},
                    {"name": None, "note": None, "kind": "cylinder", "at": {"x": 0, "y": 0, "z": 0}, "to": {"x": 2.27, "y": 0, "z": -1.76}, "size": None, "radius": 0.35, "turn": None, "points": None, "formula": None, "color": "muted", "opacity": None, "around": None, "around_seconds": None, "spin_seconds": None},
                    {"name": None, "note": None, "kind": "cylinder", "at": {"x": 0, "y": 0, "z": 0}, "to": {"x": -2.27, "y": 0, "z": -1.76}, "size": None, "radius": 0.35, "turn": None, "points": None, "formula": None, "color": "muted", "opacity": None, "around": None, "around_seconds": None, "spin_seconds": None}]},
    "globe": {"component": "globe", "title": "Flights from Delhi", "unit": None, "countries": [], "view": None,
              "places": [{"name": n, "lat": a, "lon": o, "value": None, "note": t} for n, a, o, t in (
                  ("Delhi", 28.61, 77.21, None), ("London", 51.51, -0.13, "About 9 hours away."), ("Tokyo", 35.68, 139.69, "About 8 hours away."), ("Sydney", -33.87, 151.21, "About 12 hours away."), ("Nairobi", -1.29, 36.82, None))],
              "arcs": [{"source": "Delhi", "target": t, "label": None} for t in ("London", "Tokyo", "Sydney", "Nairobi")]},
    "molecule": {"component": "molecule", "title": "Caffeine", "name": "caffeine", "large": False, "pdb_id": None, "look": "flat", "caption": "Two rings that share a side, with four nitrogen atoms."},
    "score": {"component": "score", "title": "Twinkle, twinkle, little star", "tempo": 100, "caption": "It jumps up a fifth between the first two words, then comes down step by step.",
              "abc": "X:1\nM:4/4\nL:1/4\nK:C\nC C G G | A A G2 | F F E E | D D C2 |]\nw: Twin-kle, twin-kle, lit-tle star, how I won-der what you are"},
    "math": {"component": "math", "latex": r"x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"},
    WIDGET: {"component": WIDGET, "title": "Loan EMI calculator", "html": (
        "<style>.in{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:16px}"
        ".in label{display:grid;gap:4px}.in input{width:100%;box-sizing:border-box}"
        "#out{font-size:32px;line-height:1.3}.pay{margin:20px 0 0}</style>"
        "<div class=in><label>Loan amount, ₹<input id=p type=number value=500000></label>"
        "<label>Interest, % a year<input id=r type=number value=9></label>"
        "<label>Months<input id=n type=number value=60></label></div>"
        "<p class=pay>Monthly payment<br><b id=out></b></p>"
        "<script>function calc(){var p=+document.getElementById('p').value,"
        "r=+document.getElementById('r').value/1200,n=+document.getElementById('n').value;"
        "var e=r?p*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1):p/n;"
        "document.getElementById('out').textContent='₹'+Math.round(e).toLocaleString('en-IN');host.emit('emi',{emi:e});}"
        "document.querySelectorAll('input').forEach(function(i){i.oninput=calc});calc();</script>")},
}


async def demo_write_spec(component: str, intent: str, data_refs: list[str],
                          *, chunk: int = 24, delay: float = 0.02) -> AsyncIterator[str]:
    """Stream a canned spec for `component` in small chunks, like LLM deltas."""
    text = json.dumps(DEMO_SPECS[component])
    for i in range(0, len(text), chunk):
        if delay:
            await asyncio.sleep(delay)
        yield text[i:i + chunk]


async def demo_classify(intent: str) -> str | None:
    return None


# --------------------------------------------------------------------------- OpenRouter writer

SPEC_SYSTEM = (
    "You write the data for one visual that appears next to an assistant's answer. "
    "Fill the JSON schema you are given with real content drawn from the request and the data. "
    "Keep labels short. Use only facts present in the request or data; if a number is not given, "
    "do not invent it, and prefer a table or diagram that needs no numbers. "
    "When the data holds a current version, keep its labels, numbers and order except where a change was asked for. "
    "For a diagram, write valid Mermaid source. For math, write LaTeX without $ delimiters. "
    "unit is what the numbers count, such as %, ₹ or km, and never part of a label or a value."
)
WIDGET_SYSTEM = (
    "You write a small self-contained interactive HTML widget (inline <style> and <script>, no external "
    "requests, no forms that submit). It runs in a sandboxed iframe with no network. To report what the "
    "user did, call host.emit(name, payload). When host.reducedMotion is true, do not animate. Keep it under 150 lines. "
    "The page already styles text, headings, labels, inputs, sliders, buttons and tables, in light and dark, so "
    "write plain elements and only the layout CSS you need. Do not set fonts, a page background, shadows or "
    "gradients, and do not add a title. For any colour use only these CSS variables: --ink, --muted, --rule, "
    "--border, --surface, --mark (the one highlight) and --soft (its quiet version)."
)
CHOICE_CRITERIA: dict[str, str] = {
    "bar_chart": "one value for each category.",
    "line_chart": "values over time, or several series: as lines, areas, side-by-side bars or stacked bars.",
    "pie_chart": "parts of one whole.",
    "scatter_chart": "how two measures of the same things go together; a third can be the size.",
    "heatmap": "a value for each pair, such as day and hour.",
    "radar_chart": "one to four things scored on three or more qualities.",
    "gauge": "one value against a limit or a goal.",
    "funnel": "how many are left after each step.",
    "sankey": "amounts flowing from some places to others, such as a budget.",
    "treemap": "parts within parts, by size.",
    "box_plot": "how values are spread within groups.",
    "candlestick": "open, high, low and close prices.",
    "table": "comparisons and lists.",
    "diagram": "steps, flows, structures, states, class and database designs, schedules, mind maps, kanban boards, git branches, user journeys, packet layouts, 2 by 2 matrices.",
    "timeline": "what happened when: history, a project, a life, a day, or millions of years.",
    "map": "places, areas, flights, and road routes between places.",
    "math": "a formula.",
    "network": "who or what is linked to whom, when it is no flow of steps: people, characters, food webs, what depends on what.",
    "photos": "real photos of a real thing, place, animal or public figure, or several to compare.",
    "video": "a real video, for what is best seen moving or done by hand.",
    "sound": "what something sounds like, or notes, chords and tones that the page plays itself.",
    "scene3d": "something to turn around in 3D: solids, orbits, vectors, surfaces z = f(x, y).",
    "globe": "the whole Earth, to turn: long flights and voyages, places far apart, countries coloured by a number.",
    "molecule": "the structure of a chemical, a protein or DNA.",
    "score": "sheet music, scales, chord progressions and tunes in notes.",
    "plot": "the graph of a function or equation, with sliders for what can change in it.",
    "geometry": "a figure of points, lines, triangles and circles that the user can drag.",
    "drawing": "what something looks like and what its parts are called, such as a cell, an engine or the eye.",
    "animation": "how something moves or works, step by step.",
    "code": "code to read or explain line by line.",
    "widget": "something the user should interact with, such as a calculator or simulator.",
    "none": "a visual would not help.",
}
CLASSIFY_SYSTEM = (
    "Pick the single best visual for the request, or none if a visual would not help. "
    + " ".join(f"{k}: {v}" for k, v in CHOICE_CRITERIA.items() if k != "none")
)
CHOICES = [*COMPONENTS, WIDGET, "none"]


async def _unwrap_json(chunks: AsyncIterator[str]) -> AsyncIterator[str]:
    """Strip leading prose / ```json fences and trailing text so every chunk stays a JSON prefix."""
    lead, started, depth, in_str, esc = "", False, 0, False, False

    def feed_json(text: str) -> tuple[str, bool]:
        nonlocal depth, in_str, esc
        for i, ch in enumerate(text):
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == '"':
                    in_str = False
            elif ch == '"':
                in_str = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return text[:i + 1], True
        return text, False

    done = False
    async for chunk in chunks:
        if done:
            continue   # read to the end, so a stream that was cut off is still noticed
        if not started:
            lead += chunk
            opening = re.search(r'\{\s*["}]', lead)   # not any brace: the words before it may have their own
            if opening is None:
                continue
            started = True
            piece, done = feed_json(lead[opening.start():])
            lead = ""
        else:
            piece, done = feed_json(chunk)
        if piece:
            yield piece


# Answers of OpenRouter's that asking in another way won't change.
HOPELESS = re.compile(r"not a valid model|no endpoints found for|context.length|too long|credits", re.I)
KEEP_OPEN = 300   # seconds: opening a connection again costs a third of a second
_shared: tuple[tuple, object, object] | None = None


def shared_client():
    """One client for as long as the key stays the same, so a visual reuses an open connection."""
    global _shared
    from openai import AsyncOpenAI, DefaultAsyncHttpxClient, Timeout
    from httpx2 import Limits
    made_for = (os.getenv("OPENROUTER_BASE_URL", keys.OPENROUTER_BASE_URL), keys.get("openrouter"))
    if _shared is None or _shared[0] != made_for:
        http = DefaultAsyncHttpxClient(timeout=Timeout(120, connect=10), limits=Limits(keepalive_expiry=KEEP_OPEN))
        _shared = made_for, AsyncOpenAI(base_url=made_for[0], api_key=made_for[1], http_client=http, default_headers={"X-Title": "Intelligent UI"}), http
    return _shared[1]


async def warm_writer(url: str) -> None:
    """Loads the library, which takes most of a second, and opens the connection before the first visual is asked for."""
    from httpx2 import HTTPError
    await asyncio.to_thread(shared_client)
    try:
        await _shared[2].head(url)
    except HTTPError as e:
        logger.debug(f"could not open a connection to {url} early: {e!r}")


class OpenRouterSpecWriter:
    """Writes specs with any OpenRouter model through its OpenAI-compatible API.

    It asks for structured output (`response_format` json_schema, strict) and tells OpenRouter to route
    only to providers that support it, so the streamed text is a prefix of JSON that fits the schema.
    If no provider takes the thinking setting along with that, it asks again with little thinking where it was off, then
    without the setting, and if the model has no
    structured-output support at all, in plain JSON mode with the schema in the prompt."""

    def __init__(self, client=None, model: str | None = None, docs: DocStore | None = None,
                 extra: dict | None = None, simple: bool = False):
        self.client = client or shared_client()
        self.simple = simple
        self.given = model is not None or extra is not None
        if model is None:   # the model chosen on the settings page, in .env, or our default
            chosen = model_settings.resolve("visuals")
            model = chosen["model"]
            if extra is None:
                extra = model_settings.extra_body("visuals")
        self.model = model
        self.extra = dict(extra or {})   # e.g. {"reasoning": {"enabled": False}}
        self.docs = docs or DocStore()

    def _request(self, system: str, user: str, schema: dict, name: str, strict: bool = True, think: bool = True, least: bool = False) -> dict:
        extra = {"usage": {"include": True}, **(self.extra if think else {k: v for k, v in self.extra.items() if k != "reasoning"}),
                 **({"reasoning": {"effort": "low"}} if least else {})}
        if strict:
            response_format = {"type": "json_schema",
                               "json_schema": {"name": name, "strict": True, "schema": schema}}
            extra_body = {**extra, "provider": {"require_parameters": True}}
        else:   # fallback for models without json_schema support
            system += "\n\nReply with only a JSON object that matches this JSON Schema:\n" + json.dumps(schema)
            response_format, extra_body = {"type": "json_object"}, extra
        return dict(model=self.model, response_format=response_format, extra_body=extra_body,
                    messages=[{"role": "system", "content": system}, {"role": "user", "content": user}])

    async def _stream(self, req: dict) -> AsyncIterator[str]:
        finish = None
        async with await self.client.chat.completions.create(stream=True, **req) as stream:
            async for chunk in stream:
                spent["usd"] += getattr(chunk.usage, "cost", None) or 0
                if not chunk.choices:
                    continue
                choice = chunk.choices[0]
                finish = choice.finish_reason or finish
                if choice.delta and choice.delta.content:
                    yield choice.delta.content
        if finish == "length":
            raise RuntimeError("the AI model stopped before the end"
                               + (". Free models often do; a better one can be chosen in Settings" if "free" in self.model else ""))
        if finish == "content_filter":
            raise RuntimeError("the model declined to write this visual")

    async def _ask(self, system: str, user: str, schema: dict, name: str) -> AsyncIterator[str]:
        from openai import BadRequestError, NotFoundError

        off = self.extra.get("reasoning") in ({"enabled": False}, {"effort": "none"})
        ways = [{"strict": True}, *([{"strict": True, "least": True}] if off else []),   # some can't stop thinking
                *([{"strict": True, "think": False}] if "reasoning" in self.extra else []), {"strict": False}]
        for way in ways:
            sent = False
            text = self._stream(self._request(system, user, schema, name, **way))
            try:
                async for piece in text if way["strict"] else _unwrap_json(text):
                    sent = True
                    yield piece
                return
            except (BadRequestError, NotFoundError) as e:
                if sent or way is ways[-1] or HOPELESS.search(str(e)):
                    raise

    def _chosen_for(self, component: str) -> OpenRouterSpecWriter:
        role = model_settings.role_of(component, self.simple)
        if self.given or role == "visuals":
            return self
        return OpenRouterSpecWriter(self.client, model_settings.resolve(role)["model"], self.docs, model_settings.extra_body(role))

    async def __call__(self, component: str, intent: str, data_refs: list[str]) -> AsyncIterator[str]:
        data = self.docs.resolve(data_refs)
        user = f"Visual type: {component}\nWhat it should show: {intent}"
        if guide := guide_for(component, intent):
            user += f"\n\nHow to write it: {guide}"
        if data:
            user += f"\n\nData:\n{data}"
        system = WIDGET_SYSTEM if component == WIDGET else SPEC_SYSTEM
        async for text in self._chosen_for(component)._ask(system, user, component_schema(component), component):
            yield text

    async def classify(self, intent: str) -> str | None:
        """LLM fallback for the rules router: pick a component, the widget, or none."""
        if model_settings.decide().visuals and decide.available():
            ans = (await decide.ask(intent, {
                "visual": {
                    "type": "choice",
                    "instructions": "Pick the single best visual for the request, or none if a visual would not help.",
                    "criteria": CHOICE_CRITERIA,
                }
            }))["visual"]
            if ans["confidence"] >= 0.5:
                choice = ans["choice"]
                if choice == "none":
                    return None
                if choice in COMPONENTS or choice == WIDGET:
                    return choice
                raise decide.DecisionFailed("Gemini Decision picked an unknown visual.")
        schema = {"type": "object", "properties": {"visual": {"type": "string", "enum": CHOICES}},
                  "required": ["visual"], "additionalProperties": False}
        text = "".join([t async for t in self._ask(CLASSIFY_SYSTEM, intent, schema, "pick_visual")])
        try:
            choice = json.loads(text)["visual"]
        except (ValueError, KeyError, TypeError):
            return None
        return choice if choice in COMPONENTS or choice == WIDGET else None


# --------------------------------------------------------------------------- selection


def llm_available() -> bool:
    """True when an OpenRouter key is set and demo mode isn't forced."""
    return bool(keys.get("openrouter")) and os.getenv("INTELLIGENT_UI_DEMO") != "1"


def make_writer(docs: DocStore | None = None, simple: bool = False) -> tuple[Callable, Callable, str]:
    """Return (write_spec, classify, mode). mode is "openrouter" or "demo"."""
    if llm_available():
        w = OpenRouterSpecWriter(docs=docs, simple=simple)
        return w, w.classify, "openrouter"
    return demo_write_spec, demo_classify, "demo"
