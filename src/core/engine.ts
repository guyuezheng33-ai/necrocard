import { evaluateMap } from "./dsl.js";
import { fail, ok, type Result } from "./errors.js";
import { fieldsObjectSchema, isValidAgainst, validateArgs } from "./schema.js";
import { order } from "./stack.js";
import type { Card, JsonSchema, RunRecord, RunStep, Stack } from "./types.js";

export interface FetchResult {
  readonly text: string;
  readonly source: string;
}

export interface HttpAdapter {
  request(req: {
    url: string;
    method: "GET" | "POST";
    headers?: Record<string, string>;
    body?: string;
    contentType?: string;
    maxBytes: number;
    allowHosts: readonly string[];
    timeoutMs: number;
  }): Promise<Result<FetchResult>>;
}

export interface FileAdapter {
  read(path: string, maxBytes: number): Promise<Result<FetchResult>>;
}

export interface LlmAdapter {
  readonly id: string;
  /**
   * Token counts of the last call, when the endpoint reports them. The engine prefers this over
   * its character-based estimate, so the run budget is checked against what was actually billed.
   */
  readonly usage?: { readonly promptTokens: number; readonly completionTokens: number };
  complete(req: {
    prompt: string;
    schema: JsonSchema;
    temperature?: number;
    maxTokens?: number;
    model?: string;
  }): Promise<Result<unknown>>;
}

export interface Adapters {
  readonly http: HttpAdapter;
  readonly file: FileAdapter;
  readonly llm: LlmAdapter;
  readonly clock?: () => Date;
  readonly runId?: () => string;
}

export const MAX_RUN_TOKENS = 12_000;
const DEFAULT_MAX_BYTES = 8_388_608;
const FETCH_TIMEOUT_MS = 15_000;

/* ------------------------------ templates ------------------------------ */

const TEMPLATE_RE = /\{\{\s*([^}]+?)\s*\}\}/g;
const PADDED_RE = /^padded\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*,\s*(\d{1,4})\s*\)$/;

const FILTER_RE = /^(money|pct|fixed|int|num)\(([A-Za-z_][A-Za-z0-9_]*)(?:,\s*([0-9]+))?\)$/;

