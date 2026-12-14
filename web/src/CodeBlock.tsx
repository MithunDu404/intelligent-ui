import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Piece } from "./highlight.ts";
import { copyWords } from "./copy.ts";
import { IconButton } from "./icons.tsx";
import { Sideways } from "./Sideways.tsx";
import type { Code } from "./visual-spec.gen.ts";

type Language = Code["language"];
const NAMES: Record<Language, string> = {
  python: "Python", javascript: "JavaScript", typescript: "TypeScript", tsx: "TSX", jsx: "JSX", java: "Java", c: "C", cpp: "C++", csharp: "C#", go: "Go", rust: "Rust", kotlin: "Kotlin",
  swift: "Swift", php: "PHP", ruby: "Ruby", sql: "SQL", bash: "Shell", powershell: "PowerShell", json: "JSON", yaml: "YAML", toml: "TOML", html: "HTML", css: "CSS", markdown: "Markdown",
  dockerfile: "Dockerfile", r: "R", dart: "Dart", scala: "Scala", lua: "Lua", text: "Text",
};
const ALSO: Record<string, Language> = {
  py: "python", js: "javascript", mjs: "javascript", node: "javascript", ts: "typescript", "c++": "cpp", "c#": "csharp", cs: "csharp", golang: "go", rs: "rust", kt: "kotlin", rb: "ruby",
  sh: "bash", shell: "bash", zsh: "bash", console: "bash", ps1: "powershell", yml: "yaml", md: "markdown", docker: "dockerfile", xml: "html", svg: "html", mysql: "sql", postgresql: "sql", postgres: "sql", sqlite: "sql", pwsh: "powershell", scss: "css", less: "css", jsonc: "json", json5: "json",
};
/** The language of a fenced block, from what was written after its marks. */
export function languageOf(mark: string): Language {
  const name = mark.trim().split(/\s/)[0].toLowerCase();
  return name in NAMES ? (name as Language) : ALSO[name] ?? "text";
}

/** Colours code once its language has loaded. Until then, and for anything that isn't code, the plain text is there. */
export function useColours(code: string, language: Language): Piece[][] {
  const [paint, setPaint] = useState<{ language: Language; with: ((code: string) => Piece[][]) | null }>();
  useEffect(() => {
    let live = true;
    import("./highlight.ts").then((m) => m.colourer(language)).then((way) => { if (live) setPaint({ language, with: way }); })
      .catch((e: Error) => console.error(`${language} stays without colours: ${e.message}`));
    return () => { live = false; };
  }, [language]);
  const way = paint?.language === language ? paint.with : null;
  return useMemo(() => {
    const plain = code.replace(/\r\n?/g, "\n");
    return way?.(plain) ?? plain.split("\n").map((text) => [{ text }]);
  }, [way, code]);
}
export const inColour = (line: Piece[]): ReactNode => line.map((p, i) => (p.color ? <span key={i} style={{ color: p.color, fontStyle: p.slanted ? "italic" : undefined }}>{p.text}</span> : p.text));

/** Code inside a reply: what language it is in, and a way to take it. */
export function CodeBlock({ code, mark }: { code: string; mark: string }) {
  const language = languageOf(mark);
  const lines = useColours(code, language);
  const [told, setTold] = useState("");
  const quiet = useRef(0);
  useEffect(() => () => clearTimeout(quiet.current), []);
  async function copy() {
    try { await copyWords(code); setTold("Copied"); }
    catch (e) { setTold(`Couldn't copy: ${(e as Error).message}`); }
    clearTimeout(quiet.current);
    quiet.current = window.setTimeout(() => setTold(""), 2500);
  }
  return (
    <figure className="code-block">
      <figcaption>{language === "text" ? mark.trim() || "Text" : NAMES[language]}<IconButton icon={told === "Copied" ? "check" : "copy"} label={told === "Copied" ? "Copied" : "Copy code"} onClick={() => void copy()} />{told && told !== "Copied" && <span>{told}</span>}<span className="sr-only" role="status">{told}</span></figcaption>
      <Sideways className="code-lines" label="Code"><pre><code>{lines.map((l, i) => [i > 0 && "\n", <span key={i}>{inColour(l)}</span>])}</code></pre></Sideways>
    </figure>
  );
}

export interface Block { code: string; mark: string }
/** Splits a reply into its words and the fenced code between them. A block still being written counts too. */
export function splitCode(text: string): (string | Block)[] {
  const out: (string | Block)[] = [];
  let words: string[] = [];
  let open: { mark: string; fence: string; lines: string[] } | null = null;
  const say = () => { if (words.some((w) => w.trim())) out.push(words.join("\n")); words = []; };
  for (const line of text.split(/\r?\n/)) {
    const fence = /^(```+|~~~+)\s*([^`]*)$/.exec(line);
    if (open) {
      if (fence && !fence[2].trim() && line.startsWith(open.fence)) { out.push({ mark: open.mark, code: open.lines.join("\n") }); open = null; }
      else open.lines.push(line);
    } else if (fence) { say(); open = { mark: fence[2], fence: fence[1], lines: [] }; }
    else words.push(line);
  }
  if (open) out.push({ mark: open.mark, code: open.lines.join("\n") });
  else say();
  return out;
}
