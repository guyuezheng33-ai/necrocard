import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addCard, emptyDraft } from "../../src/studio/draft.js";
import { createStudioServer } from "../../src/studio/server.js";
import type { Server } from "node:http";

const repoRoot = process.cwd();

async function request(server: Server, method: string, path: string, body?: unknown): Promise<Response> {
  const { address, port } = server.address() as { address: string; port: number };
  const url = `http://${address}:${port}${path}`;
  return fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
}

let server: Server;
beforeEach(async () => {
  server = createStudioServer({ rootDir: repoRoot });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
});

afterEach(() => {
  server.close();
});

describe("studio author", () => {
  it("6. POST /api/validate with a two-card valid draft returns ok:true, cards:2, tools contains map card name", async () => {
    let draft = emptyDraft();
    draft = { ...draft, id: "test-stack", name: "Test", tagline: "Test stack" };

    // Create a fetch card and a map card
    const fetchCard = {
      id: "fetch-1",
      title: "Fetch card",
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
      title: "Map card",
      desc: "Description here.",
      kind: "map" as const,
      inputs: [{ name: "data", label: "Data", type: "object" as const, required: true }],
      outputs: [{ name: "output", label: "Output", type: "object" as const, required: true }],
      body: { input: "data", select: {}, assign: { output: "data" } },
    };

    draft = {
      ...draft,
      cards: [fetchCard, mapCard],
      links: [{ from: "fetch-1.data", to: "map-1.data" }],
    };

    const response = await request(server, "POST", "/api/validate", { stack: draft });
    expect(response.status).toBe(200);
    const data = (await response.json()) as { ok: boolean; cards?: number; tools?: string[] };
    expect(data.ok).toBe(true);
    expect(data.cards).toBe(2);
    expect(Array.isArray(data.tools)).toBe(true);
    // The tools array should contain the map card's tool name
    expect(data.tools?.some((name) => name.includes("map"))).toBe(true);
  });

  it("7. a draft whose second card references a card that does not exist returns ok:false with error.code E_LINK_MISSING and path starts with links", async () => {
    let draft = emptyDraft();
    draft = { ...draft, id: "broken-stack", name: "Broken", tagline: "Broken" };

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
      outputs: [{ name: "output", label: "Output", type: "object" as const, required: true }],
      body: { input: "data", select: {}, assign: { output: "data" } },
    };

    draft = {
      ...draft,
      cards: [fetchCard, mapCard],
      links: [{ from: "fetch-1.data", to: "bad-card.input" }],
    };

    const response = await request(server, "POST", "/api/validate", { stack: draft });
    expect(response.status).toBe(200);
    const data = (await response.json()) as { ok: boolean; error?: { code: string; path?: string } };
    expect(data.ok).toBe(false);
    expect(data.error?.code).toBe("E_LINK_MISSING");
    expect(data.error?.path).toContain("links");
  });

  it("8. POST /api/run-draft with a map → render draft and args returns ok:true, record.steps.length === 2, no file in examples/", async () => {
    let draft = emptyDraft();
    draft = { ...draft, id: "run-test-stack", name: "Run Test", tagline: "Test" };
    draft = addCard(draft, "map");
    draft = addCard(draft, "render");

    // Build the map card properly
    const mapCard = {
      id: "map-1",
      title: "Map card",
      desc: "Description here.",
      kind: "map" as const,
      inputs: [{ name: "value", label: "Value", type: "number" as const, required: true }],
      outputs: [{ name: "result", label: "Result", type: "number" as const, required: true }],
      body: { input: "value", select: {}, assign: { result: "value" } },
    };

    // Build the render card properly
    const renderCard = {
      id: "render-1",
      title: "Render card",
      desc: "Description here.",
      kind: "render" as const,
      inputs: [{ name: "result", label: "Result", type: "number" as const, required: true }],
      outputs: [],
      body: { as: "markdown" as const, title: "Result" },
    };

    draft = {
      ...draft,
      cards: [mapCard, renderCard],
      links: [{ from: "map-1.result", to: "render-1.result" }],
    };

    const response = await request(server, "POST", "/api/run-draft", { stack: draft, args: { value: 42 } });
    expect(response.status).toBe(200);
    const data = (await response.json()) as { ok: boolean; record?: { steps: { card: string; status: string }[] } };
    expect(data.ok).toBe(true);
    expect(data.record?.steps).toHaveLength(2);

    // Verify no file was written to examples/
    const { readdirSync } = await import("node:fs");
    const examplesFiles = readdirSync("examples").filter((f) => f.includes("run-test-stack"));
    expect(examplesFiles).toHaveLength(0);
  });
});
