import { describe, expect, it } from "vitest";
import { unwrap } from "../../src/core/errors.js";
import {
  checkAssignRefs,
  evalExpr,
  evaluateMap,
  parseExpr,
  parsePath,
  refsOf,
  runSelect,
} from "../../src/core/dsl.js";
import type { MapBody, SelectStep } from "../../src/core/types.js";

const num = (src: string) => {
  const e = parseExpr(src);
  if (!e.ok) throw new Error(e.message);
  return e.value;
};

describe("select pipelines", () => {
  const rows = [
    { bed: "B05", moisture: 14.2, zone: "south" },
    { bed: "B03", moisture: 34.1, zone: "north" },
    { bed: "B08", moisture: 12.6, zone: "south" },
  ];

  it("picks a nested path", () => {
    expect(unwrap(runSelect([{ pick: "rows" }], { rows }, {}))).toEqual(rows);
  });

  it("filters by a stack var", () => {
    const steps: SelectStep[] = [{ pick: "rows" }, { filter: { field: "moisture", op: "lt", valueVar: "threshold" } }];
    const out = runSelect(steps, { rows }, { threshold: 22 });
    expect(out.ok).toBe(true);
    if (out.ok) expect((out.value as unknown[]).length).toBe(2);
  });

  it("sorts, takes and plucks in one chain", () => {
    const steps: SelectStep[] = [{ pick: "rows" }, { sort: { by: "moisture" } }, { take: { n: 2 } }, { pluck: "moisture" }];
    const out = runSelect(steps, { rows }, {});
    expect(unwrap(out)).toEqual([12.6, 14.2]);
  });

  it("counts a filtered list", () => {
    const steps: SelectStep[] = [{ pick: "rows" }, { filter: { field: "zone", value: "south" } }, { count: true }];
    expect(unwrap(runSelect(steps, { rows }, {}))).toBe(2);
  });

  it("fails with E_TYPE when a step needs a list but gets a number", () => {
    const bad = runSelect([{ pick: "n" }, { filter: { field: "x", value: 1 } }], { n: 5 }, {});
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe("E_TYPE");
  });

  it("rejects an unsupported filter op", () => {
    const out = runSelect([{ pick: "rows" }, { filter: { field: "moisture", op: "like" as never, value: 1 } }], { rows }, {});
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.code).toBe("E_SCHEMA");
  });

  it("parses array indexes and rejects malformed paths", () => {
    expect(parsePath("a[2].b").ok).toBe(true);
    expect(parsePath("a..b").ok).toBe(false);
  });
});

describe("expressions", () => {
  it("respects precedence and parentheses", () => {
    expect(unwrap(evalExpr(num("2 + 3 * 4"), {}))).toBe(14);
    expect(unwrap(evalExpr(num("(2 + 3) * 4"), {}))).toBe(20);
    expect(unwrap(evalExpr(num("-2 * 3"), {}))).toBe(-6);
  });

  it("evaluates whitelisted aggregates over lists", () => {
    const scope = { xs: [3, 1, 2] };
    expect(unwrap(evalExpr(num("sum(xs)"), scope))).toBe(6);
    expect(unwrap(evalExpr(num("mean(xs)"), scope))).toBe(2);
    expect(unwrap(evalExpr(num("median(xs)"), scope))).toBe(2);
    expect(unwrap(evalExpr(num("min(xs)"), scope))).toBe(1);
    expect(unwrap(evalExpr(num("max(xs)"), scope))).toBe(3);
    expect(unwrap(evalExpr(num("count(xs)"), scope))).toBe(3);
  });

  it("supports first/last and indexed refs", () => {
    const scope = { xs: [7, 8, 9] };
    expect(unwrap(evalExpr(num("first(xs)"), scope))).toBe(7);
    expect(unwrap(evalExpr(num("last(xs)"), scope))).toBe(9);
    expect(unwrap(evalExpr(num("xs[1]"), scope))).toBe(8);
  });

  it("computes ratios and growth", () => {
    const scope = { rnd: 3, rev: 100, prev: 80 };
    expect(unwrap(evalExpr(num("pct(rnd, rev)"), scope))).toBe(3);
    expect(unwrap(evalExpr(num("ratio(rnd, rev)"), scope))).toBe(0.03);
    expect(unwrap(evalExpr(num("growth(prev, rev)"), scope))).toBeCloseTo(25);
  });

  it("errors as values: div by zero, empty list, non-numeric", () => {
    const dz = evalExpr(num("1 / x"), { x: 0 });
    expect(dz.ok).toBe(false);
    if (!dz.ok) expect(dz.code).toBe("E_DIV_ZERO");

    const empty = evalExpr(num("mean(xs)"), { xs: [] });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe("E_EMPTY");

    const bad = evalExpr(num("sum(xs)"), { xs: ["a"] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe("E_TYPE");
  });

  it("rejects undeclared references and unknown functions", () => {
    const undeclared = evalExpr(num("ghost"), {});
    expect(undeclared.ok).toBe(false);
    if (!undeclared.ok) expect(undeclared.code).toBe("E_UNDECLARED_REF");

    const unknown = evalExpr(num("evil(x)"), { x: 1 });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.code).toBe("E_PARSE");
  });

  it("refuses garbage input instead of throwing", () => {
    expect(parseExpr("1 +").ok).toBe(false);
    expect(parseExpr("(1").ok).toBe(false);
    expect(parseExpr("a b").ok).toBe(false);
    expect(parseExpr("@").ok).toBe(false);
  });

  it("lists every reference an expression depends on", () => {
    const refs = refsOf(num("pct(rnd, rev) + growth(prev, rev)"));
    expect(new Set(refs)).toEqual(new Set(["rnd", "rev", "prev"]));
  });
});

describe("map bodies", () => {
  const body: MapBody = {
    input: "data",
    select: {
      rows: [{ pick: "rows" }],
      dry: [{ pick: "rows" }, { filter: { field: "moisture", op: "lt", valueVar: "threshold" } }, { pluck: "moisture" }],
    },
    assign: { rowsTotal: "count(rows)", dryCount: "count(dry)", worst: "min(dry)", dryShare: "pct(count(dry), count(rows))" },
  };

  it("computes all assigns from an input plus vars", () => {
    const input = { rows: [{ moisture: 10 }, { moisture: 30 }, { moisture: 20 }] };
    const out = evaluateMap(body, input, { threshold: 22 });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.value.rowsTotal).toBe(3);
      expect(out.value.dryCount).toBe(2);
      expect(out.value.worst).toBe(10);
      expect(out.value.dryShare).toBeCloseTo(66.6667, 3);
    }
  });

  it("rounds every assign to four decimals", () => {
    const out = evaluateMap({ input: "n", select: {}, assign: { third: "x / 3" } }, { x: 1 }, { x: 1 });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.value.third).toBe(0.3333);
  });

  it("flags undeclared refs at save time, not run time", () => {
    const bad: MapBody = { input: "n", select: {}, assign: { total: "count(ghost)" } };
    const r = checkAssignRefs(bad, ["n"]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_UNDECLARED_REF");
  });

  it("accepts refs that resolve to a card input or a var", () => {
    expect(checkAssignRefs({ input: "n", select: {}, assign: { t: "threshold * 2" } }, ["n", "threshold"]).ok).toBe(true);
  });
});

