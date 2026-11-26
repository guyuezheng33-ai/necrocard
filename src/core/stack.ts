import { checkAssignRefs } from "./dsl.js";
import { stringifyCanonical } from "./canonical.js";
import { fail, ok, type Result } from "./errors.js";
import { FIELD_TYPES, type Card, type Field, type Link, type Stack } from "./types.js";

export const MAX_CARDS = 64;
const ID_RE = /^[a-z0-9][a-z0-9-]{2,31}$/;
const FIELD_NAME_RE = /^[a-z][A-Za-z0-9_]{0,31}$/;
const TOOL_FIELD_NAMES = new Set(["data", "source"]);

function at(path: string): string {
  return path === "" ? "/" : `/${path}`;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function needString(obj: Record<string, unknown>, key: string, path: string): Result<string> {
  const v = obj[key];
  if (typeof v !== "string" || v.trim() === "") return fail("E_SCHEMA", `${at(path)}.${key} must be a non-empty string`);
  return ok(v);
}

function needArray(obj: Record<string, unknown>, key: string, path: string, required = true): Result<unknown[]> {
  const v = obj[key];
  if (v === undefined && !required) return ok([]);
  if (!Array.isArray(v)) return fail("E_SCHEMA", `${at(path)}.${key} must be an array`);
  return ok(v);
}

function validateField(value: unknown, path: string): Result<Field> {
  if (!isRecord(value)) return fail("E_SCHEMA", `${at(path)} must be an object`);
  const name = needString(value, "name", path);
  if (!name.ok) return name;
  if (!FIELD_NAME_RE.test(name.value)) {
    return fail("E_SCHEMA", `${at(path)}.name '${name.value}' must match ${FIELD_NAME_RE.source}`, { hint: "lowercase letters, digits and underscore, starting with a letter" });
  }
  if (!FIELD_TYPES.includes(value.type as never)) {
    return fail("E_SCHEMA", `${at(path)}.type must be one of ${FIELD_TYPES.join(", ")}`, { hint: `got '${String(value.type)}'` });
  }
  if (typeof value.required !== "boolean") return fail("E_SCHEMA", `${at(path)}.required must be true or false`);
  const label = value.label === undefined ? name.value : value.label;
  if (typeof label !== "string" || label.trim() === "") return fail("E_SCHEMA", `${at(path)}.label must be a non-empty string`);

  const field: Field = {
    name: name.value,
    label: label,
    type: value.type as Field["type"],
    required: value.required,
    ...(typeof value.desc === "string" ? { desc: value.desc } : {}),
    ...(value.default === undefined ? {} : { default: value.default }),
    ...(Array.isArray(value.enum) ? { enum: value.enum.filter((v): v is string => typeof v === "string") } : {}),
    ...(typeof value.min === "number" ? { min: value.min } : {}),
    ...(typeof value.max === "number" ? { max: value.max } : {}),
    ...(typeof value.minLength === "number" ? { minLength: value.minLength } : {}),
    ...(typeof value.maxLength === "number" ? { maxLength: value.maxLength } : {}),
  };

  if (value.type === "array") {
    if (value.items === undefined) return fail("E_SCHEMA", `${at(path)}.items is required for an array field`);
    const items = validateField(value.items, `${path}.items`);
    if (!items.ok) return items;
    return ok({ ...field, items: { ...items.value, required: true } });
  }
  if (value.type === "object" && value.props !== undefined) {
    if (!Array.isArray(value.props)) return fail("E_SCHEMA", `${at(path)}.props must be an array`);
    const props: Field[] = [];
    for (let i = 0; i < value.props.length; i += 1) {
      const p = validateField(value.props[i], `${path}.props[${i}]`);
      if (!p.ok) return p;
      props.push(p.value);
    }
    return ok({ ...field, props });
  }
  return ok(field);
}

function validateFields(value: unknown, path: string): Result<Field[]> {
  if (value === undefined) return ok([]);
  if (!Array.isArray(value)) return fail("E_SCHEMA", `${at(path)} must be an array`);
  const fields: Field[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < value.length; i += 1) {
    const field = validateField(value[i], `${path}[${i}]`);
    if (!field.ok) return field;
    if (seen.has(field.value.name)) return fail("E_DUPLICATE_ID", `${at(path)} declares '${field.value.name}' twice`, { hint: "field names must be unique inside a card" });
    seen.add(field.value.name);
    fields.push(field.value);
  }
  return ok(fields);
}

function validateCard(value: unknown, path: string): Result<Card> {
  if (!isRecord(value)) return fail("E_SCHEMA", `${at(path)} must be an object`);
  const id = needString(value, "id", path);
  if (!id.ok) return id;
  if (!ID_RE.test(id.value)) return fail("E_SCHEMA", `${at(path)}.id '${id.value}' must match ${ID_RE.source}`, { hint: "lowercase, digits and dashes, 3-32 chars" });
  const title = needString(value, "title", path);
  if (!title.ok) return title;
  const desc = needString(value, "desc", path);
  if (!desc.ok) return desc;
  const inputs = validateFields(value.inputs, `${path}.inputs`);
  if (!inputs.ok) return inputs;
  const outputs = validateFields(value.outputs, `${path}.outputs`);
  if (!outputs.ok) return outputs;
  if (!isRecord(value.body)) return fail("E_SCHEMA", `${at(path)}.body must be an object`);

  const base = { id: id.value, title: title.value, desc: desc.value, inputs: inputs.value, outputs: outputs.value };
  const ui = isRecord(value.ui) ? value.ui : undefined;
  const uiValue = ui
    ? {
        x: Number(ui.x ?? 0),
        y: Number(ui.y ?? 0),
        w: Number(ui.w ?? 3),
        h: Number(ui.h ?? 2),
      }
    : undefined;
  const withUi = uiValue ? { ...base, ui: uiValue } : base;

  switch (value.kind) {
    case "fetch": {
      const body = value.body;
      const method = body.method;
      if (method !== "GET" && method !== "POST") return fail("E_SCHEMA", `${at(path)}.body.method must be GET or POST`);
      const url = needString(body, "url", `${path}.body`);
      if (!url.ok) return url;
      const responseType = body.responseType;
      if (responseType !== "json" && responseType !== "text" && responseType !== "csv") {
        return fail("E_SCHEMA", `${at(path)}.body.responseType must be json, text or csv`);
      }
      return ok({
        ...withUi,
        kind: "fetch",
        body: {
          method,
          url: url.value,
          responseType,
          ...(isRecord(body.headers) ? { headers: Object.fromEntries(Object.entries(body.headers).filter(([, v]) => typeof v === "string")) as Record<string, string> } : {}),
          ...(typeof body.maxBytes === "number" ? { maxBytes: body.maxBytes } : {}),
          ...(typeof body.bodyTemplate === "string" ? { bodyTemplate: body.bodyTemplate } : {}),
          ...(typeof body.contentType === "string" ? { contentType: body.contentType } : {}),
        },
      });
    }
    case "map": {
      const body = value.body;
      const input = needString(body, "input", `${path}.body`);
      if (!input.ok) return input;
      if (!isRecord(body.select)) return fail("E_SCHEMA", `${at(path)}.body.select must be an object of pipelines`);
      if (!isRecord(body.assign)) return fail("E_SCHEMA", `${at(path)}.body.assign must be an object of expressions`);
      const select: Record<string, unknown[]> = {};
      for (const [name, steps] of Object.entries(body.select)) {
        if (!Array.isArray(steps)) return fail("E_SCHEMA", `${at(path)}.body.select.${name} must be an array of steps`);
        select[name] = steps;
      }
      const assign: Record<string, string> = {};
      for (const [name, expr] of Object.entries(body.assign)) {
        if (typeof expr !== "string") return fail("E_SCHEMA", `${at(path)}.body.assign.${name} must be an expression string`);
        assign[name] = expr;
      }
      return ok({
        ...withUi,
        kind: "map",
        body: { input: input.value, select: select as never, assign },
      });
    }
    case "compose": {
      const body = value.body;
      const prompt = needString(body, "prompt", `${path}.body`);
      if (!prompt.ok) return prompt;
      if (!isRecord(body.outputSchema)) return fail("E_SCHEMA", `${at(path)}.body.outputSchema must be a JSON Schema object`);
      return ok({
        ...withUi,
        kind: "compose",
        body: {
          prompt: prompt.value,
          outputSchema: body.outputSchema,
          ...(typeof body.maxRetries === "number" ? { maxRetries: body.maxRetries } : {}),
          ...(typeof body.temperature === "number" ? { temperature: body.temperature } : {}),
          ...(typeof body.maxTokens === "number" ? { maxTokens: body.maxTokens } : {}),
          ...(typeof body.model === "string" ? { model: body.model } : {}),
        },
      });
    }
    case "render": {
      const body = value.body;
      if (!["markdown", "table", "bars"].includes(String(body.as))) return fail("E_SCHEMA", `${at(path)}.body.as must be markdown, table or bars`);
      if (outputs.value.length > 0) return fail("E_SCHEMA", `${at(path)}.outputs must be empty for a render card`, { hint: "render cards present; they do not produce values" });
      let formats: Record<string, string> | undefined;
      if (body.format !== undefined) {
        if (!isRecord(body.format)) return fail("E_SCHEMA", `${at(path)}.body.format must be an object of field -> format`);
        const picked = pickFormats(body.format, `${at(path)}.body.format`);
        if (!picked.ok) return picked;
        formats = picked.value;
      }
      const metrics = Array.isArray(body.metrics) ? body.metrics.filter((v): v is string => typeof v === "string") : [];
      if (formats) {
        for (const key of Object.keys(formats)) {
          if (!metrics.includes(key)) {
            return fail("E_SCHEMA", `${at(path)}.body.format.${key} is not listed in body.metrics`, { hint: "formats apply to metrics only" });
          }
        }
      }
      return ok({
        ...withUi,
        kind: "render",
        body: {
          as: body.as as "markdown" | "table" | "bars",
          ...(typeof body.title === "string" ? { title: body.title } : {}),
          ...(metrics.length > 0 ? { metrics } : {}),
          ...(Array.isArray(body.prose) ? { prose: body.prose.filter((v): v is string => typeof v === "string") } : {}),
          ...(Array.isArray(body.fields) ? { fields: body.fields.filter((v): v is string => typeof v === "string") } : {}),
          ...(formats ? { format: formats } : {}),
        },
      });
    }
    default:
      return fail("E_SCHEMA", `${at(path)}.kind must be fetch, map, compose or render`, { hint: `got '${String(value.kind)}'` });
  }
}

const RENDER_FORMATS = ["money", "pct", "fixed", "int", "num"] as const;

function pickFormats(value: Record<string, unknown>, at: string): Result<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [key, fmt] of Object.entries(value)) {
    if (typeof fmt !== "string" || !(RENDER_FORMATS as readonly string[]).includes(fmt)) {
      return fail("E_SCHEMA", `${at}.${key} must be one of ${RENDER_FORMATS.join(", ")}`, { hint: `got '${String(fmt)}'` });
    }
    out[key] = fmt;
  }
  return ok(out);
}

