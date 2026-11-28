import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Server } from "node:http";
import { createStudioServer } from "../../src/studio/server.js";

const require = createRequire(import.meta.url);
const { ncShareEncode, ncShareDecode } = require("../../src/studio/share-codec.cjs") as {
  ncShareEncode: (value: unknown) => { ok: boolean; value?: string };
  ncShareDecode: (text: string) => { ok: boolean; value?: unknown };
};

const repoRoot = process.cwd();
// The studio API addresses stacks by file name inside examples/ (see listStacks/resolveStackPath).
const resalePath = "resale-scan.stack.json";
const resale = JSON.parse(readFileSync(path.join(repoRoot, "examples", resalePath), "utf8")) as Record<string, unknown>;

async function request(server: Server, method: string, urlPath: string, body?: unknown): Promise<Response> {
  const { address, port } = server.address() as { address: string; port: number };
  return fetch(`http://${address}:${port}${urlPath}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

let server: Server;
beforeEach(async () => {
  server = createStudioServer({ rootDir: repoRoot });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});
afterEach(() => server.close());

describe("share link surface", () => {
  it("GET /api/source serves the raw stack and refuses path traversal", async () => {
    const ok = await request(server, "GET", `/api/source?path=${encodeURIComponent(resalePath)}`);
    expect(ok.status).toBe(200);
    const stack = (await ok.json()) as { id: string };
    expect(stack.id).toBe("resale-scan");

    const bad = await request(server, "GET", `/api/source?path=${encodeURIComponent("../../package.json")}`);
    expect(bad.status).toBe(400);
    const err = (await bad.json()) as { code: string };
    expect(err.code).toBe("E_PATH");
  });

  it("a #s= code round-trips through the server: decode → /api/manifest → same tools as the file", async () => {
    const enc = ncShareEncode(resale);
    expect(enc.ok).toBe(true);
    const dec = ncShareDecode(enc.value as string);
    expect(dec.ok).toBe(true);

    const viaLink = await request(server, "POST", "/api/manifest", { stack: dec.value });
    expect(viaLink.status).toBe(200);
    const manifest = (await viaLink.json()) as { id: string; tools: { name: string }[] };
    expect(manifest.id).toBe("resale-scan");

    const viaFile = await request(server, "GET", `/api/stack?path=${encodeURIComponent(resalePath)}`);
    const fileManifest = (await viaFile.json()) as { tools: { name: string }[] };
    expect(manifest.tools.map((t) => t.name)).toEqual(fileManifest.tools.map((t) => t.name));

    const broken = await request(server, "POST", "/api/manifest", { stack: { id: "x", cards: [] } });
    expect(broken.status).toBe(422);
    const err = (await broken.json()) as { ok: boolean; error: { code: string } };
    expect(err.ok).toBe(false);
    expect(typeof err.error.code).toBe("string");

    const page = await request(server, "POST", "/api/card-page", { stack: dec.value, card: "scan-market" });
    expect(page.status).toBe(200);
    const cardPage = (await page.json()) as { markdown: string };
    expect(cardPage.markdown).toContain("scan-market");
  });

  it("both served surfaces carry the injected codec and the share UI", async () => {
    const res = await request(server, "GET", "/");
    const html = await res.text();
    expect(html).toContain("function ncShareEncode");
    expect(html).toContain("function ncShareDecode");
    expect(html).toContain('id="shareBtn"');
    expect(html).toContain("#s=");
    expect(html).not.toContain("__SHARE_CODEC__");

    const demo = readFileSync(path.join(repoRoot, "demo", "index.html"), "utf8");
    expect(demo).toContain("function ncShareEncode");
    expect(demo).toContain('id="shareBtn"');
    expect(demo).toContain('"sources"');
    expect(demo).toContain("resale-scan");

    // "Opens on a finished product": the landing stack's whole run must be baked, and its last
    // step must carry the printed note, or the judge's first screen is an empty panel.
    const block = demo.match(/<script>window\.__NC_STATIC__ = ([\s\S]*?);<\/script>/);
    const raw = block?.[1];
    if (raw === undefined) throw new Error("demo has no baked data block");
    const baked = JSON.parse(raw) as {
      runs: Record<string, { ok: boolean; record: { steps: { outputs?: { markdown?: string } }[] } }>;
    };
    const whole = baked.runs["resale-scan.stack.json|"];
    if (whole === undefined) throw new Error("demo has no baked whole-run for the landing stack; run npm run demo:export");
    expect(whole.ok).toBe(true);
    const last = whole.record.steps[whole.record.steps.length - 1];
    if (last?.outputs?.markdown === undefined) throw new Error("the baked run's last step carries no markdown note");
    expect(last.outputs.markdown).toContain("Singapore Open Data Licence");
  });
});