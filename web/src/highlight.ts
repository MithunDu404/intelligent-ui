import { createCssVariablesTheme, createHighlighterCoreSync, type HighlighterCore, type LanguageRegistration } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import type { Code } from "./visual-spec.gen.ts";

type Grammar = () => Promise<{ default: LanguageRegistration[] }>;
// Only the language that is shown is loaded. "text" has no colours.
const GRAMMARS: Partial<Record<Code["language"], Grammar>> = {
  python: () => import("shiki/langs/python.mjs"), javascript: () => import("shiki/langs/javascript.mjs"), typescript: () => import("shiki/langs/typescript.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"), jsx: () => import("shiki/langs/jsx.mjs"), java: () => import("shiki/langs/java.mjs"), c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"), csharp: () => import("shiki/langs/csharp.mjs"), go: () => import("shiki/langs/go.mjs"), rust: () => import("shiki/langs/rust.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"), swift: () => import("shiki/langs/swift.mjs"), php: () => import("shiki/langs/php.mjs"), ruby: () => import("shiki/langs/ruby.mjs"),
  sql: () => import("shiki/langs/sql.mjs"), bash: () => import("shiki/langs/bash.mjs"), powershell: () => import("shiki/langs/powershell.mjs"), json: () => import("shiki/langs/json.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"), toml: () => import("shiki/langs/toml.mjs"), html: () => import("shiki/langs/html.mjs"), css: () => import("shiki/langs/css.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"), dockerfile: () => import("shiki/langs/dockerfile.mjs"), r: () => import("shiki/langs/r.mjs"), dart: () => import("shiki/langs/dart.mjs"),
  scala: () => import("shiki/langs/scala.mjs"), lua: () => import("shiki/langs/lua.mjs"),
};

const theme = createCssVariablesTheme({ name: "app", variablePrefix: "--code-", variableDefaults: {}, fontStyle: true });   // colours are in styles.css, so a theme change needs no work here
let made: HighlighterCore | undefined;

const ITALIC = 1;   // a bit of Shiki's FontStyle
export interface Piece { text: string; color?: string; slanted?: boolean }
/** Loads a language and gives back the way to colour its code, or null when it has none. */
export async function colourer(language: Code["language"]): Promise<((code: string) => Piece[][]) | null> {
  const grammar = GRAMMARS[language];
  if (!grammar) return null;
  made ??= createHighlighterCoreSync({ themes: [theme], langs: [], engine: createJavaScriptRegexEngine() });
  await made.loadLanguage((await grammar()).default);
  return (code) => made!.codeToTokensBase(code, { lang: language, theme: "app" }).map((line) => line.map((t) => ({ text: t.content, color: t.color, ...(((t.fontStyle ?? 0) & ITALIC) > 0 && { slanted: true }) })));
}
