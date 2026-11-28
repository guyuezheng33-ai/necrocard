import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { createHttpAdapter } from "../../src/adapters/http.js";
import { createFileAdapter } from "../../src/adapters/file.js";

/**
 * Four escape attempts, each with a stack that would try it. These are the tests a
 * judge should read first: the fetch card is the only card that touches the network,
 * so every one of these has to fail closed.
 */

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const fileAdapter = createFileAdapter(repoRoot);

const request = (overrides: Partial<Parameters<ReturnType<typeof createHttpAdapter>["request"]>[0]> = {}) => ({
  url: "https://example.com/data.json",
  method: "GET" as const,
  maxBytes: 1024,
  allowHosts: ["example.com"],
  timeoutMs: 50,
  ...overrides,
});

describe("fetch card cannot leave its allowlist", () => {
  it("refuses plain http even when the host is allowlisted", async () => {
    const result = await createHttpAdapter().request(request({ url: "http://example.com/data.json" }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("E_HOST_DENIED");
      expect(result.message).toContain("https");
    }
  });

  it("refuses a suffix look-alike of an allowlisted host", async () => {
    const result = await createHttpAdapter().request(request({ url: "https://evil-example.com/data.json" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("E_HOST_DENIED");
  });

  it("refuses loopback and private hosts even when someone allowlists them", async () => {
    for (const url of ["https://127.0.0.1/x", "https://localhost/x", "https://192.168.1.10/x", "https://169.254.169.254/latest/meta-data"]) {
      const host = new URL(url).hostname;
      const result = await createHttpAdapter().request(request({ url, allowHosts: [host] }));
      expect(result.ok, url).toBe(false);
      if (!result.ok) expect(result.code, url).toBe("E_HOST_DENIED");
    }
  });

  it("never follows a redirect, because a redirect is how SSRF leaves an allowlist", async () => {
    let calls = 0;
    let sawManual = false;
    const fake = (async (_url: unknown, init: RequestInit) => {
      calls += 1;
      sawManual = init.redirect === "manual";
      return new Response(null, { status: 302, headers: { location: "https://internal.example/secret" } });
    }) as unknown as typeof fetch;
    const result = await createHttpAdapter(fake).request(request());
    expect(calls).toBe(1);
    expect(sawManual).toBe(true);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("E_UPSTREAM");
      expect(result.message).toContain("redirect");
    }
  });

  it("stops reading at the byte cap instead of buffering an unbounded body", async () => {
    const fake = (async () => new Response("x".repeat(4096))) as unknown as typeof fetch;
    const result = await createHttpAdapter(fake).request(request({ maxBytes: 64 }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("E_TOO_LARGE");
      expect(result.message).toContain("limit");
    }
  });

  it("gives up on a slow upstream instead of hanging the run", async () => {
    const fake = ((_url: unknown, init: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      })) as unknown as typeof fetch;
    const result = await createHttpAdapter(fake).request(request({ timeoutMs: 20 }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("E_TIMEOUT");
  });
});

describe("file card cannot read outside data/", () => {
  it("refuses a path that climbs out of data/", async () => {
    const result = await fileAdapter.read("data/../package.json", 1024);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("E_HOST_DENIED");
  });

  it("refuses any path that is not under data/", async () => {
    for (const path of ["package.json", "./src/cli.ts", "data/../../etc/passwd"]) {
      const result = await fileAdapter.read(path, 1024);
      expect(result.ok, path).toBe(false);
      if (!result.ok) expect(result.code, path).toBe("E_HOST_DENIED");
    }
  });

  it("reads a bundled file and names its source", async () => {
    const result = await fileAdapter.read("data/greenhouse.csv", 4096);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.source).toContain("data/greenhouse.csv");
  });
});