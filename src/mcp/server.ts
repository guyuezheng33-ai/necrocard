import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { lastOutputs, runStack, type Adapters } from "../core/engine.js";
import { fieldsObjectSchema, exampleForFields } from "../core/schema.js";
import { assignToolNames } from "../core/slug.js";
import { isToolShaped, type Card, type JsonSchema, type Stack } from "../core/types.js";

export const MANIFEST_TOOL = "necrocard_manifest";

interface ToolInputSchema {
  readonly type: "object";
  readonly properties: Record<string, object>;
  readonly required: string[];
  readonly additionalProperties: boolean;
  readonly title?: string;
}

export interface ToolDescriptor {
  readonly name: string;
  readonly cardId: string | null;
  readonly description: string;
  readonly inputSchema: ToolInputSchema;
}

function toInputSchema(schema: JsonSchema, title: string): ToolInputSchema {
  const props = schema.properties;
  const required = schema.required;
  return {
    type: "object",
    properties: props !== null && typeof props === "object" ? (props as Record<string, object>) : {},
    required: Array.isArray(required) ? required.filter((v): v is string => typeof v === "string") : [],
    additionalProperties: false,
    title,
  };
}

function cardInputs(card: Card): ToolInputSchema {
  return toInputSchema(fieldsObjectSchema(card.inputs, card.title), card.title);
}

/** One tool per tool-shaped card, plus the manifest. Deterministic order. */
export function buildToolList(stack: Stack): ToolDescriptor[] {
  const toolCards = stack.cards.filter(isToolShaped);
  const names = assignToolNames(stack.id, toolCards.map((c) => c.title));
  const tools: ToolDescriptor[] = toolCards.map((card, index) => ({
    name: names[index] ?? `card_${index}`,
    cardId: card.id,
    description: `${card.desc} Calling this card also runs the cards it depends on.`,
    inputSchema: cardInputs(card),
  }));
  tools.push({
    name: MANIFEST_TOOL,
    cardId: null,
    description: `List every card in "${stack.name}", its inputs, outputs and the recommended call order.`,
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false, title: "Necrocard manifest" },
  });
  return tools;
}

function cardPage(stack: Stack, card: Card): string {
  const inputs = card.inputs.map((f) => `| \`${f.name}\` | ${f.type} | ${f.required ? "yes" : "no"} | ${f.desc ?? f.label} |`).join("\n");
  const outputs = card.outputs.map((f) => `| \`${f.name}\` | ${f.type} | ${f.desc ?? f.label} |`).join("\n");
  const deps = (stack.links ?? [])
    .filter((l) => l.to.startsWith(`${card.id}.`))
    .map((l) => `- \`${l.from}\` → \`${l.to}\``)
    .join("\n");
  const example = JSON.stringify(exampleForFields(card.inputs), null, 2);
  return [
    `# ${card.title}`,
    "",
    `${card.kind} card · id \`${card.id}\``,
    "",
    card.desc,
    "",
    "## Inputs",
    inputs === "" ? "_none_" : "| name | type | required | description |\n| --- | --- | --- | --- |\n" + inputs,
    "",
    "## Outputs",
    outputs === "" ? "_presentation only_" : "| name | type | description |\n| --- | --- | --- |\n" + outputs,
    "",
    "## Example call",
    "```json",
    example,
    "```",
    ...(deps === "" ? [] : ["", "## Depends on", deps]),
    "",
  ].join("\n");
}

function errorPayload(code: string, message: string, hint?: string, card?: string): string {
  return JSON.stringify({ code, message, ...(hint === undefined ? {} : { hint }), ...(card === undefined ? {} : { card }) }, null, 2);
}

function textResult(text: string, isError = false): { content: { type: "text"; text: string }[]; isError?: boolean } {
  return isError ? { content: [{ type: "text", text }], isError: true } : { content: [{ type: "text", text }] };
}

