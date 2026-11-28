import { fail, ok, type Result } from "./errors.js";
import type { FilterOp, FilterSpec, MapBody, SelectStep } from "./types.js";

/* ------------------------------- paths ------------------------------- */

export type PathSeg = { readonly key: string } | { readonly idx: number };

const NAME_CHAR = /[A-Za-z0-9_$-]/;

/**
 * Parses a dot/bracket path string into a sequence of {@link PathSeg} steps.
 *
 * Grammar (informal EBNF):
 * ```
 * path    ::= "" | "." | seg ("." seg | bracket)*
 * seg     ::= NAME_CHAR+            // bare key: letters, digits, _ $ -
 * bracket ::= "[" index "]" | "[" quote key quote "]"
 * index   ::= "-"? [0-9]+           // integer; negative counts from the end
 * quote   ::= "'" | '"'
 * key     ::= any char except the opening quote
 * ```
 *
 * Examples:
 * - `a.b.c` → three key steps
 * - `rows[0].val` → key "rows", index 0, key "val"
 * - `facts['us-gaap'].units[0].val` → quoted key required, because `-` is not a
 *   valid bare-key boundary
 * - `[-1]` → index -1, the last element of an array
 * - `""` or `"."` → identity, returns the input value unchanged
 *
 * Returns `E_PATH` on any syntax error; never throws.
 */
export function parsePath(input: string): Result<PathSeg[]> {
  const src = input.trim();
  if (src === "" || src === ".") return ok([]);

  const segs: PathSeg[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i] as string;
    if (ch === ".") {
      if (i === 0 || src[i - 1] === "." || i === src.length - 1) {
        return fail("E_PATH", `stray '.' at ${i} in '${input}'`, { hint: "use dotted names like 'a.b' or 'a[0].b'" });
      }
      i += 1;
      continue;
    }
    if (ch === "[") {
      i += 1;
      const quote = src[i];
      if (quote === "'" || quote === "\"") {
        i += 1;
        const start = i;
        while (i < src.length && src[i] !== quote) i += 1;
        if (i >= src.length) return fail("E_PATH", `unterminated key in '${input}'`, { hint: "close the key with the same quote" });
        segs.push({ key: src.slice(start, i) });
        i += 1; // closing quote
        if (src[i] !== "]") return fail("E_PATH", `expected ']' in '${input}'`);
        i += 1;
        continue;
      }
      const start = i;
      while (i < src.length && src[i] !== "]") i += 1;
      const raw = src.slice(start, i).trim();
      const n = Number(raw);
      if (!Number.isInteger(n)) return fail("E_PATH", `bad index '${raw}' in '${input}'`, { hint: "index must be an integer, e.g. [0] or [-1]" });
      segs.push({ idx: n });
      i += 1;
      continue;
    }
    const start = i;
    while (i < src.length && NAME_CHAR.test(src[i] as string)) i += 1;
    if (start === i) return fail("E_PATH", `unexpected '${ch}' at ${i} in '${input}'`);
    segs.push({ key: src.slice(start, i) });
  }
  return ok(segs);
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

export function getPath(value: unknown, segs: readonly PathSeg[], label = "value"): Result<unknown> {
  let cur: unknown = value;
  for (const seg of segs) {
    if ("key" in seg) {
      if (cur === null || typeof cur !== "object" || Array.isArray(cur)) {
        return fail("E_PATH", `${label}: cannot read '${seg.key}' from ${describe(cur)}`, {
          hint: `'${seg.key}' lives on an object; check the previous step`,
        });
      }
      const rec = cur as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, seg.key)) {
        return fail("E_PATH", `${label}: field '${seg.key}' not found`, { hint: `available: ${Object.keys(rec).slice(0, 8).join(", ") || "(none)"}` });
      }
      cur = rec[seg.key];
      continue;
    }
    if (!Array.isArray(cur)) return fail("E_PATH", `${label}: index [${seg.idx}] used on ${describe(cur)}`);
    const at = seg.idx < 0 ? cur.length + seg.idx : seg.idx;
    if (at < 0 || at >= cur.length) {
      return fail("E_PATH", `${label}: index [${seg.idx}] out of range (length ${cur.length})`, {
        hint: "use [-1] for the last element, or widen the filter",
      });
    }
    cur = cur[at];
  }
  return ok(cur);
}