function groupThousands(n: number, digits: number): string {
  const fixed = n.toFixed(digits);
  const negative = fixed.startsWith("-");
  const body = negative ? fixed.slice(1) : fixed;
  const [intPart, fracPart] = body.split(".");
  const grouped = (intPart as string).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}${fracPart ? `.${fracPart}` : ""}`;
}

function applyFilter(fn: string, value: unknown, digits: number | undefined): Result<string> {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))
        ? Number(value)
        : undefined;
  if (numeric === undefined) {
    return fail("E_TYPE", `${fn}() expects a number, got ${typeof value}`, { hint: "format filters only accept numeric fields" });
  }
  const d = digits ?? (fn === "int" ? 0 : 2);
  switch (fn) {
    case "money": {
      const abs = Math.abs(numeric);
      if (abs >= 1e9) return ok(`${numeric < 0 ? "-" : ""}$${(abs / 1e9).toFixed(2)}B`);
      if (abs >= 1e6) return ok(`${numeric < 0 ? "-" : ""}$${(abs / 1e6).toFixed(2)}M`);
      if (abs >= 1e3) return ok(`${numeric < 0 ? "-" : ""}$${(abs / 1e3).toFixed(2)}K`);
      return ok(`${numeric < 0 ? "-" : ""}$${abs.toFixed(0)}`);
    }
    case "pct":
      return ok(`${numeric.toFixed(d)}%`);
    case "fixed":
      return ok(numeric.toFixed(d));
    case "int":
      return ok(groupThousands(numeric, 0));
    case "num":
      return ok(groupThousands(numeric, d));
    default:
      return fail("E_SCHEMA", `unknown render format '${fn}'`, { hint: "allowed: money, pct, fixed, int, num" });
  }
}

export function renderTemplate(template: string, scope: Readonly<Record<string, unknown>>): Result<string> {
  const problems: string[] = [];
  const out = template.replace(TEMPLATE_RE, (_match: string, raw: string) => {
    const expr = raw.trim();
    const filter = FILTER_RE.exec(expr);
    if (filter) {
      const name = filter[2] as string;
      const digitsRaw = filter[3];
      const value = scope[name];
      if (value === undefined || value === null) {
        problems.push(name);
        return "";
      }
      if (typeof value === "object") {
        problems.push(`${name} (an ${Array.isArray(value) ? "array" : "object"})`);
        return "";
      }
      const formatted = applyFilter(filter[1] as string, value, digitsRaw === undefined ? undefined : Number(digitsRaw));
      if (!formatted.ok) {
        problems.push(`${name} (${formatted.message})`);
        return "";
      }
      return formatted.value;
    }
    const padded = PADDED_RE.exec(expr);
    if (padded) {
      const name = padded[1] as string;
      const width = Number(padded[2]);
      const value = scope[name];
      if (value === undefined || value === null) {
        problems.push(name);
        return "";
      }
      if (typeof value !== "string" && typeof value !== "number") {
        problems.push(`${name} (not a scalar)`);
        return "";
      }
      return String(value).padStart(width, "0");
    }
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(expr)) {
      problems.push(`{{${expr}}}`);
      return "";
    }
    const value = scope[expr];
    if (value === undefined || value === null) {
      problems.push(expr);
      return "";
    }
    if (typeof value === "object") {
      problems.push(`${expr} (an ${Array.isArray(value) ? "array" : "object"})`);
      return "";
    }
    return String(value);
  });
  if (problems.length > 0) {
    return fail("E_UNDECLARED_REF", `template has no value for: ${problems.join(", ")}`, {
      hint: "provide the field as a card input, a stack var, or a call argument",
    });
  }
  return ok(out);
}

/* --------------------------------- csv --------------------------------- */

/** Minimal RFC4180 reader: quotes, commas, CRLF. Numeric cells are coerced. */
/** Plain decimal literals, optionally in scientific notation. Hex, NaN and Infinity stay strings. */
const NUMERIC_CELL = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function parseCsv(text: string): Result<{ columns: string[]; rows: Record<string, string | number>[] }> {
  const rows: string[][] = [];
  let cell = "";
  let quoted = false;
  let row: string[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === "\"") {
        if (text[i + 1] === "\"") {
          cell += "\"";
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === "\"") {
      quoted = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\r") continue;
    if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  const filtered = rows.filter((r) => r.length > 1 || (r[0] ?? "").trim() !== "");
  const header = filtered[0];
  if (!header || header.length === 0) return fail("E_SCHEMA", "CSV has no header row", { hint: "first line must be column names" });
  const columns = header.map((h) => h.trim());
  if (columns.some((c) => c === "")) return fail("E_SCHEMA", "CSV header has an empty column name");
  const out: Record<string, string | number>[] = [];
  for (const raw of filtered.slice(1)) {
    if (raw.length !== columns.length) return fail("E_SCHEMA", `CSV row ${out.length + 2} has ${raw.length} cells, header has ${columns.length}`);
    const obj: Record<string, string | number> = {};
    columns.forEach((col, idx) => {
      // Cells keep their exact text; only numeric detection looks at the trimmed form.
      const value = raw[idx] ?? "";
      const probe = value.trim();
      obj[col] = NUMERIC_CELL.test(probe) && Number.isFinite(Number(probe)) ? Number(probe) : value;
    });
    out.push(obj);
  }
  return ok({ columns, rows: out });
}

/* -------------------------------- cards -------------------------------- */

interface CardContext {
  readonly stack: Stack;
  readonly vars: Readonly<Record<string, unknown>>;
  readonly adapters: Adapters;
}

type CardResult = { readonly outputs: Record<string, unknown>; readonly source?: string; readonly tokens?: number };

async function runFetch(card: Card & { kind: "fetch" }, args: Record<string, unknown>, ctx: CardContext): Promise<Result<CardResult>> {
  const scope = { ...ctx.vars, ...args };
  const url = renderTemplate(card.body.url, scope);
  if (!url.ok) return url;
  const maxBytes = card.body.maxBytes ?? DEFAULT_MAX_BYTES;
  const target = url.value;

  let fetched: Result<FetchResult>;
  if (target.startsWith("file:")) {
    fetched = await ctx.adapters.file.read(target.slice("file:".length), maxBytes);
  } else {
    const body = card.body.bodyTemplate === undefined ? undefined : renderTemplate(card.body.bodyTemplate, scope);
    if (body && !body.ok) return body;
    fetched = await ctx.adapters.http.request({
      url: target,
      method: card.body.method,
      ...(card.body.headers === undefined ? {} : { headers: card.body.headers }),
      ...(body === undefined ? {} : { body: body.value }),
      ...(card.body.contentType === undefined ? {} : { contentType: card.body.contentType }),
      maxBytes,
      allowHosts: ctx.stack.allowHosts,
      timeoutMs: FETCH_TIMEOUT_MS,
    });
  }
  if (!fetched.ok) return fetched;

  let data: unknown;
  if (card.body.responseType === "json") {
    try {
      data = JSON.parse(fetched.value.text);
    } catch (error) {
      return fail("E_PARSE", `upstream returned invalid JSON: ${String(error)}`, { hint: "check the endpoint or switch responseType to text" });
    }
  } else if (card.body.responseType === "csv") {
    const csv = parseCsv(fetched.value.text);
    if (!csv.ok) return csv;
    data = csv.value;
  } else {
    data = fetched.value.text;
  }
  return ok({ outputs: { data, source: fetched.value.source }, source: fetched.value.source });
}

function runMap(card: Card & { kind: "map" }, args: Record<string, unknown>, ctx: CardContext): Result<CardResult> {
  if (!Object.prototype.hasOwnProperty.call(args, card.body.input)) {
    return fail("E_MISSING_INPUT", `card '${card.id}' needs input '${card.body.input}'`, {
      hint: `connect '${card.body.input}' from an upstream card or pass it as a call argument`,
      card: card.id,
    });
  }
  const computed = evaluateMap(card.body, args[card.body.input], { ...ctx.vars, ...args });
  if (!computed.ok) return fail(computed.code, computed.message, { ...(computed.hint ? { hint: computed.hint } : {}), card: card.id });
  const outputs: Record<string, unknown> = {};
  for (const field of card.outputs) outputs[field.name] = computed.value[field.name];
  return ok({ outputs });
}

async function runCompose(card: Card & { kind: "compose" }, args: Record<string, unknown>, ctx: CardContext): Promise<Result<CardResult>> {
  const scope = { ...ctx.vars, ...args };
  const prompt = renderTemplate(card.body.prompt, scope);
  if (!prompt.ok) return fail(prompt.code, `card '${card.id}': ${prompt.message}`, { ...(prompt.hint ? { hint: prompt.hint } : {}), card: card.id });

  const attempts = (card.body.maxRetries ?? 2) + 1;
  let lastDetail = "the model returned nothing parseable";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const completion = await ctx.adapters.llm.complete({
      prompt: prompt.value,
      schema: card.body.outputSchema,
      ...(card.body.temperature === undefined ? {} : { temperature: card.body.temperature }),
      ...(card.body.maxTokens === undefined ? {} : { maxTokens: card.body.maxTokens }),
      ...(card.body.model === undefined ? {} : { model: card.body.model }),
    });
    if (!completion.ok) {
      if (attempt === attempts) return fail(completion.code, `card '${card.id}': ${completion.message}`, { ...(completion.hint ? { hint: completion.hint } : {}), card: card.id });
      lastDetail = completion.message;
      continue;
    }
    if (isValidAgainst(card.body.outputSchema, completion.value)) {
      const record = completion.value as Record<string, unknown>;
      const outputs: Record<string, unknown> = {};
      for (const field of card.outputs) outputs[field.name] = record[field.name];
      const usage = ctx.adapters.llm.usage;
      const tokens = usage ? usage.promptTokens + usage.completionTokens : Math.ceil(prompt.value.length / 4);
      return ok({ outputs, tokens });
    }
    lastDetail = "output violated outputSchema";
  }
  return fail("E_LLM_SCHEMA", `card '${card.id}' failed schema validation ${attempts} time(s): ${lastDetail}`, {
    hint: "tighten the prompt to name every required field, or relax outputSchema",
    card: card.id,
  });
}

function runRender(card: Card & { kind: "render" }, args: Record<string, unknown>): Result<CardResult> {
  const lines: string[] = [];
  if (card.body.title) lines.push(`## ${card.body.title}`, "");
  const metrics = card.body.metrics ?? [];
  if (metrics.length > 0) {
    lines.push("| metric | value |", "| --- | --- |");
    for (const key of metrics) {
      const fmt = card.body.format?.[key];
      const raw = applyFilter(fmt ?? "", args[key], undefined);
      lines.push(`| ${key} | ${fmt && raw.ok ? raw.value : formatValue(args[key])} |`);
    }
    lines.push("");
  }
  for (const key of card.body.prose ?? []) {
    const value = args[key];
    lines.push(`### ${key}`, "");
    if (Array.isArray(value)) value.forEach((item) => lines.push(`- ${formatValue(item)}`));
    else lines.push(formatValue(value));
    lines.push("");
  }
  for (const key of card.body.fields ?? []) lines.push(`- **${key}**: ${formatValue(args[key])}`);
  return ok({ outputs: { markdown: lines.join("\n").trim() } });
}

