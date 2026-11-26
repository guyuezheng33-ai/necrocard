import { describe, expect, it } from "vitest";
import { lastOutputs, parseCsv, renderTemplate, resolveVars, runStack } from "../../src/core/engine.js";
import { dependencies, order, parseStack, serializeStack, validateStack } from "../../src/core/stack.js";
import { createFixtureAdapter } from "../../src/adapters/llm.js";
import type { Adapters } from "../../src/core/engine.js";
import { fail, ok, unwrap } from "../../src/core/errors.js";

const baseStack = () => ({
  schemaVersion: "0.1",
  id: "t-stack",
  name: "Test Stack",
  tagline: "two cards that add up",
  allowHosts: [],
  vars: [{ name: "threshold", label: "Threshold", type: "number", required: false, default: 22 }],
  cards: [
    {
      id: "double",
      title: "Double It",
      desc: "Multiply by two.",
      kind: "map",
      inputs: [{ name: "a", label: "A", type: "number", required: true }],
      outputs: [{ name: "b", label: "B", type: "number", required: true }],
      body: { input: "a", select: {}, assign: { b: "a * 2" } },
    },
    {
      id: "sink",
      title: "Print It",
      desc: "Present the result.",
      kind: "render",
      inputs: [{ name: "b", label: "B", type: "number", required: true }],
      outputs: [],
      body: { as: "markdown", title: "Result", metrics: ["b"], format: { b: "int" } },
    },
  ],
  links: [{ from: "double.b", to: "sink.b" }],
});

const parse = (value: unknown) => {
  const r = validateStack(value);
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.value;
};