/* ------------------------------- select ------------------------------- */

const FILTER_OPS: readonly FilterOp[] = ["eq", "ne", "lt", "lte", "gt", "gte"];

function isPrimitive(v: unknown): v is string | number | boolean {
  return typeof v === "string" || typeof v === "number" || typeof v === "boolean";
}

function resolveFilterValue(spec: FilterSpec, vars: Readonly<Record<string, unknown>>): Result<string | number | boolean> {
  if (spec.valueVar !== undefined) {
    if (!Object.prototype.hasOwnProperty.call(vars, spec.valueVar)) {
      return fail("E_UNDECLARED_REF", `filter valueVar '${spec.valueVar}' is not declared`, {
        hint: `add '${spec.valueVar}' to the stack vars, or use a literal value`,
      });
    }
    const v = vars[spec.valueVar];
    if (!isPrimitive(v)) return fail("E_TYPE", `filter valueVar '${spec.valueVar}' must be a string, number or boolean`);
    return ok(v);
  }
  if (spec.value !== undefined) return ok(spec.value);
  return fail("E_SCHEMA", "filter needs either 'value' or 'valueVar'", { hint: "add \"value\": <literal> or \"valueVar\": \"<var name>\"" });
}

function compare(a: unknown, b: string | number | boolean, op: FilterOp): boolean {
  if (op === "eq") return a === b;
  if (op === "ne") return a !== b;
  if (typeof a === "number" && typeof b === "number") {
    if (op === "lt") return a < b;
    if (op === "lte") return a <= b;
    if (op === "gt") return a > b;
    return a >= b;
  }
  if (typeof a === "string" && typeof b === "string") {
    if (op === "lt") return a < b;
    if (op === "lte") return a <= b;
    if (op === "gt") return a > b;
    return a >= b;
  }
  return false; // incomparable: element simply does not match
}

function compareAny(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  return 0; // stable: non-comparable keeps original order
}

