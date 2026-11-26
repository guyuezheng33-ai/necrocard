import fc from "fast-check";
import { describe, it } from "vitest";
import { parseCsv, renderTemplate } from "../../src/core/engine.js";

const NUM_RUNS = 60;

// A leading letter keeps every cell non-numeric, so the parser must keep it verbatim.
const safeCell = fc.stringOf(fc.constantFrom("a", "b", "c", "0", "1", " ", "-", "_"), { maxLength: 7 }).map((s) => `w${s}`);
const numericCell = fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true });

const csvCell = (v: string) => (v.includes(",") || v.includes('"') || v.includes("\n") ? `"${v.replace(/"/g, '""')}"` : v);

describe("PBT · rendering and csv", () => {
  it("P18 a complete scope always renders without leftover placeholders", () => {
    const name = fc.constantFrom("a", "b", "c");
    fc.assert(
      fc.property(fc.array(name, { minLength: 1, maxLength: 3 }), (names) => {
        const uniq = [...new Set(names)];
        const template = uniq.map((n) => `[{{${n}}}]`).join(" ");
        const scope = Object.fromEntries(uniq.map((n, i) => [n, i]));
        const out = renderTemplate(template, scope);
        return out.ok && !out.value.includes("{{") && uniq.every((n) => out.value.includes(`[${scope[n]}]`));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P19 any missing key fails with E_UNDECLARED_REF and names the key", () => {
    fc.assert(
      fc.property(fc.constantFrom("a", "b", "c"), fc.stringOf(fc.constantFrom("x", "y", "z"), { minLength: 1, maxLength: 6 }), (missing, filler) => {
        const out = renderTemplate(`{{${missing}}} {{${filler}}}`, { [filler]: 1 });
        return out.ok === false && out.code === "E_UNDECLARED_REF" && out.message.includes(missing);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P20 money formatting is always finite and well-formed", () => {
    fc.assert(
      fc.property(numericCell, (x) => {
        const out = renderTemplate("{{money(x)}}", { x });
        if (!out.ok) return false;
        return /^-?\$[0-9][0-9,]*(\.[0-9]{2})?([KMB])?$/.test(out.value) && !/NaN|Infinity/.test(out.value);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P21 pct formatting renders with exactly the requested decimals", () => {
    fc.assert(
      fc.property(numericCell, fc.integer({ min: 0, max: 4 }), (x, d) => {
        const out = renderTemplate(`{{pct(x,${d})}}`, { x });
        if (!out.ok) return false;
        const tail = d === 0 ? "%$" : `\\.[0-9]{${d}}%$`;
        return new RegExp(`^-?[0-9]+${tail}`).test(out.value) || (d === 0 && /^-?[0-9]+%$/.test(out.value));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P22 csv round-trips every generated row verbatim", () => {
    const table = fc.array(fc.array(safeCell, { minLength: 2, maxLength: 2 }), { minLength: 1, maxLength: 8 });
    fc.assert(
      fc.property(table, (tableRows) => {
        const text = ["k,v", ...tableRows.map((r) => r.map(csvCell).join(","))].join("\n");
        const parsed = parseCsv(text);
        if (!parsed.ok) return false;
        if (parsed.value.rows.length !== tableRows.length) return false;
        return tableRows.every((r, i) => String(parsed.value.rows[i]?.k) === String(r[0]) && String(parsed.value.rows[i]?.v) === String(r[1]));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P23 numeric csv cells become numbers, not strings", () => {
    fc.assert(
      fc.property(fc.array(numericCell, { minLength: 1, maxLength: 6 }), (xs) => {
        const text = ["v", ...xs.map((x) => String(x))].join("\n");
        const parsed = parseCsv(text);
        if (!parsed.ok) return false;
        return parsed.value.rows.every((r) => typeof r.v === "number");
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
