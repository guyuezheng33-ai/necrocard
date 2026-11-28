#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createFileAdapter } from "./adapters/file.js";
import { createHttpAdapter } from "./adapters/http.js";
import { createFixtureAdapter, llmFromEnv } from "./adapters/llm.js";
import { stringifyCanonical } from "./core/canonical.js";
import { lastOutputs, replayRun, runStack, type Adapters, type Drift } from "./core/engine.js";
import { parseStack } from "./core/stack.js";
import type { Stack } from "./core/types.js";
import { buildToolList, createNecroServer } from "./mcp/server.js";
import { loadRun, runsDir, saveRun } from "./run-store.js";

function stackSha(stack: Stack): string {
  return createHash("sha256").update(stringifyCanonical(stack)).digest("hex");
}

/** First 40 characters of a value on one line, for the drift report. */
function snippet(value: unknown): string {
  const raw = typeof value === "string" ? value : JSON.stringify(value) ?? String(value);
  const text = raw.replace(/\s+/g, " ").trim();
  return text.length > 40 ? `${text.slice(0, 40)}...` : text;
}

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

function loadStackFrom(file: string): Stack {
  const absolute = path.resolve(file);
  const parsed = parseStack(readFileSync(absolute, "utf8"));
  if (!parsed.ok) {
    console.error(`necrocard: ${parsed.code}: ${parsed.message}${parsed.hint ? ` — ${parsed.hint}` : ""}`);
    process.exit(1);
  }
  return parsed.value;
}

function loadStackWithFile(): { stack: Stack; file: string } {
  const file = flag("stack");
  if (!file) {
    console.error("necrocard: --stack <path> is required");
    process.exit(2);
  }
  return { stack: loadStackFrom(file), file };
}

function loadStack(): Stack {
  return loadStackWithFile().stack;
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
    const { stack, file: stackFile } = loadStackWithFile();
    const dryRun = has("dry-run");
    if (dryRun && has("live")) {
      console.error("necrocard: --dry-run is fixture-only, drop --live");
      process.exit(2);
    }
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
    const result = await runStack(stack, args, adapters, card === undefined ? {} : { until: card });
    if (!result.ok) {
      console.error(`necrocard: ${result.code}: ${result.message}${result.hint ? ` — ${result.hint}` : ""}`);
      process.exit(1);
    }
    const record = { ...result.value, stackFile, stackSha256: stackSha(stack) };
    console.log(`run ${record.runId} on ${record.stackId} (${record.ms}ms, llm=${adapters.llm.id})`);
    for (const step of record.steps) {
      const detail = step.status === "ok" ? `${step.ms}ms` : `${step.code ?? "failed"}: ${step.message ?? ""}`;
      console.log(`  ${step.status.padEnd(7)} ${step.cardId.padEnd(20)} ${detail}`);
    }

    if (dryRun) {
      console.log(`record: (dry run, nothing written)`);
    } else {
      const dir = runsDir(process.env);
      const saved = saveRun(record, dir);
      if (!saved.ok) {
        console.error(`necrocard: ${saved.code}: ${saved.message}${saved.hint ? ` — ${saved.hint}` : ""}`);
        process.exit(2);
      }
      console.log(`record: ${path.relative(rootDir, saved.value).split(path.sep).join("/")}`);
    }

    console.log("");
    console.log(JSON.stringify(lastOutputs(record), null, 2));
    if (!record.ok) process.exitCode = 1;
    return;
  }

  if (command === "replay") {
    const runId = process.argv[3];
    if (!runId || runId.startsWith("--")) {
      console.error("necrocard: replay needs a run id — necrocard replay <runId> [--json] [--stack <path>]");
      process.exit(2);
    }
    const dir = runsDir(process.env);
    const loaded = loadRun(runId, dir);
    if (!loaded.ok) {
      console.error(`necrocard: ${loaded.code}: ${loaded.message}${loaded.hint ? ` — ${loaded.hint}` : ""}`);
      process.exit(2);
    }
    const record = loaded.value;

    const recordedFile = record.stackFile;
    const overrideFile = flag("stack");
    const stackFile =
      recordedFile && existsSync(path.resolve(recordedFile)) ? recordedFile : overrideFile ?? recordedFile;
    if (!stackFile || !existsSync(path.resolve(stackFile))) {
      console.error(`necrocard: E_NOT_FOUND: stack file '${stackFile ?? "(unrecorded)"}' not found — pass --stack <path>`);
      process.exit(2);
    }
    const stack = loadStackFrom(stackFile);

    const newSha = stackSha(stack);
    const stackChanged = record.stackSha256 !== undefined && record.stackSha256 !== newSha;
    const asJson = has("json");
    if (stackChanged && !asJson) {
      console.log(`stack changed since run: ${(record.stackSha256 as string).slice(0, 12)} -> ${newSha.slice(0, 12)}`);
    }

    // Replay never touches the network: these adapters throw if a fetch card ever reaches them.
    const adapters: Adapters = {
      http: {
        async request() {
          throw new Error("replay must not touch the network");
        },
      },
      file: {
        async read() {
          throw new Error("replay must not touch the filesystem for fetch cards");
        },
      },
      llm: createFixtureAdapter(),
    };

    const replayed = await replayRun(stack, record, adapters);
    if (!replayed.ok) {
      console.error(`necrocard: ${replayed.code}: ${replayed.message}${replayed.hint ? ` — ${replayed.hint}` : ""}`);
      process.exit(2);
    }
    const { report } = replayed.value;
    const ok = report.drifts.length === 0;

    if (asJson) {
      console.log(
        JSON.stringify(
          {
            runId: record.runId,
            stackId: record.stackId,
            stackChanged,
            drifts: report.drifts.map((d: Drift) => ({ cardId: d.cardId, path: d.path, recorded: d.recorded, recomputed: d.recomputed })),
            ok,
          },
          null,
          2,
        ),
      );
      if (!ok) process.exitCode = 1;
      return;
    }

    const llmLabel = "recorded";
    console.log(`replay ${record.runId}  stack=${record.stackId}  cards=${report.cards.length}  llm=${llmLabel}`);
    const driftByCard = new Map<string, Drift>();
    for (const d of report.drifts) if (!driftByCard.has(d.cardId)) driftByCard.set(d.cardId, d);
    for (const c of report.cards) {
      const drift = driftByCard.get(c.cardId);
      if (drift) {
        console.log(
          `  DRIFT    ${c.cardId.padEnd(16)}  ${drift.path}  recorded=${snippet(drift.recorded)}  recomputed=${snippet(drift.recomputed)}`,
        );
      } else {
        console.log(`  ok       ${c.cardId.padEnd(16)}  match`);
      }
    }
    const n = report.drifts.length;
    const stackNote = stackChanged ? "stack changed" : "stack unchanged";
    console.log(`replay: ${n} drift${n === 1 ? "" : "s"} across ${report.cards.length} cards (${stackNote})`);
    if (!ok) process.exitCode = 1;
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

  console.error("necrocard commands: validate | schema | run | replay <runId> | serve | studio   [--stack <path>] [--card <id>] [--set k=v] [--json] [--live] [--port <n>]");
  process.exit(2);
}

main().catch((error: unknown) => {
  console.error(`necrocard: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
