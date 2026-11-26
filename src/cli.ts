#!/usr/bin/env node
import { readFileSync } from "node:fs";
import path from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createFileAdapter } from "./adapters/file.js";
import { createHttpAdapter } from "./adapters/http.js";
import { createFixtureAdapter, llmFromEnv } from "./adapters/llm.js";
import { lastOutputs, runStack, type Adapters } from "./core/engine.js";
import { parseStack } from "./core/stack.js";
import type { Stack } from "./core/types.js";
import { buildToolList, createNecroServer } from "./mcp/server.js";

function flag(name: string, fallback?: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx === -1) return fallback;
  const value = process.argv[idx + 1];
  return value === undefined || value.startsWith("--") ? fallback : value;
}

function multiFlag(name: string): string[] {
  const out: string[] = [];
  process.argv.forEach((arg, i) => {
    if (arg === `--${name}`) {
      const value = process.argv[i + 1];
      if (value !== undefined && !value.startsWith("--")) out.push(value);
    }
  });
  return out;
}

function has(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function loadStack(): Stack {
  const file = flag("stack");
  if (!file) {
    console.error("necrocard: --stack <path> is required");
    process.exit(2);
  }
  const absolute = path.resolve(file);
  const parsed = parseStack(readFileSync(absolute, "utf8"));
  if (!parsed.ok) {
    console.error(`necrocard: ${parsed.code}: ${parsed.message}${parsed.hint ? ` — ${parsed.hint}` : ""}`);
    process.exit(1);
  }
  return parsed.value;
}

function buildAdapters(rootDir: string, live: boolean): Adapters {
  const llm = live ? (llmFromEnv(process.env) ?? createFixtureAdapter()) : createFixtureAdapter();
  return { http: createHttpAdapter(), file: createFileAdapter(rootDir), llm };
}

function summary(stack: Stack): string {
  const tools = buildToolList(stack);
  return [
    `${stack.name} — ${stack.tagline}`,
    `  id: ${stack.id} · version ${stack.schemaVersion}`,
    `  cards: ${stack.cards.length} (tools: ${tools.length - 1}, render: ${stack.cards.filter((c) => c.kind === "render").length})`,
    `  allowHosts: ${stack.allowHosts.join(", ") || "(none)"}`,
    `  tools: ${tools.filter((t) => t.cardId).map((t) => t.name).join(", ")}`,
  ].join("\n");
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? "help";
  const rootDir = process.cwd();

  if (command === "validate" || command === "schema") {
    const stack = loadStack();
    if (command === "schema") {
      console.log(JSON.stringify({ tools: buildToolList(stack) }, null, 2));
    } else {
      console.log(summary(stack));
    }
    return;
  }

  if (command === "run") {
    const stack = loadStack();
    const adapters = buildAdapters(rootDir, has("live"));
    const args: Record<string, unknown> = {};
    for (const pair of multiFlag("set")) {
      const eq = pair.indexOf("=");
      if (eq === -1) {
        console.error(`necrocard: --set expects key=value, got '${pair}'`);
        process.exit(2);
      }
      const key = pair.slice(0, eq);
      const raw = pair.slice(eq + 1);
      args[key] = /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
    }
    const card = flag("card");
    const record = await runStack(stack, args, adapters, card === undefined ? {} : { until: card });
    if (!record.ok) {
      console.error(`necrocard: ${record.code}: ${record.message}${record.hint ? ` — ${record.hint}` : ""}`);
      process.exit(1);
    }
    console.log(`run ${record.value.runId} on ${record.value.stackId} (${record.value.ms}ms, llm=${adapters.llm.id})`);
    for (const step of record.value.steps) {
      const detail = step.status === "ok" ? `${step.ms}ms` : `${step.code ?? "failed"}: ${step.message ?? ""}`;
      console.log(`  ${step.status.padEnd(7)} ${step.cardId.padEnd(20)} ${detail}`);
    }
    console.log("");
    console.log(JSON.stringify(lastOutputs(record.value), null, 2));
    if (!record.value.ok) process.exitCode = 1;
    return;
  }

  if (command === "serve") {
    const stack = loadStack();
    const adapters = buildAdapters(rootDir, has("live"));
    const server = createNecroServer(stack, adapters);
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error(`necrocard: serving '${stack.id}' over stdio (${stack.cards.length} cards, llm=${adapters.llm.id})`);
    return;
  }

  if (command === "studio") {
    const { startStudio } = await import("./studio/server.js");
    const port = Number(flag("port", "4173"));
    const server = await startStudio({ rootDir, live: has("live"), port });
    console.error(`necrocard: studio on http://127.0.0.1:${port} (llm=${has("live") ? "env" : "fixture"})`);
    const close = () => server.close(() => process.exit(0));
    process.on("SIGINT", close);
    process.on("SIGTERM", close);
    return;
  }

  console.error("necrocard commands: validate | schema | run | serve | studio   [--stack <path>] [--card <id>] [--set k=v] [--live] [--port <n>]");
  process.exit(2);
}

main().catch((error: unknown) => {
  console.error(`necrocard: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
