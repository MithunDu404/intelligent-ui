"""Component schemas: the single source of truth for every Tier 1 visual."""
from typing import Annotated, Literal, Union
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter


class Strict(BaseModel):
    # extra="forbid" -> "additionalProperties": false in the JSON Schema
    model_config = ConfigDict(extra="forbid")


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


class MapView(Strict):
    component: Literal["map"]
    title: str
    markers: list[Marker]


class Math(Strict):
    component: Literal["math"]
    latex: str


# One union, discriminated by `component`.
VisualSpec = Annotated[
    Union[BarChart, LineChart, Table, Diagram, MapView, Math],
    Field(discriminator="component"),
]
visual_adapter = TypeAdapter(VisualSpec)

COMPONENTS = {m.model_fields["component"].annotation.__args__[0]: m
              for m in (BarChart, LineChart, Table, Diagram, MapView, Math)}


class Widget(Strict):
    """Tier 2: model-written HTML/JS. Never rendered by the registry; it only ever runs
    inside the sandboxed iframe (opaque origin, strict CSP, no network)."""
    component: Literal["widget"]
    title: str
    html: str