function formatValue(value: unknown): string {
  if (value === undefined || value === null) return "—";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(2);
  if (Array.isArray(value)) return value.map(formatValue).join("; ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

async function runCard(card: Card, args: Record<string, unknown>, ctx: CardContext): Promise<Result<CardResult>> {
  switch (card.kind) {
    case "fetch":
      return runFetch(card, args, ctx);
    case "map":
      return runMap(card, args, ctx);
    case "compose":
      return runCompose(card, args, ctx);
    case "render":
      return runRender(card, args);
  }
}

/* -------------------------------- stack -------------------------------- */

export function resolveVars(stack: Stack, provided: Readonly<Record<string, unknown>>): Result<Record<string, unknown>> {
  const vars: Record<string, unknown> = {};
  for (const field of stack.vars) {
    if (Object.prototype.hasOwnProperty.call(provided, field.name)) {
      vars[field.name] = provided[field.name];
      continue;
    }
    if (field.default !== undefined) {
      vars[field.name] = field.default;
      continue;
    }
    if (field.required) {
      return fail("E_MISSING_INPUT", `missing required stack var '${field.name}'`, {
        hint: `pass '${field.name}' (${field.desc ?? field.label}) as a call argument`,
      });
    }
  }
  const schema = fieldsObjectSchema(stack.vars);
  const check = validateArgs(schema, vars, stack.vars);
  return check.ok ? ok(check.value) : check;
}

export interface RunOptions {
  /** Run only the sub-graph that feeds this card, then stop. */
  readonly until?: string;
  readonly maxTokens?: number;
  /**
   * Replay mode. `fetch`/`compose` cards are served from the record instead of
   * calling adapters; `map`/`render` cards are recomputed and compared.
   */
  readonly replay?: { readonly record: RunRecord };
}

/** One recorded value that no longer matches the recomputed value. */
export interface Drift {
  readonly cardId: string;
  /** Dotted path into the step, e.g. `outputs.text` or `outputs.rows[0]`. */
  readonly path: string;
  readonly recorded: unknown;
  readonly recomputed: unknown;
}

export interface ReplayReport {
  readonly cards: readonly { readonly cardId: string; readonly matched: boolean }[];
  readonly drifts: readonly Drift[];
}

const NUMERIC_TOLERANCE = 1e-9;

/** Structural comparison per the replay spec: keys sorted, numbers within 1e-9, strings exact. */
function diffValue(path: string, recorded: unknown, recomputed: unknown, out: { path: string; recorded: unknown; recomputed: unknown }[]): void {
  if (typeof recorded === "number" && typeof recomputed === "number") {
    const bothFinite = Number.isFinite(recorded) && Number.isFinite(recomputed);
    const equal = bothFinite ? Math.abs(recorded - recomputed) <= NUMERIC_TOLERANCE : Object.is(recorded, recomputed);
    if (!equal) out.push({ path, recorded, recomputed });
    return;
  }
  if (Array.isArray(recorded) && Array.isArray(recomputed)) {
    if (recorded.length !== recomputed.length) {
      out.push({ path, recorded, recomputed });
      return;
    }
    for (let i = 0; i < recorded.length; i += 1) diffValue(`${path}[${i}]`, recorded[i], recomputed[i], out);
    return;
  }
  const recObj = recorded !== null && typeof recorded === "object" && !Array.isArray(recorded);
  const newObj = recomputed !== null && typeof recomputed === "object" && !Array.isArray(recomputed);
  if (recObj && newObj) {
    const a = recorded as Record<string, unknown>;
    const b = recomputed as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const key of keys) {
      const hasA = Object.prototype.hasOwnProperty.call(a, key);
      const hasB = Object.prototype.hasOwnProperty.call(b, key);
      // A missing key and a key present with null are different.
      if (hasA !== hasB) {
        out.push({ path: `${path}.${key}`, recorded: hasA ? a[key] : undefined, recomputed: hasB ? b[key] : undefined });
        continue;
      }
      diffValue(`${path}.${key}`, a[key], b[key], out);
    }
    return;
  }
  if (recObj !== newObj || Array.isArray(recorded) !== Array.isArray(recomputed)) {
    out.push({ path, recorded, recomputed });
    return;
  }
  if (recorded !== recomputed) out.push({ path, recorded, recomputed });
}

/** Pure drift between a recorded step's outputs and recomputed outputs for one card. */
export function compareSteps(cardId: string, recorded: RunStep | undefined, recomputedOutputs: Record<string, unknown>): Drift[] {
  const out: { path: string; recorded: unknown; recomputed: unknown }[] = [];
  diffValue("outputs", recorded?.outputs ?? {}, recomputedOutputs, out);
  return out.map((d) => ({ cardId, path: d.path, recorded: d.recorded, recomputed: d.recomputed }));
}

export async function runStack(
  stack: Stack,
  providedArgs: Readonly<Record<string, unknown>>,
  adapters: Adapters,
  options: RunOptions = {},
): Promise<Result<RunRecord>> {
  const vars = resolveVars(stack, providedArgs);
  if (!vars.ok) return vars;

  const ordered = order(stack, options.until);
  if (!ordered.ok) return ordered;

  const startedAt = (adapters.clock ?? (() => new Date()))();
  const runId = (adapters.runId ?? (() => globalThis.crypto.randomUUID()))();
  const budget = options.maxTokens ?? MAX_RUN_TOKENS;

  const byId = new Map(stack.cards.map((card) => [card.id, card]));
  const links = stack.links ?? [];
  const outputsByCard = new Map<string, Record<string, unknown>>();
  const failedCards = new Set<string>();
  const steps: RunStep[] = [];
  let tokens = 0;
  let model: string | undefined;
  const t0 = Date.now();

  const replayRecord = options.replay?.record;
  const recordedById = replayRecord ? new Map(replayRecord.steps.map((s) => [s.cardId, s])) : undefined;

  for (const cardId of ordered.value) {
    const card = byId.get(cardId);
    if (!card) return fail("E_NOT_FOUND", `card '${cardId}' disappeared from the stack`);

    // Upstream values come only from links (explicit), never from name guessing.
    const upstream: Record<string, unknown> = {};
    let upstreamFailed: string | undefined;
    for (const link of links) {
      const [fromCard, fromField] = link.from.split(".");
      const [toCard, toField] = link.to.split(".");
      if (toCard !== cardId || !fromCard || !fromField || !toField) continue;
      if (failedCards.has(fromCard)) {
        upstreamFailed = fromCard;
        continue;
      }
      const outs = outputsByCard.get(fromCard);
      if (outs && Object.prototype.hasOwnProperty.call(outs, fromField)) upstream[toField] = outs[fromField];
    }

    if (upstreamFailed !== undefined) {
      steps.push({ cardId, status: "skipped", ms: 0, code: "E_MISSING_INPUT", message: `upstream '${upstreamFailed}' failed` });
      failedCards.add(cardId);
      continue;
    }

    // Replay mode: fetch/compose cards are served from the record, never from an adapter.
    if (recordedById && (card.kind === "fetch" || card.kind === "compose")) {
      const recorded = recordedById.get(cardId);
      if (!recorded || recorded.status !== "ok") {
        // The original run failed or skipped here; stop at the same point and skip downstream.
        steps.push(
          recorded
            ? { ...recorded, ms: 0 }
            : { cardId, status: "skipped", ms: 0, code: "E_UPSTREAM", message: `no recorded step for '${cardId}'` },
        );
        failedCards.add(cardId);
        continue;
      }
      const servedOutputs = recorded.outputs ?? {};
      outputsByCard.set(cardId, servedOutputs);
      if (card.kind === "compose") model = replayRecord?.model ?? model;
      steps.push({
        cardId,
        status: "ok",
        ms: 0,
        outputs: servedOutputs,
        ...(recorded.source === undefined ? {} : { source: recorded.source }),
        ...(recorded.tokens === undefined ? {} : { tokens: recorded.tokens }),
      });
      continue;
    }

    const args: Record<string, unknown> = {};
    for (const field of card.inputs) {
      if (Object.prototype.hasOwnProperty.call(providedArgs, field.name)) args[field.name] = providedArgs[field.name];
      else if (Object.prototype.hasOwnProperty.call(vars.value, field.name)) args[field.name] = vars.value[field.name];
      else if (Object.prototype.hasOwnProperty.call(upstream, field.name)) args[field.name] = upstream[field.name];
      else if (field.default !== undefined) args[field.name] = field.default;
    }

    const argCheck = validateArgs(fieldsObjectSchema(card.inputs), args, card.inputs, card.id);
    if (!argCheck.ok) {
      steps.push({ cardId, status: "failed", ms: 0, code: argCheck.code, message: argCheck.message, ...(argCheck.hint ? { hint: argCheck.hint } : {}) });
      failedCards.add(cardId);
      continue;
    }

    const startedCard = Date.now();
    if (card.kind === "compose") {
      const requested = card.body.maxTokens;
      if (requested !== undefined && tokens + requested > budget) {
        steps.push({
          cardId,
          status: "failed",
          ms: 0,
          code: "E_BUDGET",
          message: `card '${card.id}' asks for ${requested} tokens but only ${budget - tokens} remain`,
          hint: "lower maxTokens on this card or raise the run budget",
        });
        failedCards.add(cardId);
        continue;
      }
    }
    const result = await runCard(card, argCheck.value, { stack, vars: vars.value, adapters });
    const ms = Date.now() - startedCard;
    if (!result.ok) {
      steps.push({ cardId, status: "failed", ms, code: result.code, message: result.message, ...(result.hint ? { hint: result.hint } : {}) });
      failedCards.add(cardId);
      continue;
    }
    tokens += result.value.tokens ?? 0;
    if (card.kind === "compose") model = adapters.llm.id;
    if (tokens > budget) {
      steps.push({ cardId, status: "failed", ms, code: "E_BUDGET", message: `token budget exceeded (${tokens} > ${budget})`, hint: "lower maxTokens or shorten the prompt" });
      failedCards.add(cardId);
      continue;
    }
    outputsByCard.set(cardId, result.value.outputs);
    steps.push({
      cardId,
      status: "ok",
      ms,
      outputs: result.value.outputs,
      ...(result.value.source === undefined ? {} : { source: result.value.source }),
      ...(result.value.tokens === undefined ? {} : { tokens: result.value.tokens }),
    });
  }

  const record: RunRecord = {
    runId,
    stackId: stack.id,
    startedAt: startedAt.toISOString(),
    args: { ...providedArgs },
    steps,
    ok: steps.length > 0 && steps.every((s) => s.status === "ok"),
    ms: Date.now() - t0,
    tokens,
    ...(model === undefined ? {} : { model }),
  };
  return ok(record);
}

/**
 * Re-execute an archived run with IO and the model served from the record, recompute the pure
 * cards (`map`/`render`) and report per-card drift. Never touches the network.
 */
export async function replayRun(
  stack: Stack,
  record: RunRecord,
  adapters: Adapters,
): Promise<Result<{ record: RunRecord; report: ReplayReport }>> {
  const replayed = await runStack(stack, record.args, adapters, { replay: { record } });
  if (!replayed.ok) return replayed;

  const recordedById = new Map(record.steps.map((s) => [s.cardId, s]));
  const byId = new Map(stack.cards.map((c) => [c.id, c]));
  const cards: { cardId: string; matched: boolean }[] = [];
  const drifts: Drift[] = [];
  for (const step of replayed.value.steps) {
    const card = byId.get(step.cardId);
    // Only map/render cards are recomputed; fetch/compose are served, so they match by construction.
    if (card && (card.kind === "map" || card.kind === "render") && step.status === "ok") {
      const cardDrifts = compareSteps(step.cardId, recordedById.get(step.cardId), step.outputs ?? {});
      drifts.push(...cardDrifts);
      cards.push({ cardId: step.cardId, matched: cardDrifts.length === 0 });
    } else {
      cards.push({ cardId: step.cardId, matched: true });
    }
  }
  return ok({ record: replayed.value, report: { cards, drifts } });
}

/** Outputs of the last successful step — the tool result for an MCP call. */
export function lastOutputs(record: RunRecord): Record<string, unknown> {
  for (let i = record.steps.length - 1; i >= 0; i -= 1) {
    const step = record.steps[i];
    if (step && step.status === "ok" && step.outputs) return step.outputs;
  }
  return {};
}