/** Runs one `select` pipeline. Deterministic, no IO, never throws. */
export function runSelect(steps: readonly SelectStep[], start: unknown, vars: Readonly<Record<string, unknown>>, label = "select"): Result<unknown> {
  let cur: unknown = start;
  for (const step of steps) {
    if ("pick" in step) {
      const path = parsePath(step.pick);
      if (!path.ok) return path;
      const got = getPath(cur, path.value, label);
      if (!got.ok) return got;
      cur = got.value;
      continue;
    }
    if ("filter" in step) {
      if (!Array.isArray(cur)) return fail("E_TYPE", `${label}: filter needs an array, got ${describe(cur)}`, { hint: "run a 'pick' that returns a list first" });
      const spec = step.filter;
      if (spec.op !== undefined && !FILTER_OPS.includes(spec.op)) {
        return fail("E_SCHEMA", `${label}: unsupported filter op '${spec.op}'`, { hint: `use one of ${FILTER_OPS.join(", ")}` });
      }
      const expected = resolveFilterValue(spec, vars);
      if (!expected.ok) return expected;
      const op = spec.op ?? "eq";
      const segs = parsePath(spec.field);
      if (!segs.ok) return segs;
      const rows: unknown[] = [];
      for (const item of cur) {
        if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
        const got = getPath(item, segs.value, label);
        if (got.ok && compare(got.value, expected.value, op)) rows.push(item);
      }
      cur = rows;
      continue;
    }
    if ("sort" in step) {
      if (!Array.isArray(cur)) return fail("E_TYPE", `${label}: sort needs an array, got ${describe(cur)}`);
      const { by, dir } = step.sort;
      const segs = parsePath(by);
      if (!segs.ok) return segs;
      const sign = dir === "desc" ? -1 : 1;
      const copy = [...cur];
      copy.sort((x, y) => {
        const a = getPath(x, segs.value, label);
        const b = getPath(y, segs.value, label);
        if (!a.ok || !b.ok) return 0;
        return sign * compareAny(a.value, b.value);
      });
      cur = copy;
      continue;
    }
    if ("take" in step) {
      if (!Array.isArray(cur)) return fail("E_TYPE", `${label}: take needs an array, got ${describe(cur)}`);
      const n = step.take.n;
      if (!Number.isInteger(n)) return fail("E_SCHEMA", `${label}: take.n must be an integer`);
      cur = n >= 0 ? cur.slice(0, n) : cur.slice(n);
      continue;
    }
    if ("pluck" in step) {
      if (!Array.isArray(cur)) return fail("E_TYPE", `${label}: pluck needs an array, got ${describe(cur)}`);
      const segs = parsePath(step.pluck);
      if (!segs.ok) return segs;
      const out: unknown[] = [];
      for (const item of cur) {
        if (item === null || typeof item !== "object" || Array.isArray(item)) {
          return fail("E_TYPE", `${label}: pluck '${step.pluck}' needs a list of objects`, { hint: "filter to objects first" });
        }
        const got = getPath(item, segs.value, label);
        if (!got.ok) return got;
        out.push(got.value);
      }
      cur = out;
      continue;
    }
    if ("flat" in step) {
      if (!Array.isArray(cur)) return fail("E_TYPE", `${label}: flat needs an array, got ${describe(cur)}`);
      const flat: unknown[] = [];
      for (const item of cur) {
        if (Array.isArray(item)) flat.push(...item);
        else flat.push(item);
      }
      cur = flat;
      continue;
    }
    if ("count" in step) {
      if (Array.isArray(cur) || typeof cur === "string") cur = cur.length;
      else return fail("E_TYPE", `${label}: count needs an array or string, got ${describe(cur)}`);
      continue;
    }
    return fail("E_SCHEMA", `${label}: unknown select step ${JSON.stringify(step)}`, { hint: "allowed: pick, filter, sort, take, pluck, flat, count" });
  }
  return ok(cur);
}

/* ------------------------------- expressions ------------------------------- */

type Token = { readonly t: "num"; readonly v: number } | { readonly t: "str"; readonly v: string } | { readonly t: "name"; readonly v: string } | { readonly t: "op"; readonly v: string };

export type Expr =
  | { readonly k: "num"; readonly v: number }
  | { readonly k: "str"; readonly v: string }
  | { readonly k: "ref"; readonly name: string; readonly idx?: number }
  | { readonly k: "call"; readonly fn: string; readonly args: readonly Expr[] }
  | { readonly k: "bin"; readonly op: "+" | "-" | "*" | "/"; readonly l: Expr; readonly r: Expr }
  | { readonly k: "neg"; readonly e: Expr };

const NUM_RE = /^[0-9]+(\.[0-9]+)?/;
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*/;

