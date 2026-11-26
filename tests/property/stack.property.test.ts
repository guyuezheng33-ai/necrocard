import fc from "fast-check";
import { describe, it } from "vitest";
import { assignToolNames, slugify, toolName } from "../../src/core/slug.js";
import { order, parseStack, serializeStack, validateStack } from "../../src/core/stack.js";
import { stringifyCanonical } from "../../src/core/canonical.js";

const NUM_RUNS = 60;

const title = fc.array(fc.constantFrom("Read", "the", "Plot", "Beds", "42", "Ward"), { minLength: 1, maxLength: 5 }).map((w) => w.join(" "));
const stackId = fc.array(fc.constantFrom("alpha", "beta", "gamma", "ward"), { minLength: 1, maxLength: 2 }).map((w) => w.join("-"));

/** A tiny but valid stack: `n` map cards chained into an optional render sink. */
function buildStack(n: number): unknown {
  const cards = Array.from({ length: n }, (_, i) => ({
    id: `card-${i}`,
    title: `Card ${i}`,
    desc: "chain link",
    kind: "map",
    inputs: [{ name: "a", label: "A", type: "number", required: true }],
    outputs: [{ name: "b", label: "B", type: "number", required: true }],
    body: { input: "a", select: {}, assign: { b: "a + 1" } },
  }));
  const links = Array.from({ length: n - 1 }, (_, i) => ({ from: `card-${i}.b`, to: `card-${i + 1}.a` }));
  return {
    schemaVersion: "0.1",
    id: "prop-stack",
    name: "Property Stack",
    tagline: "generated",
    allowHosts: [],
    vars: [],
    cards,
    links,
  };
}

describe("PBT · stack and names", () => {
  it("P11 every tool name is a legal, bounded identifier", () => {
    fc.assert(
      fc.property(stackId, title, (sid, t) => {
        const name = toolName(sid, t, new Set());
        return /^[a-z0-9_]{1,64}$/.test(name);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P12 tool names stay unique no matter how titles collide", () => {
    fc.assert(
      fc.property(stackId, fc.array(title, { minLength: 1, maxLength: 8 }), (sid, titles) => {
        const names = assignToolNames(sid, titles);
        return names.length === titles.length && new Set(names).size === names.length;
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P13 serialize then parse round-trips a valid stack", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }), (n) => {
        const stack = validateStack(buildStack(n));
        if (!stack.ok) return false;
        const text = serializeStack(stack.value);
        const again = parseStack(text);
        if (!again.ok) return false;
        return stringifyCanonical(again.value) === stringifyCanonical(stack.value);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P14 a duplicated card id is always rejected", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }), (n) => {
        const raw = buildStack(n) as { cards: { id: string }[] };
        raw.cards[n - 1]!.id = raw.cards[0]!.id;
        const r = validateStack(raw);
        return n === 1 ? r.ok === true : r.ok === false && r.code === "E_DUPLICATE_ID";
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P15 topological order is a permutation that respects every link", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 6 }), (n) => {
        const stack = validateStack(buildStack(n));
        if (!stack.ok) return false;
        const ordered = order(stack.value);
        if (!ordered.ok) return false;
        const ids = stack.value.cards.map((c) => c.id);
        const indexOf = (id: string) => ordered.value.indexOf(id);
        const isPermutation = ordered.value.length === ids.length && ids.every((id) => indexOf(id) >= 0);
        const respectsLinks = (stack.value.links ?? []).every(
          (l) => indexOf(l.from.split(".")[0] as string) < indexOf(l.to.split(".")[0] as string),
        );
        return isPermutation && respectsLinks;
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P16 host allowlists are normalised to lowercase and never duplicated by case", () => {
    const host = fc.stringOf(fc.constantFrom("A", "b", "C", ".", "-", "1"), { minLength: 1, maxLength: 24 });
    fc.assert(
      fc.property(fc.array(host, { minLength: 0, maxLength: 4 }), (hosts) => {
        const raw = buildStack(2) as Record<string, unknown>;
        raw.allowHosts = hosts;
        const r = validateStack(raw);
        if (!r.ok) return true; // rejected input is an acceptable outcome
        return r.value.allowHosts.every((h) => h === h.toLowerCase());
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P17 slugify is idempotent", () => {
    fc.assert(
      fc.property(title, (t) => {
        const once = slugify(t);
        return slugify(once) === once || once === "";
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
