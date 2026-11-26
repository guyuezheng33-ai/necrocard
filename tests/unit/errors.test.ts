import { describe, expect, it } from "vitest";
import { ERROR_CODES, fail, isOk, ok, unwrap } from "../../src/core/errors.js";

describe("error model", () => {
  it("ok() carries a value and a discriminant", () => {
    const r = ok(42);
    expect(r.ok).toBe(true);
    expect(r.value).toBe(42);
    expect(isOk(r)).toBe(true);
  });

  it("fail() keeps code, message and hint", () => {
    const r = fail("E_TYPE", "bad number", { hint: "use a number", card: "weigh" });
    expect(r.ok).toBe(false);
    expect(r.code).toBe("E_TYPE");
    expect(r.message).toBe("bad number");
    expect(r.hint).toBe("use a number");
    expect(r.card).toBe("weigh");
  });

  it("fail() omits undefined extras instead of writing null", () => {
    const r = fail("E_PARSE", "nope");
    expect(Object.keys(r).sort()).toEqual(["code", "message", "ok"]);
  });

  it("unwrap throws with code, message and hint", () => {
    expect(() => unwrap(fail("E_EMPTY", "empty list", { hint: "widen the filter" }))).toThrow(
      /E_EMPTY: empty list \(widen the filter\)/,
    );
    expect(unwrap(ok("fine"))).toBe("fine");
  });

  it("every declared code is a stable string constant", () => {
    expect(ERROR_CODES.length).toBeGreaterThan(20);
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
    for (const code of ERROR_CODES) expect(code).toMatch(/^E_[A-Z_]+$/);
  });
});
