export class BadFormula extends Error {}

export interface Formula {
  at(values: Record<string, number>): number;
  tex(values?: Record<string, number>): string;
  uses: string[];
}

type BinOp = "+" | "-" | "*" | "/";
type Node =
  | { kind: "num"; value: number }
  | { kind: "const"; name: string; value: number; tex: string }
  | { kind: "var"; name: string }
  | { kind: "neg"; arg: Node }
  | { kind: "bin"; op: BinOp; left: Node; right: Node }
  | { kind: "pow"; base: Node; exp: Node }
  | { kind: "fact"; arg: Node }
  | { kind: "call"; name: string; args: Node[]; isBar?: boolean };

type Tok =
  | { type: "num"; value: number }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "^" | "!" }
  | { type: "lparen" | "rparen" | "bar" | "comma" }
  | { type: "var"; name: string }
  | { type: "const"; name: string; value: number; tex: string }
  | { type: "fn"; name: string };

interface FnDef {
  minArgs: number;
  maxArgs: number;
  noParenOk: boolean;
  evalFn: (args: number[]) => number;
}

const CONSTANTS = new Map<string, { value: number; tex: string }>([
  ["pi", { value: Math.PI, tex: "\\pi" }],
  ["π", { value: Math.PI, tex: "\\pi" }],
  ["e", { value: Math.E, tex: "e" }],
  ["tau", { value: 2 * Math.PI, tex: "\\tau" }],
]);

const FUNCTIONS = new Map<string, FnDef>([
  ["sin", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.sin(x) }],
  ["cos", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.cos(x) }],
  ["tan", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.tan(x) }],
  ["sec", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => 1 / Math.cos(x) }],
  ["csc", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => 1 / Math.sin(x) }],
  ["cot", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => 1 / Math.tan(x) }],
  ["asin", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.asin(x) }],
  ["acos", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.acos(x) }],
  ["atan", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.atan(x) }],
  ["arcsin", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.asin(x) }],
  ["arccos", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.acos(x) }],
  ["arctan", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.atan(x) }],
  ["sinh", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.sinh(x) }],
  ["cosh", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.cosh(x) }],
  ["tanh", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.tanh(x) }],
  ["exp", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.exp(x) }],
  ["ln", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.log(x) }],
  ["log", { minArgs: 1, maxArgs: 2, noParenOk: true, evalFn: (a) => (a.length === 1 ? Math.log10(a[0]) : Math.log(a[0]) / Math.log(a[1])) }],
  ["log2", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.log2(x) }],
  ["sqrt", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.sqrt(x) }],
  ["cbrt", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.cbrt(x) }],
  ["abs", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.abs(x) }],
  ["floor", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.floor(x) }],
  ["ceil", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.ceil(x) }],
  ["round", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.round(x) }],
  ["sign", { minArgs: 1, maxArgs: 1, noParenOk: true, evalFn: ([x]) => Math.sign(x) }],
  ["min", { minArgs: 2, maxArgs: Infinity, noParenOk: false, evalFn: (a) => Math.min(...a) }],
  ["max", { minArgs: 2, maxArgs: Infinity, noParenOk: false, evalFn: (a) => Math.max(...a) }],
  ["mod", { minArgs: 2, maxArgs: 2, noParenOk: false, evalFn: ([a, b]) => ((a % b) + b) % b }],
]);

const LANCZOS_P = [
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

const gamma = (z: number): number => {
  if (!Number.isFinite(z)) return NaN;
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  const t = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < LANCZOS_P.length; i++) x += LANCZOS_P[i] / (t + i + 1);
  const w = t + LANCZOS_P.length - 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(w, t + 0.5) * Math.exp(-w) * x;
};

const factorial = (n: number): number => {
  if (!Number.isFinite(n)) return NaN;
  if (n < 0 && Number.isInteger(n)) return NaN;
  if (n >= 0 && Number.isInteger(n)) {
    if (n > 170) return Infinity;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }
  return gamma(n + 1);
};

