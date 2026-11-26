import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * G1 gate: a real MCP client speaks the real protocol to the real CLI over stdio.
 * Nothing is mocked here — this is the same path a judge's Kiro IDE would take.
 */
describe("stdio transport (G1)", () => {
  it("handshakes, lists tools and calls one over stdio", async () => {
    const transport = new StdioClientTransport({
      command: process.platform === "win32" ? "npx.cmd" : "npx",
      args: ["tsx", "src/cli.ts", "serve", "--stack", "examples/greenhouse-ward.stack.json"],
      cwd: root,
      stderr: "pipe",
    });
    const client = new Client({ name: "stdio-judge", version: "0.0.1" }, { capabilities: {} });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      expect(tools.length).toBe(4);
      const call = await client.callTool({
        name: "greenhouse_ward__find_the_thirsty_beds",
        arguments: { threshold: 22 },
      });
      expect(call.isError).toBeFalsy();
      const text = (call as { content: { text: string }[] }).content[0]?.text ?? "{}";
      const payload = JSON.parse(text) as { result: { dryCount: number; rowsTotal: number } };
      expect(payload.result.rowsTotal).toBe(12);
      expect(payload.result.dryCount).toBe(4);
    } finally {
      await client.close();
    }
  }, 60_000);
});
