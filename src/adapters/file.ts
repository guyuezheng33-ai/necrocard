import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fail, ok, type Result } from "../core/errors.js";
import type { FetchResult, FileAdapter } from "../core/engine.js";

/**
 * `file:data/...` only. Escapes outside `data/` are rejected, so a stack can
 * never read the repo's secrets even though it is just a JSON file.
 */
export function createFileAdapter(rootDir: string): FileAdapter {
  const dataRoot = path.resolve(rootDir, "data");
  return {
    async read(requestPath: string, maxBytes: number): Promise<Result<FetchResult>> {
      const rel = requestPath.replace(/\\/g, "/").replace(/^\.?\//, "");
      if (!rel.startsWith("data/")) {
        return fail("E_HOST_DENIED", `file access is limited to data/, got '${rel}'`, { hint: "move the asset under data/ or use an https endpoint" });
      }
      if (rel.includes("..") || rel.includes("\0")) {
        return fail("E_HOST_DENIED", `path traversal is not allowed: '${rel}'`);
      }
      const absolute = path.resolve(rootDir, rel);
      if (!absolute.startsWith(dataRoot + path.sep) && absolute !== dataRoot) {
        return fail("E_HOST_DENIED", `resolved path escapes data/: '${rel}'`);
      }
      try {
        const info = await stat(absolute);
        if (info.size > maxBytes) return fail("E_TOO_LARGE", `${rel} is ${info.size} bytes, limit ${maxBytes}`);
        const text = await readFile(absolute, "utf8");
        return ok({ text, source: `file:${rel}` });
      } catch {
        return fail("E_NOT_FOUND", `bundled file not found: ${rel}`, { hint: "check the path under data/" });
      }
    },
  };
}
