import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { execSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * R5.7: the CLI must be able to rehearse a stack without leaving a record behind, and must refuse
 * a rehearsal that would quietly reach the network.
 */
describe("--dry-run (R5.7)", () => {
  it("runs on fixtures, prints the numbers, writes nothing", () => {
    const runs = mkdtempSync(path.join(tmpdir(), "necrocard-dry-"));
    try {
      const output = execSync(
        "npx tsx src/cli.ts run --stack examples/greenhouse-ward.stack.json --dry-run --card find-dry-beds",
        {
          cwd: root,
          env: { ...process.env, NECROCARD_RUNS_DIR: runs },
          encoding: "utf8",
          stdio: ["pipe", "pipe", "ignore"],
        },
      );

      expect(output).toContain("rowsTotal");
      expect(output).toContain("(dry run, nothing written)");
      expect(readdirSync(runs)).toHaveLength(0);
    } finally {
      rmSync(runs, { recursive: true, force: true });
    }
  });

  it("refuses --dry-run with --live, and says why", () => {
    let status: number | undefined;
    let stderr = "";

    try {
      execSync("npx tsx src/cli.ts run --stack examples/greenhouse-ward.stack.json --dry-run --live", {
        cwd: root,
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (error) {
      const e = error as { status?: number; stderr?: Buffer | string | null; message?: string };
      status = e.status;
      stderr = String(e.stderr ?? e.message ?? "");
    }

    expect(status).toBe(2);
    expect(stderr).toContain("--dry-run is fixture-only, drop --live");
  });
});
