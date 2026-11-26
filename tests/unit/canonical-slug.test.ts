import { describe, expect, it } from "vitest";
import { canonicalEqual, stringifyCanonical } from "../../src/core/canonical.js";
import { assignToolNames, slugify, toolName } from "../../src/core/slug.js";

describe("canonical JSON", () => {
  it("sorts keys recursively and ends with one newline", () => {
    const out = stringifyCanonical({ b: 1, a: { d: [3, 2], c: 2 } });
    expect(out).toBe('{\n  "a": {\n    "c": 2,\n    "d": [\n      3,\n      2\n    ]\n  },\n  "b": 1\n}\n');
  });

  it("is insensitive to key order", () => {
    expect(canonicalEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(canonicalEqual({ a: 1 }, { a: 2 })).toBe(false);
  });

  it("keeps array order significant", () => {
    expect(canonicalEqual([1, 2], [2, 1])).toBe(false);
  });

  it("round-trips unicode without escaping it", () => {
    expect(stringifyCanonical({ s: "亡灵卡片" })).toContain("亡灵卡片");
  });
});

describe("slug and tool names", () => {
  it("slugifies to lowercase words joined by underscore", () => {
    expect(slugify("Read the Plot!")).toBe("read_the_plot");
    expect(slugify("  multiple   spaces ")).toBe("multiple_spaces");
  });

  it("produces a namespaced tool name within 64 chars", () => {
    expect(toolName("greenhouse-ward", "Read the Plot", new Set())).toBe("greenhouse_ward__read_the_plot");
  });

  it("disambiguates collisions with a numeric suffix", () => {
    const taken = new Set(["s__read"]);
    expect(toolName("s", "Read", taken)).toBe("s__read_2");
    expect(toolName("s", "Read", new Set(["s__read", "s__read_2"]))).toBe("s__read_3");
  });

  it("never exceeds 64 characters even for long titles", () => {
    const name = toolName("a-very-long-stack-identifier-here", "A".repeat(120), new Set());
    expect(name.length).toBeLessThanOrEqual(64);
    expect(name).toMatch(/^[a-z0-9_]+$/);
  });

  it("assigns unique names to every card in a stack", () => {
    const names = assignToolNames("s", ["Read", "Read", "Read"]);
    expect(new Set(names).size).toBe(3);
    expect(names[0]).toBe("s__read");
    expect(names[1]).toBe("s__read_2");
    expect(names[2]).toBe("s__read_3");
  });

  it("keeps unicode titles callable by falling back to a safe slug", () => {
    expect(slugify("读取地块")).toMatch(/^[a-z0-9_]*$/);
    expect(toolName("s", "读取地块", new Set())).toMatch(/^s__[a-z0-9_]+$/);
  });
});