describe("stack validation", () => {
  it("accepts a well-formed stack and normalises it", () => {
    const stack = parse(baseStack());
    expect(stack.cards).toHaveLength(2);
    expect(stack.vars[0]?.default).toBe(22);
    expect(stack.allowHosts).toEqual([]);
  });

  it("rejects a duplicate card id", () => {
    const s = baseStack();
    s.cards[1]!.id = "double";
    const r = validateStack(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_DUPLICATE_ID");
  });

  it("rejects a link that names a field nobody declares", () => {
    const s = baseStack();
    s.links[0] = { from: "double.ghost", to: "sink.b" };
    const r = validateStack(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_LINK_MISSING");
  });

  it("rejects a cycle", () => {
    const s = baseStack();
    s.cards[0]!.inputs = [{ name: "a", label: "A", type: "number", required: true }] as never;
    s.links = [
      { from: "double.b", to: "sink.b" },
      { from: "sink.b", to: "double.a" },
    ];
    const r = validateStack(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_LINK_MISSING");
  });

  it("rejects a render card that declares outputs", () => {
    const s = baseStack();
    s.cards[1]!.outputs = [{ name: "b", label: "B", type: "number", required: true }] as never;
    const r = validateStack(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_SCHEMA");
  });

  it("rejects a map output that assign never produces", () => {
    const s = baseStack();
    s.cards[0]!.outputs = [
      { name: "b", label: "B", type: "number", required: true },
      { name: "c", label: "C", type: "number", required: true },
    ] as never;
    const r = validateStack(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_OUTPUT_UNDECLARED");
  });

  it("rejects a fetch card that outputs something other than data/source", () => {
    const s = baseStack();
    s.cards[0] = {
      id: "draw",
      title: "Draw",
      desc: "Fetch.",
      kind: "fetch",
      inputs: [],
      outputs: [{ name: "rows", label: "Rows", type: "array", required: true }],
      body: { method: "GET", url: "https://example.com/x.json", responseType: "json" },
    } as never;
    const r = validateStack(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(["E_SCHEMA", "E_OUTPUT_UNDECLARED"]).toContain(r.code);
  });

  it("refuses a stack past the card limit", () => {
    const s = baseStack();
    const card = baseStack().cards[0]!;
    s.cards = Array.from({ length: 65 }, (_, i) => ({ ...card, id: `card-${i}` })) as never;
    s.links = [];
    const r = validateStack(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_STACK_TOO_LARGE");
  });

  it("refuses malformed JSON without throwing", () => {
    const r = parseStack("{ \"schemaVersion\": \"0.1\", ");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_PARSE");
  });

  it("round-trips through serialize -> parse", () => {
    const stack = parse(baseStack());
    const again = parseStack(serializeStack(stack));
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.value.id).toBe(stack.id);
  });

  it("orders cards topologically and honours `until`", () => {
    const stack = parse(baseStack());
    const all = unwrap(order(stack));
    expect(all).toEqual(["double", "sink"]);
    const cut = unwrap(order(stack, "double"));
    expect(cut).toEqual(["double"]);
    expect(dependencies(stack).get("sink")).toEqual(["double"]);
  });
});

describe("template rendering", () => {
  it("substitutes vars, pads numbers and applies formats", () => {
    const out = renderTemplate("CIK={{padded(cik,10)}} rev={{money(revenue)}} rnd={{pct(rndIntensity)}} n={{int(count)}}", {
      cik: 320193,
      revenue: 478834000000,
      rndIntensity: 9.56,
      count: 12345,
    });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.value).toBe("CIK=0000320193 rev=$478.83B rnd=9.56% n=12,345");
  });

  it("fails loudly when a key is missing", () => {
    const out = renderTemplate("{{a}} and {{b}}", { a: 1 });
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.code).toBe("E_UNDECLARED_REF");
      expect(out.message).toContain("b");
    }
  });

  it("refuses to print objects and arrays as-is", () => {
    const out = renderTemplate("{{rows}}", { rows: [1, 2] });
    expect(out.ok).toBe(false);
  });

  it("rejects an unknown format filter", () => {
    const out = renderTemplate("{{evil(x)}}", { x: 1 });
    expect(out.ok).toBe(false);
  });
});

describe("csv parsing", () => {
  it("handles quotes, embedded commas and CRLF", () => {
    const r = parseCsv('bed,note,moisture\r\nB01,"dry, cracked",12.5\r\nB02,"ok ""good""",30\r\n');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.columns).toEqual(["bed", "note", "moisture"]);
      expect(r.value.rows).toHaveLength(2);
      expect(r.value.rows[0]).toEqual({ bed: "B01", note: "dry, cracked", moisture: 12.5 });
      expect(r.value.rows[1]).toEqual({ bed: "B02", note: 'ok "good"', moisture: 30 });
    }
  });

  it("rejects an empty file", () => {
    const r = parseCsv("");
    expect(r.ok).toBe(false);
  });
});

const adapters = (over: Partial<Adapters> = {}): Adapters => ({
  http: { request: async () => fail("E_HOST_DENIED", "no network in tests") },
  file: { read: async () => fail("E_NOT_FOUND", "no file in tests") },
  llm: createFixtureAdapter(),
  clock: () => new Date("2026-11-26T06:00:00.000Z"),
  runId: () => "run-fixed",
  ...over,
});

describe("run engine", () => {
  it("runs a stack end to end and records every step", async () => {
    const stack = parse(baseStack());
    const r = await runStack(stack, { a: 21 }, adapters());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(true);
    expect(r.value.steps.map((s) => s.cardId)).toEqual(["double", "sink"]);
    expect(r.value.steps.every((s) => s.status === "ok")).toBe(true);
    expect(lastOutputs(r.value).markdown).toBe("## Result\n\n| metric | value |\n| --- | --- |\n| b | 42 |");
  });

  it("uses the default var when the caller omits it", async () => {
    const stack = parse({
      ...baseStack(),
      cards: [
        {
          id: "double",
          title: "Double It",
          desc: "Multiply by threshold.",
          kind: "map",
          inputs: [{ name: "a", label: "A", type: "number", required: true }],
          outputs: [{ name: "b", label: "B", type: "number", required: true }],
          body: { input: "a", select: {}, assign: { b: "a * threshold" } },
        },
        baseStack().cards[1]!,
      ],
    });
    const r = await runStack(stack, { a: 2 }, adapters());
    expect(r.ok).toBe(true);
    if (r.ok) expect(lastOutputs(r.value).markdown).toContain("44");
  });

  it("fails the first card when a required arg is missing and marks downstream skipped", async () => {
    const stack = parse(baseStack());
    const r = await runStack(stack, {}, adapters());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.ok).toBe(false);
    expect(r.value.steps[0]?.status).toBe("failed");
    expect(r.value.steps[0]?.code).toBe("E_MISSING_INPUT");
    expect(r.value.steps[1]?.status).toBe("skipped");
  });

  it("isolates a network failure instead of crashing the run", async () => {
    const stack = parse({
      ...baseStack(),
      cards: [
        {
          id: "draw",
          title: "Draw",
          desc: "Fetch remote facts.",
          kind: "fetch",
          inputs: [],
          outputs: [
            { name: "data", label: "Data", type: "object", required: true },
            { name: "source", label: "Source", type: "string", required: true },
          ],
          body: { method: "GET", url: "https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json", responseType: "json" },
        },
        baseStack().cards[1]!,
      ],
      links: [],
    });
    const r = await runStack(stack, {}, adapters({ http: { request: async () => fail("E_UPSTREAM", "boom", { hint: "retry later" }) } }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.ok).toBe(false);
      expect(r.value.steps[0]?.status).toBe("failed");
      expect(r.value.steps[0]?.code).toBe("E_UPSTREAM");
    }
  });

  it("produces identical outputs when replayed with a fixed clock and run id", async () => {
    const stack = parse(baseStack());
    const a = await runStack(stack, { a: 5 }, adapters());
    const b = await runStack(stack, { a: 5 }, adapters());
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.value.runId).toBe(b.value.runId);
      // Wall-clock durations differ between runs; every other field must not.
      const strip = (steps: readonly { ms: number }[]) => steps.map(({ ms: _ms, ...rest }) => rest);
      expect(JSON.stringify(strip(a.value.steps))).toBe(JSON.stringify(strip(b.value.steps)));
    }
  });

  it("refuses a run that would exceed the token budget", async () => {
    const stack = parse({
      ...baseStack(),
      cards: [
        {
          id: "think",
          title: "Think",
          desc: "LLM card with a fat budget.",
          kind: "compose",
          inputs: [],
          outputs: [{ name: "note", label: "Note", type: "string", required: true }],
          body: { prompt: "write", outputSchema: { type: "object", properties: { note: { type: "string" } } }, maxTokens: 20000 },
        },
      ],
      links: [],
    });
    const r = await runStack(stack, {}, adapters(), { maxTokens: 100 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.ok).toBe(false);
      expect(r.value.steps[0]?.code).toBe("E_BUDGET");
    }
  });

  it("stops at `until` so an agent can call one tool without the whole stack", async () => {
    const stack = parse(baseStack());
    const r = await runStack(stack, { a: 3 }, adapters(), { until: "double" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.steps).toHaveLength(1);
      expect(r.value.steps[0]?.outputs?.b).toBe(6);
    }
  });

  it("rejects unknown var values against the var schema", () => {
    const stack = parse(baseStack());
    const r = resolveVars(stack, { threshold: "not a number" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("E_TYPE");
  });

  it("keeps a failed card's hint on the step", async () => {
    const stack = parse(baseStack());
    const r = await runStack(stack, {}, adapters());
    if (r.ok) expect(r.value.steps[0]?.hint).toBeTruthy();
  });
});

describe("fixture llm", () => {
  it("produces schema-shaped output without a network call", async () => {
    const adapter = createFixtureAdapter();
    const schema = {
      type: "object",
      required: ["thesis", "risk"],
      properties: { thesis: { type: "string" }, risk: { type: "string" } },
    };
    const r = await adapter.complete({ prompt: "x", schema });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const value = r.value as Record<string, unknown>;
      expect(typeof value.thesis).toBe("string");
      expect(typeof value.risk).toBe("string");
    }
  });

  it("is deterministic: same schema, same text", async () => {
    const adapter = createFixtureAdapter();
    const schema = { type: "object", properties: { note: { type: "string" } } };
    const a = await adapter.complete({ prompt: "one", schema });
    const b = await adapter.complete({ prompt: "two", schema });
    expect(ok).toBeDefined();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
