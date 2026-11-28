import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFileAdapter } from "../../src/adapters/file.js";
import { createFixtureAdapter } from "../../src/adapters/llm.js";
import { replayRun, runStack, type Adapters } from "../../src/core/engine.js";
import { parseStack } from "../../src/core/stack.js";
import type { RunRecord } from "../../src/core/types.js";
import { loadRun, saveRun } from "../../src/run-store.js";

const STACK_FILE = path.resolve(process.cwd(), "examples/greenhouse-ward.stack.json");
const loadGreenhouse = () => {
  const r = parseStack(readFileSync(STACK_FILE, "utf8"));
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.value;
};

/** Adapters for the original (recording) run: real file reads, fixture model, fixed clock/id. */
const recordAdapters = (): Adapters => ({
  http: { request: async () => { throw new Error("no http in these tests"); } },
  file: createFileAdapter(process.cwd()),
  llm: createFixtureAdapter(),
  clock: () => new Date("2026-11-28T00:00:00.000Z"),
  runId: () => "run-replay-fixture",
});

/** Replay adapters that throw if the network or a fetch read is ever reached. */
const offlineAdapters = (): Adapters => ({
  http: { request: async () => { throw new Error("replay touched the network"); } },
  file: { read: async () => { throw new Error("replay touched the filesystem"); } },
  llm: createFixtureAdapter(),
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "necrocard-replay-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function recordGreenhouse(): Promise<RunRecord> {
  const stack = loadGreenhouse();
  const run = await runStack(stack, { threshold: 22, crop: "tomato" }, recordAdapters());
  if (!run.ok) throw new Error(`recording failed: ${run.code}`);
  const record: RunRecord = { ...run.value, stackFile: "examples/greenhouse-ward.stack.json", stackSha256: "" };
  const saved = saveRun(record, dir);
  if (!saved.ok) throw new Error(`save failed: ${saved.code}`);
  return record;
}

describe("replay", () => {
  it("3. replays the greenhouse run offline, every card matches, ok", async () => {
    const record = await recordGreenhouse();
    const loaded = loadRun(record.runId, dir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const replayed = await replayRun(loadGreenhouse(), loaded.value, offlineAdapters());
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;
    expect(replayed.value.report.drifts).toEqual([]);
    expect(replayed.value.report.cards.every((c) => c.matched)).toBe(true);
  });

  it("4. tampering a recomputed card's output by one character yields exactly one drift at that card", async () => {
    // Only map/render cards are recomputed, so tamper the recorded render output.
    const record = await recordGreenhouse();
    const raw = JSON.parse(readFileSync(path.join(dir, `${record.runId}.json`), "utf8")) as RunRecord;
    const steps = raw.steps.map((s) => ({ ...s, outputs: s.outputs ? { ...s.outputs } : s.outputs }));
    const printStep = steps.find((s) => s.cardId === "print-round");
    expect(printStep?.outputs?.markdown).toBeTruthy();
    const markdown = printStep!.outputs!.markdown as string;
    printStep!.outputs!.markdown = `${markdown}X`;
    const tampered: RunRecord = { ...raw, steps };
    writeFileSync(path.join(dir, `${record.runId}.json`), JSON.stringify(tampered));

    const loaded = loadRun(record.runId, dir);
    if (!loaded.ok) throw new Error("load failed");
    const replayed = await replayRun(loadGreenhouse(), loaded.value, offlineAdapters());
    if (!replayed.ok) throw new Error("replay failed");
    expect(replayed.value.report.drifts).toHaveLength(1);
    const drift = replayed.value.report.drifts[0]!;
    expect(drift.cardId).toBe("print-round");
    expect(drift.path).toBe("outputs.markdown");
  });

  it("5. editing a template string changes the stack sha and the drift names the affected card", async () => {
    const record = await recordGreenhouse();
    // Record the sha of the pristine stack so stackChanged can be detected.
    const pristine = loadGreenhouse();
    const { createHash } = await import("node:crypto");
    const { stringifyCanonical } = await import("../../src/core/canonical.js");
    const pristineSha = createHash("sha256").update(stringifyCanonical(pristine)).digest("hex");

    // Edit the render card's title template — this changes the markdown it produces.
    const edited = loadGreenhouse();
    const editedStack = {
      ...edited,
      cards: edited.cards.map((c) =>
        c.id === "print-round" && c.kind === "render" ? { ...c, body: { ...c.body, title: "Duty Slip (revised)" } } : c,
      ),
    };
    const editedSha = createHash("sha256").update(stringifyCanonical(editedStack)).digest("hex");
    expect(editedSha).not.toBe(pristineSha);

    const loaded = loadRun(record.runId, dir);
    if (!loaded.ok) throw new Error("load failed");
    const withSha: RunRecord = { ...loaded.value, stackSha256: pristineSha };
    const stackChanged = withSha.stackSha256 !== editedSha;
    expect(stackChanged).toBe(true);

    const replayed = await replayRun(editedStack, withSha, offlineAdapters());
    if (!replayed.ok) throw new Error("replay failed");
    expect(replayed.value.report.drifts.length).toBeGreaterThan(0);
    expect(replayed.value.report.drifts.some((d) => d.cardId === "print-round")).toBe(true);
  });

  it("6. a recorded failed fetch stops replay at that card, downstream skipped, E_UPSTREAM preserved", async () => {
    const stack = loadGreenhouse();
    // Craft a record whose fetch card failed (as a wrong-CIK fetch would), downstream skipped.
    const record: RunRecord = {
      runId: "run-replay-fail",
      stackId: stack.id,
      stackFile: "examples/greenhouse-ward.stack.json",
      stackSha256: "",
      startedAt: "2026-11-28T00:00:00.000Z",
      args: { threshold: 22, crop: "tomato" },
      ok: false,
      ms: 5,
      tokens: 0,
      steps: [
        { cardId: "read-plot", status: "failed", ms: 2, code: "E_UPSTREAM", message: "endpoint returned 404", hint: "check the CIK" },
        { cardId: "find-dry-beds", status: "skipped", ms: 0, code: "E_MISSING_INPUT", message: "upstream 'read-plot' failed" },
        { cardId: "prescribe-round", status: "skipped", ms: 0, code: "E_MISSING_INPUT", message: "upstream 'find-dry-beds' failed" },
        { cardId: "print-round", status: "skipped", ms: 0, code: "E_MISSING_INPUT", message: "upstream 'prescribe-round' failed" },
      ],
    };
    saveRun(record, dir);
    const loaded = loadRun(record.runId, dir);
    if (!loaded.ok) throw new Error("load failed");

    const replayed = await replayRun(stack, loaded.value, offlineAdapters());
    if (!replayed.ok) throw new Error("replay failed");
    const steps = replayed.value.record.steps;
    const read = steps.find((s) => s.cardId === "read-plot")!;
    expect(read.status).toBe("failed");
    expect(read.code).toBe("E_UPSTREAM");
    expect(steps.find((s) => s.cardId === "find-dry-beds")!.status).toBe("skipped");
    expect(steps.find((s) => s.cardId === "prescribe-round")!.status).toBe("skipped");
    expect(steps.find((s) => s.cardId === "print-round")!.status).toBe("skipped");
    // No drift reported because nothing downstream was recomputed.
    expect(replayed.value.report.drifts).toEqual([]);
  });
});
