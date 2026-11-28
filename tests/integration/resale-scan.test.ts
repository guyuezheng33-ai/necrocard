import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { parseCsv, runStack } from "../../src/core/engine.js";
import { parseStack } from "../../src/core/stack.js";
import { createFileAdapter } from "../../src/adapters/file.js";
import { createFixtureAdapter } from "../../src/adapters/llm.js";
import { unwrap } from "../../src/core/errors.js";
import type { Adapters } from "../../src/core/engine.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * R6.5: the third example stack runs on a frozen public open-data slice (data.gov.sg HDB
 * resale, Singapore ODL v1.0). The numbers below are hand-computed from the committed CSV;
 * if the slice ever changes, this test is the alarm. The budget variant is recomputed from
 * the raw CSV as an independent oracle, not through the DSL.
 */
describe("resale-scan on the frozen HDB slice (R6.5)", () => {
  it("computes the published baseline offline, exactly", () => {
    const runs = mkdtempSync(path.join(tmpdir(), "necrocard-resale-"));
    try {
      const output = execSync(
        "npx tsx src/cli.ts run --stack examples/resale-scan.stack.json --dry-run --card scan-market",
        {
          cwd: root,
          env: { ...process.env, NECROCARD_RUNS_DIR: runs },
          encoding: "utf8",
          stdio: ["pipe", "pipe", "ignore"],
        },
      );

      expect(output).toContain('"txCount": 100');
      expect(output).toContain('"medianPrice": 541944');
      expect(output).toContain('"meanPsm": 7416.5371');
      expect(output).toContain('"fourShare": 38');
      expect(output).toContain('"fourMedian": 547500');
      expect(output).toContain('"affordableCount": 54');
      expect(output).toContain('"affordableShare": 54');
      expect(output).toContain('"priciest": 1588000');
      expect(output).toContain("(dry run, nothing written)");
      expect(readdirSync(runs)).toHaveLength(0);
    } finally {
      rmSync(runs, { recursive: true, force: true });
    }
  });

  it("honours a different budget, checked against the raw CSV", async () => {
    const csv = unwrap(parseCsv(readFileSync(path.join(root, "data/hdb-resale-bedok.csv"), "utf8")));
    const budget = 300000;
    const expected = csv.rows.filter((r) => typeof r.resale_price === "number" && r.resale_price <= budget).length;
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(54);

    const stack = unwrap(parseStack(readFileSync(path.join(root, "examples/resale-scan.stack.json"), "utf8")));
    const adapters: Adapters = {
      http: { request: async () => { throw new Error("resale-scan must not touch the network"); } },
      file: createFileAdapter(root),
      llm: createFixtureAdapter(),
    };
    const record = unwrap(await runStack(stack, { budget }, adapters));
    const step = record.steps.find((s) => s.cardId === "scan-market");
    expect(step?.status).toBe("ok");
    expect(step?.outputs?.affordableCount).toBe(expected);
    expect(step?.outputs?.medianPrice).toBe(541944);
  });

  it("prints the licence attribution on the rendered page", () => {
    const output = execSync("npx tsx src/cli.ts run --stack examples/resale-scan.stack.json --dry-run", {
      cwd: root,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    });

    expect(output).toContain("Resale Scan — Bedok (SGD)");
    expect(output).toContain("$541.94K");
    expect(output).toContain("Singapore Open Data Licence version 1.0");
    expect(output).toContain("accessed on 2026-11-28");
    expect(output).toContain("(dry run, nothing written)");
  });
});