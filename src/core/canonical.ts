/** Deterministic serialization: same semantics => same bytes. */
function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === "object") {
    const src = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(src).sort()) out[key] = sortValue(src[key]);
    return out;
  }
  return value;
}

export function stringifyCanonical(value: unknown): string {
  return `${JSON.stringify(sortValue(value), null, 2)}\n`;
}

export function canonicalEqual(a: unknown, b: unknown): boolean {
  return stringifyCanonical(a) === stringifyCanonical(b);
}
