import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stringifyCanonical } from "../../src/core/canonical.js";
import type { RunRecord } from "../../src/core/types.js";
import { loadRun, saveRun } from "../../src/run-store.js";

const record: RunRecord = {
  runId: "run-store-1",
  stackId: "greenhouse-ward",
  stackFile: "examples/greenhouse-ward.stack.json",
  stackSha256: "abc123",
  startedAt: "2026-11-28T00:00:00.000Z",
  args: { threshold: 22, crop: "tomato" },
  ok: true,
  ms: 73,
  tokens: 0,
  model: "fixture/deterministic",
  steps: [{ cardId: "read-plot", status: "ok", ms: 30, outputs: { data: { rows: [] }, source: "file:data/greenhouse.csv" }, source: "file:data/greenhouse.csv" }],
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "necrocard-runs-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("run-store", () => {
  it("1. saveRun then loadRun round-trips byte-identical JSON (keys sorted, 2-space indent)", () => {
    const saved = saveRun(record, dir);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    const onDisk = readFileSync(saved.value, "utf8");
    // Canonical: keys sorted, two-space indent, trailing newline.
    expect(onDisk).toBe(stringifyCanonical(record));

    const loaded = loadRun(record.runId, dir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value).toEqual(record);

    // A second save of the loaded record is byte-identical to the first.
    const resaved = saveRun(loaded.value, dir);
    expect(resaved.ok).toBe(true);
    if (resaved.ok) expect(readFileSync(resaved.value, "utf8")).toBe(onDisk);
  });

  it("2. loadRun of an unknown id returns E_NOT_FOUND and the path it tried", () => {
    const loaded = loadRun("does-not-exist", dir);
    expect(loaded.ok).toBe(false);
    if (loaded.ok) return;
    expect(loaded.code).toBe("E_NOT_FOUND");
    expect(loaded.message).toContain(path.join(dir, "does-not-exist.json"));
  });
});
