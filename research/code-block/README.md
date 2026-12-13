# Code block

**Priority: 3. Effort: S to M. Library: Shiki 4.6.1 (MIT).**

## Summary

The voice tool and the text composer both offer a `code` hint, but no component draws code: it is routed to the Tier 2 widget, which writes an HTML page. A Tier 1 `code` component shows highlighted, copyable, theme-aware code with line numbers and highlighted lines, streams in line by line, and never runs anything.

Recommended stack: **Shiki** with `createHighlighterCore`, the **JavaScript regex engine** (no WebAssembly), two themes, and languages loaded on demand. Measured gzip: core plus the JavaScript engine ~60 KB; each language 2 to 15 KB (Python ~8 KB, TypeScript ~15 KB); each theme ~2 KB. For comparison, Shiki's prebuilt `shiki/bundle/web` is ~695 KB gzip ([Shiki bundles](https://shiki.style/guide/bundles)), so the fine-grained setup matters.

Alternatives considered:

| Option | Why not first choice |
| --- | --- |
| Prism or highlight.js | Smaller, but regex grammars are less accurate than Shiki's TextMate grammars; no VS Code themes |
| CodeMirror 6 read-only | Excellent, but an editor is more than a viewer needs (~100 KB+); worth it later for editable code |
| Shiki `codeToHtml` + innerHTML | Works, but adds an innerHTML path; tokens rendered by React avoid it |

## Schema

```python
CodeLanguage = Literal[
    "python", "javascript", "typescript", "tsx", "jsx", "java", "c", "cpp", "csharp", "go", "rust",
    "kotlin", "swift", "php", "ruby", "sql", "bash", "powershell", "json", "yaml", "toml", "html",
    "css", "markdown", "dockerfile", "r", "matlab", "dart", "scala", "lua", "text",
]

class CodeBlock(Strict):
    component: Literal["code"]
    title: str
    language: CodeLanguage
    filename: str | None
    code: str
    highlight_lines: list[int] | None      # 1-based
    explanation: list[CodeNote] | None     # optional callouts shown under the code

class CodeNote(Strict):
    line: int
    note: str
```

An enum keeps the model from inventing language ids and lets the view preload the grammar. `text` is the fallback with no highlighting.

## Rendering

`web/src/components/CodeView.tsx`:

```tsx
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

let hl: Promise<HighlighterCore> | null = null;          // one highlighter for the whole page
function highlighter() {
  return (hl ??= createHighlighterCore({
    themes: [import("@shikijs/themes/github-light"), import("@shikijs/themes/github-dark")],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  }));
}

const LANGS: Record<string, () => Promise<unknown>> = {
  python: () => import("@shikijs/langs/python"),
  typescript: () => import("@shikijs/langs/typescript"),
  // ... one entry per CodeLanguage value; "text" has none
};
```

- Load the grammar for `spec.language` with `h.loadLanguage(await LANGS[lang]())` the first time it appears.
- Use `h.codeToTokens(code, { lang, theme })` and render each token as a `<span style={{ color }}>` in React. No `dangerouslySetInnerHTML`.
- Theme: `github-light` or `github-dark` from `useTheme()`; switch without reloading the grammar.
- While streaming (`jiter` only reveals `code` once its closing quote arrives), show the skeleton. To stream line by line instead, change the schema to `lines: list[str]` — each line then appears as soon as it is complete. Prefer `lines` if streaming code matters for voice; it costs nothing in accuracy.
- Copy button: `navigator.clipboard.writeText(spec.code)`; show "Copied" for 2 s.
- Line numbers in a separate `aria-hidden` gutter, so screen readers and copy get only the code.
- Long lines scroll horizontally inside the block; wrap toggle optional.
- `highlight_lines` get a tinted background from `--accent` at 12% opacity.
- `explanation` notes render as a numbered list under the block, each linking to its line.

Why the JavaScript engine is safe here: it translates TextMate's Oniguruma regexes into native `RegExp` objects; it does not use `eval` or `new Function`, so it runs under the page CSP planned in `research/widget-sandbox/`. Shiki's own guide recommends it for web builds because it is smaller and starts faster than the WebAssembly engine ([Shiki performance guide](https://shiki.style/guide/best-performance)). Verify with a Playwright test under the strict page CSP.

## Routing

- `kind_hint: "code"` routes to `code` (see `research/voice-routing/`).
- Text rule: `r"\b(code|snippet|function|script|example in (python|js|java|c\+\+|go|rust|sql))\b"` → `code`, placed before the diagram rule.
- `SPEC_SYSTEM` addition: "For code, write complete, runnable code with no placeholders like `...`; pick the language from the list; put line notes in `explanation`, not as comments, unless the user asked for comments."
- In `bot.py`'s prompt: "Use code to show code the user should read or copy; use widget only when they should run or change something."

## Security

The code is display-only; it is never executed. Text is set through React, so HTML in the code (for example an HTML snippet) shows as text. Do not add "run this code" to the Tier 1 component; running belongs in the widget sandbox.

## Effort

| Step | Effort |
| --- | --- |
| Schema, router, demo spec, tests | S |
| `CodeView` with tokens, themes, copy, line numbers | S |
| `lines` streaming variant and notes | S |

## Acceptance criteria

- `"show me binary search in Python"` (text, `auto`) renders a Python code block with colour, line numbers and a working copy button.
- On voice, `kind_hint: "code"` shows the same block, not a widget.
- Opening a Python block, then a Rust block, downloads the Rust grammar once and never the full Shiki bundle (check network panel and chunk names).
- Dark mode switches the colours without re-tokenising (cache tokens for both themes, or use Shiki's dual-theme output).
- `<script>alert(1)</script>` inside an HTML code sample shows as text.
