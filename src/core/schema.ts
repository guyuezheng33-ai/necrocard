import { Ajv, type ErrorObject, type ValidateFunction } from "ajv";
import { fail, ok, type Result } from "./errors.js";
import type { Field, JsonSchema } from "./types.js";

const MAX_DEPTH = 2;

const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false });
const compiled = new Map<string, ValidateFunction>();

function descriptionOf(field: Field): string {
  const desc = (field.desc ?? field.label ?? field.name).trim();
  return desc.length > 0 ? desc : field.name;
}

function base(field: Field): Record<string, unknown> {
  return { description: descriptionOf(field) };
}

function fieldSchema(field: Field, depth: number): Record<string, unknown> {
  switch (field.type) {
    case "string": {
      const s: Record<string, unknown> = { type: "string", ...base(field) };
      if (field.minLength !== undefined) s.minLength = field.minLength;
      if (field.maxLength !== undefined) s.maxLength = field.maxLength;
      return s;
    }
    case "number": {
      const s: Record<string, unknown> = { type: "number", ...base(field) };
      if (field.min !== undefined) s.minimum = field.min;
      if (field.max !== undefined) s.maximum = field.max;
      return s;
    }
    case "integer": {
      const s: Record<string, unknown> = { type: "integer", ...base(field) };
      if (field.min !== undefined) s.minimum = field.min;
      if (field.max !== undefined) s.maximum = field.max;
      return s;
    }
    case "boolean":
      return { type: "boolean", ...base(field) };
    case "enum": {
      const values = (field.enum ?? []).filter((v): v is string => typeof v === "string");
      // An empty enum degrades to string rather than emitting an unsatisfiable schema.
      if (values.length === 0) return { type: "string", ...base(field) };
      return { type: "string", enum: [...values], ...base(field) };
    }
    case "date":
      return { type: "string", format: "date", pattern: "^\\d{4}-\\d{2}-\\d{2}$", ...base(field) };
    case "object": {
      if (depth >= MAX_DEPTH || !field.props || field.props.length === 0) {
        return { type: "object", additionalProperties: true, ...base(field) };
      }
      return {
        type: "object",
        properties: propertiesOf(field.props, depth + 1),
        required: field.props.filter((p) => p.required).map((p) => p.name),
        additionalProperties: false,
        ...base(field),
      };
    }
    case "array": {
      const items = field.items && depth < MAX_DEPTH ? fieldSchema({ ...field.items, required: true }, depth + 1) : { description: "Item" };
      return { type: "array", items, maxItems: 500, ...base(field) };
    }
    default:
      return { type: "string", ...base(field) };
  }
}

function propertiesOf(fields: readonly Field[], depth: number): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const field of fields) props[field.name] = fieldSchema(field, depth);
  return props;
}

/** MCP `inputSchema` for a set of fields. Always closed (`additionalProperties:false`). */
export function fieldsObjectSchema(fields: readonly Field[], title?: string): JsonSchema {
  const schema: JsonSchema = {
    type: "object",
    properties: propertiesOf(fields, 0),
    required: fields.filter((f) => f.required).map((f) => f.name),
    additionalProperties: false,
  };
  if (title) schema.title = title;
  return schema;
}

/** Deterministic sample value, used for generated `example` blocks in tool listings. */
export function exampleForField(field: Field): unknown {
  switch (field.type) {
    case "string": {
      if (typeof field.default === "string") return field.default;
      let sample = "text";
      const min = field.minLength ?? 0;
      if (sample.length < min) sample += "0".repeat(min - sample.length);
      const max = field.maxLength;
      if (max !== undefined && sample.length > max) sample = sample.slice(0, max);
      return sample;
    }
    case "number": {
      if (typeof field.default === "number") return field.default;
      const candidate = field.min ?? (field.max !== undefined && field.max < 1 ? field.max : 1);
      return field.max !== undefined && candidate > field.max ? field.max : candidate;
    }
    case "integer": {
      if (typeof field.default === "number") return field.default;
      const candidate = Math.ceil(field.min ?? (field.max !== undefined && field.max < 1 ? field.max : 1));
      return field.max !== undefined && candidate > field.max ? Math.floor(field.max) : candidate;
    }
    case "boolean":
      return field.default ?? false;
    case "enum": {
      const values = field.enum ?? [];
      return field.default ?? values[0] ?? "value";
    }
    case "date":
      return field.default ?? "2026-01-01";
    case "object": {
      if (!field.props) return {};
      const obj: Record<string, unknown> = {};
      for (const p of field.props) if (p.required) obj[p.name] = exampleForField(p);
      return obj;
    }
    case "array": {
      const item = field.items;
      return item ? [exampleForField({ ...item, required: true })] : [];
    }
    default:
      return "text";
  }
}

