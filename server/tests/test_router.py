import pytest
from app.router import route

@pytest.mark.parametrize("intent,hint,want", [
    ("sales by region this quarter", "chart", "bar_chart"),
    ("monthly signups over time", "chart", "line_chart"),
    ("compare the three phone plans", "auto", "table"),
    ("how the voice pipeline flows from mic to speaker", "auto", "diagram"),
    ("where is the nearest pharmacy", "auto", "map"),
    ("the quadratic formula", "auto", "math"),
    ("a calculator for loan EMIs", "widget", None),
    ("something vague", "auto", None),
    ("a drive by the river", "auto", None),
    ("the share of each item in my budget", "auto", "pie_chart"),
    ("how far is it from Howrah to Salt Lake, the route", "auto", "map"),
    ("a heatmap of visits by hour", "auto", "heatmap"),
    ("sankey of the household budget", "auto", "sankey"),
    ("something vague", "table", "table"),
])
def test_route(intent, hint, want):
    assert route(intent, hint) == want