export function tokenize(src: string): Result<Token[]> {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i] as string;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const m = NUM_RE.exec(src.slice(i));
      if (!m) return fail("E_PARSE", `bad number at ${i} in '${src}'`);
      tokens.push({ t: "num", v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (ch === "'" || ch === "\"") {
      const quote = ch;
      const start = i + 1;
      let j = start;
      while (j < src.length && src[j] !== quote) j += 1;
      if (j >= src.length) return fail("E_PARSE", `unterminated string in '${src}'`);
      tokens.push({ t: "str", v: src.slice(start, j) });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = NAME_RE.exec(src.slice(i));
      if (!m) return fail("E_PARSE", `bad name at ${i} in '${src}'`);
      tokens.push({ t: "name", v: m[0] });
      i += m[0].length;
      continue;
    }
    if ("+-*/(),[]".includes(ch)) {
      tokens.push({ t: "op", v: ch });
      i += 1;
      continue;
    }
    return fail("E_PARSE", `unexpected '${ch}' at ${i} in '${src}'`, { hint: "expressions allow numbers, names, + - * /, parentheses and whitelisted calls" });
  }
  return ok(tokens);
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: readonly Token[], private readonly src: string) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private eat(v: string): boolean {
    const t = this.peek();
    if (t && t.t === "op" && t.v === v) {
      this.pos += 1;
      return true;
    }
    return false;
  }

  parse(): Result<Expr> {
    const expr = this.expr();
    if (!expr.ok) return expr;
    if (this.pos !== this.tokens.length) {
      return fail("E_PARSE", `trailing input in '${this.src}'`, { hint: "check parentheses and operators" });
    }
    return expr;
  }

  private expr(): Result<Expr> {
    const left = this.term();
    if (!left.ok) return left;
    let node = left.value;
    while (this.peek()?.t === "op" && (this.peek()?.v === "+" || this.peek()?.v === "-")) {
      const op = (this.peek() as Token).v as "+" | "-";
      this.pos += 1;
      const right = this.term();
      if (!right.ok) return right;
      node = { k: "bin", op, l: node, r: right.value };
    }
    return ok(node);
  }

  private term(): Result<Expr> {
    const left = this.factor();
    if (!left.ok) return left;
    let node = left.value;
    while (this.peek()?.t === "op" && (this.peek()?.v === "*" || this.peek()?.v === "/")) {
      const op = (this.peek() as Token).v as "*" | "/";
      this.pos += 1;
      const right = this.factor();
      if (!right.ok) return right;
      node = { k: "bin", op, l: node, r: right.value };
    }
    return ok(node);
  }

  private factor(): Result<Expr> {
    const t = this.peek();
    if (!t) return fail("E_PARSE", `unexpected end of '${this.src}'`);
    if (t.t === "op" && t.v === "-") {
      this.pos += 1;
      const inner = this.factor();
      if (!inner.ok) return inner;
      return ok({ k: "neg", e: inner.value });
    }
    if (t.t === "num") {
      this.pos += 1;
      return ok({ k: "num", v: t.v });
    }
    if (t.t === "str") {
      this.pos += 1;
      return ok({ k: "str", v: t.v });
    }
    if (t.t === "op" && t.v === "(") {
      this.pos += 1;
      const inner = this.expr();
      if (!inner.ok) return inner;
      if (!this.eat(")")) return fail("E_PARSE", `missing ')' in '${this.src}'`);
      return inner;
    }
    if (t.t === "name") {
      this.pos += 1;
      if (this.eat("(")) {
        const args: Expr[] = [];
        if (!this.eat(")")) {
          for (;;) {
            const arg = this.expr();
            if (!arg.ok) return arg;
            args.push(arg.value);
            if (this.eat(",")) continue;
            if (this.eat(")")) break;
            return fail("E_PARSE", `missing ')' in call '${t.v}'`);
          }
        }
        return ok({ k: "call", fn: t.v, args });
      }
      if (this.eat("[")) {
        const sign = this.eat("-") ? -1 : 1;
        const num = this.peek();
        if (!num || num.t !== "num") return fail("E_PARSE", `index must be a literal integer after '${t.v}['`);
        this.pos += 1;
        if (!this.eat("]")) return fail("E_PARSE", `missing ']' after '${t.v}['`);
        return ok({ k: "ref", name: t.v, idx: sign * num.v });
      }
      return ok({ k: "ref", name: t.v });
    }
    return fail("E_PARSE", `unexpected '${t.v}' in '${this.src}'`);
  }
}

const parsedCache = new Map<string, Expr>();

export function parseExpr(src: string): Result<Expr> {
  const hit = parsedCache.get(src);
  if (hit) return ok(hit);
  const tokens = tokenize(src);
  if (!tokens.ok) return tokens;
  const ast = new Parser(tokens.value, src).parse();
  if (!ast.ok) return ast;
  parsedCache.set(src, ast.value);
  return ast;
}

/** Names referenced by an expression (indices and call names excluded). */
export function refsOf(expr: Expr): string[] {
  const out: string[] = [];
  const walk = (node: Expr): void => {
    switch (node.k) {
      case "ref":
        out.push(node.name);
        return;
      case "call":
        node.args.forEach(walk);
        return;
      case "bin":
        walk(node.l);
        walk(node.r);
        return;
      case "neg":
        walk(node.e);
        return;
      default:
        return;
    }
  };
  walk(expr);
  return [...new Set(out)];
}

