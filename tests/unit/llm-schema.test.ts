import { describe, expect, it } from "vitest";
import { runStack, type Adapters, type LlmAdapter } from "../../src/core/engine.js";
import { validateStack } from "../../src/core/stack.js";
import { fail, ok, unwrap } from "../../src/core/errors.js";

const composeStack = () =>
  unwrap(
    validateStack({
    schemaVersion: "0.1",
    id: "t-compose",
    name: "Compose Stack",
    tagline: "one model card, one sink",
    allowHosts: [],
    vars: [],
    cards: [
      {
        id: "write",
        title: "Write It",
        desc: "Ask the model for one sentence.",
        kind: "compose",
        inputs: [{ name: "claim", label: "Claim", type: "string", required: true }],
        outputs: [{ name: "summary", label: "Summary", type: "string", required: true }],
        body: {
          prompt: "Summarise this claim in one sentence: {{claim}}",
          outputSchema: {
            type: "object",
            properties: { summary: { type: "string", maxLength: 80 } },
            required: ["summary"],
            additionalProperties: false,
          },
          maxRetries: 2,
        },
      },
      {
        id: "sink",
        title: "Print It",
        desc: "Present the sentence.",
        kind: "render",
        inputs: [{ name: "summary", label: "Summary", type: "string", required: true }],
        outputs: [],
        body: { as: "markdown", title: "Note", prose: ["summary"] },
      },
    ],
    links: [{ from: "write.summary", to: "sink.summary" }],
    }),
  );

const adaptersWith = (llm: LlmAdapter): Adapters => ({
  http: {
    async request() {
      throw new Error("http must not be called in this test");
    },
  },
  file: {
    async read() {
      throw new Error("file must not be called in this test");
    },
  },
  llm,
});

const args = { claim: "revenue grew fifteen percent" };

describe("compose card: the model must keep its contract", () => {
  it("retries to the limit and fails with E_LLM_SCHEMA when every answer violates the schema", async () => {
    let calls = 0;
    const llm: LlmAdapter = {
      id: "test/bad-json",
      async complete() {
        calls += 1;
        return ok({ nope: true });
      },
    };
    const result = await runStack(composeStack(), args, adaptersWith(llm));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.ok).toBe(false);
    const step = result.value.steps.find((s) => s.cardId === "write");
    expect(step?.status).toBe("failed");
    expect(step?.code).toBe("E_LLM_SCHEMA");
    expect(step?.message).toContain("3 time(s)");
    expect(calls).toBe(3);
  });

  it("counts the tokens the endpoint reported, not the character estimate", async () => {
    const llm: LlmAdapter = {
      id: "test/usage",
      get usage() {
        return { promptTokens: 12, completionTokens: 8 };
      },
      async complete() {
        return ok({ summary: "revenue grew 15% year on year" });
      },
    };
    const result = await runStack(composeStack(), args, adaptersWith(llm));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const step = result.value.steps.find((s) => s.cardId === "write");
    expect(step?.tokens).toBe(20);
    expect(result.value.tokens).toBe(20);
  });

  it("keeps the upstream error code when the endpoint fails, instead of renaming it", async () => {
    let calls = 0;
    const llm: LlmAdapter = {
      id: "test/upstream-down",
      async complete() {
        calls += 1;
        return fail("E_UPSTREAM", "model endpoint returned 503");
      },
    };
    const result = await runStack(composeStack(), args, adaptersWith(llm));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.ok).toBe(false);
    const step = result.value.steps.find((s) => s.cardId === "write");
    expect(step?.status).toBe("failed");
    expect(step?.code).toBe("E_UPSTREAM");
    expect(step?.message).toContain("503");
    expect(calls).toBe(3);
  });
});
