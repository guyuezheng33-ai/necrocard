import fc from "fast-check";
import { describe, it } from "vitest";
import { createFixtureAdapter } from "../../src/adapters/llm.js";
import { compareSteps, runStack, type Adapters } from "../../src/core/engine.js";
import { validateStack } from "../../src/core/stack.js";

const NUM_RUNS = 60;

const adapters = (): Adapters => ({
  http: { request: async () => { throw new Error("no http"); } },
  file: { read: async () => { throw new Error("no file"); } },
  llm: createFixtureAdapter(),
  clock: () => new Date("2026-11-28T00:00:00.000Z"),
  runId: () => "run-pbt",
});

// A one-card map stack: filter rows under threshold, then count / sum / min them.
const mapStack = () =>
  validateStack({
    schemaVersion: "0.1",
    id: "pbt-map",
    name: "PBT Map",
    tagline: "filter and reduce rows",
    allowHosts: [],
    vars: [{ name: "threshold", label: "Threshold", type: "number", required: true, default: 50 }],
    cards: [
      {
        id: "reduce",
        title: "Reduce",
        desc: "Filter below threshold then reduce.",
        kind: "map",
        inputs: [
          { name: "data", label: "Data", type: "object", required: true },
          { name: "threshold", label: "Threshold", type: "number", required: true },
        ],
        outputs: [
          { name: "n", label: "N", type: "number", required: true },
          { name: "total", label: "Total", type: "number", required: true },
        ],
        body: {
          input: "data",
          select: {
            rows: [{ pick: "rows" }],
            under: [{ pick: "rows" }, { filter: { field: "v", op: "lt", valueVar: "threshold" } }, { pluck: "v" }],
          },
          assign: { n: "count(under)", total: "sum(under)" },
        },
      },
    ],
    links: [],
  });

describe("PBT · replay recomputation", () => {
  it("P24 map recomputation is idempotent under JSON round-trip of its input", async () => {
    const parsed = mapStack();
    if (!parsed.ok) throw new Error(`${parsed.code}: ${parsed.message}`);
    const stack = parsed.value;

    const rowArb = fc.record({ v: fc.integer({ min: -1000, max: 1000 }) });
    await fc.assert(
      fc.asyncProperty(fc.array(rowArb, { maxLength: 20 }), fc.integer({ min: -1000, max: 1000 }), async (rows, threshold) => {
        const input = { rows };
        const first = await runStack(stack, { data: input, threshold }, adapters());
        // JSON round-trip the exact value an archived record would store and reload.
        const roundTripped = JSON.parse(JSON.stringify(input)) as typeof input;
        const second = await runStack(stack, { data: roundTripped, threshold }, adapters());
        if (!first.ok || !second.ok) return false;
        const recorded = first.value.steps[0];
        const recomputed = second.value.steps[0]?.outputs ?? {};
        // map(roundTrip(x)) must equal map(x): zero drift.
        return compareSteps("reduce", recorded, recomputed).length === 0;
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
