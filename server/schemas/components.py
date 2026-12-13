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


MODELS = (BarChart, LineChart, PieChart, ScatterChart, Heatmap, RadarChart, Gauge, Funnel, Sankey, Treemap, BoxPlot,
          Candlestick, Table, Diagram, MapView, Math, Code)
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
