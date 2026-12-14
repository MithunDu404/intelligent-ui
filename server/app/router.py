"""Rules router: picks a component for show_visual before any model writes a spec.
Cheap, fast and predictable; an LLM classifier is only the fallback."""
import re

from schemas.components import COMPONENTS

RULES: list[tuple[str, re.Pattern, str]] = [
    ("heatmap", re.compile(r"\b(heat ?map|by (day|hour|weekday) and (day|hour|weekday))\b", re.I), "heatmap"),
    ("pie",   re.compile(r"\b(pie(?! (recipe|crust|dough))|donut|doughnut|share of|proportions?|parts of a whole)\b", re.I), "pie_chart"),
    ("scatter", re.compile(r"\b(scatter|bubble chart|correlat\w*)\b", re.I), "scatter_chart"),
    ("radar", re.compile(r"\b(radar|spider (chart|graph))\b", re.I), "radar_chart"),
    ("gauge", re.compile(r"\b(gauge|progress (to|towards?) (the|a|my|our) (goal|target))\b", re.I), "gauge"),
    ("funnel", re.compile(r"\b(funnel|drop.?offs?)\b", re.I), "funnel"),
    ("sankey", re.compile(r"\b(sankey|where .+ (money|budget|salary|energy) goes)\b", re.I), "sankey"),
    ("treemap", re.compile(r"\b(tree ?map)\b", re.I), "treemap"),
    ("box",   re.compile(r"\b(box ?plot|quartiles?|spread of)\b", re.I), "box_plot"),
    ("candle", re.compile(r"\b(candle ?sticks?|ohlc)\b", re.I), "candlestick"),
    ("globe", re.compile(r"\b(globe|world map|around the world|across (the )?continents|(flights?|flying) (path|route|map|from .+ to)|air route)\b", re.I), "globe"),
    ("score", re.compile(r"\b(sheet music|(musical|staff) notation|music(al)? score|on (a|the) sta(ff|ve)|time signature|key signature|(melody|tune) (of|to|for) \S+|how (does|do) .{2,40} go (on|in) (the )?(piano|notes|music)"
              r"|[a-g]( |-)?(sharp|flat)? (major|minor) (scale|arpeggio)|chord progression)\b", re.I), "score"),
    ("molecule", re.compile(r"\b(molecul\w+|(chemical|protein|molecular|skeletal) (structure|formula)|(3 ?-?d|three.dimension\w*) structure of (?!(a|an|the|my|our)\b)\w+|structure of \w+(ine|ol|ide|ene|ane|yne|ose|globin|sulin)\b|pdb|double helix)\b", re.I), "molecule"),
    ("3d",    re.compile(r"\b(3 ?-?d|three.dimension\w*)\b(?! (bar|pie|column|line|area))", re.I), "scene3d"),
    ("sound", re.compile(r"\b(what .{0,40}sounds? like|(the )?sound of (a|an|the)|play (me )?(a|an|the) (\d+ ?hz\b|\S+( \S+)? ?(note|tone|chord|scale|sound))|song of (a|an|the))\b", re.I), "sound"),
    ("video", re.compile(r"\b(videos? (of|on|about|showing)|footage of|(show|find|watch|play|see)\b.{0,30}\bvideos?)\b", re.I), "video"),
    ("plot",  re.compile(r"\b(y|r|f\(x\)) ?= ?\S|\b(parabola|sine (wave|curve)|tangent line|(graph|plot|curve) of (the )?(function|equation|sine?|cos(ine)?|tan(gent)?|log(arithm)?|ln|x)\b)", re.I), "plot"),
    ("drawing", re.compile(r"\b(illustrat\w*|sketch|labell?ed (drawing|picture)|anatomy of|parts of (a|an|the)|draw (a |the )?(picture|sketch|illustration) of)\b", re.I), "drawing"),
    ("photos", re.compile(r"\b((photo(graph)?s?|pictures?|images?) of|(show|see|find)\b.{0,30}\bphotos?|what .+ looks? like)\b", re.I), "photos"),
    ("animation", re.compile(r"\b(animat\w*|in motion)\b", re.I), "animation"),
    ("timeline", re.compile(r"\b(time ?line|chronolog\w*|(?<!price )(?<!sales )(?<!stock )history of|key dates|sequence of events)\b", re.I), "timeline"),
    ("geometry", re.compile(r"\b(triangles?|pythagor\w*|polygons?|perpendicular|angle bisector|circle theorems?|geometric (construction|proof))\b", re.I), "geometry"),
    ("network", re.compile(r"\b(network (of|graph|map)|(relationships?|connections?) (between|among|of)|who knows who|knowledge graph|food (web|chain))\b", re.I), "network"),
    ("code",  re.compile(r"\b((?<!zip )(?<!postal )(?<!dress )(?<!qr )(?<!area )(?<!country )code(?! of (conduct|ethics))|snippet|(?<!movie )(?<!film )script)\b", re.I), "code"),
    ("math",  re.compile(r"\b(equation|formula(?! (one|1|e|milk|student)\b)|integral|derivative|prove|latex)\b", re.I), "math"),
    ("diagram-explicit", re.compile(
        r"\b(diagram|flow ?chart|sequence diagram|mind ?map|gantt( chart)?|kanban|task board|"
        r"state (machine|diagram)|er diagram|entity[- ]relationship|class diagram|(database|db) (schema|design)|"
        r"tables? and relations?|(user|customer) journey|quadrant( chart)?|2 ?x ?2|2 by 2|"
        r"effort (vs\.?|versus|and) impact|impact (vs\.?|versus|and) effort|"
        r"git (branch\w*|graph|flow|history)|packet (format|layout|structure|header|diagram)|"
        r"(tcp|udp|ip|network) packet|bit fields?|header (format|layout))\b", re.I), "diagram"),
    ("line-explicit", re.compile(r"\b((line|area) (chart|graph)s?|stacked (area|bar) (chart|graph)s?)\b", re.I), "line_chart"),
    ("bar-explicit", re.compile(r"\b((bar|column) (chart|graph)s?)\b", re.I), "bar_chart"),
    ("table-explicit", re.compile(r"\btable\b", re.I), "table"),
    ("map",   re.compile(
        r"\b((?<!\.)(?<!hash )(?<!bit )(?<!source )(?<!flat )(?<!concept )(?<!js )(?<!javascript )(?<!python )map"
        r"(?!\s*(?:\(|function|method|operator|over\b|filter|reduce|array|in (?:js|javascript|python|java|rust|go|ts|typescript)\b))"
        r"|where (is|are)(?!.*\b(bug|errors?|mistakes?|problems?|issues?|fault|code|function|variable|file|setting|button|money|love)\b)|route(?! (handler|param\w*))|directions|how (do i|to) get (to|from)|near(by)?|location)\b", re.I), "map"),
    ("diagram", re.compile(r"\b((?<!cash )(?<!cash-)flow|steps(?! (per|a|each|walked|taken)\b)|process(?! (of elimination|server))|architecture|sequence|pipeline|life ?cycle)\b", re.I), "diagram"),
    ("line",  re.compile(r"\b(trend|over time|per (day|week|month|year)|growth|(price|rate|stock|sales|usage|revenue|temperature|population|salary) history)\b", re.I), "line_chart"),
    ("bar",   re.compile(r"\b(breakdown|top \d+|ranking)\b", re.I), "bar_chart"),
    ("table", re.compile(r"\b(compare|comparison|list of|vs\.?|versus)\b", re.I), "table"),
    ("draw",  re.compile(r"\bdraw\b", re.I), "drawing"),
]
CHARTS = {"bar_chart", "line_chart", "pie_chart", "scatter_chart", "heatmap", "radar_chart", "gauge", "funnel", "sankey",
          "treemap", "box_plot", "candlestick"}
HINTS = {"chart": "bar_chart", **{c: c for c in COMPONENTS}}


def route(intent: str, kind_hint: str) -> str | None:
    if kind_hint == "widget":
        return None                      # Tier 2: handled by the sandboxed widget writer, not the registry
    for _name, pattern, component in RULES:
        if pattern.search(intent):
            if kind_hint == "chart" and component not in CHARTS:
                continue                 # the model said chart: only accept chart rules
            return component
    return HINTS.get(kind_hint)          # fall back to the model's hint; "auto" with no rule -> None
