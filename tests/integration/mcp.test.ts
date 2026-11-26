import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createNecroServer, MANIFEST_TOOL } from "../../src/mcp/server.js";
import { parseStack } from "../../src/core/stack.js";
import { createFileAdapter } from "../../src/adapters/file.js";
import { createFixtureAdapter } from "../../src/adapters/llm.js";
import { createHttpAdapter } from "../../src/adapters/http.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const stack = () => {
  const text = readFileSync(path.join(root, "examples/greenhouse-ward.stack.json"), "utf8");
  const parsed = parseStack(text);
  if (!parsed.ok) throw new Error(`${parsed.code}: ${parsed.message}`);
  return parsed.value;
};

const adapters = () => ({
  http: createHttpAdapter(async () => {
    throw new Error("network disabled in this test");
  }),
  file: createFileAdapter(root),
  llm: createFixtureAdapter(),
  clock: () => new Date("2026-11-26T00:00:00.000Z"),
  runId: () => "run-mcp-test",
});

async function connect() {
  const server = createNecroServer(stack(), adapters());
  const client = new Client({ name: "judge", version: "0.0.1" }, { capabilities: {} });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  return { server, client };
}

/** MCP tool results carry JSON text; tests parse it to assert on real values. */
const asJson = (result: unknown): Record<string, unknown> => {
  const content = (result as { content: { type: string; text: string }[] }).content;
  return JSON.parse(content[0]?.text ?? "{}") as Record<string, unknown>;
};

describe("MCP surface", () => {
  it("lists one tool per tool card plus the manifest", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(4);
    expect(tools.map((t) => t.name)).toContain(MANIFEST_TOOL);
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of tools) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.annotations?.readOnlyHint).toBe(true);
    }
    await client.close();
  });

  it("runs a card and returns its real numbers", async () => {
    const { client } = await connect();
    const result = await client.callTool({
      name: "greenhouse_ward__find_the_thirsty_beds",
      arguments: { threshold: 22 },
    });
    const payload = asJson(result);
    const out = payload.result as Record<string, unknown>;
    expect(out.rowsTotal).toBe(12);
    expect(out.dryCount).toBe(4);
    expect(out.worstMoisture).toBe(12.6);
    expect(payload.runId).toBe("run-mcp-test");
    expect((payload.steps as unknown[]).length).toBe(2);
    await client.close();
  });

  it("rejects a wrongly typed argument with an actionable envelope", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: "greenhouse_ward__find_the_thirsty_beds", arguments: { data: "not an object" } });
    expect(result.isError).toBe(true);
    const payload = asJson(result);
    expect(payload.code).toBe("E_TYPE");
    expect(String(payload.message)).toContain("data");
    expect(String(payload.hint)).toBeTruthy();
    await client.close();
  });

  it("rejects an undeclared argument because tool schemas are closed", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: "greenhouse_ward__read_the_plot", arguments: { sneaky: 1 } });
    expect(result.isError).toBe(true);
    const payload = asJson(result);
    expect(payload.code).toBe("E_SCHEMA");
    expect(String(payload.message)).toContain("sneaky");
    await client.close();
  });

  it("rejects an unknown tool with a hint listing what exists", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: "no_such_card", arguments: {} });
    expect(result.isError).toBe(true);
    const payload = asJson(result);
    expect(payload.code).toBe("E_NOT_FOUND");
    expect(String(payload.hint)).toContain(MANIFEST_TOOL);
    await client.close();
  });

  it("answers the manifest with every card and the recommended first call", async () => {
    const { client } = await connect();
    const payload = asJson(await client.callTool({ name: MANIFEST_TOOL, arguments: {} }));
    const cards = payload.cards as { id: string; tool: string | null }[];
    expect(cards).toHaveLength(4);
    expect(cards.find((c) => c.tool === null)?.id).toBe("print-round");
    expect(String(payload.recommendedCall)).toMatch(/^greenhouse_ward__/);
    await client.close();
  });

  it("serves every card as a markdown resource page", async () => {
    const { client } = await connect();
    const { resources } = await client.listResources();
    expect(resources).toHaveLength(4);
    const read = await client.readResource({ uri: "necrocard://greenhouse-ward/find-dry-beds" });
    const text = (read.contents[0] as { text: string }).text;
    expect(text).toContain("# Find the Thirsty Beds");
    expect(text).toContain("## Inputs");
    expect(text).toContain("```json");
    await client.close();
  });

  it("runs the whole chain when the last card is called", async () => {
    const { client } = await connect();
    const payload = asJson(
      await client.callTool({ name: "greenhouse_ward__prescribe_tonight_s_round", arguments: { threshold: 22, crop: "tomato" } }),
    );
    const out = payload.result as Record<string, unknown>;
    expect(typeof out.diagnosis).toBe("string");
    expect((payload.steps as { status: string }[]).every((s) => s.status === "ok")).toBe(true);
    await client.close();
  });
});