function asNumber(v: unknown, who: string): Result<number> {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    return fail("E_TYPE", `${who} expects a finite number, got ${describe(v)}`, { hint: "only numbers can be used in arithmetic" });
  }
  return ok(v);
}

function asNumberArray(v: unknown, who: string): Result<number[]> {
  if (!Array.isArray(v)) return fail("E_TYPE", `${who} expects a list of numbers, got ${describe(v)}`, { hint: "run a 'pluck' step before aggregating" });
  if (v.length === 0) return fail("E_EMPTY", `${who} got an empty list`, { hint: "widen the filter or provide a fallback value" });
  const nums: number[] = [];
  for (const item of v) {
    if (typeof item !== "number" || !Number.isFinite(item)) return fail("E_TYPE", `${who} found a non-numeric item (${describe(item)})`, { hint: "pluck a numeric field" });
    nums.push(item);
  }
  return ok(nums);
}

type Fn = (args: readonly unknown[]) => Result<number>;

function mapOk<T, U>(r: Result<T>, fn: (value: T) => U): Result<U> {
  return r.ok ? ok(fn(r.value)) : r;
}

function arity(who: string, args: readonly unknown[], min: number, max: number): Result<void> {
  if (args.length < min || args.length > max) return fail("E_PARSE", `${who} takes ${min === max ? min : `${min}-${max}`} arguments, got ${args.length}`);
  return ok(undefined);
}

const FUNCS: Record<string, { readonly min: number; readonly max: number; readonly fn: Fn }> = {
  sum: {
    min: 1,
    max: 1,
    fn: (a) => mapOk(asNumberArray(a[0], "sum"), (xs) => xs.reduce((s, x) => s + x, 0)),
  },
  mean: {
    min: 1,
    max: 1,
    fn: (a) => mapOk(asNumberArray(a[0], "mean"), (xs) => xs.reduce((s, x) => s + x, 0) / xs.length),
  },
  median: {
    min: 1,
    max: 1,
    fn: (a) =>
      mapOk(asNumberArray(a[0], "median"), (xs) => {
        const sorted = [...xs].sort((x, y) => x - y);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 0 ? ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2 : (sorted[mid] as number);
      }),
  },
  min: { min: 1, max: 1, fn: (a) => mapOk(asNumberArray(a[0], "min"), (xs) => Math.min(...xs)) },
  max: { min: 1, max: 1, fn: (a) => mapOk(asNumberArray(a[0], "max"), (xs) => Math.max(...xs)) },
  count: {
    min: 1,
    max: 1,
    fn: (a) => {
      const v = a[0];
      if (Array.isArray(v) || typeof v === "string") return ok(v.length);
      return fail("E_TYPE", `count expects a list or string, got ${describe(v)}`);
    },
  },
  first: {
    min: 1,
    max: 1,
    fn: (a) => {
      if (!Array.isArray(a[0])) return fail("E_TYPE", `first expects a list, got ${describe(a[0])}`);
      const v = a[0][0];
      if (v === undefined) return fail("E_EMPTY", "first got an empty list");
      return asNumber(v, "first");
    },
  },
  last: {
    min: 1,
    max: 1,
    fn: (a) => {
      if (!Array.isArray(a[0])) return fail("E_TYPE", `last expects a list, got ${describe(a[0])}`);
      const v = a[0][a[0].length - 1];
      if (v === undefined) return fail("E_EMPTY", "last got an empty list");
      return asNumber(v, "last");
    },
  },
  abs: { min: 1, max: 1, fn: (a) => mapOk(asNumber(a[0], "abs"), (x) => Math.abs(x)) },
  round: {
    min: 1,
    max: 2,
    fn: (a) => {
      const x = asNumber(a[0], "round");
      if (!x.ok) return x;
      const digits = a.length === 2 ? a[1] : 0;
      const d = asNumber(digits, "round");
      if (!d.ok) return d;
      const n = Math.trunc(d.value);
      if (n < 0 || n > 8) return fail("E_TYPE", "round digits must be 0-8");
      return ok(Number(x.value.toFixed(n)));
    },
  },
  pct: {
    min: 2,
    max: 2,
    fn: (a) => {
      const x = asNumber(a[0], "pct");
      const y = asNumber(a[1], "pct");
      if (!x.ok) return x;
      if (!y.ok) return y;
      if (y.value === 0) return fail("E_DIV_ZERO", "pct denominator is zero", { hint: "guard the denominator or lower the filter" });
      return ok((x.value / y.value) * 100);
    },
  },
  ratio: {
    min: 2,
    max: 2,
    fn: (a) => {
      const x = asNumber(a[0], "ratio");
      const y = asNumber(a[1], "ratio");
      if (!x.ok) return x;
      if (!y.ok) return y;
      if (y.value === 0) return fail("E_DIV_ZERO", "ratio denominator is zero");
      return ok(x.value / y.value);
    },
  },
  growth: {
    min: 2,
    max: 2,
    fn: (a) => {
      const x = asNumber(a[0], "growth");
      const y = asNumber(a[1], "growth");
      if (!x.ok) return x;
      if (!y.ok) return y;
      if (x.value === 0) return fail("E_DIV_ZERO", "growth base is zero", { hint: "use the previous non-zero period" });
      return ok(((y.value - x.value) / Math.abs(x.value)) * 100);
    },
  },
  clamp: {
    min: 3,
    max: 3,
    fn: (a) => {
      const x = asNumber(a[0], "clamp");
      const lo = asNumber(a[1], "clamp");
      const hi = asNumber(a[2], "clamp");
      if (!x.ok) return x;
      if (!lo.ok) return lo;
      if (!hi.ok) return hi;
      return ok(Math.min(Math.max(x.value, lo.value), hi.value));
    },
  },
};