export function exampleForFields(fields: readonly Field[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    // Only required fields are pre-filled: an example should be a valid minimal call.
    if (field.required) out[field.name] = exampleForField(field);
  }
  return out;
}

function getValidator(schema: JsonSchema): ValidateFunction {
  const key = JSON.stringify(schema);
  const cached = compiled.get(key);
  if (cached) return cached;
  const validator = ajv.compile(schema);
  compiled.set(key, validator);
  return validator;
}

function hintFor(error: ErrorObject, fields: readonly Field[]): string {
  const path = error.instancePath.replace(/^\//, "").replace(/\//g, ".");
  if (error.keyword === "required") {
    const missing = String((error.params as { missingProperty?: string }).missingProperty ?? "value");
    const field = fields.find((f) => f.name === missing);
    const shape =
      field === undefined
        ? "a valid value"
        : field.type === "enum"
          ? `one of ${(field.enum ?? []).join(", ")}`
          : field.type === "date"
            ? "an ISO date (YYYY-MM-DD)"
            : `a ${field.type}`;
    return `pass '${missing}' as ${shape}`;
  }
  if (error.keyword === "additionalProperties") {
    const extra = String((error.params as { additionalProperty?: string }).additionalProperty ?? "value");
    return `remove the unknown field '${extra}' — this tool accepts only declared fields`;
  }
  return `fix '${path === "" ? error.keyword : path}' — ${error.message ?? "invalid value"}`;
}

/** Validates call arguments against the derived schema, with an actionable hint. */
export function validateArgs(schema: JsonSchema, args: unknown, fields: readonly Field[], cardId?: string): Result<Record<string, unknown>> {
  if (args === null || typeof args !== "object" || Array.isArray(args)) {
    return fail("E_TYPE", "arguments must be a JSON object", {
      hint: "call the tool with a key/value object, e.g. { \"cik\": \"0000320193\" }",
      ...(cardId ? { card: cardId } : {}),
    });
  }
  let validator: ValidateFunction;
  try {
    validator = getValidator(schema);
  } catch (error) {
    return fail("E_SCHEMA", `derived schema is not compilable: ${String(error)}`, { ...(cardId ? { card: cardId } : {}) });
  }
  if (validator(args)) return ok(args as Record<string, unknown>);
  const errors = validator.errors ?? [];
  const first = errors[0];
  const path = first?.instancePath.replace(/^\//, "").replace(/\//g, ".") ?? "";
  const keyword = first?.keyword;
  if (keyword === "required") {
    const missing = String((first?.params as { missingProperty?: string } | undefined)?.missingProperty ?? "value");
    return fail("E_MISSING_INPUT", `missing required input '${missing}'`, {
      hint: first ? hintFor(first, fields) : `pass '${missing}'`,
      ...(cardId ? { card: cardId } : {}),
    });
  }
  if (keyword === "additionalProperties") {
    const extra = String((first?.params as { additionalProperty?: string } | undefined)?.additionalProperty ?? "value");
    return fail("E_SCHEMA", `unknown argument '${extra}'`, {
      hint: `remove '${extra}' — this tool accepts only: ${fields.map((f) => f.name).join(", ") || "(none)"}`,
      ...(cardId ? { card: cardId } : {}),
    });
  }
  if (keyword === "type" || keyword === "enum" || keyword === "format" || keyword === "pattern") {
    return fail("E_TYPE", `'${path || "(args)"}' ${first?.message ?? "has the wrong type"}`, {
      hint: first ? hintFor(first, fields) : undefined,
      ...(cardId ? { card: cardId } : {}),
    });
  }
  return fail("E_TYPE", `invalid arguments at '${path || "/"}'`, {
    hint: first ? hintFor(first, fields) : "check the tool's inputSchema",
    ...(cardId ? { card: cardId } : {}),
  });
}

export function isValidAgainst(schema: JsonSchema, value: unknown): boolean {
  try {
    return getValidator(schema)(value);
  } catch {
    return false;
  }
}
