"""What the model is told about writing one kind of visual. Only the guide for the kind being written is sent."""
import re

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
            "lines are for anything else that joins places: look flight for flights, dashed for borders or plans, solid for rivers and railways. "
            "areas: center and radius_km for a circle, or points for another shape. Use null for what you don't need."),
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
    ("timeline", re.compile(r"\btimeline\b", re.I),
     "timeline\n  1947 : Independence\n  1950 : Constitution : Republic Day"),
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