function validateLinks(
  value: unknown,
  cardIds: ReadonlySet<string>,
  isOutput: (cardId: string, field: string) => boolean,
  isInput: (cardId: string, field: string) => boolean,
  path: string,
): Result<Link[]> {
  if (value === undefined) return ok([]);
  if (!Array.isArray(value)) return fail("E_SCHEMA", `${at(path)} must be an array`);
  const links: Link[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const raw = value[i];
    const p = `${path}[${i}]`;
    if (!isRecord(raw)) return fail("E_SCHEMA", `${at(p)} must be an object with from/to`);
    const from = needString(raw, "from", p);
    if (!from.ok) return from;
    const to = needString(raw, "to", p);
    if (!to.ok) return to;
    const [fromCard, fromField] = from.value.split(".");
    const [toCard, toField] = to.value.split(".");
    if (!fromCard || !fromField || !toCard || !toField) {
      return fail("E_LINK_MISSING", `${at(p)} must look like 'cardId.field'`, { hint: `got '${from.value}' -> '${to.value}'` });
    }
    if (!cardIds.has(fromCard)) return fail("E_LINK_MISSING", `${at(p)}.from references unknown card '${fromCard}'`);
    if (!cardIds.has(toCard)) return fail("E_LINK_MISSING", `${at(p)}.to references unknown card '${toCard}'`);
    if (!isOutput(fromCard, fromField)) return fail("E_LINK_MISSING", `${at(p)}.from references unknown output '${fromCard}.${fromField}'`);
    if (!isInput(toCard, toField)) return fail("E_LINK_MISSING", `${at(p)}.to references unknown input '${toCard}.${toField}'`);
    links.push({ from: from.value, to: to.value });
  }
  return ok(links);
}

