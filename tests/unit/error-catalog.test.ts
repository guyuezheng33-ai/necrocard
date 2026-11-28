import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runStack } from "../../src/core/engine.js";
import { parseStack, validateStack } from "../../src/core/stack.js";
import { evaluateMap } from "../../src/core/dsl.js";
import { createHttpAdapter } from "../../src/adapters/http.js";
import { createFileAdapter } from "../../src/adapters/file.js";
import { ok } from "../../src/core/errors.js";
import type { LlmAdapter } from "../../src/core/engine.js";

/**
 * The error catalogue is a public API: every code in it must either be shown to fire
 * from a real call, or be listed here with the reason it cannot. Adding a code without
 * doing one of those two things fails this test.
 */
const catalogue = [
  ...new Set(
    [...readFileSync(new URL("../../src/core/errors.ts", import.meta.url), "utf8").matchAll(/\bE_[A-Z_]+\b/g)].map((m) => m[0]),
  ),
].sort();

const QUARANTINE: Record<string, string> = {
  E_RENDER_NOT_SINK:
    "unreachable by construction: a render card declares no outputs, so validateLinks rejects any link out of it with E_LINK_MISSING first. The check in stack.ts stays as a guard should render cards ever gain an output.",
  E_UNSUPPORTED:
    "reserved for a card kind or transport this build does not implement; no current code path raises it.",
  E_INTERNAL:
    "only raised when the host itself fails (run record cannot be written, studio handler throws, MCP transport throws). A unit test cannot make a real filesystem write fail without lying about the environment.",
};

