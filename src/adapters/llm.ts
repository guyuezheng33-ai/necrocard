import { fail, ok, type Result } from "../core/errors.js";
import type { LlmAdapter } from "../core/engine.js";
import type { JsonSchema } from "../core/types.js";

const CANNED: Record<string, string> = {
  thesis:
    "Revenue keeps compounding while R&D intensity holds flat, so the margin story is scale rather than invention. Growth, not mix, is the only figure that moved.",
  risk: "These figures cannot show demand elasticity, channel mix, or competitor pricing. Read them as arithmetic, not as a forecast.",
  diagnosis:
    "Dry beds cluster on the south row after the last cycle. The worst bed sits well under threshold, so root-zone moisture, not the schedule, is the problem.",
  reading:
    "One town and one month of registrations is a screening sample, not the market. Read the median and the within-budget share as a pair: when the flat-type mix shifts, both move without any price change.",
};

const CANNED_LISTS: Record<string, string[]> = {
  evidence: [
    "Revenue grew year over year while R&D intensity stayed flat, so operating leverage did the work.",
    "Only the totals are measured here; the mix behind them is invisible.",
  ],
  action: ["Run a short drip on the flagged beds tonight, then re-check moisture at 06:00.", "Skip the north row; it is still above threshold."],
  signals: [
    "Compare the four-room median against the whole-slice median before judging a listing.",
    "Re-run with a lower budget to see how fast the within-budget share shrinks.",
  ],
};

function firstEnumValue(schema: JsonSchema): string | undefined {
  if (!Array.isArray(schema.enum)) return undefined;
  const first = schema.enum.find((v): v is string => typeof v === "string");
  return first;
}

/**
 * Deterministic stand-in for a model. Used by `--dry-run` and by judges with no
 * API key: every other card still executes for real, only the prose is canned.
 */
export function synthesize(schema: JsonSchema, name = "value"): unknown {
  const type = typeof schema.type === "string" ? schema.type : "string";
  if (type === "object") {
    const props = schema.properties;
    if (props === null || typeof props !== "object") return {};
    const out: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(props as Record<string, unknown>)) {
      if (raw === null || typeof raw !== "object") continue;
      out[key] = synthesize(raw as JsonSchema, key);
    }
    return out;
  }
  if (type === "array") {
    const enumFallback = firstEnumValue(schema);
    if (enumFallback) return [enumFallback];
    const items = (schema.items ?? { type: "string" }) as JsonSchema;
    const min = typeof schema.minItems === "number" ? schema.minItems : 2;
    const max = typeof schema.maxItems === "number" ? schema.maxItems : Math.max(min, 3);
    const canned = CANNED_LISTS[name];
    if (canned) return canned.slice(0, Math.min(max, Math.max(min, canned.length)));
    const count = Math.min(max, Math.max(min, 2));
    return Array.from({ length: count }, (_, i) => synthesize(items, `${name}_${i + 1}`));
  }
  if (type === "number" || type === "integer") {
    const min = typeof schema.minimum === "number" ? schema.minimum : 1;
    return type === "integer" ? Math.ceil(min) : min;
  }
  if (type === "boolean") return false;
  const enumValue = firstEnumValue(schema);
  if (enumValue !== undefined) return enumValue;
  const canned = CANNED[name];
  if (canned) {
    const maxLength = typeof schema.maxLength === "number" ? schema.maxLength : undefined;
    return maxLength !== undefined && canned.length > maxLength ? canned.slice(0, maxLength) : canned;
  }
  return `(${name})`;
}

export function createFixtureAdapter(model = "fixture/deterministic"): LlmAdapter {
  return {
    id: model,
    async complete(req) {
      return ok(synthesize(req.schema));
    },
  };
}

interface ChatResponse {
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface OpenAiConfig {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

/** Any OpenAI-compatible endpoint. The engine owns retries; this only does one call. */
export function createOpenAiAdapter(config: OpenAiConfig): LlmAdapter {
  const fetchImpl = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? 60_000;
  let lastUsage: { readonly promptTokens: number; readonly completionTokens: number } | undefined;
  return {
    id: `openai:${config.model}`,
    get usage() {
      return lastUsage;
    },
    async complete(req): Promise<Result<unknown>> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(`${config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify({
            model: config.model,
            temperature: req.temperature ?? 0.2,
            max_tokens: req.maxTokens ?? 800,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content: `Return ONLY a JSON object that validates against this JSON Schema. No prose, no markdown fence.\n${JSON.stringify(req.schema)}`,
              },
              { role: "user", content: req.prompt },
            ],
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          return fail("E_UPSTREAM", `model endpoint returned ${response.status}`, { hint: "check base URL, key and model name" });
        }
        const body = (await response.json()) as ChatResponse;
        if (body.usage) {
          lastUsage = {
            promptTokens: body.usage.prompt_tokens ?? 0,
            completionTokens: body.usage.completion_tokens ?? 0,
          };
        }
        const content = body.choices?.[0]?.message?.content;
        if (typeof content !== "string" || content.trim() === "") {
          return fail("E_LLM_SCHEMA", "model returned an empty message");
        }
        const cleaned = content.replace(/^```(?:json)?/m, "").replace(/```$/m, "").trim();
        try {
          return ok(JSON.parse(cleaned));
        } catch {
          return fail("E_LLM_SCHEMA", "model returned non-JSON content", { hint: "strengthen the system prompt or lower temperature" });
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return fail("E_TIMEOUT", `model did not answer within ${timeoutMs}ms`);
        return fail("E_UPSTREAM", `model call failed: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Reads live-model settings from the environment; returns undefined when absent. */
export function llmFromEnv(env: NodeJS.ProcessEnv): LlmAdapter | undefined {
  const apiKey = env.OPENAI_API_KEY ?? env.NECROCARD_LLM_KEY;
  const baseUrl = env.OPENAI_BASE_URL ?? env.NECROCARD_LLM_BASE_URL;
  const model = env.NECROCARD_LLM_MODEL ?? env.OPENAI_MODEL ?? "gpt-4o-mini";
  if (!apiKey || !baseUrl) return undefined;
  return createOpenAiAdapter({ apiKey, baseUrl, model });
}
