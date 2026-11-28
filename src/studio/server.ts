import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFileAdapter } from "../adapters/file.js";
import { createHttpAdapter } from "../adapters/http.js";
import { createFixtureAdapter, llmFromEnv } from "../adapters/llm.js";
import { lastOutputs, runStack, type Adapters } from "../core/engine.js";
import { parseStack } from "../core/stack.js";
import { buildToolList } from "../mcp/server.js";
import { validateDraft } from "./draft.js";
import type { Card, Stack } from "../core/types.js";
import type { DraftStack } from "./draft.js";

const PAGE = fileURLToPath(new URL("./page.html", import.meta.url));
const CODEC = fileURLToPath(new URL("./share-codec.cjs", import.meta.url));
const MAX_BODY = 64 * 1024;
const CODEC_MARKER = "<!--__SHARE_CODEC__-->";

/** The page ships with a marker; the share codec is injected verbatim so the browser and the
 *  unit tests run the exact same code. A missing marker is a build error, not a silent fallback. */
export function pageWithCodec(): string {
  const html = readFileSync(PAGE, "utf8");
  if (!html.includes(CODEC_MARKER)) throw new Error("page.html shape changed: share codec marker not found");
  return html.replace(CODEC_MARKER, `<script>\n${readFileSync(CODEC, "utf8")}\n</script>`);
}

export interface StudioOptions {
  readonly rootDir: string;
  readonly live?: boolean;
  readonly port?: number;
  readonly host?: string;
}

interface CardSummary {
  readonly id: string;
  readonly index: number;
  readonly title: string;
  readonly kind: Card["kind"];
  readonly desc: string;
  readonly tool: string | null;
  readonly inputs: { name: string; type: string; required: boolean }[];
  readonly outputs: { name: string; type: string }[];
  readonly ui?: { x: number; y: number; w: number; h: number };
}

function examplesDir(rootDir: string): string {
  return path.join(rootDir, "examples");
}

/** Only files inside examples/ can be loaded — the studio never reads arbitrary paths. */
function resolveStackPath(rootDir: string, requested: string): string | null {
  const dir = examplesDir(rootDir);
  const absolute = path.resolve(dir, requested);
  const rel = path.relative(dir, absolute);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  if (!absolute.endsWith(".json")) return null;
  return absolute;
}

export function loadStackFile(file: string): Stack | null {
  try {
    const parsed = parseStack(readFileSync(file, "utf8"));
    return parsed.ok ? parsed.value : null;
  } catch {
    return null;
  }
}

export function listStacks(rootDir: string): { path: string; id: string; name: string; tagline: string; cards: number }[] {
  const dir = examplesDir(rootDir);
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".stack.json"));
  } catch {
    return [];
  }
  const out: { path: string; id: string; name: string; tagline: string; cards: number }[] = [];
  for (const file of files.sort()) {
    const stack = loadStackFile(path.join(dir, file));
    if (stack) out.push({ path: file, id: stack.id, name: stack.name, tagline: stack.tagline, cards: stack.cards.length });
  }
  return out;
}

export function manifestOf(stack: Stack): Record<string, unknown> {
  const tools = buildToolList(stack);
  const toolOf = (cardId: string) => tools.find((t) => t.cardId === cardId)?.name ?? null;
  const cards: CardSummary[] = stack.cards.map((card, index) => ({
    id: card.id,
    index,
    title: card.title,
    kind: card.kind,
    desc: card.desc,
    tool: toolOf(card.id),
    inputs: card.inputs.map((f) => ({ name: f.name, type: f.type, required: f.required })),
    outputs: card.outputs.map((f) => ({ name: f.name, type: f.type })),
    ...(card.ui === undefined ? {} : { ui: card.ui }),
  }));
  return {
    id: stack.id,
    name: stack.name,
    tagline: stack.tagline,
    vars: stack.vars.map((v) => ({ name: v.name, type: v.type, required: v.required, ...(v.default === undefined ? {} : { default: v.default }), ...(v.enum === undefined ? {} : { enum: v.enum }) })),
    cards,
    tools: tools.map((t) => ({ name: t.name, cardId: t.cardId })),
  };
}