const splitIdent = (raw: string, allowed: Set<string>): Tok[] => {
  const lower = raw.toLowerCase();
  if (FUNCTIONS.has(lower)) return [{ type: "fn", name: lower }];
  const exactConst = CONSTANTS.get(lower);
  if (exactConst) return [{ type: "const", name: lower, ...exactConst }];
  if (allowed.has(raw)) return [{ type: "var", name: raw }];

  const candidates: Array<{ key: string; ci: boolean; tok: Tok }> = [];
  for (const [name, c] of CONSTANTS) candidates.push({ key: name, ci: true, tok: { type: "const", name, ...c } });
  for (const name of allowed) candidates.push({ key: name, ci: false, tok: { type: "var", name } });
  for (const name of FUNCTIONS.keys()) candidates.push({ key: name, ci: true, tok: { type: "fn", name } });
  candidates.sort((a, b) => b.key.length - a.key.length);

  const memo = new Map<number, Tok[] | null>();
  const solve = (i: number): Tok[] | null => {
    if (i === raw.length) return [];
    if (memo.has(i)) return memo.get(i)!;
    for (const c of candidates) {
      if (i + c.key.length > raw.length) continue;
      const slice = raw.slice(i, i + c.key.length);
      if (c.ci ? slice.toLowerCase() === c.key : slice === c.key) {
        const rest = solve(i + c.key.length);
        if (rest) {
          const out = [c.tok, ...rest];
          memo.set(i, out);
          return out;
        }
      }
    }
    memo.set(i, null);
    return null;
  };

  const parts = solve(0);
  if (!parts) throw new BadFormula(`"${raw}" isn't known`);
  return parts;
};

const tokenize = (source: string, allowed: Set<string>): Tok[] => {
  const tokens: Tok[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "*" && source[i + 1] === "*") { tokens.push({ type: "op", value: "^" }); i += 2; continue; }
    if (ch === "+" || ch === "^" || ch === "!" || ch === "/") { tokens.push({ type: "op", value: ch }); i++; continue; }
    if (ch === "-" || ch === "−") { tokens.push({ type: "op", value: "-" }); i++; continue; }
    if (ch === "*" || ch === "×" || ch === "·") { tokens.push({ type: "op", value: "*" }); i++; continue; }
    if (ch === "÷") { tokens.push({ type: "op", value: "/" }); i++; continue; }
    if (ch === "(") { tokens.push({ type: "lparen" }); i++; continue; }
    if (ch === ")") { tokens.push({ type: "rparen" }); i++; continue; }
    if (ch === "|") { tokens.push({ type: "bar" }); i++; continue; }
    if (ch === ",") { tokens.push({ type: "comma" }); i++; continue; }

    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(source[i + 1] ?? ""))) {
      const m = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(i))!;
      let len = m[0].length;
      const exp = /^[eE][+-]?\d+/.exec(source.slice(i + len));
      if (exp) len += exp[0].length;
      tokens.push({ type: "num", value: Number(source.slice(i, i + len)) });
      i += len;
      continue;
    }

    if (/[a-zA-Z_π]/.test(ch)) {
      const m = /^[a-zA-Z_π][a-zA-Z0-9_]*/.exec(source.slice(i))!;
      tokens.push(...splitIdent(m[0], allowed));
      i += m[0].length;
      continue;
    }

    throw new BadFormula(`unexpected "${ch}"`);
  }
  return tokens;
};

const MAX_LENGTH = 300;
const MAX_DEPTH = 60;

