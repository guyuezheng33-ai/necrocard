/**
 * Share codec — one source of truth for `#s=` links.
 *
 * Injected verbatim into the studio page (server.ts) and the offline snapshot (export.ts),
 * and required directly by the unit tests, so the browser and the suite can never disagree.
 * Plain CommonJS on purpose: the page is a single file with no bundler.
 *
 * Both functions are total: they return { ok, value | code, message, hint }, never throw.
 * The decoded size cap matches the studio server's MAX_BODY (64 KiB), so a link that decodes
 * is a stack the server will actually accept.
 */

var NC_SHARE_MAX_JSON = 64 * 1024;
var NC_SHARE_MAX_CODE = 90 * 1024;

function ncShareEncode(value) {
  var json;
  try {
    json = JSON.stringify(value);
  } catch (e) {
    return { ok: false, code: "E_SCHEMA", message: "stack is not serialisable", hint: "remove cycles or non-JSON values" };
  }
  if (typeof json !== "string") return { ok: false, code: "E_SCHEMA", message: "stack is not serialisable" };
  if (json.length > NC_SHARE_MAX_JSON) {
    return { ok: false, code: "E_TOO_LARGE", message: "stack JSON is " + json.length + " chars, limit " + NC_SHARE_MAX_JSON, hint: "the studio accepts bodies up to 64 KiB; trim the stack" };
  }
  var bytes = new TextEncoder().encode(json);
  var bin = "";
  for (var i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  var code = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { ok: true, value: code };
}

function ncShareDecode(text) {
  if (typeof text !== "string" || text.length === 0) {
    return { ok: false, code: "E_SCHEMA", message: "share code is empty", hint: "a share link ends with #s=<code>" };
  }
  if (text.length > NC_SHARE_MAX_CODE) {
    return { ok: false, code: "E_TOO_LARGE", message: "share code is " + text.length + " chars, limit " + NC_SHARE_MAX_CODE };
  }
  if (!/^[A-Za-z0-9_-]+$/.test(text)) {
    return { ok: false, code: "E_SCHEMA", message: "share code has characters outside the base64url alphabet", hint: "copy the whole link; do not re-wrap it" };
  }
  var json;
  try {
    var b64 = text.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) b64 += "=";
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (e) {
    return { ok: false, code: "E_SCHEMA", message: "share code is not valid base64url UTF-8", hint: "the link was truncated or altered in transit" };
  }
  var value;
  try {
    value = JSON.parse(json);
  } catch (e) {
    return { ok: false, code: "E_SCHEMA", message: "share code does not contain JSON", hint: "re-copy the link from the Share button" };
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, code: "E_SCHEMA", message: "shared value is not a stack object" };
  }
  if (typeof value.schemaVersion !== "string" || typeof value.id !== "string" || !Array.isArray(value.cards)) {
    return { ok: false, code: "E_SCHEMA", message: "shared object is missing schemaVersion, id or cards", hint: "a stack file has all three; this link does not carry one" };
  }
  return { ok: true, value: value };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { ncShareEncode: ncShareEncode, ncShareDecode: ncShareDecode, NC_SHARE_MAX_JSON: NC_SHARE_MAX_JSON, NC_SHARE_MAX_CODE: NC_SHARE_MAX_CODE };
}