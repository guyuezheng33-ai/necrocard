import { stringifyCanonical } from "../core/canonical.js";
import { validateStack } from "../core/stack.js";
import { slugify } from "../core/slug.js";
import { buildToolList } from "../mcp/server.js";
import type { Card, CardKind, Stack } from "../core/types.js";

export interface DraftStack extends Omit<Stack, "links"> {
  readonly links: readonly { from: string; to: string }[];
  /** Card ids in the order they are drawn; not serialised. */
  readonly uiOrder: string[];
}

/** Empty draft: minimal valid stack template ready for author edits. */
export function emptyDraft(): DraftStack {
  return {
    schemaVersion: "0.1",
    id: "my-stack",
    name: "My Stack",
    tagline: "One line description.",
    allowHosts: [],
    vars: [],
    cards: [],
    links: [],
    uiOrder: [],
  };
}

/** Derive `id` from `name` using the slug rules: "Duty Slip / 2026" → "duty-slip-2026". */
export function slugId(name: string): string {
  const slug = slugify(name).replace(/_/g, "-");
  if (slug.length === 0) return "my-stack";
  // Ensure it matches the stack id pattern: starts with letter, contains only a-z0-9-.
  const result = slug.length < 3 ? `stack-${slug}` : slug;
  return result.startsWith("-") ? `s${result}` : result;
}

/** Add a new card of the given kind with an auto-generated unique id. */
export function addCard(draft: DraftStack, kind: CardKind): DraftStack {
  // Find the next available id: fetch-1, fetch-2, ... or map-1, map-2, ...
  const existing = new Set(draft.cards.map((c) => c.id));
  let counter = 1;
  let id = `${kind}-${counter}`;
  while (existing.has(id)) {
    counter += 1;
    id = `${kind}-${counter}`;
  }

  const baseCard = {
    id,
    title: `${kind.charAt(0).toUpperCase()}${kind.slice(1)} card`,
    desc: "Description here.",
    inputs: [],
    outputs: [],
  };

  let card: Card;
  switch (kind) {
    case "fetch":
      card = {
        ...baseCard,
        kind,
        body: { method: "GET", url: "https://example.com/api", responseType: "json" },
      } as Card;
      break;
    case "map":
      card = {
        ...baseCard,
        kind,
        body: { input: "", select: {}, assign: {} },
      } as Card;
      break;
    case "compose":
      card = {
        ...baseCard,
        kind,
        body: { prompt: "Your prompt here.", outputSchema: { type: "object", properties: {} } },
      } as Card;
      break;
    case "render":
      card = {
        ...baseCard,
        kind,
        body: { as: "markdown" },
      } as Card;
      break;
    default:
      return draft;
  }

  return {
    ...draft,
    cards: [...draft.cards, card],
    uiOrder: [...draft.uiOrder, id],
  };
}

/** Remove a card and all links that touch it. */
export function removeCard(draft: DraftStack, id: string): DraftStack {
  return {
    ...draft,
    cards: draft.cards.filter((c) => c.id !== id),
    links: draft.links.filter((l) => {
      const [fromCard] = l.from.split(".");
      const [toCard] = l.to.split(".");
      return fromCard !== id && toCard !== id;
    }),
    uiOrder: draft.uiOrder.filter((cid) => cid !== id),
  };
}

/** Rename a card and rewrite all links that mention it. */
export function renameCard(draft: DraftStack, from: string, to: string): DraftStack {
  if (from === to) return draft;
  return {
    ...draft,
    cards: draft.cards.map((c) => (c.id === from ? { ...c, id: to } : c)),
    links: draft.links.map((l) => {
      const [fromCard, fromField] = l.from.split(".");
      const [toCard, toField] = l.to.split(".");
      return {
        from: fromCard === from ? `${to}.${fromField}` : l.from,
        to: toCard === from ? `${to}.${toField}` : l.to,
      };
    }),
    uiOrder: draft.uiOrder.map((cid) => (cid === from ? to : cid)),
  };
}

/** Validate the draft as a stack; return error with `path` field for UI highlighting. */
export function validateDraft(
  draft: DraftStack,
): {
  ok: boolean;
  value?: { cards: number; tools: string[] };
  error?: { code: string; message: string; hint?: string; path?: string; card?: string };
} {
  // Strip uiOrder before validation.
  const stack = { ...draft, links: draft.links } as unknown as Stack;
  const result = validateStack(stack);

  if (result.ok) {
    // On success, also return tool names for the author.
    const tools = buildToolList(result.value);
    return { ok: true, value: { cards: result.value.cards.length, tools: tools.map((t) => t.name) } };
  }

  // On failure, map the error to a UI-friendly path.
  const { code, message, hint, card } = result;
  let path: string | undefined;

  // Try to infer the path from the error message and card id.
  if (card) {
    path = `cards[${draft.cards.findIndex((c) => c.id === card)}]`;
    if (message.includes("body.")) {
      const bodyMatch = message.match(/body\.(\w+)/);
      if (bodyMatch) path = `${path}.body.${bodyMatch[1]}`;
    } else if (message.includes("output")) {
      path = `${path}.outputs`;
    } else if (message.includes("input")) {
      path = `${path}.inputs`;
    }
  } else if (message.includes("links")) {
    const linkMatch = message.match(/links\[(\d+)\]/);
    path = linkMatch ? `links[${linkMatch[1]}]` : "links";
  } else if (message.includes("vars")) {
    const varMatch = message.match(/vars\[(\d+)\]/);
    path = varMatch ? `vars[${varMatch[1]}]` : "vars";
  } else if (message.includes("cards")) {
    const cardMatch = message.match(/cards\[(\d+)\]/);
    path = cardMatch ? `cards[${cardMatch[1]}]` : "cards";
  } else {
    path = "stack";
  }

  return { ok: false, error: { code, message, hint, path, card } };
}

/** Serialize the draft to canonical JSON (removes `uiOrder`). */
export function serializeDraft(draft: DraftStack): string {
  const { uiOrder: _, ...stack } = draft;
  return stringifyCanonical(stack as Stack);
}
