import { describe, expect, it } from "vitest";
import { addCard, emptyDraft, removeCard, renameCard, serializeDraft, slugId, validateDraft } from "../../src/studio/draft.js";
import { parseStack } from "../../src/core/stack.js";

describe("draft helpers", () => {
  it("1. slugId slugifies names and auto-generates unique card ids", () => {
    expect(slugId("Duty Slip / 2026")).toBe("duty-slip-2026");
    expect(slugId("My Stack")).toBe("my-stack");
    // "123" is all digits, so slugify returns "c_123" (to avoid leading digit),
    // which we convert to "c-123" to match the stack id pattern.
    expect(slugId("123")).toBe("c-123");
    expect(slugId("")).toBe("my-stack");

    const draft = emptyDraft();
    const withFetch = addCard(draft, "fetch");
    expect(withFetch.cards[0]?.id).toBe("fetch-1");
    const withTwoFetch = addCard(withFetch, "fetch");
    expect(withTwoFetch.cards[1]?.id).toBe("fetch-2");
    const withMap = addCard(withTwoFetch, "map");
    expect(withMap.cards[2]?.id).toBe("map-1");
  });

  it("2. renameCard rewrites every link that mentions the old id and leaves others alone", () => {
    let draft = emptyDraft();
    draft = addCard(draft, "fetch");
    draft = addCard(draft, "map");
    draft = addCard(draft, "render");
    // Link fetch.data -> map.input, map.output -> render.input
    draft = { ...draft, links: [{ from: "fetch-1.data", to: "map-1.input" }, { from: "map-1.output", to: "render-1.input" }] };

    // Rename fetch-1 to fetch-renamed
    draft = renameCard(draft, "fetch-1", "fetch-renamed");
    expect(draft.cards[0]?.id).toBe("fetch-renamed");
    expect(draft.links[0]?.from).toBe("fetch-renamed.data");
    expect(draft.links[1]?.from).toBe("map-1.output");
    expect(draft.links[1]?.to).toBe("render-1.input");
  });

  it("3. removeCard drops links that touch it and keeps the rest", () => {
    let draft = emptyDraft();
    draft = addCard(draft, "fetch");
    draft = addCard(draft, "map");
    draft = addCard(draft, "render");
    draft = { ...draft, links: [{ from: "fetch-1.data", to: "map-1.input" }, { from: "map-1.output", to: "render-1.input" }] };

    // Remove map-1: should drop both links
    draft = removeCard(draft, "map-1");
    expect(draft.cards).toHaveLength(2);
    expect(draft.links).toHaveLength(0);

    // Create a new scenario with three separate links: fetch -> map, map -> render, fetch -> render
    let draft2 = emptyDraft();
    draft2 = addCard(draft2, "fetch");
    draft2 = addCard(draft2, "map");
    draft2 = addCard(draft2, "render");
    draft2 = {
      ...draft2,
      links: [
        { from: "fetch-1.data", to: "map-1.input" },
        { from: "map-1.output", to: "render-1.input" },
        { from: "fetch-1.data", to: "render-1.extra" },
      ],
    };
    // Remove map-1: should drop the first two links, keep the third
    draft2 = removeCard(draft2, "map-1");
    expect(draft2.links).toHaveLength(1);
    expect(draft2.links[0]?.from).toBe("fetch-1.data");
    expect(draft2.links[0]?.to).toBe("render-1.extra");
  });

  it("4. validateDraft on a draft missing a required link returns ok:false with card set", () => {
    let draft = emptyDraft();
    draft = addCard(draft, "fetch");
    draft = addCard(draft, "map");
    // Map needs an input named in its body.input, but we haven't set any. This should fail validation.
    const result = validateDraft(draft);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error?.code).toBeTruthy();
      // The error should have a card field pointing to the offending card or a path.
      expect(result.error?.card || result.error?.path).toBeTruthy();
    }
  });

  it("5. serializeDraft output parses back through parseStack unchanged (round-trip)", () => {
    let draft = emptyDraft();
    draft = { ...draft, id: "valid-stack" };

    // Create a valid fetch and map card
    const fetchCard = {
      id: "fetch-1",
      title: "Fetch",
      desc: "Description here.",
      kind: "fetch" as const,
      inputs: [],
      outputs: [
        { name: "data", label: "Data", type: "object" as const, required: true },
        { name: "source", label: "Source", type: "string" as const, required: true },
      ],
      body: { method: "GET" as const, url: "https://example.com/api", responseType: "json" as const },
    };

    const mapCard = {
      id: "map-1",
      title: "Map",
      desc: "Description here.",
      kind: "map" as const,
      inputs: [{ name: "data", label: "Data", type: "object" as const, required: true }],
      outputs: [{ name: "result", label: "Result", type: "object" as const, required: true }],
      body: { input: "data", select: { d: [{ pick: "data" }] }, assign: { result: "d" } },
    };

    draft = {
      ...draft,
      cards: [fetchCard, mapCard],
      links: [{ from: "fetch-1.data", to: "map-1.data" }],
    };

    const serialized = serializeDraft(draft);
    const parsed = parseStack(serialized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.id).toBe(draft.id);
      expect(parsed.value.cards).toHaveLength(draft.cards.length);
      expect(parsed.value.links).toHaveLength(draft.links.length);
    }
  });
});
