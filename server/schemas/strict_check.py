"""Check a JSON Schema against the strict-mode limits that the report lists
(Claude: no oneOf, no recursion, no numeric/length constraints, additionalProperties false)."""
import json

UNSUPPORTED = {"oneOf", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
               "minLength", "maxLength", "minItems", "maxItems", "pattern", "format",
               "discriminator"}


def problems(schema: dict) -> list[str]:
    out: list[str] = []
    defs = schema.get("$defs", {})

    def walk(node, path, seen_refs):
        if isinstance(node, dict):
            for k in node:
                if k in UNSUPPORTED:
                    out.append(f"{path}: uses '{k}'")
            if node.get("type") == "object" and node.get("additionalProperties") is not False:
                out.append(f"{path}: object without additionalProperties: false")
            if node.get("type") == "object":
                props = set(node.get("properties", {}))
                req = set(node.get("required", []))
                if props - req:
                    out.append(f"{path}: optional properties {sorted(props - req)}")
            ref = node.get("$ref")
            if ref:
                name = ref.split("/")[-1]
                if name in seen_refs:
                    out.append(f"{path}: recursive $ref {name}")
                else:
                    walk(defs.get(name, {}), f"$defs/{name}", seen_refs | {name})
            for k, v in node.items():
                if k not in ("$defs",):
                    walk(v, f"{path}/{k}", seen_refs)
        elif isinstance(node, list):
            for i, v in enumerate(node):
                walk(v, f"{path}[{i}]", seen_refs)

    walk(schema, "#", frozenset())
    return sorted(set(out))


def to_strict(schema: dict, for_model: bool = False) -> dict:
    """Rewrite Pydantic's output into the strict subset: oneOf -> anyOf, drop discriminator and defaults.
    `for_model` asks for every field, and leaves out those the server fills in."""
    s = json.loads(json.dumps(schema))

    def fix(n):
        if isinstance(n, dict):
            if "oneOf" in n:
                n["anyOf"] = n.pop("oneOf")
            n.pop("discriminator", None)
            n.pop("default", None)
            if for_model and isinstance(n.get("properties"), dict):
                n["properties"] = {k: v for k, v in n["properties"].items() if not v.get("server_only")}
                n["required"] = list(n["properties"])
            n.pop("server_only", None)
            for v in n.values():
                fix(v)
        elif isinstance(n, list):
            for v in n:
                fix(v)
    fix(s)
    if isinstance(s.get("$defs"), dict):
        defs = s["$defs"]
        used: set[str] = set()

        def reach(n):
            if isinstance(n, dict):
                ref = n.get("$ref")
                if isinstance(ref, str) and ref.startswith("#/$defs/"):
                    name = ref.removeprefix("#/$defs/")
                    if name not in used and name in defs:
                        used.add(name)
                        reach(defs[name])
                for k, v in n.items():
                    if k != "$defs":
                        reach(v)
            elif isinstance(n, list):
                for v in n:
                    reach(v)

        reach(s)
        if used:
            s["$defs"] = {k: v for k, v in defs.items() if k in used}
        else:
            s.pop("$defs", None)
    return s
