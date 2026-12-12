from app.vega import bar_chart_vegalite, render_svg, render_png

SPEC = {"component": "bar_chart", "title": "Sales", "unit": "INR",
        "bars": [{"label": "Q1", "value": 3}, {"label": "Q2", "value": 5}]}


def test_altair_spec_and_offline_render():
    vl = bar_chart_vegalite(SPEC)
    assert vl["$schema"].startswith("https://vega.github.io/schema/vega-lite/")
    assert vl["mark"]["type"] == "bar"
    svg = render_svg(vl)
    assert svg.startswith("<svg") and "Q1" in svg
    png = render_png(vl)
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    print("vega-lite schema:", vl["$schema"], "svg", len(svg), "png", len(png))
