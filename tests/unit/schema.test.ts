import { describe, expect, it } from "vitest";
import { exampleForField, exampleForFields, fieldsObjectSchema, validateArgs } from "../../src/core/schema.js";
import type { Field } from "../../src/core/types.js";

const field = (over: Partial<Field> & Pick<Field, "name" | "type">): Field => ({
  label: over.name,
  required: false,
  ...over,
});

describe("json schema projection", () => {
  it("marks required fields and closes the object", () => {
    const fields = [field({ name: "cik", type: "string", required: true, minLength: 10, maxLength: 10 })];
    const schema = fieldsObjectSchema(fields, "Draw the Ledger");
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(["cik"]);
    expect(schema.title).toBe("Draw the Ledger");
    const props = schema.properties as Record<string, Record<string, unknown>>;
    expect(props.cik).toMatchObject({ type: "string", minLength: 10, maxLength: 10 });
  });

  it("maps enum, integer and date to distinct wire types", () => {
    const fields = [
      field({ name: "crop", type: "enum", enum: ["tomato", "lettuce"] }),
      field({ name: "beds", type: "integer", min: 0, max: 40 }),
      field({ name: "asOf", type: "date" }),
    ];
    const props = fieldsObjectSchema(fields).properties as Record<string, Record<string, unknown>>;
    expect(props.crop).toMatchObject({ type: "string", enum: ["tomato", "lettuce"] });
    expect(props.beds).toMatchObject({ type: "integer", minimum: 0, maximum: 40 });
    expect(props.asOf).toMatchObject({ type: "string", format: "date" });
    expect(String(props.asOf?.pattern)).toMatch(/\\d\{4\}/);
  });

  it("describes arrays with a bounded items schema", () => {
    const fields = [
      field({ name: "points", type: "array", items: field({ name: "point", type: "string", required: true }) }),
    ];
    const props = fieldsObjectSchema(fields).properties as Record<string, Record<string, unknown>>;
    expect(props.points ?? {}).toMatchObject({ type: "array", maxItems: 500 });
    expect(((props.points?.items as Record<string, unknown>) ?? {}).type).toBe("string");
  });

  it("builds example args that satisfy the schema", () => {
    const fields = [
      field({ name: "cik", type: "string", required: true, minLength: 10 }),
      field({ name: "threshold", type: "number", required: true, min: 0, max: 100 }),
    ];
    const example = exampleForFields(fields);
    expect(validateArgs(fieldsObjectSchema(fields), example, fields).ok).toBe(true);
  });

  it("rejects unknown keys because the schema is closed", () => {
    const fields = [field({ name: "cik", type: "string", required: true })];
    const r = validateArgs(fieldsObjectSchema(fields), { cik: "0000320193", extra: 1 }, fields, "draw");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("E_SCHEMA");
      expect(r.card).toBe("draw");
    }
  });

  it("reports a missing required input with an actionable hint", () => {
    const fields = [field({ name: "cik", type: "string", required: true })];
    const r = validateArgs(fieldsObjectSchema(fields), {}, fields);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("E_MISSING_INPUT");
      expect(r.message).toContain("cik");
      expect(r.hint).toBeTruthy();
    }
  });

  it("reports a wrong type naming the offending field", () => {
    const fields = [field({ name: "threshold", type: "number", required: true })];
    const r = validateArgs(fieldsObjectSchema(fields), { threshold: "twenty" }, fields);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("E_TYPE");
      expect(r.message).toContain("threshold");
    }
  });

  it("treats an optional field as omissible", () => {
    const fields = [field({ name: "memo", type: "string" })];
    expect(validateArgs(fieldsObjectSchema(fields), {}, fields).ok).toBe(true);
  });

  it("generates a default example per kind without crashing", () => {
    for (const type of ["string", "number", "integer", "boolean", "enum", "date", "object", "array"] as const) {
      const f = field({ name: "x", type, ...(type === "enum" ? { enum: ["a"] } : {}) });
      expect(exampleForField(f)).toBeDefined();
    }
  });
});
