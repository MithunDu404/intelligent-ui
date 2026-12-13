import { test } from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { BadFormula, readFormula } from "../src/formula.ts";

const approx = (a: number, b: number, eps = 1e-9) => {
  assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b}`);
};

const checkTex = (tex: string, expected?: string) => {
  if (expected !== undefined) assert.equal(tex, expected);
  assert.doesNotThrow(() => katex.renderToString(tex, { throwOnError: true }));
};

test("numbers and scientific notation", () => {
  assert.equal(readFormula("2", []).at({}), 2);
  assert.equal(readFormula("2.5", []).at({}), 2.5);
  assert.equal(readFormula(".5", []).at({}), 0.5);
  assert.equal(readFormula("1e3", []).at({}), 1000);
  assert.equal(readFormula("1.2e-4", []).at({}), 1.2e-4);
  approx(readFormula("2e", []).at({}), 2 * Math.E);
  approx(readFormula("2ex", ["x"]).at({ x: 3 }), 2 * Math.E * 3);
  approx(readFormula("2e-x", ["x"]).at({ x: 1 }), 2 * Math.E - 1);
  assert.throws(() => readFormula(".", []), BadFormula);
});

test("constants and operators", () => {
  approx(readFormula("pi + π + e + tau", []).at({}), 2 * Math.PI + Math.E + 2 * Math.PI);
  assert.equal(readFormula("2 + 3 × 4 − 6 ÷ 2 · 1", []).at({}), 11);
  assert.equal(readFormula("2 ** 3 ** 2", []).at({}), 512);
  assert.equal(readFormula("2^3^2", []).at({}), 512);
  assert.equal(readFormula("-x^2", ["x"]).at({ x: 3 }), -9);
  assert.equal(readFormula("2^-x", ["x"]).at({ x: 2 }), 0.25);
});

test("factorial and gamma function", () => {
  assert.equal(readFormula("0!", []).at({}), 1);
  assert.equal(readFormula("5!", []).at({}), 120);
  approx(readFormula("0.5!", []).at({}), Math.sqrt(Math.PI) / 2, 1e-12);
  approx(readFormula("(-0.5)!", []).at({}), Math.sqrt(Math.PI), 1e-12);
  assert.ok(Number.isNaN(readFormula("(-1)!", []).at({})));
  assert.ok(Number.isNaN(readFormula("(-3)!", []).at({})));
});

test("implicit multiplication and precedence", () => {
  assert.equal(readFormula("2x", ["x"]).at({ x: 5 }), 10);
  assert.equal(readFormula("2(x+1)", ["x"]).at({ x: 3 }), 8);
  assert.equal(readFormula("(x+1)(x-1)", ["x"]).at({ x: 4 }), 15);
  approx(readFormula("x sin(x)", ["x"]).at({ x: 1 }), Math.sin(1));
  approx(readFormula("2pi x", ["x"]).at({ x: 2 }), 4 * Math.PI);
  assert.equal(readFormula("1/2x", ["x"]).at({ x: 6 }), 3);
  assert.equal(readFormula("2|x|", ["x"]).at({ x: -3 }), 6);
  assert.equal(readFormula("|x||y|", ["x", "y"]).at({ x: -2, y: -5 }), 10);
});

test("functions, case-insensitivity, abs bars, and bracketless calls", () => {
  approx(readFormula("SIN(0) + Cos(0) + TAN(0)", []).at({}), 1);
  approx(readFormula("sec(0) + csc(pi/2) + cot(pi/4)", []).at({}), 3);
  approx(readFormula("asin(1) + acos(1) + atan(0)", []).at({}), Math.PI / 2);
  approx(readFormula("arcsin(0) + arccos(0) + arctan(1)", []).at({}), Math.PI / 2 + Math.PI / 4);
  approx(readFormula("sinh(0) + cosh(0) + tanh(0)", []).at({}), 1);
  approx(readFormula("exp(1) + ln(e) + log(100) + log2(8)", []).at({}), Math.E + 1 + 2 + 3);
  approx(readFormula("log(8, 2)", []).at({}), 3);
  assert.equal(readFormula("sqrt(9) + cbrt(-8) + abs(-4)", []).at({}), 5);
  assert.equal(readFormula("floor(2.9) + ceil(2.1) + round(2.6) + sign(-5)", []).at({}), 2 + 3 + 3 - 1);
  assert.equal(readFormula("min(3, 1, 4) + max(2, 9, 5)", []).at({}), 1 + 9);
  assert.equal(readFormula("mod(-1, 3)", []).at({}), 2);
  assert.equal(readFormula("|x + |y||", ["x", "y"]).at({ x: -5, y: -2 }), 3);
  approx(readFormula("sin x", ["x"]).at({ x: 1 }), Math.sin(1));
  approx(readFormula("sin 2x", ["x"]).at({ x: 1 }), Math.sin(2));
  approx(readFormula("sin^2(x)", ["x"]).at({ x: 1 }), Math.sin(1) ** 2);
});

test("name splitting and longest-match priority", () => {
  const f1 = readFormula("abx", ["a", "b", "x"]);
  assert.equal(f1.at({ a: 2, b: 3, x: 4 }), 24);
  assert.deepEqual(f1.uses, ["a", "b", "x"]);

  const f2 = readFormula("abx", ["ab", "x"]);
  assert.equal(f2.at({ ab: 5, x: 2 }), 10);
  assert.deepEqual(f2.uses, ["ab", "x"]);

  const f3 = readFormula("asin(x)", ["a", "s", "i", "n", "x"]);
  approx(f3.at({ a: 9, s: 9, i: 9, n: 9, x: 0.5 }), Math.asin(0.5));
  assert.deepEqual(f3.uses, ["x"]);
});

test("leading prefixes, uses order, and NaN rules", () => {
  for (const src of ["y = x + 1", "f(x) = x + 1", "r = x + 1", "r(t) = x + 1"]) {
    const f = readFormula(src, ["x"]);
    assert.equal(f.at({ x: 2 }), 3);
    assert.deepEqual(f.uses, ["x"]);
  }
  assert.deepEqual(readFormula("b + a + b + pi", ["a", "b", "c"]).uses, ["b", "a"]);
  assert.ok(Number.isNaN(readFormula("x + 1", ["x"]).at({})));
  assert.ok(Number.isNaN(readFormula("1 / x", ["x"]).at({ x: 0 })));
  assert.ok(Number.isNaN(readFormula("(-8)^(1/3)", []).at({})));
  assert.equal(readFormula("cbrt(-8)", []).at({}), -2);
});

test("limits on length and nesting depth", () => {
  assert.throws(() => readFormula("x+".repeat(151) + "1", ["x"]), BadFormula);
  assert.throws(() => readFormula("(".repeat(61) + "x" + ")".repeat(61), ["x"]), BadFormula);
  assert.equal(readFormula("(".repeat(10) + "x" + ")".repeat(10), ["x"]).at({ x: 7 }), 7);
});

test("tex formatting and KaTeX rendering", () => {
  checkTex(readFormula("(a+b)/(c+d)", ["a", "b", "c", "d"]).tex(), "\\frac{a + b}{c + d}");
  checkTex(readFormula("2*x", ["x"]).tex(), "2x");
  checkTex(readFormula("2*3", []).tex(), "2 \\cdot 3");
  checkTex(readFormula("x*2", ["x"]).tex(), "x \\cdot 2");
  checkTex(readFormula("sin(x)", ["x"]).tex(), "\\sin(x)");
  checkTex(readFormula("sqrt(x) + cbrt(x)", ["x"]).tex(), "\\sqrt{x} + \\sqrt[3]{x}");
  checkTex(readFormula("|x|", ["x"]).tex(), "\\left|x\\right|");
  checkTex(readFormula("pi*x", ["x"]).tex(), "\\pi x");
  checkTex(readFormula("x^2 + exp(x)", ["x"]).tex(), "x^{2} + e^{x}");
  checkTex(readFormula("a*x + b", ["a", "b", "x"]).tex({ a: 1.23456, b: -2 }), "1.235x - 2");
  checkTex(readFormula("a*x", ["a", "x"]).tex({ a: -2 }), "-2x");
  checkTex(readFormula("a^2", ["a"]).tex({ a: -2 }), "(-2)^{2}");
  checkTex(readFormula("a*x", ["a", "x"]).tex({ a: 1 }), "x");
  checkTex(readFormula("a*x", ["a", "x"]).tex({ a: -1 }), "-x");
  checkTex(readFormula("1*x", ["x"]).tex(), "1x");
  checkTex(readFormula("log(x, 2) + log2(x) + floor(x) + ceil(x) + mod(x, 3)", ["x"]).tex());
});

test("hostile strings are rejected with BadFormula", () => {
  const hostile = [
    "constructor.constructor('alert(1)')()",
    "x.__proto__",
    "import('x')",
    "x=>x",
    "a[0]",
    "`${x}`",
    "globalThis",
    "toString",
  ];
  for (const s of hostile) {
    assert.throws(() => readFormula(s, ["x", "a"]), BadFormula, `accepted hostile: ${s}`);
  }
});

test("fuzz test with 5000 seeded random strings", () => {
  let seed = 123456789;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const alpha = "0123456789xyzabcpie+-*/^!()|, .";
  for (let i = 0; i < 5000; i++) {
    const len = 1 + Math.floor(rand() * 40);
    let s = "";
    for (let j = 0; j < len; j++) s += alpha[Math.floor(rand() * alpha.length)];
    try {
      const f = readFormula(s, ["x", "y", "a", "b"]);
      const v = f.at({ x: 1.5, y: -2, a: 3, b: 0.5 });
      assert.equal(typeof v, "number");
    } catch (e) {
      assert.ok(e instanceof BadFormula, `unexpected error for ${JSON.stringify(s)}: ${String(e)}`);
    }
  }
});