const parseTokens = (tokens: Tok[]): { ast: Node; uses: string[] } => {
  let pos = 0;
  let depth = 0;
  let absDepth = 0;
  const uses: string[] = [];
  const seen = new Set<string>();

  const enter = () => {
    depth++;
    if (depth > MAX_DEPTH) throw new BadFormula("formula is too deeply nested");
  };
  const leave = () => { depth--; };
  const peek = (): Tok | undefined => tokens[pos];
  const closesBar = (start: number, barDepth: number): boolean => {
    let d = barDepth - 1;
    let p = 0;
    let canClose = true;
    for (let k = start + 1; k < tokens.length; k++) {
      const tk = tokens[k];
      if (tk.type === "lparen") { p++; canClose = false; continue; }
      if (tk.type === "rparen") { if (p === 0) break; p--; canClose = true; continue; }
      if (p > 0) continue;
      if (tk.type === "comma") break;
      if (tk.type === "bar") {
        const nx = tokens[k + 1];
        const cantStart = !nx || nx.type === "bar" || nx.type === "rparen" || nx.type === "comma" || (nx.type === "op" && nx.value !== "+" && nx.value !== "-");
        if (canClose && d > 0 && cantStart) { d--; canClose = true; continue; }
        if (cantStart) return false;
        d++; canClose = false; continue;
      }
      canClose = tk.type === "num" || tk.type === "var" || tk.type === "const" || (tk.type === "op" && tk.value === "!");
    }
    return d === 0;
  };
  const canStartImplicit = (t: Tok | undefined): boolean =>
    t !== undefined && (
      t.type === "num" ||
      t.type === "var" ||
      t.type === "const" ||
      t.type === "fn" ||
      t.type === "lparen" ||
      (t.type === "bar" && (absDepth === 0 || !closesBar(pos, absDepth)))
    );

  const parseAdd = (): Node => {
    let left = parseMul();
    while (true) {
      const t = peek();
      if (t?.type === "op" && (t.value === "+" || t.value === "-")) {
        pos++;
        left = { kind: "bin", op: t.value, left, right: parseMul() };
      } else {
        break;
      }
    }
    return left;
  };

  const parseMul = (): Node => {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (t?.type === "op" && (t.value === "*" || t.value === "/")) {
        pos++;
        left = { kind: "bin", op: t.value, left, right: parseUnary() };
      } else if (canStartImplicit(t)) {
        left = { kind: "bin", op: "*", left, right: parseUnary() };
      } else {
        break;
      }
    }
    return left;
  };

  const parseImplicitProduct = (): Node => {
    let left = parseUnary();
    while (canStartImplicit(peek()) && peek()!.type !== "fn") {   // sin 2x cos x is sin(2x) cos(x)
      left = { kind: "bin", op: "*", left, right: parseUnary() };
    }
    return left;
  };

  const parseUnary = (): Node => {
    const t = peek();
    if (t?.type === "op" && (t.value === "+" || t.value === "-")) {
      enter();
      pos++;
      const arg = parseUnary();
      leave();
      return t.value === "+" ? arg : { kind: "neg", arg };
    }
    return parsePow();
  };

  const parsePow = (): Node => {
    const base = parsePostfix();
    const t = peek();
    if (t?.type === "op" && t.value === "^") {
      enter();
      pos++;
      const exp = parseUnary();
      leave();
      return { kind: "pow", base, exp };
    }
    return base;
  };

  const parsePostfix = (): Node => {
    let node = parsePrimary();
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value === "!") {
      pos++;
      node = { kind: "fact", arg: node };
    }
    return node;
  };

  const parsePrimary = (): Node => {
    const t = peek();
    if (!t) throw new BadFormula("something is missing");
    if (t.type === "num") { pos++; return { kind: "num", value: t.value }; }
    if (t.type === "const") { pos++; return { kind: "const", name: t.name, value: t.value, tex: t.tex }; }
    if (t.type === "var") {
      pos++;
      if (!seen.has(t.name)) { seen.add(t.name); uses.push(t.name); }
      return { kind: "var", name: t.name };
    }
    if (t.type === "lparen") {
      enter();
      pos++;
      const prevAbs = absDepth;
      absDepth = 0;
      const expr = parseAdd();
      absDepth = prevAbs;
      if (peek()?.type !== "rparen") throw new BadFormula("a bracket is missing");
      pos++;
      leave();
      return expr;
    }
    if (t.type === "bar") {
      enter();
      pos++;
      absDepth++;
      const expr = parseAdd();
      absDepth--;
      if (peek()?.type !== "bar") throw new BadFormula("a vertical bar | is missing");
      pos++;
      leave();
      return { kind: "call", name: "abs", args: [expr], isBar: true };
    }
    if (t.type === "fn") {
      enter();
      pos++;
      const def = FUNCTIONS.get(t.name)!;
      let power: Node | null = null;
      const next = peek();
      if (next?.type === "op" && next.value === "^") {
        pos++;
        power = parseUnary();
      }
      const args: Node[] = [];
      if (peek()?.type === "lparen") {
        pos++;
        if (peek()?.type === "rparen") throw new BadFormula(`"${t.name}" needs an argument`);
        const prevAbs = absDepth;
        absDepth = 0;
        args.push(parseAdd());
        while (peek()?.type === "comma") {
          pos++;
          args.push(parseAdd());
        }
        absDepth = prevAbs;
        if (peek()?.type !== "rparen") throw new BadFormula("a bracket is missing");
        pos++;
      } else {
        if (!def.noParenOk) throw new BadFormula(`"${t.name}" needs brackets`);
        args.push(parseImplicitProduct());
      }
      if (args.length < def.minArgs || args.length > def.maxArgs) {
        throw new BadFormula(`wrong number of arguments for "${t.name}"`);
      }
      let node: Node = { kind: "call", name: t.name, args };
      if (power) node = { kind: "pow", base: node, exp: power };
      leave();
      return node;
    }
    if (t.type === "rparen") throw new BadFormula("an opening bracket is missing");
    throw new BadFormula("something is missing");
  };

  const ast = parseAdd();
  if (pos < tokens.length) {
    const rest = peek()!;
    if (rest.type === "rparen") throw new BadFormula("an opening bracket is missing");
    if (rest.type === "bar") throw new BadFormula("a vertical bar | is missing");
    throw new BadFormula("unexpected text after formula");
  }
  return { ast, uses };
};

