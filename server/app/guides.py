"""What the model is told about writing one kind of visual. Only the guide for the kind being written is sent."""
import re

_PICTURE = ("Each part is one thing you would point at (the nucleus, the piston), drawn on its own with valid SVG elements in the coordinates "
            "of the whole picture. Later parts cover earlier ones, so start with the background. Use path, rect, circle, ellipse, line, polyline, polygon and g, "
            "with rounded, believable shapes, shading from a second tone, and stroke-width 2 to 3. No text, script, style, image or links inside: the app writes the names. "
            "Colours: var(--ink) for outlines, var(--muted), var(--rule), var(--surface), var(--mark) and var(--soft) follow the light and dark theme. "
            "Use a plain hex colour where the real thing has one, such as a leaf or blood, neither near white nor near black. ")
GUIDES: dict[str, str] = {
    "line_chart": ("look: lines for change over time, area when the amount itself matters, stacked_area when the series add up to a whole, "
                   "bars to set several series side by side in each category, stacked_bars when they add up to a total. "
                   "With bars, x is the category. Give every series the same x values in the same order."),
    "pie_chart": ("Only for parts of one whole, none of them negative. Give the values as they were given, not worked out as percentages. "
                  "Give every part, even small ones."),
    "scatter_chart": ("One point per thing, with two measures of it. label is the thing's name. group only when the points fall into a few kinds, "
                      "otherwise null. size and size_label only when there is a third measure."),
    "heatmap": "values has one number per column, in the same order; null where there is none.",
    "radar_chart": ("3 to 8 axes, each with the highest score possible as max. values has one score per axis, in the same order. "
                    "At most 4 rows."),
    "gauge": "One value between min and max, such as 62 of 100.",
    "funnel": "Stages in the order people go through them, each with how many got that far.",
    "sankey": "Each flow goes from source to target. Use exactly the same name for the same place. Flows never go round in a circle.",
    "treemap": ("Every item has a label. parent is the exact label of the item it is part of, or null at the top. "
                "Only items without children have a value. At most 3 levels."),
    "box_plot": "Work out the five numbers of each group from the data when it lists single values.",
    "candlestick": "date is YYYY-MM-DD, oldest first.",
    "map": ("Markers: well known places, or coordinates you were given. note is one short line about the place, or null. "
            "For directions or a way between places, fill route with the stops in order, each as a full name with its city and country "
            "(\"Howrah Station, Howrah, India\"), and leave markers empty: the app finds the real road. Never draw a road with lines. "
            "A flight or a voyage never goes in route: give markers and lines, with only the places it stops at as points, since the app bends the line itself. "
            "lines are for anything else that joins places: look flight for flights, dashed for borders or plans, solid for rivers and railways. "
            "areas: center and radius_km for a circle, or points for another shape. At most 40 points in a line or shape. Use null for what you don't need."),
    "timeline": ("start and end: a year (\"1947\"), \"1969-07\", \"1969-07-20\" or \"1969-07-20 20:17\". Years before the common era are negative: \"-44\" is 44 BCE, "
                 "\"-66000000\" is 66 million years ago. end only for something that lasted, otherwise null, and \"present\" when it still goes on. Write \"c. 1500\" when the year isn't certain. lane only to set things side by side, such as two countries, "
                 "otherwise null. Labels under 40 letters; note is one short sentence. At most 25 events."),
    "plot": ("Formulas use x (or t for parametric and polar curves), numbers, + - * / ^ ( ), pi, e, the names of the sliders, and sin cos tan asin acos atan sinh cosh tanh "
             "exp ln log sqrt cbrt abs floor ceil round sign min max mod. ln is the natural logarithm, log has base 10. Angles are in radians. No y = in front. "
             "formula_y is only for parametric curves. Choose x_min and x_max so the interesting part shows; y_min and y_max are null unless the range matters. "
             "marks: point, tangent and area need a curve (counted from 1) and an x; area also needs to. vertical needs x, horizontal needs y. Their x, to and y are formulas, "
             "so a mark can follow a slider. A label of null lets the app write the value. "
             "sliders: whenever the request is about how something changes, one letter each, not x, y, t or e, with a range where the curve stays in view."),
    "geometry": ("Points have names like A and B, and places within about 0 to 10. rule free: the user can drag it. fixed: it stays. on_circle of [center, a point on the circle]. "
                 "midpoint of [A, B]. foot of [P, A, B]: from P straight onto line AB. meet of [A, B, C, D]: where lines AB and CD cross. centroid, circumcenter, incenter and "
                 "orthocenter of [A, B, C]. square_corner of [A, B]: the corner next to A of the square on AB, on its left side going from A to B. parallelogram of [A, B, D]: the fourth corner, "
                 "next to B and D, at B + D - A; with [A, O, O] it is A seen from the other side of O. of is empty for free and fixed. A point must come after the ones it is made from, and any point that depends on others must use a rule, "
                 "so the figure stays right when it is dragged. x and y are still needed as a first guess. "
                 "shapes: segment, line, ray and arrow take 2 points, circle takes its center and a point on it, polygon 3 or more, angle 3 with its corner in the middle. "
                 "measure true writes the length, angle, area or radius, and keeps it right while dragging. axes true only when coordinates matter."),
    "drawing": ("width 800 and height 500, or another shape if it suits the thing better. " + _PICTURE +
                "name: what the part is, or null for a background or detail. x and y: a spot clearly on that part for its name to point at. note: one short sentence about it, or null. "
                "For something that keeps moving, a part may hold animate, animateTransform or animateMotion that repeats. 5 to 25 parts."),
    "animation": ("width 800 and height 450. " + _PICTURE +
                  "Draw the start first, in parts, then 2 to 8 steps. caption: one sentence on what happens in the step. Every move says where one named part ends up: "
                  "x and y are how far it is from where it was drawn, rotate is degrees from how it was drawn, scale 1 and opacity 1 are as drawn, scale_y changes only the height (water rising, a gas squeezed), and null leaves something as it is. "
                  "A part turns and grows around its own x and y, so put those at its hinge, middle, or the end that stays in place. along: an SVG path in picture coordinates that this spot travels, for a curved way. "
                  "What a step changes stays changed until another step changes it back. Things joined to each other must move together and stay joined. "
                  "seconds is 0.5 to 3, start is usually 0. To bring something in later, give it opacity 0 in a first move of 0.01 seconds. "
                  "loop true for a cycle, whose last step must end as the first began. At most 6 moves a step."),
    "photos": ("1 photo for one thing, up to 6 to compare or to show sides of it. query: what to search for in English, 1 to 5 plain words that a photographer would "
               "name the file with, such as \"Hagia Sophia\" or \"cumulonimbus cloud\". Use the thing's own name alone for its best known photo. Never two with the same query. "
               "caption: what to notice in it, in the user's language, true whichever photo is found. Never write an address. Only public figures, never a private person."),
    "video": ("query: what to search for in English, 2 to 6 plain words. caption: one sentence on what to watch for, or null. start is null unless the user named a moment. "
              "Never write an address."),
    "sound": ("A real sound (an animal, an instrument, a machine, a voice): query in English, 1 to 4 plain words such as \"theremin\" or \"nightingale song\", and tones null. "
              "Notes, chords, scales, beeps, rhythms and pure frequencies: query null, and tones, which the page plays itself. Give each a note (\"A4\", \"C#5\") or hz, the other null; noise needs neither. "
              "start and seconds are in seconds; tones that overlap sound together. volume 0 to 1, usually 0.5. At most 64 tones and 30 seconds."),
    "network": ("nodes: things or people with short names, each once. links: exactly two of those names. group only when they fall into at most 4 natural kinds, otherwise null. "
                "size only when some matter more, from 1 to 10. A link's label is 1 to 3 words, or null when all mean the same. weight from 1 to 10 or null. "
                "directed true when links point one way. note: one short sentence, or null. 5 to 40 nodes."),
    "scene3d": ("x goes right, y goes away from the viewer, z goes up. Everything within about -10 to 10. Sizes are true to each other unless that hides something; then say so in alt. "
                "sphere: at is its middle, radius. box: at is its middle, size is its length along x, y and z, turn if tilted. cylinder, cone, pyramid and arrow go from at to to, with radius: "
                "a bond goes from one atom's middle to the other's. ring and disc lie flat around at with radius, turn to tilt them. line joins points, and points shows them as dots. hull is the solid with "
                "points as its corners, for any other shape with flat faces. surface is the height z over x and y from -size.x to size.x and -size.y to size.y: formula uses x, y and the same functions as "
                "graphs (sin, cos, exp, sqrt, ^). Fill at for every kind (0, 0, 0 where it isn't used) and leave what a kind doesn't use null. "
                "color: mark, soft, muted, ink, c2, c3 or c4, which follow the theme, or a hex colour where the real thing has one. opacity below 1 to see inside. "
                "name only what is worth pointing at. around: the name of the solid it circles, with around_seconds for one round (4 to 30), and the app draws the path; spin_seconds turns it on the spot. "
                "axes true for maths and vectors. view: from where it is best seen, or null. 1 to 60 solids."),
    "globe": ("places: name, lat and lon, within about a city's size; value only when places differ in an amount (it sets the size of the dot), otherwise null. "
              "arcs join two places by their exact names: flights, trade, a voyage leg by leg in order, each way once. look: flight for what flies, ground for a voyage by sea or land, which stays on the surface. label is 1 to 3 words, or null. "
              "countries: code is the three-letter ISO 3166 code (IND, USA, BRA), name is in the user's language. value colours them by an amount; null only picks them out. "
              "Give every country the data has. Leave a list empty when it isn't needed. unit is what the values count, or null. note: one short sentence, or null. "
              "view: the spot to face first, or null to face the data. At most 80 places, 60 arcs."),
    "molecule": ("The app finds the atoms by name, so never write a formula or structure. name: the common English name of one molecule (\"caffeine\", \"sodium chloride\", \"alpha-D-glucose\"), "
                 "or of a protein or nucleic acid (\"hemoglobin\", \"DNA double helix\"), then large is true. pdb_id: the four characters of a well known, small entry in the Protein Data Bank that shows it "
                 "(hemoglobin 4HHB, B-DNA 1BNA, insulin 4INS, myoglobin 1MBN, lysozyme 1LYZ, GFP 1EMA), or null when you aren't sure. "
                 "look: flat for the structural formula that chemistry books print, 3d for the shape in space; large ones are always 3d. caption: one sentence on what to notice, or null."),
    "score": ("abc is ABC notation. Start with X:1, then M: (such as 4/4), L: (such as 1/4) and K: last, such as K:C or K:Am. No T: line; the app shows the title. "
              "C D E F G A B is the octave from middle C, c d e the one above, C, the one below. ^ sharp, _ flat, = natural. C2 is twice as long, C/2 half, z a rest, [CEG] a chord, \"Am\" a chord name. "
              "Every bar must add up to the meter, and end in |, the last in |]. Four bars on a line. Two hands: V:1 and V:2 clef=bass, each on its own lines after K:. Words under the notes: a line starting with w:, one syllable for each note, joined by -. "
              "Only tunes that are traditional or old enough to be free, or made up for this; for a newer song, show its chords or scale instead. tempo is quarter notes a minute, or null. At most 32 bars. caption: one sentence, or null. No Q: line, except [Q:1/4=80] where the tempo changes within the tune."),
    "code": ("Complete, working code with no placeholders. One string in lines for each line of code, with its indentation, "
             "and an empty string for an empty line. notes only for lines that need explaining, otherwise null. Keep comments few."),
}

