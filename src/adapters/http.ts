import { fail, ok, type Result } from "../core/errors.js";
import type { FetchResult, HttpAdapter } from "../core/engine.js";

const PRIVATE_HOST_RE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|169\.254\.|::1)/;

/** Status codes get a hint that names the actual suspect, not a shrug. */
const HINTS: Record<number, string> = {
  401: "the endpoint wants credentials; a public data card cannot send secrets",
  403: "the host refused this client; some public APIs require a descriptive User-Agent",
  404: "the path does not exist — check the identifier the card put in it (a CIK, a ticker, an id)",
  429: "rate limited; space the calls out or cache the fetch card's output",
  500: "upstream fault, not yours; retry once before changing the stack",
  503: "upstream unavailable; retry once before changing the stack",
};

/**
 * Allowlist-only HTTP. No redirects are followed (a redirect is exactly how SSRF
 * escapes an allowlist), only https, and a hard timeout/size cap.
 */
export function createHttpAdapter(fetchImpl: typeof fetch = fetch): HttpAdapter {
  return {
    async request(req): Promise<Result<FetchResult>> {
      let url: URL;
      try {
        url = new URL(req.url);
      } catch {
        return fail("E_UPSTREAM", `invalid URL '${req.url}'`, { hint: "use an absolute https:// URL" });
      }
      if (url.protocol !== "https:") {
        return fail("E_HOST_DENIED", `only https is allowed, got '${url.protocol}'`, { hint: "use https://, or file:data/... for bundled data" });
      }
      const host = url.hostname.toLowerCase();
      if (PRIVATE_HOST_RE.test(host)) {
        return fail("E_HOST_DENIED", `private or loopback host blocked: ${host}`, { hint: "public endpoints only" });
      }
      if (!req.allowHosts.includes(host)) {
        return fail("E_HOST_DENIED", `host '${host}' is not in allowHosts`, { hint: `add "${host}" to the stack's allowHosts array` });
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), req.timeoutMs);
      try {
        const response = await fetchImpl(url, {
          method: req.method,
          headers: {
            Accept: "application/json, text/csv, text/plain;q=0.9",
            ...(req.contentType === undefined ? {} : { "Content-Type": req.contentType }),
            ...req.headers,
          },
          ...(req.body === undefined ? {} : { body: req.body }),
          redirect: "manual",
          signal: controller.signal,
        });
        if (response.status >= 300 && response.status < 400) {
          return fail("E_UPSTREAM", `upstream redirected (${response.status}); redirects are not followed`, {
            hint: "point the card at the final URL",
          });
        }
        if (!response.ok) {
          return fail("E_UPSTREAM", `upstream returned ${response.status} ${response.statusText}`, {
            hint: HINTS[response.status] ?? "check the path and the identifier the card built it from",
          });
        }
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength > req.maxBytes) {
          return fail("E_TOO_LARGE", `response is ${buffer.byteLength} bytes, limit ${req.maxBytes}`, { hint: "narrow the request or raise maxBytes" });
        }
        return ok({ text: new TextDecoder("utf-8").decode(buffer), source: response.url || url.toString() });
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        if (name === "AbortError") {
          return fail("E_TIMEOUT", `upstream did not answer within ${req.timeoutMs}ms`, { hint: "retry, or split the request" });
        }
        return fail("E_UPSTREAM", `request failed: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
