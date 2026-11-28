import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const codec = require("../../src/studio/share-codec.cjs") as {
  ncShareEncode: (value: unknown) => { ok: boolean; value?: string; code?: string; message?: string };
  ncShareDecode: (text: unknown) => { ok: boolean; value?: unknown; code?: string; message?: string };
  NC_SHARE_MAX_JSON: number;
  NC_SHARE_MAX_CODE: number;
};
const { ncShareEncode, ncShareDecode, NC_SHARE_MAX_JSON, NC_SHARE_MAX_CODE } = codec;

const repoRoot = process.cwd();
const resale = JSON.parse(readFileSync(path.join(repoRoot, "examples", "resale-scan.stack.json"), "utf8")) as Record<string, unknown>;

describe("share codec", () => {
  it("round-trips the resale-scan stack file exactly", () => {
    const enc = ncShareEncode(resale);
    expect(enc.ok).toBe(true);
    const dec = ncShareDecode(enc.value as string);
    expect(dec.ok).toBe(true);
    expect(dec.value).toEqual(resale);
  });

  it("round-trips UTF-8 taglines (Chinese, emoji, combining marks)", () => {
    const stack = { ...resale, tagline: "组屋转售扫描 · 🏠 café naïve" };
    const enc = ncShareEncode(stack);
    expect(enc.ok).toBe(true);
    const dec = ncShareDecode(enc.value as string);
    expect(dec.ok).toBe(true);
    expect((dec.value as { tagline: string }).tagline).toBe("组屋转售扫描 · 🏠 café naïve");
  });

  it("emits only URL-safe base64url characters", () => {
    const enc = ncShareEncode(resale);
    expect(enc.ok).toBe(true);
    expect(enc.value).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(enc.value).not.toContain("=");
  });

  it("rejects malformed codes as values, never throws", () => {
    const bad: unknown[] = [
      "",
      "a b",
      "!!!",
      "abc", // valid alphabet, invalid base64 length/padding after restore
      ncShareEncode({ hello: "world" }).value, // valid JSON, not a stack
      ncShareEncode({ schemaVersion: "0.1", id: "x" }).value, // missing cards
      ncShareEncode([1, 2, 3]).value, // array, not object
      42,
      null,
      undefined,
    ];
    for (const input of bad) {
      const dec = ncShareDecode(input);
      expect(dec.ok).toBe(false);
      expect(typeof dec.code).toBe("string");
    }
  });

  it("enforces the 64 KiB body cap on both directions", () => {
    const big = { ...resale, tagline: "x".repeat(NC_SHARE_MAX_JSON) };
    const enc = ncShareEncode(big);
    expect(enc.ok).toBe(false);
    expect(enc.code).toBe("E_TOO_LARGE");
    const dec = ncShareDecode("A".repeat(NC_SHARE_MAX_CODE + 1));
    expect(dec.ok).toBe(false);
    expect(dec.code).toBe("E_TOO_LARGE");
  });

  it("never throws on arbitrary fuzz strings", () => {
    let seed = 12345;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_+/= \n\t%";
    for (let i = 0; i < 200; i += 1) {
      const len = Math.floor(rand() * 300);
      let s = "";
      for (let j = 0; j < len; j += 1) s += alphabet[Math.floor(rand() * alphabet.length)];
      const dec = ncShareDecode(s);
      expect(typeof dec.ok).toBe("boolean");
      if (!dec.ok) expect(typeof dec.code).toBe("string");
    }
  });
});