"""Export the shared JSON Schema files (run in CI)."""
import json, pathlib, sys
from schemas.components import MODELS, Widget, visual_adapter
from schemas.strict_check import problems, to_strict

out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "../schemas")
out.mkdir(parents=True, exist_ok=True)
raw = visual_adapter.json_schema()
strict = to_strict(raw)
issues = [p for m in (*MODELS, Widget) for p in problems(to_strict(m.model_json_schema(), for_model=True))]
if issues:
    print("\n".join(issues)); sys.exit(1)
(out / "visual_spec.schema.json").write_text(json.dumps(strict, indent=2))
print("wrote", out / "visual_spec.schema.json")