export function cardPage(stack: Stack, card: Card): string {
  const tool = buildToolList(stack).find((t) => t.cardId === card.id)?.name ?? "(presentation only)";
  return [
    `# ${card.title}`,
    "",
    `${card.kind} card · id \`${card.id}\` · tool \`${tool}\``,
    "",
    card.desc,
    "",
    "## Inputs",
    card.inputs.length === 0
      ? "_none_"
      : card.inputs.map((f) => `- \`${f.name}\` (${f.type}${f.required ? ", required" : ""}) — ${f.desc ?? f.label}`).join("\n"),
    "",
    "## Outputs",
    card.outputs.length === 0
      ? "_presentation only_"
      : card.outputs.map((f) => `- \`${f.name}\` (${f.type}) — ${f.desc ?? f.label}`).join("\n"),
  ].join("\n");
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body, null, 2);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(text);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: string[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error("body too large");
    chunks.push(String(chunk));
  }
  return chunks.length === 0 ? {} : JSON.parse(chunks.join(""));
}

export function adaptersFor(rootDir: string, live: boolean): Adapters {
  return {
    http: createHttpAdapter(),
    file: createFileAdapter(rootDir),
    llm: live ? (llmFromEnv(process.env) ?? createFixtureAdapter()) : createFixtureAdapter(),
  };
}

/** The exact JSON body `POST /api/run` answers with — reused by the static exporter so the
 *  snapshot can never drift from the live server. */
export async function runResponse(
  stack: Stack,
  args: Record<string, unknown>,
  adapters: Adapters,
  until?: string,
): Promise<Record<string, unknown>> {
  const record = await runStack(stack, args, adapters, until === undefined ? {} : { until });
  if (!record.ok) return { ok: false, code: record.code, message: record.message, hint: record.hint };
  const failed = record.value.steps.find((s) => s.status === "failed");
  return {
    ok: true,
    record: {
      runId: record.value.runId,
      stackId: record.value.stackId,
      ms: record.value.ms,
      tokens: record.value.tokens,
      ok: record.value.ok,
      steps: record.value.steps.map((s) => ({
        card: s.cardId,
        status: s.status,
        ms: s.ms,
        ...(s.outputs === undefined ? {} : { outputs: s.outputs }),
        ...(s.code === undefined ? {} : { code: s.code }),
        ...(s.message === undefined ? {} : { message: s.message }),
        ...(s.hint === undefined ? {} : { hint: s.hint }),
      })),
    },
    llm: adapters.llm.id,
    ...(failed === undefined
      ? { result: lastOutputs(record.value) }
      : { error: { code: failed.code, message: failed.message, hint: failed.hint, card: failed.cardId } }),
  };
}

