"""Server-side Vega-Lite: build a chart with Altair and render it without a browser."""
import altair as alt
import pandas as pd
import vl_convert as vlc


def bar_chart_vegalite(spec: dict) -> dict:
    df = pd.DataFrame(spec["bars"])
    chart = (alt.Chart(df, title=spec["title"])
             .mark_bar()
             .encode(x=alt.X("label:N", sort=None, title=None),
                     y=alt.Y("value:Q", title=spec.get("unit")),
                     tooltip=["label", "value"]))
    return chart.to_dict()            # a Vega-Lite JSON spec the browser can render with vega-embed


def render_svg(vl_spec: dict) -> str:
    return vlc.vegalite_to_svg(vl_spec)


def render_png(vl_spec: dict, scale: float = 2) -> bytes:
    return vlc.vegalite_to_png(vl_spec, scale=scale)
