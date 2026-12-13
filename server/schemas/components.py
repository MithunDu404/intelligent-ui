"""Component schemas: the single source of truth for every Tier 1 visual.

A field added to an existing component needs a default, so that visuals in saved chats still open.
The model is asked for every field all the same (see `to_strict`), apart from those marked SERVER."""
from typing import Annotated, Literal, Union
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter


class Strict(BaseModel):
    # extra="forbid" -> "additionalProperties": false in the JSON Schema
    model_config = ConfigDict(extra="forbid")


# Filled in by the server after the model is done. The model is never asked for it.
SERVER = {"server_only": True}


class Bar(Strict):
    label: str
    value: float


class BarChart(Strict):
    component: Literal["bar_chart"]
    title: str
    unit: str | None          # nullable but required (works with every provider's strict mode)
    bars: list[Bar]


class Point(Strict):
    x: str                    # an ISO date or a category label
    y: float


class Series(Strict):
    name: str
    points: list[Point]


class LineChart(Strict):
    component: Literal["line_chart"]
    title: str
    unit: str | None
    series: list[Series]
    look: Literal["lines", "area", "stacked_area", "bars", "stacked_bars"] = "lines"


class PieChart(Strict):
    component: Literal["pie_chart"]
    title: str
    unit: str | None
    slices: list[Bar]


class Funnel(Strict):
    component: Literal["funnel"]
    title: str
    unit: str | None
    stages: list[Bar]


class Gauge(Strict):
    component: Literal["gauge"]
    title: str
    unit: str | None
    value: float
    min: float
    max: float


class ScatterPoint(Strict):
    label: str | None
    group: str | None
    x: float
    y: float
    size: float | None


class ScatterChart(Strict):
    component: Literal["scatter_chart"]
    title: str
    x_label: str
    y_label: str
    size_label: str | None
    points: list[ScatterPoint]


class GridRow(Strict):
    label: str
    values: list[float | None]    # one per column, in order


class Heatmap(Strict):
    component: Literal["heatmap"]
    title: str
    unit: str | None
    columns: list[str]
    rows: list[GridRow]


class RadarAxis(Strict):
    label: str
    max: float


class RadarChart(Strict):
    component: Literal["radar_chart"]
    title: str
    unit: str | None
    axes: list[RadarAxis]
    rows: list[GridRow]           # one per thing being scored, with a value per axis


class Flow(Strict):
    source: str
    target: str
    value: float


class Sankey(Strict):
    component: Literal["sankey"]
    title: str
    unit: str | None
    flows: list[Flow]


class TreeItem(Strict):
    label: str
    parent: str | None            # the label of the item it is part of
    value: float | None           # null for an item that only holds others


class Treemap(Strict):
    component: Literal["treemap"]
    title: str
    unit: str | None
    items: list[TreeItem]


class BoxGroup(Strict):
    label: str
    min: float
    q1: float
    median: float
    q3: float
    max: float


class BoxPlot(Strict):
    component: Literal["box_plot"]
    title: str
    unit: str | None
    groups: list[BoxGroup]


class Candle(Strict):
    date: str
    open: float
    high: float
    low: float
    close: float


class Candlestick(Strict):
    component: Literal["candlestick"]
    title: str
    unit: str | None
    candles: list[Candle]


CodeLanguage = Literal[
    "python", "javascript", "typescript", "tsx", "jsx", "java", "c", "cpp", "csharp", "go", "rust", "kotlin", "swift",
    "php", "ruby", "sql", "bash", "powershell", "json", "yaml", "toml", "html", "css", "markdown", "dockerfile", "r",
    "dart", "scala", "lua", "text"]


class CodeNote(Strict):
    line: int                     # counted from 1
    text: str


class Code(Strict):
    component: Literal["code"]
    title: str
    language: CodeLanguage
    lines: list[str]
    notes: list[CodeNote] | None


class Column(Strict):
    key: str
    label: str


class Table(Strict):
    component: Literal["table"]
    title: str
    columns: list[Column]
    rows: list[list[str]]     # cells as strings, in column order


class Diagram(Strict):
    component: Literal["diagram"]
    title: str
    mermaid: str              # Mermaid source text, parsed on the client before rendering


class Marker(Strict):
    name: str
    lat: float
    lon: float
    note: str | None = None


class LatLon(Strict):
    lat: float
    lon: float


class MapLine(Strict):
    name: str
    points: list[LatLon]
    look: Literal["solid", "dashed", "flight"]


class MapArea(Strict):
    name: str
    center: LatLon | None         # with radius_km, for a circle
    radius_km: float | None
    points: list[LatLon] | None   # for any other shape


