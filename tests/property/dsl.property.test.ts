import fc from "fast-check";
import { describe, it } from "vitest";
import { evaluateMap, evalExpr, parseExpr, refsOf, runSelect } from "../../src/core/dsl.js";
import type { MapBody, SelectStep } from "../../src/core/types.js";

const NUM_RUNS = 60;

const finite = fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e6, max: 1e6 });
const list = fc.array(finite, { minLength: 1, maxLength: 12 });
const rows = fc.array(
  fc.record({
    moisture: fc.double({ min: 0, max: 100, noNaN: true }),
    bed: fc.stringOf(fc.constantFrom("a", "b", "c", "1", "2"), { maxLength: 4 }),
  }),
  { minLength: 1, maxLength: 15 },
);

const expr = (src: string) => {
  const e = parseExpr(src);
  if (!e.ok) throw new Error(`test bug: ${e.message}`);
  return e.value;
};

describe("PBT · DSL", () => {
  it("P01 sum is invariant under permutation", () => {
    fc.assert(
      fc.property(list, fc.integer({ min: 0, max: 20 }), (xs, seed) => {
        const shuffled = [...xs].sort((a, b) => ((a * seed) % 7) - ((b * seed) % 7));
        const a = evalExpr(expr("sum(xs)"), { xs });
        const b = evalExpr(expr("sum(xs)"), { xs: shuffled });
        if (!a.ok || !b.ok) return true;
        return Math.abs(a.value - b.value) < 1e-3 * Math.max(1, Math.abs(a.value));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P02 median always lands between min and max", () => {
    fc.assert(
      fc.property(list, (xs) => {
        const med = evalExpr(expr("median(xs)"), { xs });
        const lo = evalExpr(expr("min(xs)"), { xs });
        const hi = evalExpr(expr("max(xs)"), { xs });
        if (!med.ok || !lo.ok || !hi.ok) return true;
        return med.value >= lo.value && med.value <= hi.value;
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P03 mean never escapes the observed range", () => {
    fc.assert(
      fc.property(list, (xs) => {
        const mean = evalExpr(expr("mean(xs)"), { xs });
        if (!mean.ok) return true;
        return mean.value >= Math.min(...xs) - 1e-9 && mean.value <= Math.max(...xs) + 1e-9;
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P04 a filter can never add rows", () => {
    fc.assert(
      fc.property(rows, fc.double({ min: 0, max: 100, noNaN: true }), (data, threshold) => {
        const all = runSelect([{ pick: "rows" }, { count: true }], { rows: data }, {});
        const dry = runSelect(
          [{ pick: "rows" }, { filter: { field: "moisture", op: "lt", valueVar: "threshold" } }, { count: true }],
          { rows: data },
          { threshold },
        );
        if (!all.ok || !dry.ok) return true;
        return (dry.value as number) <= (all.value as number);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P05 sort then pluck is monotone", () => {
    fc.assert(
      fc.property(rows, (data) => {
        const out = runSelect([{ pick: "rows" }, { sort: { by: "moisture" } }, { pluck: "moisture" }], { rows: data }, {});
        if (!out.ok) return false;
        const xs = out.value as number[];
        return xs.every((x, i) => i === 0 || x >= (xs[i - 1] as number));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P06 take(n) returns at most n items", () => {
    fc.assert(
      fc.property(rows, fc.integer({ min: 0, max: 20 }), (data, n) => {
        const out = runSelect([{ pick: "rows" }, { take: { n } }], { rows: data }, {});
        if (!out.ok) return false;
        return (out.value as unknown[]).length <= Math.min(n, data.length);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P07 any division by zero is an E_DIV_ZERO value, never a throw", () => {
    fc.assert(
      fc.property(finite, (x) => {
        const r = evalExpr(expr("x / z"), { x, z: 0 });
        return r.ok === false && r.code === "E_DIV_ZERO";
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P08 evaluateMap never throws on arbitrary pipelines", () => {
    const stepArb = fc.oneof(
      fc.constant<SelectStep>({ pick: "rows" }),
      fc.constant<SelectStep>({ pick: "rows" }),
      fc.constant<SelectStep>({ filter: { field: "moisture", op: "gt", valueVar: "cut" } }),
      fc.constant<SelectStep>({ sort: { by: "moisture", dir: "desc" } }),
      fc.integer({ min: 0, max: 5 }).map((n) => ({ take: { n } }) as SelectStep),
      fc.constant<SelectStep>({ pluck: "moisture" }),
      fc.constant<SelectStep>({ count: true }),
      fc.constant<SelectStep>({ flat: true }),
    );
    fc.assert(
      fc.property(rows, fc.array(stepArb, { maxLength: 4 }), fc.double({ min: 0, max: 100, noNaN: true }), (data, steps, cut) => {
        const body: MapBody = {
          input: "data",
          select: { out: steps, rows: [{ pick: "rows" }] },
          assign: { n: "count(rows)", m: "sum(out)" },
        };
        const r = evaluateMap(body, { rows: data }, { cut });
        return r.ok === true || r.ok === false;
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P09 refsOf lists every name an expression reads", () => {
    const names = fc.array(fc.constantFrom("a", "b", "c", "d"), { minLength: 1, maxLength: 4 });
    fc.assert(
      fc.property(names, (ns) => {
        const src = ns.join(" + ");
        const refs = refsOf(expr(src));
        const need = ns.join(" ").split(" ");
        return need.every((n) => refs.includes(n));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P10 assign results are already rounded to four decimals (rounding is idempotent)", () => {
    fc.assert(
      fc.property(finite, finite, (a, b) => {
        const body: MapBody = { input: "x", select: {}, assign: { q: "a / b" } };
        const r = evaluateMap(body, {}, { a, b });
        if (!r.ok) return true;
        const value = r.value.q as number;
        // A second 4-decimal rounding must not move the value.
        return Number(value.toFixed(4)) === value;
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
