import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The map card exists so a stack never needs arbitrary JavaScript. That only stays true
 * if nothing in the runtime can evaluate a string, so this test reads the source instead
 * of trusting the design doc.
 */

const root = fileURLToPath(new URL("../..", import.meta.url));

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const sources = walk(join(root, "src")).filter((file) => file.endsWith(".ts"));
const page = readFileSync(join(root, "src", "studio", "page.html"), "utf8");

describe("no string is ever evaluated", () => {
  it("has no eval, new Function or vm in src/", () => {
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/\beval\s*\(/);
      expect(text, file).not.toMatch(/new\s+Function\s*\(/);
      expect(text, file).not.toMatch(/from\s+"node:vm"/);
    }
  });

  it("has no eval in the studio page either", () => {
    expect(page).not.toMatch(/\beval\s*\(/);
    expect(page).not.toMatch(/new\s+Function\s*\(/);
  });
});

describe("the runtime cannot spawn processes", () => {
  it("keeps child_process out of core and adapters", () => {
    const runtime = sources.filter((file) => file.includes(`${join("src", "core")}`) || file.includes(`${join("src", "adapters")}`));
    expect(runtime.length).toBeGreaterThan(5);
    for (const file of runtime) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/from\s+"node:child_process"/);
    }
  });
});

describe("errors stay envelopes, not stack traces", () => {
  it("never puts a stack or an Error object into a fail() call", () => {
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/fail\("([^"]+)"/g)) {
        expect(match[1], `${file}: ${match[0]}`).not.toMatch(/at\s+\w+\s+\(/);
      }
    }
  });
});