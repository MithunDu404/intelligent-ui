"""Write the shared JSON Schema into the page's source (run in CI)."""
import json, pathlib, sys
from schemas.components import MODELS, Widget, visual_adapter
from schemas.strict_check import problems, to_strict

out = pathlib.Path(__file__).parents[2] / "web/src/visual_spec.schema.json"
issues = [p for m in (*MODELS, Widget) for p in problems(to_strict(m.model_json_schema(), for_model=True))]
if issues:
    print("\n".join(issues)); sys.exit(1)
out.write_text(json.dumps(to_strict(visual_adapter.json_schema()), indent=2))
print("wrote", out)