/**
 * Argument evaluation for whitelisted calls: a bare reference keeps its raw value
 * (a list, a string, a number), so aggregators like count/first/last can consume it.
 * Anything that must be arithmetic goes through evalExpr and comes back as a number.
 */
function evalArg(expr: Expr, scope: Readonly<Record<string, unknown>>): Result<unknown> {
  if (expr.k === "ref") {
    if (!Object.prototype.hasOwnProperty.call(scope, expr.name)) {
      return fail("E_UNDECLARED_REF", `'${expr.name}' is not declared`, {
        hint: `add it to the card's 'select' block or to the stack vars`,
      });
    }
    let v = scope[expr.name];
    if (expr.idx !== undefined) {
      if (!Array.isArray(v)) return fail("E_TYPE", `'${expr.name}' is not a list, cannot index [${expr.idx}]`);
      const at = expr.idx < 0 ? v.length + expr.idx : expr.idx;
      if (at < 0 || at >= v.length) {
        return fail("E_EMPTY", `'${expr.name}[${expr.idx}]' is out of range (length ${v.length})`, { hint: "check the series length" });
      }
      v = v[at];
    }
    return ok(v);
  }
  if (expr.k === "str") return ok(expr.v);
  if (expr.k === "num") return ok(expr.v);
  return evalExpr(expr, scope);
}

