import json
import jsonpatch
from schemas.streamer import PatchStreamer, envelope_or_ref, parse_partial

FULL = json.dumps({"component": "bar_chart", "title": "Sales by quarter", "unit": "INR",
                   "bars": [{"label": f"Q{i}", "value": i * 10} for i in range(1, 5)]})


def test_partial_mode_hides_unfinished_strings():
    assert parse_partial('{"title": "Sal') == {}
    assert parse_partial('{"title": "Sales", "bars": [{"label": "Q') == {"title": "Sales", "bars": [{}]}


def test_stream_replays_to_the_same_final_spec():
    s = PatchStreamer("v1")
    sent = []
    for n in range(1, len(FULL) + 1, 7):          # chunks of 7 chars, like LLM deltas
        sent += s.feed(FULL[:n])
    sent += s.feed(FULL)
    # Client side: render, then apply each patch in seq order
    assert sent[0]["type"] == "ui.render"
    assert [e["seq"] for e in sent] == list(range(1, len(sent) + 1))
    doc = sent[0]["spec"]
    for e in sent[1:]:
        doc = jsonpatch.apply_patch(doc, e["ops"])
    assert doc == json.loads(FULL)
    print(f"{len(sent)} envelopes for {len(FULL)} bytes")


def test_big_envelope_goes_by_reference():
    stored = {}
    def store(vid, seq, raw):
        stored[(vid, seq)] = raw
        return f"https://api.example.test/visuals/{vid}/{seq}"
    big = {"type": "ui.render", "visual_id": "v2", "seq": 1, "spec": {"rows": ["x" * 100] * 200}}
    out = envelope_or_ref(big, store)
    assert out["type"] == "ui.ref" and out["bytes"] > 12 * 1024
    small = {"type": "ui.render", "visual_id": "v3", "seq": 1, "spec": {"a": 1}}
    assert envelope_or_ref(small, store) is small


def test_nothing_is_sent_before_there_is_something_to_show():
    assert PatchStreamer("v4").feed("{") == []