class RouteRequest(Strict):
    stops: list[str]              # full place names, start first
    mode: Literal["driving", "walking", "cycling"]


class FoundRoute(Strict):
    """The road between the stops, from a routing service."""
    km: float | None
    minutes: float | None
    stops: list[Marker]
    line: list[list[float]]       # [lat, lon] pairs
    problem: str | None


class MapView(Strict):
    component: Literal["map"]
    title: str
    markers: list[Marker]
    lines: list[MapLine] | None = None
    areas: list[MapArea] | None = None
    route: RouteRequest | None = None
    found: FoundRoute | None = Field(default=None, json_schema_extra=SERVER)


class Math(Strict):
    component: Literal["math"]
    latex: str


class TimeEvent(Strict):
    label: str
    start: str                    # "1947", "1969-07-20", "1969-07-20 20:17", "-44" for 44 BCE
    end: str | None
    lane: str | None
    note: str | None


class Timeline(Strict):
    component: Literal["timeline"]
    title: str
    events: list[TimeEvent]


class Curve(Strict):
    label: str | None
    kind: Literal["y", "parametric", "polar"]
    formula: str                  # y of x, x of t, or r of t. Read by web/src/formula.ts, never run as code
    formula_y: str | None         # y of t, for parametric
    start: float | None           # of x or t
    end: float | None
    dashed: bool


class PlotMark(Strict):
    kind: Literal["point", "tangent", "area", "vertical", "horizontal"]
    curve: int | None             # counted from 1
    x: str | None                 # formulas, so a mark can follow a slider
    to: str | None
    y: str | None
    label: str | None


class Slider(Strict):
    name: str
    label: str | None
    min: float
    max: float
    step: float
    value: float


class Plot(Strict):
    component: Literal["plot"]
    title: str
    x_label: str | None
    y_label: str | None
    x_min: float
    x_max: float
    y_min: float | None
    y_max: float | None
    curves: list[Curve]
    marks: list[PlotMark] | None
    sliders: list[Slider] | None


class GeoPoint(Strict):
    name: str
    x: float
    y: float
    rule: Literal["free", "fixed", "on_circle", "midpoint", "foot", "meet", "centroid", "circumcenter", "incenter", "orthocenter",
                  "square_corner", "parallelogram"]
    of: list[str]                 # the points the rule works from


class GeoShape(Strict):
    kind: Literal["segment", "line", "ray", "arrow", "circle", "polygon", "angle"]
    points: list[str]
    label: str | None
    measure: bool
    dashed: bool


class Geometry(Strict):
    component: Literal["geometry"]
    title: str
    axes: bool
    points: list[GeoPoint]
    shapes: list[GeoShape]
    note: str | None


class PicturePart(Strict):
    """One thing in a picture. Its SVG is only ever shown as an image, where nothing in it can run."""
    name: str | None
    svg: str
    x: float | None               # the spot its name points at, and that it turns around
    y: float | None
    note: str | None


class Picture(Strict):
    component: Literal["drawing"]
    title: str
    alt: str
    width: float
    height: float
    parts: list[PicturePart]


class Move(Strict):
    part: str
    x: float | None               # how far it ends up from where it was drawn
    y: float | None
    rotate: float | None          # degrees from how it was drawn
    scale: float | None
    scale_y: float | None         # its height alone, for something that fills up or is squeezed
    opacity: float | None
    along: str | None             # an SVG path its spot follows
    start: float                  # seconds into the step
    seconds: float


class SceneStep(Strict):
    caption: str
    moves: list[Move]


class Scene(Strict):
    component: Literal["animation"]
    title: str
    alt: str
    width: float
    height: float
    parts: list[PicturePart]
    steps: list[SceneStep]
    loop: bool


class FoundFile(Strict):
    """A photo, video or sound that may be shown freely, found by server/app/media.py."""
    src: str | None               # /api/media?u=..., never another site
    poster: str | None
    youtube: str | None           # the id of a video there
    title: str | None
    author: str | None
    licence: str | None
    licence_url: str | None
    page: str
    width: int | None
    height: int | None
    seconds: float | None


class Found(Strict):
    files: list[FoundFile | None]
    problem: str | None


class Photo(Strict):
    query: str
    caption: str


class Photos(Strict):
    component: Literal["photos"]
    title: str
    photos: list[Photo]
    found: Found | None = Field(default=None, json_schema_extra=SERVER)


class Video(Strict):
    component: Literal["video"]
    title: str
    query: str
    caption: str | None
    start: float | None           # seconds into it
    found: Found | None = Field(default=None, json_schema_extra=SERVER)