export function evalExpr(expr: Expr, scope: Readonly<Record<string, unknown>>): Result<number> {
  switch (expr.k) {
    case "num":
      return ok(expr.v);
    case "str":
      return fail("E_TYPE", `expression returns a string ('${expr.v}')`, { hint: "assign outputs must be numbers" });
    case "ref": {
      if (!Object.prototype.hasOwnProperty.call(scope, expr.name)) {
        return fail("E_UNDECLARED_REF", `'${expr.name}' is not declared`, {
          hint: `add it to the card's 'select' block or to the stack vars`,
        });
      }
      let v = scope[expr.name];
      if (expr.idx !== undefined) {
        if (!Array.isArray(v)) return fail("E_TYPE", `'${expr.name}' is not a list, cannot index [${expr.idx}]`);
        const at = expr.idx < 0 ? v.length + expr.idx : expr.idx;
        if (at < 0 || at >= v.length) return fail("E_EMPTY", `'${expr.name}[${expr.idx}]' is out of range (length ${v.length})`, { hint: "check the series length" });
        v = v[at];
      }
      return asNumber(v, expr.name);
    }
    case "neg": {
      const inner = evalExpr(expr.e, scope);
      return inner.ok ? ok(-inner.value) : inner;
    }
    case "call": {
      const spec = FUNCS[expr.fn];
      if (!spec) {
        return fail("E_PARSE", `unknown function '${expr.fn}'`, {
          hint: `allowed: ${Object.keys(FUNCS).join(", ")}`,
        });
      }
      const args: unknown[] = [];
      for (const arg of expr.args) {
        const got = evalArg(arg, scope);
        if (!got.ok) return got;
        args.push(got.value);
      }
      const count = arity(expr.fn, args, spec.min, spec.max);
      if (!count.ok) return count;
      const out = spec.fn(args);
      if (!out.ok) return out;
      return Number.isFinite(out.value) ? ok(out.value) : fail("E_TYPE", `${expr.fn} produced a non-finite number`);
    }
    case "bin": {
      const left = evalExpr(expr.l, scope);
      if (!left.ok) return left;
      const right = evalExpr(expr.r, scope);
      if (!right.ok) return right;
      switch (expr.op) {
        case "+":
          return ok(left.value + right.value);
        case "-":
          return ok(left.value - right.value);
        case "*":
          return ok(left.value * right.value);
        case "/":
          if (right.value === 0) return fail("E_DIV_ZERO", "division by zero", { hint: "guard the denominator before dividing" });
          return ok(left.value / right.value);
      }
    }
  }
}

/** Static check: every assign reference must be declared (caught at save time, not run time). */
export function checkAssignRefs(body: MapBody, allowed: readonly string[]): Result<void> {
  const selectNames = Object.keys(body.select);
  for (const [name, src] of Object.entries(body.assign)) {
    const expr = parseExpr(src);
    if (!expr.ok) return fail("E_PARSE", `assign '${name}': ${expr.message}`, { ...(expr.hint ? { hint: expr.hint } : {}) });
    for (const ref of refsOf(expr.value)) {
      if (!selectNames.includes(ref) && !allowed.includes(ref)) {
        return fail("E_UNDECLARED_REF", `assign '${name}' references undeclared '${ref}'`, {
          hint: `declare '${ref}' in 'select' or as a stack var / card input`,
        });
      }
    }
  }
  return ok(undefined);
}

export const ASSIGN_PRECISION = 4;

function roundOut(v: number): number {
  return Number(v.toFixed(ASSIGN_PRECISION));
}

/** Runs a whole `map` body: select pipelines, then arithmetic over named values. */
export function evaluateMap(body: MapBody, inputValue: unknown, vars: Readonly<Record<string, unknown>>): Result<Record<string, unknown>> {
  const scope: Record<string, unknown> = { ...vars };
  for (const [name, steps] of Object.entries(body.select)) {
    if (!Array.isArray(steps)) return fail("E_SCHEMA", `select '${name}' must be a list of steps`);
    const out = runSelect(steps, inputValue, vars, `select.${name}`);
    if (!out.ok) return out;
    scope[name] = out.value;
  }
  const results: Record<string, unknown> = {};
  for (const [name, src] of Object.entries(body.assign)) {
    const expr = parseExpr(src);
    if (!expr.ok) return fail("E_PARSE", `assign '${name}': ${expr.message}`, { ...(expr.hint ? { hint: expr.hint } : {}) });
    const value = evalExpr(expr.value, scope);
    if (!value.ok) {
      return fail(value.code, `assign '${name}': ${value.message}`, { ...(value.hint ? { hint: value.hint } : {}) });
    }
    results[name] = roundOut(value.value);
    scope[name] = results[name];
  }
  return ok(results);
}