const baseStack = () => ({
  schemaVersion: "0.1",
  id: "t-stack",
  name: "Test Stack",
  tagline: "two cards that add up",
  allowHosts: [],
  vars: [],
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

const fileAdapter = createFileAdapter(new URL("../..", import.meta.url).pathname.replace(/^\//, ""));
const fixtureLlm = (text: string, usage?: { promptTokens: number; completionTokens: number }): LlmAdapter => ({
  id: "catalog-fake",
  ...(usage === undefined ? {} : { usage }),
  async complete() {
    return ok({ text });
  },
});

/** The code of a failed run: either the run itself or its first failed step. */
async function runCode(stack: unknown, args: Record<string, unknown> = {}, adapters = {}, options = {}) {
  const parsed = validateStack(stack);
  if (!parsed.ok) return parsed.code;
  const result = await runStack(parsed.value, args, {
    http: createHttpAdapter(),
    file: fileAdapter,
    llm: fixtureLlm("not json"),
    ...adapters,
  }, options);
  if (!result.ok) return result.code;
  const failed = result.value.steps.find((s) => s.status === "failed");
  return failed?.code ?? "none";
}

const validateCode = (stack: unknown) => {
  const r = validateStack(stack);
  return r.ok ? "none" : r.code;
};


const stackWith = (cards: unknown[], links: unknown[] = [], extra: Record<string, unknown> = {}) => ({
  ...baseStack(),
  cards,
  links,
  ...extra,
});

const TRIGGERS: Record<string, () => Promise<string> | string> = {
  E_PARSE: () => (parseStack("{ nope").ok ? "none" : "E_PARSE"),
  E_SCHEMA: () => validateCode({ ...baseStack(), cards: [{ ...baseStack().cards[0], kind: "vibes" }] }),
  E_STACK_TOO_LARGE: () =>
    validateCode(
      stackWith(
        Array.from({ length: 65 }, (_, i) => ({
          ...baseStack().cards[0],
          id: `m${i + 1}`,
        })),
      ),
    ),
  E_DUPLICATE_ID: () => validateCode({ ...baseStack(), cards: [baseStack().cards[0], { ...baseStack().cards[1], id: "double" }] }),
  E_LINK_MISSING: () => validateCode({ ...baseStack(), links: [{ from: "double.ghost", to: "sink.b" }] }),
  E_CYCLE: () =>
    validateCode(
      stackWith(
        [
          {
            id: "acc",
            title: "A",
            desc: "adds",
            kind: "map",
            inputs: [{ name: "x", label: "X", type: "number", required: true }],
            outputs: [{ name: "y", label: "Y", type: "number", required: true }],
            body: { input: "x", select: {}, assign: { y: "x + 1" } },
          },
          {
            id: "bcc",
            title: "B",
            desc: "adds again",
            kind: "map",
            inputs: [{ name: "y", label: "Y", type: "number", required: true }],
            outputs: [{ name: "x", label: "X", type: "number", required: true }],
            body: { input: "y", select: {}, assign: { x: "y + 1" } },
          },
        ],
        [
          { from: "acc.y", to: "bcc.y" },
          { from: "bcc.x", to: "acc.x" },
        ],
      ),
    ),
  E_OUTPUT_UNDECLARED: () => {
    const withGhostOutput = {
      ...baseStack().cards[0],
      outputs: [...baseStack().cards[0]!.outputs, { name: "c", label: "C", type: "number", required: true }],
    };
    return validateCode({ ...baseStack(), cards: [withGhostOutput, baseStack().cards[1]] });
  },
  E_UNDECLARED_REF: () =>
    validateCode({
      ...baseStack(),
      cards: [{ ...baseStack().cards[0], body: { input: "a", select: {}, assign: { b: "ghost + 1" } } }, baseStack().cards[1]],
    }),
  E_MISSING_INPUT: () => runCode(baseStack(), {}),
  E_TYPE: () =>
    runCode(
      stackWith(
        [
          {
            id: "label",
            title: "Label",
            desc: "Produces a string.",
            kind: "map",
            inputs: [{ name: "a", label: "A", type: "number", required: true }],
            outputs: [{ name: "b", label: "B", type: "string", required: true }],
            body: { input: "a", select: {}, assign: { b: "1" } },
            },
          {
            id: "sink",
            title: "Sink",
            desc: "Formats a number.",
            kind: "render",
            inputs: [{ name: "b", label: "B", type: "string", required: true }],
            outputs: [],
            body: { as: "markdown", metrics: ["b"], format: { b: "int" } },
          },
        ],
        [{ from: "label.b", to: "sink.b" }],
      ),
      { a: 3 },
    ),
  E_DIV_ZERO: () =>
    runCode({
      ...baseStack(),
      cards: [{ ...baseStack().cards[0], body: { input: "a", select: {}, assign: { b: "1 / 0" } } }, baseStack().cards[1]],
    }, { a: 2 }),
  E_EMPTY: () => {
    const r = evaluateMap({ input: "rows", select: { xs: [{ pick: "rows" }, { filter: { field: "n", op: "lt", value: 0 } }] }, assign: { b: "first(xs)" } }, { rows: [] }, {});
    return r.ok ? "none" : r.code;
  },
  E_HOST_DENIED: async () => {
    const r = await createHttpAdapter().request({ url: "http://example.com/x", method: "GET", maxBytes: 100, allowHosts: ["example.com"], timeoutMs: 50 });
    return r.ok ? "none" : r.code;
  },
  E_UPSTREAM: async () => {
    const fake = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const r = await createHttpAdapter(fake).request({ url: "https://example.com/x", method: "GET", maxBytes: 100, allowHosts: ["example.com"], timeoutMs: 50 });
    return r.ok ? "none" : r.code;
  },
  E_TIMEOUT: async () => {
    const fake = ((_url: unknown, init: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      })) as unknown as typeof fetch;
    const r = await createHttpAdapter(fake).request({ url: "https://example.com/x", method: "GET", maxBytes: 100, allowHosts: ["example.com"], timeoutMs: 20 });
    return r.ok ? "none" : r.code;
  },
  E_TOO_LARGE: async () => {
    const fake = (async () => new Response("x".repeat(200))) as unknown as typeof fetch;
    const r = await createHttpAdapter(fake).request({ url: "https://example.com/x", method: "GET", maxBytes: 10, allowHosts: ["example.com"], timeoutMs: 50 });
    return r.ok ? "none" : r.code;
  },
  E_LLM_SCHEMA: () =>
    runCode(
      stackWith([
        {
          id: "write",
          title: "Write",
          desc: "Asks the model.",
          kind: "compose",
          inputs: [],
          outputs: [{ name: "line", label: "Line", type: "string", required: true }],
          body: { prompt: "say one line", outputSchema: { type: "object", properties: { line: { type: "string" } }, required: ["line"] }, maxRetries: 0 },
        },
      ], []),
      {},
      {},
    ),
  E_BUDGET: () =>
    runCode(
      stackWith([
        {
          id: "write",
          title: "Write",
          desc: "Asks the model for a big answer.",
          kind: "compose",
          inputs: [],
          outputs: [{ name: "line", label: "Line", type: "string", required: true }],
          body: { prompt: "say one line", outputSchema: { type: "object", properties: { line: { type: "string" } }, required: ["line"] }, maxTokens: 50 },
        },
      ], []),
      {},
      { llm: fixtureLlm(JSON.stringify({ line: "ok" })) },
      { maxTokens: 10 },
    ),
  E_NOT_FOUND: async () => {
    const r = await fileAdapter.read("data/does-not-exist.csv", 1000);
    return r.ok ? "none" : r.code;
  },
  E_PATH: async () => {
    const { createStudioServer } = await import("../../src/studio/server.js");
    const server = createStudioServer({ rootDir: new URL("../..", import.meta.url).pathname.replace(/^\//, "") });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/run`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: "../../package.json" }),
      });
      const body = (await response.json()) as { code?: string };
      return body.code ?? "none";
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
};

describe("error catalogue", () => {
  it("every code is either demonstrated or quarantined with a reason", () => {
    const covered = new Set([...Object.keys(TRIGGERS), ...Object.keys(QUARANTINE)]);
    const missing = catalogue.filter((code) => !covered.has(code));
    expect(missing, `no trigger and no reason for: ${missing.join(", ")}`).toEqual([]);
    const phantom = [...covered].filter((code) => !catalogue.includes(code));
    expect(phantom, `listed but not in errors.ts: ${phantom.join(", ")}`).toEqual([]);
  });

  it("quarantine entries explain why, and stay few", () => {
    expect(Object.keys(QUARANTINE).length).toBeLessThanOrEqual(3);
    for (const [code, why] of Object.entries(QUARANTINE)) {
      expect(why.length, `${code} needs a real explanation`).toBeGreaterThan(60);
    }
  });

  it.each(Object.entries(TRIGGERS))("%s fires from a real call", async (code, trigger) => {
    await expect(Promise.resolve(trigger())).resolves.toBe(code);
  });
});