class Tone(Strict):
    note: str | None              # "A4", "C#5"
    hz: float | None
    wave: Literal["sine", "triangle", "square", "sawtooth", "noise"]
    start: float
    seconds: float
    volume: float                 # 0 to 1


class Sound(Strict):
    component: Literal["sound"]
    title: str
    query: str | None             # for a recording
    tones: list[Tone] | None      # or for a sound the page makes itself
    caption: str | None
    found: Found | None = Field(default=None, json_schema_extra=SERVER)


class Node(Strict):
    name: str
    group: str | None
    size: float | None
    note: str | None


class Link(Strict):
    source: str
    target: str
    label: str | None
    weight: float | None


class Network(Strict):
    component: Literal["network"]
    title: str
    directed: bool
    nodes: list[Node]
    links: list[Link]


class Point3(Strict):
    x: float
    y: float
    z: float


class Solid(Strict):
    name: str | None
    note: str | None
    kind: Literal["sphere", "box", "cylinder", "cone", "pyramid", "ring", "disc", "arrow", "line", "points", "hull", "surface"]
    at: Point3
    to: Point3 | None             # the other end of a cylinder, cone, pyramid or arrow
    size: Point3 | None
    radius: float | None
    turn: Point3 | None           # degrees around x, y and z
    points: list[Point3] | None
    formula: str | None           # the height of a surface, from x and y. Read by web/src/formula.ts
    color: str
    opacity: float | None
    around: str | None            # the solid it circles
    around_seconds: float | None
    spin_seconds: float | None


class Scene3D(Strict):
    component: Literal["scene3d"]
    title: str
    alt: str
    axes: bool
    solids: list[Solid]
    view: Point3 | None           # seen from this side



class GlobePlace(Strict):
    name: str
    lat: float
    lon: float
    value: float | None
    note: str | None


class GlobeArc(Strict):
    source: str                   # names of two places
    target: str
    label: str | None
    look: Literal["flight", "ground"] = "flight"


class GlobeCountry(Strict):
    code: str                     # ISO 3166, three letters. The shapes are in web/src/world.json
    name: str
    value: float | None
    note: str | None


class Globe(Strict):
    component: Literal["globe"]
    title: str
    unit: str | None
    places: list[GlobePlace]
    arcs: list[GlobeArc]
    countries: list[GlobeCountry]
    view: LatLon | None           # what faces the user first


class Atoms(Strict):
    symbols: list[str]
    x: list[float]
    y: list[float]
    z: list[float]
    charges: list[int]
    bonds: list[list[int]]        # from, to, how many, and 1 towards the reader or 6 away


class FoundPart(Strict):
    key: str                      # an element's symbol, a chain's letter, or the code of a small molecule
    name: str
    note: str


class FoundMolecule(Strict):
    """A molecule from PubChem, or a large structure from the protein bank, found by server/app/chem.py."""
    name: str | None
    formula: str | None
    weight: float | None
    systematic: str | None
    page: str | None
    flat: Atoms | None
    solid: Atoms | None
    structure: str | None         # its number in the protein bank: the page asks /api/structure for the shape
    parts: list[FoundPart]
    problem: str | None


class Molecule(Strict):
    component: Literal["molecule"]
    title: str
    name: str                     # what to look up, in English
    large: bool                   # a protein, DNA or RNA
    pdb_id: str | None
    look: Literal["flat", "3d"]
    caption: str | None
    found: FoundMolecule | None = Field(default=None, json_schema_extra=SERVER)


class Score(Strict):
    component: Literal["score"]
    title: str
    abc: str                      # ABC notation
    tempo: int | None             # quarter notes a minute
    caption: str | None


MODELS = (BarChart, LineChart, PieChart, ScatterChart, Heatmap, RadarChart, Gauge, Funnel, Sankey, Treemap, BoxPlot,
          Candlestick, Table, Diagram, MapView, Math, Code, Timeline, Plot, Geometry, Picture, Scene, Photos, Video, Sound, Network, Scene3D,
          Globe, Molecule, Score)
# One union, discriminated by `component`.
VisualSpec = Annotated[Union[MODELS], Field(discriminator="component")]
visual_adapter = TypeAdapter(VisualSpec)

COMPONENTS = {m.model_fields["component"].annotation.__args__[0]: m for m in MODELS}


class Widget(Strict):
    """Tier 2: model-written HTML/JS. Never rendered by the registry; it only ever runs
    inside the sandboxed iframe (opaque origin, strict CSP, no network)."""
    component: Literal["widget"]
    title: str
    html: str