function findCycle(ids: readonly string[], links: readonly Link[]): Result<void> {
  const graph = new Map<string, string[]>();
  ids.forEach((id) => graph.set(id, []));
  for (const link of links) {
    const [fromCard] = link.from.split(".");
    const [toCard] = link.to.split(".");
    if (!fromCard || !toCard) continue;
    const out = graph.get(fromCard);
    if (out && out !== undefined) out.push(toCard);
  }
  const state = new Map<string, 0 | 1 | 2>();
  ids.forEach((id) => state.set(id, 0));
  const visit = (node: string, stack: string[]): Result<void> => {
    const s = state.get(node) ?? 0;
    if (s === 1) return fail("E_CYCLE", `stack has a cycle: ${[...stack, node].join(" -> ")}`, { hint: "remove one link so the cards form a DAG" });
    if (s === 2) return ok(undefined);
    state.set(node, 1);
    for (const next of graph.get(node) ?? []) {
      const res = visit(next, [...stack, node]);
      if (!res.ok) return res;
    }
    state.set(node, 2);
    return ok(undefined);
  };
  for (const id of ids) {
    const res = visit(id, []);
    if (!res.ok) return res;
  }
  return ok(undefined);
}

/** Full structural + graph validation. Everything a "save" action must reject. */
export function validateStack(value: unknown): Result<Stack> {
  if (!isRecord(value)) return fail("E_SCHEMA", "stack must be a JSON object");
  if (value.schemaVersion !== "0.1") {
    return fail("E_SCHEMA", `schemaVersion must be "0.1"`, { hint: `got '${String(value.schemaVersion)}'` });
  }
  const id = needString(value, "id", "");
  if (!id.ok) return id;
  if (!ID_RE.test(id.value)) return fail("E_SCHEMA", `id '${id.value}' must match ${ID_RE.source}`);
  const name = needString(value, "name", "");
  if (!name.ok) return name;
  const tagline = needString(value, "tagline", "");
  if (!tagline.ok) return tagline;

  const allowHostsRaw = needArray(value, "allowHosts", "", false);
  if (!allowHostsRaw.ok) return allowHostsRaw;
  const allowHosts: string[] = [];
  for (let i = 0; i < allowHostsRaw.value.length; i += 1) {
    const host = allowHostsRaw.value[i];
    if (typeof host !== "string" || host.trim() === "") return fail("E_SCHEMA", `allowHosts[${i}] must be a hostname string`);
    allowHosts.push(host.trim().toLowerCase());
  }

  const vars = validateFields(value.vars, "vars");
  if (!vars.ok) return vars;

  const cardsRaw = needArray(value, "cards", "");
  if (!cardsRaw.ok) return cardsRaw;
  if (cardsRaw.value.length === 0) return fail("E_SCHEMA", "stack needs at least one card");
  if (cardsRaw.value.length > MAX_CARDS) {
    return fail("E_STACK_TOO_LARGE", `stack has ${cardsRaw.value.length} cards, limit is ${MAX_CARDS}`, { hint: "split the stack into two" });
  }

  const cards: Card[] = [];
  const cardIds = new Set<string>();
  for (let i = 0; i < cardsRaw.value.length; i += 1) {
    const card = validateCard(cardsRaw.value[i], `cards[${i}]`);
    if (!card.ok) return card;
    if (cardIds.has(card.value.id)) return fail("E_DUPLICATE_ID", `card id '${card.value.id}' is used twice`, { hint: "ids must be unique inside a stack" });
    cardIds.add(card.value.id);
    cards.push(card.value);
  }

  const outputsOf = new Map<string, Set<string>>();
  const inputsOf = new Map<string, Set<string>>();
  for (const card of cards) {
    outputsOf.set(card.id, new Set(card.outputs.map((o) => o.name)));
    inputsOf.set(card.id, new Set(card.inputs.map((i) => i.name)));
  }
  const hasOutput = (cardId: string, field: string): boolean => outputsOf.get(cardId)?.has(field) === true;
  const hasInput = (cardId: string, field: string): boolean => inputsOf.get(cardId)?.has(field) === true;

  const links = validateLinks(value.links, cardIds, hasOutput, hasInput, "links");
  if (!links.ok) return links;

  for (const card of cards) {
    if (card.kind === "map") {
      if (!inputsOf.get(card.id)?.has(card.body.input)) {
        return fail("E_SCHEMA", `card '${card.id}': body.input '${card.body.input}' is not a declared input`, { hint: "declare it in inputs[]" });
      }
      const assignKeys = new Set(Object.keys(card.body.assign));
      for (const out of card.outputs) {
        if (!assignKeys.has(out.name)) return fail("E_OUTPUT_UNDECLARED", `card '${card.id}' declares output '${out.name}' but assign never produces it`, { card: card.id });
      }
      const allowed = [...vars.value.map((v) => v.name), ...card.inputs.map((i) => i.name)];
      const refs = checkAssignRefs(card.body, allowed);
      if (!refs.ok) return fail(refs.code, `card '${card.id}': ${refs.message}`, { ...(refs.hint ? { hint: refs.hint } : {}), card: card.id });
    }
    if (card.kind === "fetch") {
      for (const out of card.outputs) {
        if (!TOOL_FIELD_NAMES.has(out.name)) return fail("E_OUTPUT_UNDECLARED", `card '${card.id}': fetch cards may only output 'data' and 'source'`, { card: card.id });
      }
    }
    if (card.kind === "compose") {
      const props = isRecord(card.body.outputSchema.properties) ? new Set(Object.keys(card.body.outputSchema.properties)) : new Set<string>();
      for (const out of card.outputs) {
        if (props.size > 0 && !props.has(out.name)) return fail("E_OUTPUT_UNDECLARED", `card '${card.id}' declares output '${out.name}' but outputSchema has no such property`, { card: card.id });
      }
    }
    const isSink = links.value.every((l) => !l.from.startsWith(`${card.id}.`));
    if (card.kind === "render" && !isSink) {
      return fail("E_RENDER_NOT_SINK", `render card '${card.id}' has outgoing links`, { hint: "render cards are presentation sinks; remove links from them", card: card.id });
    }
  }

  const cycle = findCycle([...cardIds], links.value);
  if (!cycle.ok) return cycle;

  const stack: Stack = {
    schemaVersion: "0.1",
    id: id.value,
    name: name.value,
    tagline: tagline.value,
    allowHosts,
    vars: vars.value,
    cards,
    links: links.value,
    ...(isRecord(value.theme) ? { theme: { ink: String(value.theme.ink ?? "#0B0B0B"), paper: String(value.theme.paper ?? "#F4F0E6"), accent: String(value.theme.accent ?? "#B6461E") } } : {}),
    ...(isRecord(value.meta) ? { meta: value.meta as { author?: string; note?: string } } : {}),
  };
  return ok(stack);
}