export function createNecroServer(stack: Stack, adapters: Adapters): Server {
  const tools = buildToolList(stack);
  const byName = new Map(tools.map((t) => [t.name, t]));
  const byCard = new Map(stack.cards.map((c) => [c.id, c]));

  const server = new Server(
    { name: `necrocard:${stack.id}`, version: "0.1.0" },
    { capabilities: { tools: {}, resources: {} }, instructions: `${stack.name} — ${stack.tagline}. Call ${MANIFEST_TOOL} first to see every card.` },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: { readOnlyHint: true, idempotentHint: false },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = request.params.name;
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;
    try {
      const tool = byName.get(name);
      if (!tool) {
        return textResult(
          errorPayload("E_NOT_FOUND", `no tool named '${name}'`, `available tools: ${tools.map((t) => t.name).join(", ")}`),
          true,
        );
      }
      if (tool.cardId === null) {
        return textResult(
          JSON.stringify(
            {
              stack: { id: stack.id, name: stack.name, tagline: stack.tagline },
              vars: stack.vars.map((v) => ({ name: v.name, type: v.type, required: v.required, default: v.default })),
              cards: stack.cards.map((c) => ({
                id: c.id,
                title: c.title,
                kind: c.kind,
                tool: isToolShaped(c) ? (tools.find((t) => t.cardId === c.id)?.name ?? null) : null,
                inputs: c.inputs.map((i) => `${i.name}:${i.type}${i.required ? "!" : ""}`),
                outputs: c.outputs.map((o) => `${o.name}:${o.type}`),
              })),
              recommendedCall: tools.find((t) => t.cardId !== null)?.name ?? null,
            },
            null,
            2,
          ),
        );
      }

      // Agents must never be silently ignored: unknown keys are rejected, not dropped.
      // Stack vars are accepted on every tool, because they parameterise the whole stack.
      const accepted = [...Object.keys(tool.inputSchema.properties), ...stack.vars.map((v) => v.name)];
      for (const key of Object.keys(args)) {
        if (!accepted.includes(key)) {
          return textResult(
            errorPayload(
              "E_SCHEMA",
              `unknown argument '${key}'`,
              accepted.length === 0 ? "this card takes no arguments" : `this card accepts: ${accepted.join(", ")}`,
              tool.cardId,
            ),
            true,
          );
        }
      }

      const result = await runStack(stack, args, adapters, { until: tool.cardId });      if (!result.ok) return textResult(errorPayload(result.code, result.message, result.hint, tool.cardId), true);

      const failed = result.value.steps.find((s) => s.status === "failed");
      if (failed) {
        return textResult(errorPayload(failed.code ?? "E_INTERNAL", failed.message ?? "card failed", failed.hint, failed.cardId), true);
      }
      const source = [...result.value.steps].reverse().find((s) => s.source !== undefined)?.source;
      return textResult(
        JSON.stringify(
          {
            result: lastOutputs(result.value),
            ...(source === undefined ? {} : { source }),
            runId: result.value.runId,
            ms: result.value.ms,
            tokens: result.value.tokens,
            steps: result.value.steps.map((s) => ({ card: s.cardId, status: s.status, ms: s.ms })),
          },
          null,
          2,
        ),
      );
    } catch (error) {
      return textResult(errorPayload("E_INTERNAL", error instanceof Error ? error.message : String(error)), true);
    }
  });

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: stack.cards.map((card) => ({
      uri: `necrocard://${stack.id}/${card.id}`,
      name: card.title,
      description: `${card.kind} card — ${card.desc}`,
      mimeType: "text/markdown",
    })),
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const prefix = `necrocard://${stack.id}/`;
    const uri = request.params.uri;
    if (!uri.startsWith(prefix)) throw new Error(`unknown resource '${uri}'`);
    const card = byCard.get(uri.slice(prefix.length));
    if (!card) throw new Error(`unknown card in '${uri}'`);
    return { contents: [{ uri, mimeType: "text/markdown", text: cardPage(stack, card) }] };
  });

  return server;
}
