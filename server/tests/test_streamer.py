import json
import random
import time
import jsonpatch
from schemas.streamer import PatchStreamer, changes, envelope_or_ref, parse_partial

FULL = json.dumps({"component": "bar_chart", "title": "Sales by quarter", "unit": "INR",
                   "bars": [{"label": f"Q{i}", "value": i * 10} for i in range(1, 5)]})


def test_partial_mode_hides_unfinished_strings():
    assert parse_partial('{"title": "Sal') == {}
    assert parse_partial('{"title": "Sales", "bars": [{"label": "Q') == {"title": "Sales", "bars": [{}]}


def test_stream_replays_to_the_same_final_spec():
    s = PatchStreamer("v1")
    sent = []
    for n in range(1, len(FULL) + 1, 7):          # chunks of 7 chars, like LLM deltas
        sent += s.feed(FULL[:n])
    sent += s.feed(FULL)
    # Client side: render, then apply each patch in seq order
    assert sent[0]["type"] == "ui.render"
    assert [e["seq"] for e in sent] == list(range(1, len(sent) + 1))
    doc = sent[0]["spec"]
    for e in sent[1:]:
        doc = jsonpatch.apply_patch(doc, e["ops"])
    assert doc == json.loads(FULL)
    print(f"{len(sent)} envelopes for {len(FULL)} bytes")


def test_big_envelope_goes_by_reference():
    stored = {}
    def store(vid, seq, raw):
        stored[(vid, seq)] = raw
        return f"https://api.example.test/visuals/{vid}/{seq}"
    big = {"type": "ui.render", "visual_id": "v2", "seq": 1, "spec": {"rows": ["x" * 100] * 200}}
    out = envelope_or_ref(big, store)
    assert out["type"] == "ui.ref" and out["bytes"] > 12 * 1024
    small = {"type": "ui.render", "visual_id": "v3", "seq": 1, "spec": {"a": 1}}
    assert envelope_or_ref(small, store) is small


def test_nothing_is_sent_before_there_is_something_to_show():
    assert PatchStreamer("v4").feed("{") == []


def test_a_number_waits_until_it_is_whole():
    text = json.dumps({"value": -4123.5, "rows": [12, 345], "title": "Room 101"})
    seen = [parse_partial(text[:n]) or {} for n in range(1, len(text) + 1)]
    assert {s["value"] for s in seen if "value" in s} == {-4123.5}
    assert {n for s in seen for n in s.get("rows", [])} == {12, 345}
    assert seen[-1] == json.loads(text)


def test_a_patch_turns_any_document_into_any_other():
    r = random.Random(4)

    def made(depth=0):
        kind = r.randrange(7 if depth < 3 else 4)
        if kind == 4:
            return [made(depth + 1) for _ in range(r.randrange(4))]
        if kind > 4:
            return {r.choice(["a", "b/c", "d~e", "f"]): made(depth + 1) for _ in range(r.randrange(4))}
        return [None, True, r.choice([1, 2, 3.5]), r.choice("xyz")][kind]

    for _ in range(5000):
        a, b = {"r": made()}, {"r": made()}
        assert jsonpatch.apply_patch(a, changes(a, b)) == b


def test_a_long_visual_costs_no_more_at_its_end():
    full = json.dumps({"bars": [{"label": f"City {i}", "value": i * 37} for i in range(400)]})
    s, began = PatchStreamer("v"), time.perf_counter()
    for n in range(1, len(full), 8):
        s.feed(full[:n])
    assert time.perf_counter() - began < 2   # it was 7.5 s when each patch compared everything