export function parseStack(text: string): Result<Stack> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return fail("E_PARSE", `stack is not valid JSON: ${String(error)}`, { hint: "check for trailing commas or unclosed braces" });
  }
  return validateStack(parsed);
}

export function serializeStack(stack: Stack): string {
  return stringifyCanonical(stack);
}

/** Dependency edges (cardId -> upstream cardIds), derived from links. */
export function dependencies(stack: Stack): Map<string, string[]> {
  const deps = new Map<string, string[]>();
  for (const card of stack.cards) deps.set(card.id, []);
  for (const link of stack.links ?? []) {
    const [fromCard] = link.from.split(".");
    const [toCard] = link.to.split(".");
    if (!fromCard || !toCard) continue;
    const list = deps.get(toCard);
    if (list && !list.includes(fromCard)) list.push(fromCard);
  }
  return deps;
}

/** Topological order; optional `until` restricts to that card's ancestors. */
export function order(stack: Stack, until?: string): Result<string[]> {
  const deps = dependencies(stack);
  if (until !== undefined && !deps.has(until)) return fail("E_NOT_FOUND", `card '${until}' does not exist`);
  const needed = new Set<string>();
  const collect = (id: string): void => {
    if (needed.has(id)) return;
    needed.add(id);
    for (const dep of deps.get(id) ?? []) collect(dep);
  };
  if (until !== undefined) collect(until);
  else stack.cards.forEach((c) => needed.add(c.id));

  const done = new Set<string>();
  const out: string[] = [];
  let guard = 0;
  while (out.length < needed.size) {
    guard += 1;
    if (guard > needed.size + 1) return fail("E_CYCLE", "stack has a cycle");
    let progressed = false;
    for (const id of needed) {
      if (done.has(id)) continue;
      const depsAllDone = (deps.get(id) ?? []).every((d) => done.has(d) || !needed.has(d));
      if (depsAllDone) {
        done.add(id);
        out.push(id);
        progressed = true;
      }
    }
    if (!progressed) return fail("E_CYCLE", "stack has a cycle");
  }
  return ok(out);
}
