import json, pytest
from pydantic import ValidationError, TypeAdapter
from pydantic_core import from_json
from schemas.components import visual_adapter, BarChart, Bar, COMPONENTS, MapView, Molecule, Photos, Widget
from schemas.strict_check import problems, to_strict

GOOD = {"component": "bar_chart", "title": "Sales", "unit": "INR",
        "bars": [{"label": "Q1", "value": 3}, {"label": "Q2", "value": 5}]}


def test_valid_spec_parses_to_the_right_model():
    assert isinstance(visual_adapter.validate_python(GOOD), BarChart)


def test_extra_keys_rejected():
    bad = {**GOOD, "colour": "red"}
    with pytest.raises(ValidationError):
        visual_adapter.validate_python(bad)


def test_unknown_component_rejected():
    with pytest.raises(ValidationError):
        visual_adapter.validate_python({"component": "pie3d"})


def test_raw_pydantic_schema_is_not_strict_safe_but_converted_one_is():
    raw = visual_adapter.json_schema()
    assert "oneOf" in raw and problems(raw)
    assert problems(to_strict(raw, for_model=True)) == []


def test_the_model_never_writes_what_the_server_finds():
    raw = visual_adapter.json_schema()
    assert "found" in to_strict(raw)["$defs"]["MapView"]["properties"]
    assert "found" not in to_strict(raw, for_model=True)["$defs"]["MapView"]["properties"]


def test_a_visual_from_before_a_field_was_added_is_still_valid():
    visual_adapter.validate_python({"component": "line_chart", "title": "T", "unit": None, "series": []})
    visual_adapter.validate_python({"component": "map", "title": "T", "markers": [{"name": "A", "lat": 1, "lon": 2}]})


def test_every_component_is_registered():
    assert set(COMPONENTS) == {"bar_chart", "line_chart", "pie_chart", "scatter_chart", "heatmap", "radar_chart", "gauge", "funnel", "sankey",
                               "treemap", "box_plot", "candlestick", "table", "diagram", "map", "math", "code",
                               "timeline", "plot", "geometry", "drawing", "animation", "photos", "video", "sound", "network", "scene3d", "globe", "molecule", "score"}


def test_pydantic_partial_validation():
    # Pydantic 2.10+: experimental_allow_partial drops an unfinished LAST item.
    # It works on list / dict / TypedDict containers (list[BaseModel] is fine);
    # a BaseModel at the top level is NOT partial-aware, so stream the bars list.
    partial = '[{"label":"Q1","value":3},{"lab'
    bars = TypeAdapter(list[Bar]).validate_json(partial, experimental_allow_partial=True)
    assert [b.label for b in bars] == ["Q1"]
    with pytest.raises(ValidationError):   # same prefix inside a top-level model fails
        TypeAdapter(BarChart).validate_json(
            '{"component":"bar_chart","title":"S","unit":null,"bars":' + partial,
            experimental_allow_partial=True)


def test_pydantic_core_from_json_partial():
    assert from_json('{"bars":[{"label":"Q1"', allow_partial=True) == {"bars": [{"label": "Q1"}]}


def test_to_strict_prunes_unused_defs_and_widget_is_strict_safe():
    map_strict = to_strict(MapView.model_json_schema(), for_model=True)
    assert "FoundRoute" not in map_strict.get("$defs", {})
    assert "Found" not in to_strict(Photos.model_json_schema(), for_model=True).get("$defs", {})
    assert "FoundMolecule" not in to_strict(Molecule.model_json_schema(), for_model=True).get("$defs", {})
    assert "FoundRoute" in to_strict(visual_adapter.json_schema()).get("$defs", {})
    assert problems(to_strict(Widget.model_json_schema(), for_model=True)) == []