const evalNode = (node: Node, values: Record<string, number>): number => {
  switch (node.kind) {
    case "num":
    case "const":
      return node.value;
    case "var": {
      if (!Object.hasOwn(values, node.name)) return NaN;
      const v = values[node.name];
      return typeof v === "number" && Number.isFinite(v) ? v : NaN;
    }
    case "neg":
      return -evalNode(node.arg, values);
    case "bin": {
      const l = evalNode(node.left, values);
      const r = evalNode(node.right, values);
      if (node.op === "+") return l + r;
      if (node.op === "-") return l - r;
      if (node.op === "*") return l * r;
      return l / r;
    }
    case "pow":
      return Math.pow(evalNode(node.base, values), evalNode(node.exp, values));
    case "fact":
      return factorial(evalNode(node.arg, values));
    case "call":
      return FUNCTIONS.get(node.name)!.evalFn(node.args.map((a) => evalNode(a, values)));
  }
};

interface TexRes {
  s: string;
  prec: number;
  isNum: boolean;
  isNeg: boolean;
  fromValue: boolean;
  numValue?: number;
  endsWithCmd?: boolean;
  startsWithLetter?: boolean;
  isMultiLetterVar?: boolean;
}

const CMD_MAP = new Map<string, string>([
  ["sin", "\\sin"], ["cos", "\\cos"], ["tan", "\\tan"], ["sec", "\\sec"], ["csc", "\\csc"], ["cot", "\\cot"],
  ["asin", "\\arcsin"], ["acos", "\\arccos"], ["atan", "\\arctan"],
  ["arcsin", "\\arcsin"], ["arccos", "\\arccos"], ["arctan", "\\arctan"],
  ["sinh", "\\sinh"], ["cosh", "\\cosh"], ["tanh", "\\tanh"],
  ["ln", "\\ln"], ["log", "\\log"], ["min", "\\min"], ["max", "\\max"],
  ["round", "\\operatorname{round}"], ["sign", "\\operatorname{sign}"], ["mod", "\\operatorname{mod}"],
]);

const bracket = (s: string) => (s.includes("\\frac") ? `\\left(${s}\\right)` : `(${s})`);
const wrap = (t: TexRes, needed: boolean): string => (needed ? bracket(t.s) : t.s);