MERMAID = ("Mermaid rules: no HTML and no %%{init}%% lines. Put labels with spaces or punctuation in quotes: A[\"Load data (CSV)\"]. "
           "Ids are letters and digits only. One statement per line.")

# The first that fits wins. Models know flowcharts well; the others need an example.
DIAGRAMS: list[tuple[str, re.Pattern, str]] = [
    ("class", re.compile(r"\b(class diagram|inheritance|uml)\b", re.I),
     "classDiagram\n  class Animal {\n    +String name\n    +eat() void\n  }\n  Animal <|-- Dog : is a"),
    ("state", re.compile(r"\b(state (machine|diagram)|states|life ?cycle)\b", re.I),
     'stateDiagram-v2\n  [*] --> Placed\n  Placed --> Paid : pays\n  Paid --> Sent\n  Sent --> [*]'),
    ("er", re.compile(r"\b(er diagram|entity.relationship|(database|db) (schema|design)|tables? and relations?)\b", re.I),
     'erDiagram\n  USER ||--o{ POST : writes\n  USER {\n    int id PK\n    string email\n  }\n  POST {\n    int id PK\n    int user_id FK\n  }'),
    ("journey", re.compile(r"\b(user|customer) journey\b", re.I),
     "journey\n  section Find\n    Searches: 4: Customer\n    Compares: 2: Customer\n  section Buy\n    Pays: 3: Customer, Shop"),
    ("gantt", re.compile(r"\b(gantt|project (plan|schedule)|schedule of)\b", re.I),
     "gantt\n  dateFormat YYYY-MM-DD\n  axisFormat %d %b\n  section Build\n    Design :a1, 2026-01-05, 10d\n    Code :a2, after a1, 15d"),
    ("quadrant", re.compile(r"\b(quadrant|2 ?x ?2|effort (vs\.?|versus|and) impact|impact (vs\.?|versus|and) effort)\b", re.I),
     'quadrantChart\n  x-axis "Low effort" --> "High effort"\n  y-axis "Low impact" --> "High impact"\n  quadrant-1 "Plan"\n  quadrant-2 "Do first"\n'
     '  quadrant-3 "Maybe later"\n  quadrant-4 "Skip"\n  "Dark mode": [0.3, 0.8]'),
    ("git", re.compile(r"\b(git (branch\w*|graph|flow|history)|branching)\b", re.I),
     'gitGraph\n  commit id: "start"\n  branch feature\n  commit id: "add login"\n  checkout main\n  merge feature'),
    ("mindmap", re.compile(r"\b(mind ?map|brainstorm)\b", re.I),
     "mindmap\n  root((Trip))\n    Travel\n      Train\n      Flight\n    Stay"),
    ("kanban", re.compile(r"\b(kanban|task board)\b", re.I),
     'kanban\n  todo["To do"]\n    t1["Write the plan"]\n  doing["Doing"]\n    t2["Build the page"]'),
    ("packet", re.compile(r"\b(packet|bit fields?|header (format|layout))\b", re.I),
     'packet-beta\n  0-15: "Source port"\n  16-31: "Destination port"\n  32-63: "Sequence number"'),
    ("sequence", re.compile(r"\b(sequence diagram|request flow|who calls|handshake|messages? between)\b", re.I),
     'sequenceDiagram\n  participant B as Browser\n  participant S as Server\n  B->>S: Request\n  S-->>B: Answer'),
    ("flowchart", re.compile(""),
     'flowchart LR\n  A["Order placed"] --> B{"Paid?"}\n  B -- "Yes" --> C["Send it"]\n  B -- "No" --> D["Remind"]'),
]


def guide_for(component: str, intent: str) -> str:
    if component != "diagram":
        return GUIDES.get(component, "")
    name, _, example = next(d for d in DIAGRAMS if d[1].search(intent))
    return f"{MERMAID}\nA {name} diagram looks best here, unless the request names another. Example of its form:\n{example}"
