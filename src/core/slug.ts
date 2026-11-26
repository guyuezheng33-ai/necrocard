const MAX_TOOL_NAME = 64;

/** Case/diacritic/unicode-safe slug. Returns "" when nothing survives. */
export function slugify(input: string): string {
  const folded = input
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (folded.length === 0) return "";
  return /^[0-9]/.test(folded) ? `c_${folded}` : folded;
}

/**
 * Deterministic MCP tool name: `<stack>__<card>`, always `^[a-z0-9_]{1,64}$`,
 * collision-free inside one stack.
 */
export function toolName(stackId: string, cardTitle: string, taken: ReadonlySet<string>): string {
  const stackPart = (slugify(stackId) || "stack").slice(0, 16).replace(/_+$/g, "") || "stack";
  const cardPart = (slugify(cardTitle) || "card").slice(0, 40).replace(/_+$/g, "") || "card";
  const base = `${stackPart}__${cardPart}`.slice(0, MAX_TOOL_NAME).replace(/_+$/g, "");

  if (!taken.has(base)) return base;
  for (let n = 2; n < 1000; n += 1) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, MAX_TOOL_NAME - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base.slice(0, MAX_TOOL_NAME - 4)}_dup`;
}

/** Assigns one unique tool name per tool-shaped card, in declaration order. */
export function assignToolNames(stackId: string, cardTitles: readonly string[]): string[] {
  const taken = new Set<string>();
  const names: string[] = [];
  for (const title of cardTitles) {
    const name = toolName(stackId, title, taken);
    taken.add(name);
    names.push(name);
  }
  return names;
}
