import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stringifyCanonical } from "./core/canonical.js";
import { fail, ok, type Result } from "./core/errors.js";
import type { RunRecord } from "./core/types.js";

/** Directory records live in: `NECROCARD_RUNS_DIR` if set, else `runs/` under the cwd. */
export function runsDir(env: NodeJS.ProcessEnv): string {
  const override = env.NECROCARD_RUNS_DIR;
  return override && override.trim() !== "" ? override : path.resolve(process.cwd(), "runs");
}

function recordPath(dir: string, runId: string): string {
  return path.join(dir, `${runId}.json`);
}

/**
 * Write `runs/<runId>.json` with keys sorted and a 2-space indent, so two saves of the same
 * record are byte-identical. Returns the path written.
 */
export function saveRun(record: RunRecord, dir: string): Result<string> {
  const file = recordPath(dir, record.runId);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, stringifyCanonical(record), "utf8");
  } catch (error) {
    return fail("E_INTERNAL", `could not write ${file}: ${error instanceof Error ? error.message : String(error)}`, {
      hint: "check that the runs directory is writable or set NECROCARD_RUNS_DIR",
    });
  }
  return ok(file);
}

/** Read `runs/<runId>.json`. Missing file → `E_NOT_FOUND` naming the path tried. */
export function loadRun(runId: string, dir: string): Result<RunRecord> {
  const file = recordPath(dir, runId);
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return fail("E_NOT_FOUND", `no run record at ${file}`, { hint: "run the stack first, or pass the id of an existing record" });
  }
  try {
    return ok(JSON.parse(text) as RunRecord);
  } catch (error) {
    return fail("E_PARSE", `run record at ${file} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, {
      hint: "the record file is corrupt; re-run the stack to regenerate it",
    });
  }
}