export function createStudioServer(options: StudioOptions): Server {
  const rootDir = options.rootDir;
  const live = options.live === true;

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(pageWithCodec());
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/stacks") {
        json(res, 200, { stacks: listStacks(rootDir) });
        return;
      }

      if (req.method === "GET" && (url.pathname === "/api/stack" || url.pathname === "/api/card")) {
        const file = resolveStackPath(rootDir, url.searchParams.get("path") ?? "");
        if (!file) return json(res, 400, { ok: false, code: "E_PATH", message: "stack path must be a .json file inside examples/" });
        const stack = loadStackFile(file);
        if (!stack) return json(res, 422, { ok: false, code: "E_SCHEMA", message: `${path.basename(file)} does not validate` });
        if (url.pathname === "/api/stack") {
          json(res, 200, manifestOf(stack));
          return;
        }
        const cardId = url.searchParams.get("card") ?? "";
        const card = stack.cards.find((c) => c.id === cardId);
        if (!card) return json(res, 404, { ok: false, code: "E_NOT_FOUND", message: `no card '${cardId}'` });
        json(res, 200, { card: card.id, markdown: cardPage(stack, card) });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/source") {
        const file = resolveStackPath(rootDir, url.searchParams.get("path") ?? "");
        if (!file) return json(res, 400, { ok: false, code: "E_PATH", message: "stack path must be a .json file inside examples/" });
        const stack = loadStackFile(file);
        if (!stack) return json(res, 422, { ok: false, code: "E_SCHEMA", message: `${path.basename(file)} does not validate` });
        json(res, 200, stack);
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/manifest") {
        const body = (await readBody(req)) as { stack?: unknown };
        const draft = body.stack as DraftStack | undefined;
        if (!draft) return json(res, 400, { ok: false, error: { code: "E_SCHEMA", message: "request must include stack" } });
        const validation = validateDraft(draft);
        if (!validation.ok) return json(res, 422, { ok: false, error: validation.error });
        json(res, 200, manifestOf(draft as unknown as Stack));
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/card-page") {
        const body = (await readBody(req)) as { stack?: unknown; card?: string };
        const draft = body.stack as DraftStack | undefined;
        if (!draft) return json(res, 400, { ok: false, error: { code: "E_SCHEMA", message: "request must include stack" } });
        const validation = validateDraft(draft);
        if (!validation.ok) return json(res, 422, { ok: false, error: validation.error });
        const stack = draft as unknown as Stack;
        const card = stack.cards.find((c) => c.id === body.card);
        if (!card) return json(res, 404, { ok: false, code: "E_NOT_FOUND", message: `no card '${body.card}'` });
        json(res, 200, { card: card.id, markdown: cardPage(stack, card) });
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/run") {
        const body = (await readBody(req)) as { path?: string; args?: Record<string, unknown>; until?: string };
        const file = resolveStackPath(rootDir, body.path ?? "");
        if (!file) return json(res, 400, { ok: false, code: "E_PATH", message: "stack path must be a .json file inside examples/" });
        const stack = loadStackFile(file);
        if (!stack) return json(res, 422, { ok: false, code: "E_SCHEMA", message: `${path.basename(file)} does not validate` });
        if (body.until !== undefined && !stack.cards.some((c) => c.id === body.until)) {
          return json(res, 404, { ok: false, code: "E_NOT_FOUND", message: `no card '${body.until}'` });
        }
        const adapters = adaptersFor(rootDir, live);
        json(res, 200, await runResponse(stack, body.args ?? {}, adapters, body.until));
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/validate") {
        const body = (await readBody(req)) as { stack?: unknown };
        const draft = body.stack as DraftStack | undefined;
        if (!draft) return json(res, 400, { ok: false, error: { code: "E_SCHEMA", message: "request must include stack" } });
        const result = validateDraft(draft);
        if (result.ok && result.value) {
          json(res, 200, { ok: true, cards: result.value.cards, tools: result.value.tools, error: null });
        } else {
          json(res, 200, { ok: false, error: result.error });
        }
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/run-draft") {
        const body = (await readBody(req)) as { stack?: unknown; args?: Record<string, unknown>; until?: string };
        const draft = body.stack as DraftStack | undefined;
        if (!draft) return json(res, 400, { ok: false, code: "E_SCHEMA", message: "request must include stack" });
        const validation = validateDraft(draft);
        if (!validation.ok) {
          return json(res, 422, { ok: false, error: validation.error });
        }
        // Cast the draft to a full Stack (validateDraft ensures it's valid).
        const stack = draft as unknown as Stack;
        if (body.until !== undefined && !stack.cards.some((c) => c.id === body.until)) {
          return json(res, 404, { ok: false, code: "E_NOT_FOUND", message: `no card '${body.until}'` });
        }
        const adapters = adaptersFor(rootDir, live);
        json(res, 200, await runResponse(stack, body.args ?? {}, adapters, body.until));
        return;
      }

      json(res, 404, { ok: false, code: "E_NOT_FOUND", message: `no route ${req.method} ${url.pathname}` });
    } catch (error) {
      json(res, 500, { ok: false, code: "E_INTERNAL", message: error instanceof Error ? error.message : String(error) });
    }
  });
}

export async function startStudio(options: StudioOptions): Promise<Server> {
  const server = createStudioServer(options);
  const port = options.port ?? 4173;
  const host = options.host ?? "127.0.0.1";
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  return server;
}
