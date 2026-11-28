#!/usr/bin/env node
/**
 * judge:check — the repo's own gate. Zero dependencies, Node built-ins only.
 *
 * Default tier: repository integrity. Every claim a judge can verify in one command is
 * re-verified here, against the files and the real test suite, not against memory.
 * --full adds submission-readiness items that only turn green when the human fills in
 * the public URLs (Devpost form time), so the default tier can stay green during the build.
 *
 * Usage: node tools/judge-check.cjs [repoRoot] [--full]
 * Exit 0 = every check in the selected tier passed; exit 1 = at least one refused.
 */
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const argv = process.argv.slice(2);
const full = argv.includes("--full");
const root = path.resolve(argv.find((a) => !a.startsWith("--")) ?? process.cwd());

const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));
const readJson = (rel) => JSON.parse(read(rel));

/* ----------------------------- WCAG contrast ----------------------------- */

function luminance(hex) {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/* ------------------------------- the checks ------------------------------ */

const checks = [];
const check = (id, tier, fn) => checks.push({ id, tier, fn });

check("hooks-claim", "default", () => {
  const readme = read("README.md");
  if (/Hooks, custom agents and powers are \*not\* claimed/.test(readme)) {
    return "README still says hooks/agents are not claimed while .kiro/hooks and .kiro/agents exist";
  }
  const hooks = fs.readdirSync(path.join(root, ".kiro/hooks")).filter((f) => f.endsWith(".json"));
  const agents = fs.readdirSync(path.join(root, ".kiro/agents")).filter((f) => f.endsWith(".md"));
  if (hooks.length < 3) return `expected >=3 hooks, found ${hooks.length}`;
  if (agents.length < 1) return "expected >=1 custom agent definition";
  if (!/PreToolUse/.test(readme)) return "README does not name the PreToolUse gate it ships";
  for (const f of hooks) JSON.parse(read(path.join(".kiro/hooks", f)));
  return true;
});

check("pbt-catalog", "default", () => {
  const findings = read("docs/pbt-findings.md");
  const declared = findings.match(/(\d+) properties \(P01–P(\d+)\)/);
  if (!declared) return "pbt-findings header does not declare 'N properties (P01–PN)'";
  const n = Number(declared[1]);
  if (Number(declared[2]) !== n) return `header says ${n} properties but catalogue ends at P${declared[2]}`;
  for (let i = 1; i <= n; i += 1) {
    const id = `P${String(i).padStart(2, "0")}`;
    if (!findings.includes(`| ${id} |`)) return `catalogue missing ${id}`;
  }
  let actual = 0;
  for (const f of fs.readdirSync(path.join(root, "tests/property"))) {
    if (f.endsWith(".test.ts")) actual += (read(path.join("tests/property", f)).match(/it\("P\d+/g) ?? []).length;
  }
  if (actual !== n) return `docs declare ${n} properties, tests/property contains ${actual}`;
  return true;
});

check("kiro-tracked", "default", () => {
  const git = spawnSync("git", ["ls-files", ".kiro"], { cwd: root, encoding: "utf8" });
  if (git.status !== 0) return "git ls-files .kiro failed";
  if (!git.stdout.trim()) return ".kiro is not tracked — judges check for it";
  const ignore = read(".gitignore").split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  if (ignore.some((l) => l.replace(/\/$/, "") === ".kiro")) return ".gitignore excludes .kiro";
  return true;
});

check("license-mit", "default", () => {
  if (!exists("LICENSE")) return "LICENSE missing";
  if (!/MIT License/.test(read("LICENSE"))) return "LICENSE is not MIT";
  return true;
});

check("mcp-config", "default", () => {
  if (!exists(".kiro/settings/mcp.json")) return ".kiro/settings/mcp.json missing (README tells judges to create it; ship it instead)";
  const cfg = readJson(".kiro/settings/mcp.json");
  const servers = Object.values(cfg.mcpServers ?? {});
  if (servers.length === 0) return "mcp.json registers no server";
  if (!servers.some((s) => Array.isArray(s.args) && s.args.includes("serve"))) return "no registered server runs 'serve'";
  return true;
});

check("hook-wiring", "default", () => {
  const hooks = readJson(".kiro/hooks/pbt-on-stop.json").hooks ?? [];
  if (!hooks.some((h) => /judge-check/.test(h.action?.command ?? ""))) {
    return "pbt-on-stop hook does not run judge-check — the gate is not wired into the Kiro loop";
  }
  return true;
});

check("contrast-pinned", "default", () => {
  const steering = read(".kiro/steering/design-system-1bit.md");
  const tokens = steering.match(/`#[0-9A-Fa-f]{6}`/g)?.map((s) => s.slice(1, -1)) ?? [];
  if (tokens.length < 3) return "steering does not pin three colour tokens";
  const [ink, paper, accent] = tokens;
  const page = read("src/studio/page.html");
  for (const [name, want] of [["ink", ink], ["paper", paper], ["accent", accent]]) {
    const got = page.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1];
    if (!got || got.toLowerCase() !== want.toLowerCase()) return `page.html --${name}=${got} drifted from steering ${want} (colours are pinned, do not restyle)`;
  }
  const ap = contrast(accent, paper);
  const ip = contrast(ink, paper);
  if (ap < 4.5) return `accent/paper ${ap.toFixed(2)}:1 < 4.5:1 floor`;
  if (ip < 7) return `ink/paper ${ip.toFixed(2)}:1 < 7:1 body floor`;
  return { pass: true, note: `measured accent/paper ${ap.toFixed(2)}:1, ink/paper ${ip.toFixed(2)}:1` };
});

/** Run the suite once per gate invocation; both `suite-counts` and `voice-counts` read this. */
let suiteCache = null;
function suite() {
  if (suiteCache) return suiteCache;
  const tmp = path.join(os.tmpdir(), `necrocard-judge-${process.pid}.json`);
  const run = spawnSync("npx", ["vitest", "run", "--reporter=json", `--outputFile=${tmp}`], {
    cwd: root,
    encoding: "utf8",
    shell: true,
    timeout: 240000,
  });
  let report;
  try {
    report = JSON.parse(fs.readFileSync(tmp, "utf8"));
  } catch {
    suiteCache = { error: `vitest produced no JSON report (exit ${run.status})` };
    return suiteCache;
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
  const byKind = { unit: 0, property: 0, integration: 0 };
  for (const file of report.testResults ?? []) {
    const kind = ["unit", "property", "integration"].find((k) => file.name.replace(/\\/g, "/").includes(`/tests/${k}/`));
    if (kind) byKind[kind] += (file.assertionResults ?? []).filter((a) => a.status === "passed").length;
  }
  suiteCache = { report, byKind };
  return suiteCache;
}

check("suite-counts", "default", () => {
  const cached = suite();
  if (cached.error) return cached.error;
  const { report, byKind } = cached;
  if (report.numPassedTests !== report.numTotalTests) {
    return `suite not green: ${report.numPassedTests}/${report.numTotalTests}`;
  }
  const total = report.numPassedTests;
  const sum = byKind.unit + byKind.property + byKind.integration;
  if (sum !== total) return `classified ${sum} tests but suite reports ${total}`;
  const claims = [
    ["README", read("README.md").match(/(\d+) passed · unit (\d+) · property (\d+) · integration (\d+)/)],
    ["README quick start", read("README.md").match(/# (\d+) unit \/ property \/ integration checks/)],
    ["judge-brief", read("docs/judge-brief.md").match(/# (\d+) checks/)],
    ["submission", read("docs/submission.md").match(/(\d+) checks, all green/)],
    ["video-script", read("docs/video-script.md").match(/(\d+) checks\./)],
  ];
  for (const [where, m] of claims) {
    if (!m) return `${where}: no test-count claim found to reconcile`;
    if (Number(m[1]) !== total) return `${where} claims ${m[1]} checks, suite has ${total}`;
    if (m.length === 5) {
      const [, , u, p, i] = m.map(Number);
      if (u !== byKind.unit || p !== byKind.property || i !== byKind.integration) {
        return `${where} claims ${u}/${p}/${i}, suite has ${byKind.unit}/${byKind.property}/${byKind.integration}`;
      }
    }
  }
  const sub = read("docs/submission.md").match(/\*\*(\d+) unit\*\*, \*\*(\d+) property\*\*[^]*?\*\*(\d+) integration\*\*/);
  if (!sub) return "submission: per-kind claim not found";
  if (Number(sub[1]) !== byKind.unit || Number(sub[2]) !== byKind.property || Number(sub[3]) !== byKind.integration) {
    return `submission per-kind claim ${sub[1]}/${sub[2]}/${sub[3]} != ${byKind.unit}/${byKind.property}/${byKind.integration}`;
  }
  return { pass: true, note: `measured ${total} = ${byKind.unit} unit + ${byKind.property} property + ${byKind.integration} integration` };
});

check("data-attribution", "default", () => {
  if (!exists("data/hdb-resale-bedok.csv")) return "frozen HDB slice missing";
  const dataReadme = read("data/README.md");
  const notice = read("NOTICE");
  const stack = read("examples/resale-scan.stack.json");
  for (const [where, text] of [["data/README.md", dataReadme], ["NOTICE", notice], ["resale-scan stack", stack]]) {
    if (!text.includes("Singapore Open Data Licence")) return `${where} missing ODL attribution`;
  }
  if (!/accessed on \d{4}-\d{2}-\d{2}/.test(dataReadme)) return "data/README.md missing access date";
  if (!stack.includes("https://data.gov.sg/open-data-licence")) return "rendered page would not carry the licence URL";
  if (!exists("tools/fetch-hdb-slice.cjs")) return "provenance regeneration script missing";
  return true;
});

check("trademark-claims", "default", () => {
  const marks = /\b(Apple|HyperCard|Microsoft|Google|Amazon|Tesla|NVIDIA)\b/i;
  const video = read("docs/video-script.md");
  if (marks.test(video)) return "video script names a third-party trademark (video hard rule)";
  const notice = read("NOTICE");
  if (/do not appear in the product UI, the video, or the submission materials/.test(notice)) {
    return "NOTICE claims marks are absent from submission materials, but docs name the company factually";
  }
  if (!/as nominative data/.test(notice) || !/never in the rendered notes/.test(notice)) {
    return "NOTICE must declare raw payload company names as nominative data that never reaches rendered notes";
  }
  // Page chrome (everything outside the baked data block) must be free of marks.
  const page = read("src/studio/page.html");
  if (marks.test(page)) return "src/studio/page.html chrome names a third-party trademark";
  const demo = read("demo/index.html");
  const block = demo.match(/<script>window\.__NC_STATIC__ = ([\s\S]*?);<\/script>/);
  if (!block) return "demo/index.html has no baked data block to separate chrome from data";
  if (marks.test(demo.replace(block[0], ""))) return "demo/index.html chrome names a third-party trademark";
  // Rendered surfaces (card pages + render-card markdown) must be clean. Raw fetch payloads are
  // nominative data — exempt here, declared in NOTICE, and never rendered as the product's copy.
  let baked;
  try { baked = JSON.parse(block[1]); } catch { return "baked data block is not valid JSON"; }
  const rendered = [];
  for (const v of Object.values(baked.cards ?? {})) if (typeof v?.markdown === "string") rendered.push(v.markdown);
  for (const run of Object.values(baked.runs ?? {})) {
    for (const step of run?.record?.steps ?? []) {
      if (typeof step?.outputs?.markdown === "string") rendered.push(step.outputs.markdown);
    }
  }
  for (const md of rendered) {
    const hit = md.match(marks);
    if (hit) return `rendered markdown in the offline snapshot names '${hit[0]}' — marks must stay out of rendered surfaces`;
  }
  return { pass: true, note: `video, both page chromes and ${rendered.length} rendered markdown surfaces clean; raw payloads declared nominative in NOTICE` };
});

check("share-surface", "default", () => {
  const page = read("src/studio/page.html");
  for (const needle of ['id="shareBtn"', "#s=", "__SHARE_CODEC__", "ncShareEncode", "hashchange"]) {
    if (!page.includes(needle)) return `page.html missing share surface: ${needle}`;
  }
  const server = read("src/studio/server.ts");
  for (const needle of ["/api/source", "/api/manifest", "pageWithCodec"]) {
    if (!server.includes(needle)) return `server.ts missing share route: ${needle}`;
  }
  if (!exists("src/studio/share-codec.cjs")) return "src/studio/share-codec.cjs missing";
  const demo = read("demo/index.html");
  if (!demo.includes("function ncShareEncode")) return "offline snapshot baked without the share codec; run npm run demo:export";
  if (!demo.includes('"sources"')) return "offline snapshot carries no stack sources for share links; run npm run demo:export";
  return true;
});

check("task-count", "default", () => {
  const tasks = read(".kiro/specs/necrocard/tasks.md");
  const max = Math.max(...[...tasks.matchAll(/\bT(\d+)\b/g)].map((m) => Number(m[1])));
  for (const [where, re] of [
    ["README", /(\d+) numbered tasks/],
    ["submission", /\*\*(\d+) numbered tasks\*\*/],
  ]) {
    const text = where === "README" ? read("README.md") : read("docs/submission.md");
    const m = text.match(re);
    if (!m) return `${where}: no task-count claim found`;
    if (Number(m[1]) !== max) return `${where} claims ${m[1]} tasks, tasks.md ends at T${max}`;
  }
  return { pass: true, note: `tasks.md ends at T${max}, docs agree` };
});

check("spec-count", "default", () => {
  const req = read(".kiro/specs/necrocard/requirements.md");
  const ids = new Set([...req.matchAll(/\*\*(R\d+\.\d+)\*\*/g)].map((m) => m[1]));
  const n = ids.size;
  for (const [where, text, re] of [
    ["README", read("README.md"), /(\d+) EARS requirements/],
    ["submission", read("docs/submission.md"), /\*\*(\d+) EARS requirements\*\*/],
    ["judge-brief", read("docs/judge-brief.md"), /(\d+) EARS requirements/],
  ]) {
    const m = text.match(re);
    if (!m) return `${where}: no requirement-count claim found`;
    if (Number(m[1]) !== n) return `${where} claims ${m[1]} EARS requirements, requirements.md defines ${n}`;
  }
  return { pass: true, note: `requirements.md defines ${n} EARS requirements, docs agree` };
});

check("offline-fonts", "default", () => {
  for (const page of ["src/studio/page.html", "demo/index.html"]) {
    if (!exists(page)) return `${page} missing`;
    if (!read(page).includes("@font-face")) return `${page} has no @font-face — offline viewers lose the 1-bit display face`;
  }
  return true;
});

check("demo-includes-resale", "default", () => {
  const demo = read("demo/index.html");
  if (!demo.includes("resale-scan")) return "offline snapshot does not include the resale-scan stack; run npm run demo:export";
  // The snapshot lands on resale-scan and auto-runs it, so the baked whole-run must exist and
  // its last step must carry the printed note. An empty first screen is a scored defect.
  const block = demo.match(/<script>window\.__NC_STATIC__ = ([\s\S]*?);<\/script>/);
  if (!block) return "offline snapshot has no baked data block";
  let baked;
  try { baked = JSON.parse(block[1]); } catch { return "baked data block is not valid JSON"; }
  const whole = baked.runs?.["resale-scan.stack.json|"];
  if (!whole) return "snapshot bakes no whole-run for resale-scan; the landing page would open empty";
  if (whole.ok !== true) return "the baked resale-scan run did not succeed";
  const last = whole.record?.steps?.at?.(-1) ?? whole.record?.steps?.[whole.record.steps.length - 1];
  if (typeof last?.outputs?.markdown !== "string") return "the baked run's last step carries no markdown note";
  if (!last.outputs.markdown.includes("Singapore Open Data Licence")) return "the printed note lost its ODL attribution";
  return { pass: true, note: "snapshot lands on resale-scan with a baked whole-run whose note carries the ODL line" };
});

check("submission-urls", "full", () => {
  const sub = read("docs/submission.md");
  const holes = ["<GitHub URL>", "<static URL>", "<YouTube URL>"].filter((h) => sub.includes(h));
  if (holes.length) return `submission.md still has placeholders: ${holes.join(", ")}`;
  return true;
});

check("video-endcard", "full", () => {
  if (read("docs/video-script.md").includes("<user>")) return "video end card still has <user> placeholder";
  return true;
});

/* The map card's function count is a published claim in five places, but nothing derived it from
   the code: docs said "sixteen" while FUNCS had fourteen. Count the whitelist from the source and
   require every claim to agree. Same for the fetch body cap: it is per-stack, not a fixed 8 MB. */
const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
};
function countOf(token) {
  if (/^\d+$/.test(token)) return Number(token);
  return NUMBER_WORDS[token.toLowerCase()] ?? null;
}

check("function-count", "default", () => {
  const dsl = read("src/core/dsl.ts");
  const table = dsl.match(/const FUNCS[^=]*=\s*\{([\s\S]*?)\n\};/);
  if (!table) return "cannot locate the FUNCS table in src/core/dsl.ts";
  const names = [...table[1].matchAll(/^  ([a-z][a-z0-9_]*):\s*\{/gm)].map((m) => m[1]);
  if (!names.length) return "FUNCS table parsed as empty";
  const claims = [
    ["README.md", /over (\d+|[A-Za-z]+) whitelisted functions/],
    ["docs/devpost-form.md", /over (\d+|[A-Za-z]+) arithmetic and string functions/],
    ["docs/devpost-form.md", /plus (\d+|[A-Za-z]+) arithmetic functions/],
    ["docs/judge-brief.md", /plus (\d+|[A-Za-z]+) arithmetic functions/],
    ["docs/submission.md", /over (\d+|[A-Za-z]+) whitelisted functions/],
    ["docs/submission.md", /(\d+|[A-Za-z]+) total functions/],
  ];
  for (const [file, re] of claims) {
    const m = read(file).match(re);
    if (!m) return `${file} has no function-count claim matching ${re}`;
    const n = countOf(m[1]);
    if (n === null) return `${file} says '${m[1]}' functions, which is not a number`;
    if (n !== names.length) return `${file} says ${n} functions but FUNCS has ${names.length} (${names.join(", ")})`;
  }
  // "Every function is total" must not be read as "division returns a number": it returns an error envelope.
  const totalClaims = [
    ["docs/submission.md", /division by zero returns an `E_DIV_ZERO` error envelope/],
    ["docs/devpost-form.md", /division by zero returns an `E_DIV_ZERO` error envelope/],
    ["docs/judge-brief.md", /division by zero always returns an `E_DIV_ZERO` error envelope/],
  ];
  for (const [file, re] of totalClaims) if (!re.test(read(file))) return `${file} lost the E_DIV_ZERO wording`;
  const caps = [
    ["README.md", /per-stack body cap \(8 MB SEC, 2 MB others\)/],
    ["docs/devpost-form.md", /per-stack body cap \(8 MB on the SEC stack, 2 MB on the other two\)/],
    ["docs/judge-brief.md", /per-stack body cap\s*\(8 MB on the SEC stack, 2 MB on the other two\)/],
    ["docs/submission.md", /per-stack body cap:\s*8 MB on the SEC stack, 2 MB on the other two/],
  ];
  for (const [file, re] of caps) if (!re.test(read(file))) return `${file} lost the per-stack body cap wording`;
  return { pass: true, note: `${names.length} whitelisted functions derived from FUNCS (${names.join(", ")}); body cap and E_DIV_ZERO wording pinned` };
});

/* Word-numbers in the video voice-over are claims too. `suite-counts` reads digits; the VO speaks
   them ("twenty-four properties", "sixty-nine tasks"), so a count change could drift the recorded
   audio silently. This check converts the spoken numbers back to integers and compares. */
const WORD_NUM = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
function spokenNumber(token) {
  if (/^\d+$/.test(token)) return Number(token);
  const parts = token.toLowerCase().split(/[- ]+/);
  if (parts.length === 1) return WORD_NUM[parts[0]] ?? null;
  if (parts.length === 2) {
    const [tens, ones] = [WORD_NUM[parts[0]], WORD_NUM[parts[1]]];
    if (tens === undefined || ones === undefined || tens < 20 || ones >= 10) return null;
    return tens + ones;
  }
  return null;
}

check("voice-counts", "default", () => {
  const vo = read("docs/video-script.md");
  const propertyCount = [...read("docs/pbt-findings.md").matchAll(/\| P(\d{2}) \|/g)].length;
  // Every property file pins the same run count; take the first and require agreement.
  const runsDecls = fs.readdirSync(path.join(root, "tests/property"))
    .filter((f) => f.endsWith(".test.ts"))
    .map((f) => read(path.join("tests/property", f)).match(/const NUM_RUNS = (\d+);/)?.[1])
    .filter(Boolean);
  if (runsDecls.length === 0) return "no NUM_RUNS constant found in tests/property";
  if (new Set(runsDecls).size !== 1) return `property files disagree on NUM_RUNS: ${runsDecls.join(", ")}`;
  const runs = Number(runsDecls[0]);

  const defects = Math.max(...[...read("docs/pbt-findings.md").matchAll(/^## (\d+)\. /gm)].map((m) => Number(m[1])));
  const ears = new Set([...read(".kiro/specs/necrocard/requirements.md").matchAll(/\*\*(R\d+\.\d+)\*\*/g)].map((m) => m[1])).size;
  const tasks = Math.max(...[...read(".kiro/specs/necrocard/tasks.md").matchAll(/\bT(\d+)\b/g)].map((m) => Number(m[1])));
  const steering = fs.readdirSync(path.join(root, ".kiro/steering")).filter((f) => f.endsWith(".md")).length;

  const claims = [
    ["checks", /([\w-]+)\s+checks\./, suite().report?.numTotalTests ?? null],
    ["properties", /([\w-]+)\s+of them are\s+properties/, propertyCount],
    ["runs per property", /([\w-]+)\s+runs\s+each/, runs],
    ["defects", /([\w-]+)\s+real\s+defects/, defects],
    ["EARS requirements", /([\w-]+)\s+requirements,/, ears],
    ["tasks", /([\w-]+)\s+tasks\./, tasks],
    ["steering docs", /([\w-]+)\s+steering\s+docs/, steering],
  ];
  const spoken = {};
  for (const [label, re, measured] of claims) {
    const m = vo.match(re);
    if (!m) return `video VO makes no spoken ${label} claim found by ${re}`;
    const n = spokenNumber(m[1]);
    if (n === null) return `video VO says '${m[1]}' for ${label}, which is not a number`;
    spoken[label] = n;
    if (measured !== null && measured !== undefined && n !== measured) {
      return `video VO says ${n} ${label}, repository has ${measured}`;
    }
  }
  return { pass: true, note: `VO numbers match: ${spoken.checks} checks, ${spoken.properties} properties @${runs} runs, ${spoken.defects} defects, ${spoken["EARS requirements"]} requirements, ${spoken.tasks} tasks, ${spoken["steering docs"]} steering docs` };
});

/* The gate's own size is a claim too. Adding a check silently invalidated "16 checks by default,
   18 with --full" in three documents and the blog's counter-exercise sentence, so the count is now
   derived from the registry and every surface that quotes it must agree. Two numbers matter:
   default (D) and full (D + the tier-gated ones, F). A `--full` run before the placeholders are
   filled shows D/F; after they are filled it shows F/F. */
check("gate-tiers", "default", () => {
  const D = checks.filter((c) => c.tier === "default").length;
  const F = checks.length;
  const num = (token) => {
    const n = countOf(token);
    return n === null ? null : n;
  };
  const surfaces = [
    ["docs/devpost-form.md", /The self-gate: (\S+) checks by default, (\S+) with `--full`/, [D, F]],
    ["docs/devpost-form.md", /`node tools\/judge-check\.cjs --full` → \*\*(\S+)\/(\S+) PASS\*\*/, [F, F]],
    ["docs/release.md", /judge-check\.cjs\s+→ (\S+)\/(\S+) PASS, exit 0/, [D, D]],
    ["docs/release.md", /judge-check\.cjs --full\s+→ (\S+)\/(\S+) PASS, exit 1/, [D, F]],
    ["docs/release.md", /门禁 (\S+) 项/, [D]],
    ["docs/release.md", /judge-check\.cjs --full\s+# 期望 (\S+)\/(\S+) PASS/, [F, F]],
    ["docs/blog-draft.md", /(\S+) checks, (\S+) counter-exercises\./, [D, D]],
  ];
  for (const [file, re, expected] of surfaces) {
    const m = read(file).match(re);
    if (!m) return `${file} has no gate-size claim matching ${re}`;
    const got = m.slice(1).map(num);
    if (got.some((n) => n === null)) return `${file} says '${m.slice(1).join("/")}', which is not a number`;
    if (got.some((n, i) => n !== expected[i])) {
      const want = expected.join("/");
      return `${file} claims ${got.join("/")} but the gate is ${want} (registry: ${D} default, ${F} total)`;
    }
  }
  return { pass: true, note: `gate size derived from the registry: ${D} default, ${F} full; every document that quotes it agrees` };
});

/* --------------------------------- runner -------------------------------- */

let passed = 0;
const selected = checks.filter((c) => full || c.tier === "default");
for (const c of selected) {
  let result;
  try {
    result = c.fn();
  } catch (e) {
    result = `threw: ${e instanceof Error ? e.message : String(e)}`;
  }
  const ok = result === true || (typeof result === "object" && result !== null && result.pass === true);
  if (ok) {
    passed += 1;
    const note = typeof result === "object" && result !== null ? result.note : undefined;
    console.log(`PASS ${c.id}${note ? ` — ${note}` : ""}`);
  } else {
    console.log(`FAIL ${c.id} — ${typeof result === "object" ? JSON.stringify(result) : result}`);
  }
}
console.log(`judge:check ${passed}/${selected.length} PASS (tier=${full ? "full" : "default"})`);
process.exit(passed === selected.length ? 0 : 1);