const toTex = (node: Node, values?: Record<string, number>): TexRes => {
  switch (node.kind) {
    case "num":
      return { s: String(node.value), prec: 5, isNum: true, isNeg: node.value < 0, fromValue: false, numValue: node.value };
    case "const":
      return {
        s: node.tex,
        prec: 5,
        isNum: false,
        isNeg: false,
        fromValue: false,
        endsWithCmd: node.tex.startsWith("\\"),
        startsWithLetter: !node.tex.startsWith("\\"),
      };
    case "var": {
      if (values && Object.hasOwn(values, node.name) && typeof values[node.name] === "number" && Number.isFinite(values[node.name])) {
        const rounded = Math.round(values[node.name] * 1000) / 1000;
        const clean = Object.is(rounded, -0) ? 0 : rounded;
        return { s: String(clean), prec: 5, isNum: true, isNeg: clean < 0, fromValue: true, numValue: clean };
      }
      return {
        s: node.name,
        prec: 5,
        isNum: false,
        isNeg: false,
        fromValue: false,
        startsWithLetter: true,
        isMultiLetterVar: node.name.length > 1,
      };
    }
    case "neg": {
      const a = toTex(node.arg, values);
      const inner = wrap(a, a.prec < 2 || a.isNeg);
      return { s: `-${inner}`, prec: 2, isNum: false, isNeg: true, fromValue: false };
    }
    case "bin": {
      if (node.op === "+" || node.op === "-") {
        const l = toTex(node.left, values);
        const r = toTex(node.right, values);
        if (r.isNeg && r.prec > 0 && r.s.startsWith("-")) return { s: `${l.s} ${node.op === "+" ? "-" : "+"} ${r.s.slice(1)}`, prec: 0, isNum: false, isNeg: false, fromValue: false };
        const rStr = node.op === "+" && r.isNeg && r.fromValue ? `(${r.s})` : wrap(r, node.op === "-" && (r.prec === 0 || (r.isNeg && r.fromValue)));
        return { s: `${l.s} ${node.op} ${rStr}`, prec: 0, isNum: false, isNeg: false, fromValue: false };
      }
      if (node.op === "/") {
        const l = toTex(node.left, values);
        const r = toTex(node.right, values);
        return { s: `\\frac{${l.s}}{${r.s}}`, prec: 5, isNum: false, isNeg: false, fromValue: false };
      }
      const l = toTex(node.left, values);
      const r = toTex(node.right, values);
      if (l.fromValue && l.numValue === 1) {
        return r;
      }
      if (l.fromValue && l.numValue === -1) {
        const inner = wrap(r, r.prec < 2 || r.isNeg);
        return { s: `-${inner}`, prec: 2, isNum: false, isNeg: true, fromValue: false };
      }
      if (r.fromValue && r.numValue === 1) {
        return l;
      }
      const lNeedsParen = l.prec < 1;
      const rNeedsParen = r.prec < 1 || r.isNeg;
      const ls = wrap(l, lNeedsParen);
      const rs = wrap(r, rNeedsParen);
      const needCdot =
        /^[\d.]/.test(rs) ||
        (l.isMultiLetterVar && !rNeedsParen && !!r.startsWithLetter);
      const sep = needCdot ? " \\cdot " : l.endsWithCmd && !rNeedsParen && r.startsWithLetter ? " " : "";
      return { s: `${ls}${sep}${rs}`, prec: 1, isNum: false, isNeg: l.isNeg, fromValue: false };
    }
    case "pow": {
      const b = toTex(node.base, values);
      const e = toTex(node.exp, values);
      const baseStr = wrap(b, b.prec <= 3 || b.isNeg || b.s.startsWith("\\frac"));
      return { s: `${baseStr}^{${e.s}}`, prec: 3, isNum: false, isNeg: false, fromValue: false };
    }
    case "fact": {
      const a = toTex(node.arg, values);
      return { s: `${wrap(a, a.prec < 4 || a.isNeg)}!`, prec: 4, isNum: false, isNeg: false, fromValue: false };
    }
    case "call": {
      const args = node.args.map((a) => toTex(a, values));
      if (node.name === "abs") return { s: `\\left|${args[0].s}\\right|`, prec: 5, isNum: false, isNeg: false, fromValue: false };
      if (node.name === "sqrt") return { s: `\\sqrt{${args[0].s}}`, prec: 5, isNum: false, isNeg: false, fromValue: false };
      if (node.name === "cbrt") return { s: `\\sqrt[3]{${args[0].s}}`, prec: 5, isNum: false, isNeg: false, fromValue: false };
      if (node.name === "exp") return { s: `e^{${args[0].s}}`, prec: 3, isNum: false, isNeg: false, fromValue: false };
      if (node.name === "floor") return { s: `\\lfloor ${args[0].s} \\rfloor`, prec: 5, isNum: false, isNeg: false, fromValue: false };
      if (node.name === "ceil") return { s: `\\lceil ${args[0].s} \\rceil`, prec: 5, isNum: false, isNeg: false, fromValue: false };
      if (node.name === "log2") return { s: `\\log_{2}(${args[0].s})`, prec: 5, isNum: false, isNeg: false, fromValue: false };
      if (node.name === "log" && args.length === 2) return { s: `\\log_{${args[1].s}}(${args[0].s})`, prec: 5, isNum: false, isNeg: false, fromValue: false };
      const cmd = CMD_MAP.get(node.name) ?? `\\operatorname{${node.name}}`;
      return { s: `${cmd}${bracket(args.map((a) => a.s).join(", "))}`, prec: 5, isNum: false, isNeg: false, fromValue: false };
    }
  }
};

export function readFormula(source: string, names: string[]): Formula {
  if (typeof source !== "string") throw new BadFormula("formula must be text");
  if (source.length > MAX_LENGTH) throw new BadFormula("formula is too long");
  const stripped = source.replace(/^\s*(?:x|y|r|(?:f|x|y|r)\s*\(\s*(?:x|t)\s*\))\s*=/, "").trim();
  if (!stripped) throw new BadFormula("formula is empty");

  const allowed = new Set(names.filter((n) => n.length > 0));
  const tokens = tokenize(stripped, allowed);
  const { ast, uses } = parseTokens(tokens);

  return {
    uses,
    at: (values: Record<string, number>): number => {
      for (const name of uses) {
        if (!Object.hasOwn(values, name)) return NaN;
      }
      const res = evalNode(ast, values);
      return Number.isFinite(res) ? res : NaN;
    },
    tex: (values?: Record<string, number>): string => toTex(ast, values).s,
  };
}
