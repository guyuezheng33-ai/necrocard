/**
 * Error model: every failure is a value, never a thrown exception.
 * This is the contract that makes "a tool built by a non-developer" predictable.
 */

export const ERROR_CODES = [
  "E_PARSE",
  "E_SCHEMA",
  "E_STACK_TOO_LARGE",
  "E_DUPLICATE_ID",
  "E_LINK_MISSING",
  "E_CYCLE",
  "E_RENDER_NOT_SINK",
  "E_OUTPUT_UNDECLARED",
  "E_UNDECLARED_REF",
  "E_MISSING_INPUT",
  "E_TYPE",
  "E_DIV_ZERO",
  "E_EMPTY",
  "E_PATH",
  "E_HOST_DENIED",
  "E_UPSTREAM",
  "E_TIMEOUT",
  "E_TOO_LARGE",
  "E_LLM_SCHEMA",
  "E_BUDGET",
  "E_NOT_FOUND",
  "E_UNSUPPORTED",
  "E_INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface Ok<T> {
  readonly ok: true;
  readonly value: T;
}

export interface Fail {
  readonly ok: false;
  readonly code: ErrorCode;
  readonly message: string;
  /** Actionable next step. Must name the field or the command to change. */
  readonly hint?: string;
  readonly card?: string;
}

export type Result<T> = Ok<T> | Fail;

export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

export function fail(
  code: ErrorCode,
  message: string,
  extra: { hint?: string; card?: string } = {},
): Fail {
  const base: Fail = { ok: false, code, message };
  return extra.hint === undefined && extra.card === undefined
    ? base
    : { ...base, ...(extra.hint === undefined ? {} : { hint: extra.hint }), ...(extra.card === undefined ? {} : { card: extra.card }) };
}

export function isOk<T>(r: Result<T>): r is Ok<T> {
  return r.ok;
}

/** Narrow helper: unwrap or throw — only for tests and CLI top level. */
export function unwrap<T>(r: Result<T>): T {
  if (!r.ok) {
    throw new Error(`${r.code}: ${r.message}${r.hint ? ` (${r.hint})` : ""}`);
  }
  return r.value;
}
