/* Headless acceptance run for the Studio author flow.
   Usage: npx tsx src/cli.ts studio --port 4200
          msedge --headless=new --remote-debugging-port=9334 --user-data-dir=<tmp> about:blank
          node tools/studio-smoke.cjs                                  */
const CDP_PORT = 9334;
const STUDIO = "http://127.0.0.1:4200/";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function list() {
  const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
  return res.json();
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    }
  });
  return {
    ready: new Promise((r) => ws.addEventListener("open", r)),
    send(method, params = {}) {
      const msgId = ++id;
      ws.send(JSON.stringify({ id: msgId, method, params }));
      return new Promise((resolve, reject) => pending.set(msgId, { resolve, reject }));
    },
    close() { ws.close(); }
  };
}

const HELPERS = `
window.__t = {
  byLabel(text) {
    for (const r of document.querySelectorAll("#cardForm .form-row")) {
      const l = r.querySelector("label");
      if (l && l.textContent.trim().toLowerCase() === text.toLowerCase()) return r.querySelector("input, select, textarea");
    }
    return null;
  },
  set(el, v) {
    if (!el) throw new Error("missing element");
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  },
  section(name) {
    for (const s of document.querySelectorAll("#cardForm .form-section")) {
      const h = s.querySelector("h4");
      if (h && h.textContent.toLowerCase().trim().startsWith(name)) return s;
    }
    return null;
  },
  addKind(kind) {
    if (!document.getElementById("kindChooser")) document.getElementById("btnAddCard").click();
    const b = [...document.querySelectorAll("#kindChooser button")].find((x) => x.textContent === "+ " + kind);
    if (!b) throw new Error("no chooser entry for " + kind);
    b.click();
    return document.querySelector("#cardForm h4").textContent;
  },
  addField(section) {
    const s = this.section(section);
    if (!s) throw new Error("no section " + section);
    s.querySelector(".io-add").click();
  },
  setField(section, index, key, value) {
    const s = this.section(section);
    if (!s) throw new Error("no section " + section);
    const rows = [...s.querySelectorAll(".io-row")].filter((r) => r.querySelector("input"));
    const row = rows[index];
    if (!row) throw new Error("no field " + index + " in " + section);
    if (key === "name") this.set(row.querySelectorAll("input")[0], value);
    else if (key === "label") this.set(row.querySelectorAll("input")[1], value);
    else if (key === "type") this.set(row.querySelector("select"), value);
    else if (key === "req") {
      const c = row.querySelector('input[type="checkbox"]');
      c.checked = value;
      c.dispatchEvent(new Event("change", { bubbles: true }));
    }
  },
  deleteField(section, index) {
    const s = this.section(section);
    const rows = [...s.querySelectorAll(".io-row")].filter((r) => r.querySelector("input"));
    rows[index].querySelector(".rm").click();
  },
  link(from, to) {
    const picks = document.querySelectorAll("#linkForm .link-add select");
    this.set(picks[0], from);
    this.set(picks[1], to);
    document.querySelector("#linkForm .link-add button").click();
    return document.querySelectorAll("#linkForm .link-item").length;
  },
  status() { return document.getElementById("status").textContent; },
  banner() { const m = document.getElementById("authMsg"); return m.style.display === "none" ? "" : m.textContent; },
  runText() { const r = document.getElementById("runResult"); return r.style.display === "none" ? "" : r.textContent; },
  draft() {
    return JSON.stringify({ id: auth.draft.id, cards: auth.draft.cards.map((c) => ({ id: c.id, kind: c.kind, body: c.body, inputs: c.inputs.map((f) => f.name + ":" + f.type), outputs: c.outputs.map((f) => f.name + ":" + f.type) })), links: auth.draft.links });
  }
};
"ready";
`;

(async () => {
  const tabs = await list();
  const tab = tabs.find((t) => t.type === "page");
  if (!tab) throw new Error("no page target");
  const client = connect(tab.webSocketDebuggerUrl);
  await client.ready;
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  await client.send("Page.navigate", { url: STUDIO });
  await sleep(1500);

  const run = async (expression) => {
    const out = await client.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.exception?.description || "eval failed");
    }
    return out.result.value;
  };
  await run(HELPERS);

  const step = async (label, expression) => {
    const value = await run(expression);
    console.log(`${label.padEnd(18)} ${JSON.stringify(value)}`);
    return value;
  };

  await step("author mode", `document.getElementById("modeBtn").click(), document.body.classList.contains("author")`);
  await step("stack name", `__t.set(document.getElementById("stackName"), "Duty Slip"), document.getElementById("stackId").value`);

  await step("add fetch", `__t.addKind("fetch")`);
  await step("fetch url", `__t.set(__t.byLabel("URL"), "file:data/greenhouse.csv"), __t.set(__t.byLabel("Response"), "csv"), "ok"`);
  await step("fetch out data", `__t.addField("outputs"), __t.setField("outputs", 0, "name", "data"), __t.setField("outputs", 0, "type", "object"), "ok"`);
  await step("fetch out source", `__t.addField("outputs"), __t.setField("outputs", 1, "name", "source"), "ok"`);

  await step("add map", `__t.addKind("map")`);
  await step("map in data", `__t.addField("inputs"), __t.setField("inputs", 0, "name", "data"), __t.setField("inputs", 0, "type", "object"), "ok"`);
  await step("map body input", `__t.set(__t.byLabel("Input"), "data"), "ok"`);
  await step("map out rowsTotal", `__t.addField("outputs"), __t.setField("outputs", 0, "name", "rowsTotal"), __t.setField("outputs", 0, "type", "number"), "ok"`);
  await step("map select", `__t.set(__t.byLabel("Select"), JSON.stringify({ rows: [{ pick: "rows" }] })), "ok"`);
  await step("map assign", `__t.set(__t.byLabel("Assign"), JSON.stringify({ rowsTotal: "count(rows)" })), "ok"`);
  await step("link data", `__t.link("fetch-1.data", "map-1.data")`);

  await step("add render", `__t.addKind("render")`);
  await step("render in rowsTotal", `__t.addField("inputs"), __t.setField("inputs", 0, "name", "rowsTotal"), __t.setField("inputs", 0, "type", "number"), "ok"`);
  await step("render metrics", `__t.set(__t.byLabel("Metrics"), "rowsTotal"), "ok"`);
  await step("link rowsTotal", `__t.link("map-1.rowsTotal", "render-1.rowsTotal")`);

  await sleep(900);
  await step("validate", `({ status: __t.status(), banner: __t.banner() })`);

  await step("break the link", `__t.deleteField("inputs", 0), "deleted render input"`);
  await sleep(900);
  await step("banner on break", `({ status: __t.status(), banner: __t.banner(), badRows: document.querySelectorAll("#linkForm .link-item.err-row").length })`);

  await step("repair field", `__t.addField("inputs"), __t.setField("inputs", 0, "name", "rowsTotal"), __t.setField("inputs", 0, "type", "number"), "ok"`);
  await sleep(900);
  await step("after repair", `({ status: __t.status(), banner: __t.banner() })`);

  await step("run", `document.getElementById("btnRun").click(), "clicked"`);
  await sleep(1500);
  await step("run output", `__t.runText()`);
  await step("draft", `__t.draft()`);

  client.close();
})().catch((e) => {
  console.error("SMOKE FAILED:", e.message);
  process.exit(1);
});
