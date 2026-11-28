/**
 * Bake the studio into a single HTML file.
 *
 * Judges should not have to install Node to see what the project does, and an MCP server cannot be
 * hosted as a public URL anyway. So this runs every example stack for real, once per card, and
 * embeds those records into the same page the live studio serves. The snapshot is read-only: it
 * says so on screen, and it cannot claim a result that was not actually produced today.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cardPage, listStacks, loadStackFile, manifestOf, adaptersFor, runResponse, pageWithCodec } from "./server.js";
import type { Stack } from "../core/types.js";

interface BakedCardPage {
  readonly card: string;
  readonly markdown: string;
}

interface Baked {
  readonly meta: {
    readonly generatedAt: string;
    readonly llm: string;
    readonly note: string;
  };
  readonly stacks: { path: string; id: string; name: string; tagline: string; cards: number }[];
  readonly sources: Record<string, unknown>;
  readonly manifests: Record<string, Record<string, unknown>>;
  readonly cards: Record<string, BakedCardPage>;
  readonly runs: Record<string, unknown>;
  readonly errors: Record<string, { code: string; message: string; hint?: string }>;
}

function defaultsOf(stack: Stack): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  for (const v of stack.vars) if (v.default !== undefined) args[v.name] = v.default;
  return args;
}

/**
 * A real SEC payload is megabytes of XBRL facts. The snapshot has to stay one page, so oversized
 * values are replaced by a marker that says exactly how much was dropped — never silently.
 */
function shrink(value: unknown, depth = 0): unknown {
  if (typeof value === "string") {
    return value.length <= 2000 ? value : `${value.slice(0, 2000)} … [${value.length} chars, truncated]`;
  }
  if (Array.isArray(value)) {
    if (value.length > 10) {
      return { __truncated: `array of ${value.length}, first 3 shown`, preview: value.slice(0, 3).map((v) => shrink(v, depth + 1)) };
    }
    return value.map((v) => shrink(v, depth + 1));
  }
  if (value !== null && typeof value === "object") {
    if (depth >= 6) return "[deep object, truncated]";
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = shrink(v, depth + 1);
    return out;
  }
  return value;
}

function shrinkRun(response: unknown): unknown {
  const body = response as { record?: { steps?: { outputs?: unknown }[] } } & Record<string, unknown>;
  if (body.record?.steps) {
    body.record.steps = body.record.steps.map((step) => ({
      ...step,
      ...(step.outputs === undefined ? {} : { outputs: shrink(step.outputs) as Record<string, unknown> }),
    }));
  }
  if (body.result !== undefined) body.result = shrink(body.result);
  return body;
}

async function bake(rootDir: string): Promise<Baked> {
  const stacks = listStacks(rootDir);
  const sources: Record<string, unknown> = {};
  const manifests: Record<string, Record<string, unknown>> = {};
  const cards: Record<string, BakedCardPage> = {};
  const runs: Record<string, unknown> = {};
  const errors: Record<string, { code: string; message: string; hint?: string }> = {};
  let llm = "fixture/deterministic";

  for (const entry of stacks) {
    const stack = loadStackFile(path.join(rootDir, "examples", entry.path));
    if (!stack) {
      errors[entry.path] = { code: "E_SCHEMA", message: `${entry.path} does not validate` };
      continue;
    }
    sources[entry.path] = stack;
    manifests[entry.path] = manifestOf(stack);
    for (const card of stack.cards) cards[`${entry.path}|${card.id}`] = { card: card.id, markdown: cardPage(stack, card) };

    const args = defaultsOf(stack);
    const adapters = adaptersFor(rootDir, false);
    llm = adapters.llm.id;
    const whole = await runResponse(stack, args, adapters, undefined);
    runs[`${entry.path}|`] = shrinkRun(whole);
    if (whole.ok !== true) {
      const code = typeof whole.code === "string" ? whole.code : "E_INTERNAL";
      errors[entry.path] = { code, message: typeof whole.message === "string" ? whole.message : "run failed" };
    }
    for (const card of stack.cards) {
      runs[`${entry.path}|${card.id}`] = shrinkRun(await runResponse(stack, args, adapters, card.id));
    }
  }

  const failed = Object.keys(errors).length;
  return {
    meta: {
      generatedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
      llm,
      note:
        failed === 0
          ? "Static snapshot. Every run below was executed for real before this page was written; inputs are frozen."
          : `Static snapshot with ${failed} stack(s) failing to bake — see the error panel.`,
    },
    stacks,
    sources,
    manifests,
    cards,
    runs,
    errors,
  };
}

/** The page reads `window.__NC_STATIC__` when present and answers its own API calls from it. */
function embed(data: Baked): string {
  const html = pageWithCodec();
  const marker = "<script>\nconst $ =";
  if (!html.includes(marker)) throw new Error("page.html shape changed: script marker not found");
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return html.replace(marker, `<script>window.__NC_STATIC__ = ${json};</script>\n<script>\nconst $ =`);
}

export async function exportStatic(rootDir: string, outDir: string): Promise<string> {
  const data = await bake(rootDir);
  const target = path.join(outDir, "index.html");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(target, embed(data), "utf8");
  return target;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rootDir = process.cwd();
  const outDir = path.join(rootDir, "demo");
  const file = await exportStatic(rootDir, outDir);
  console.log(`wrote ${file} (${(readFileSync(file).length / 1024).toFixed(0)} KB)`);
}
