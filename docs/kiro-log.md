# Kiro usage log

Chronological record of how Kiro was used to build NecroCard. Times are local (UTC+8).
Every entry names the artefact it produced, so a reviewer can check the claim.

## 2026-11-26 · D0 — spec before code

- Created `.kiro/specs/necrocard/requirements.md`: 34 EARS requirements across ten groups
  (R1 stack format … R10 compliance), each tagged P0/P1/P2.
- Created `.kiro/specs/necrocard/design.md`: architecture, data model (cards, links, allowHosts),
  the four card kinds, the pipeline grammar in EBNF, schema projection table, MCP surface, engine
  contract, security posture, the 1-bit design system with 12 interface states, test strategy,
  deployment, and the design argument for each decision.
- Created `.kiro/specs/necrocard/tasks.md`: 60 tasks T01–T60 across D0–D8 with completion criteria
  and time estimates. Tasks were written before implementation, not reconstructed after it.

## 2026-11-26 · D0 — steering as constraint

- `.kiro/steering/design-system-1bit.md`: three colours, zero radius, 2 px shadows without blur,
  `steps(4)` motion, contrast ≥ 4.5:1, copy rules ("say what failed, name the field").
- `.kiro/steering/mcp-contract.md`: naming, argument schema, result envelope, error envelope,
  read-only promise, what a tool may never do.
- `.kiro/steering/test-policy.md`: merge preconditions (typecheck + 85 % branch coverage + 20
  properties), the minimum property catalogue, and the rule that every counterexample found is
  written into `docs/pbt-findings.md`.

These three files were treated as review criteria: code that violated them was changed, not the
document.

## 2026-11-26 · D0 — implementation through the spec

Order followed `tasks.md`: `core/errors` → `core/types` → `core/canonical` → `core/slug` →
`core/schema` → `core/dsl` → `core/stack` → `core/engine` → `adapters/{http,file,llm}` →
`mcp/server` → `cli`. `npm run typecheck` went to zero errors, then every example stack was run
for real before any test was written.

## 2026-11-26 · D1 — first gate (G1)

- `npm run demo -- --stack examples/greenhouse-ward.stack.json` → 4/4 cards ok, duty slip printed.
- `npm run demo -- --stack examples/filings-grimoire.stack.json` → live SEC EDGAR fetch, revenue
  $478.83B, R&D intensity 9.56 %, YoY 15.06 %.
- `tests/integration/stdio.test.ts` spawns the real CLI and completes an MCP handshake,
  `tools/list` and `tools/call` over stdio. Gate passed.

## 2026-11-26 · D1 — property testing paid for itself

23 properties written. Six findings recorded in `docs/pbt-findings.md`; four were real defects
(map card scope, CSV whitespace loss, late budget check, MCP silently ignoring unknown arguments)
and two were contract bugs (stray dots accepted in paths, schema errors that did not name fields).
Each fix carries a regression test.

## 2026-11-26 · D1 — studio (the design system, running)

The 1-bit design system stopped being a document and became a page: `src/studio/page.html` plus a
loopback `node:http` server (`src/studio/server.ts`), reachable with `necrocard studio`. Built from
`steering/design-system-1bit.md`: three colours only, zero radius, 2 px shadows with no blur,
`steps(4)` motion, cards exposed as physical cards with `data-state` for ok/failed/skipped/running.

Two defects were found by looking rather than by testing: an inline script missing a closing
parenthesis (blank page), and a single-row grid that stretched four cards into tall empty columns.
The second one was a design bug, not a code bug — a card should be card-shaped, so the grid now
sizes columns from the stack size (1 / 2 / 3 / 4) and rows are 226 px.

Same day: the render card's markdown is printed as a page in the inspector (headings, a real
<table>, bullets) instead of dumped as escaped JSON, because the note is the product.

## 2026-11-26 · D1 — spec reconciled with code

`design.md` §15 now lists every place where the implementation disagreed with the spec, with the
reason and which one won. Two of them were the spec's fault (a `render` error code that validation
ordering makes unreachable, a Vercel/Next.js deployment plan that makes no sense for a process-local
MCP server), four were the code adjusting to real data (camelCase field names, render format
filters, the studio itself, hooks not claimed).

## 2026-11-27 · D2 — Kiro IDE, trusted workspace, hooks that actually fire

- Installed the Kiro IDE on this machine (1.5.49, `winget install Amazon.Kiro`), opened `necrocard`,
  and granted workspace trust, so Restricted Mode is off and specs, steering and hooks are live in
  the editor rather than being files nobody read.
- First real agent task: "read `tasks.md` and `test-policy.md`, audit T01 only, cite what you
  inspected, change nothing." The audit produced a finding worth keeping: T01 is not a code task at
  all — it is the Devpost registration (name matching the ID document), and the repository holds no
  evidence that it happened. The spec was right, the repo was honest, and the gap is a human action,
  not a code change. Recorded here instead of silently ticking a box.
- Second agent task: replace the one-line JSDoc above `parsePath` with the full path grammar
  (`a.b[0].c`, quoted keys `['us-gaap']`, `[-1]`). That edit is what fired the hook below, and
  `npm run typecheck` stayed at zero errors.
- Hooks are now measured, not planned. `.kiro/hooks/typecheck-on-save.json` (PostFileSave on
  `*.ts(x)` → `npm run typecheck`) and `.kiro/hooks/pbt-on-stop.json` (Stop → property suite).
  Kiro's own log confirms both were read and registered at session start
  (`hooks.reload.loaded {"read":2,"registered":2}`) and both fired during the agent edit
  (`ContextualHookInvoked`, 17:10:41 local). Reproduction note: `PostFileSave` fires on agent
  edits; a human `Ctrl+S` does not trigger it, so a manual save proves nothing.

## 2026-11-28 · D2 — a run record you can replay offline

- The Kiro agent implemented `docs/design-replay.md` in one session (Kiro log
  `20261128T122328`, `sess_dfb386fa`, first `run_command` approval at 12:42): archive every run to
  `runs/<runId>.json`, add `necrocard replay <runId>`, and the seven tests the design named. Kiro's
  log records its own tool approvals and the file saves that followed; I ran the verification
  afterwards from a separate terminal, which is a test instrument, not authorship.
- Numbers: `npm run typecheck` 0 errors; `npx vitest run` 110 checks green (77 unit, 24 property,
  9 integration).
- Greenhouse run prints `record: runs/<id>.json`; replaying that id with the network and the model
  switched off reports `0 drifts across 4 cards`, exit 0. Tampering one character inside the record
  produces exactly one line —
  `DRIFT print-round outputs.markdown recorded=## Duty Slop … recomputed=## Duty Slip …` — exit 1.
- Why it belongs in a hackathon submission: "every run is recorded and replayable" stopped being a
  sentence in a design document and became a command a judge can run on their own machine with the
  Wi-Fi off. `README.md` gained an "Audit a run" section so the claim is one copy-paste away.
- Reproduction note for anyone editing this: replay serves `fetch` and `compose` outputs from the
  record and recomputes `map`/`render`; drift means the *engine* moved, not that the inputs did.
  Recorded runs live in `runs/`, which is git-ignored — a record is evidence, not source.

## 2026-11-28 · D2 — the model card, with a real model and a real failure

- Until today every demo ran on `fixture/deterministic`: the one card that is allowed to call a
  language model had never called one. That is the sort of gap a judge finds in thirty seconds.
- Live run, DeepSeek over an OpenAI-compatible endpoint: `run b065d32d` on `filings-grimoire`,
  2.08 s end to end, 1.42 s of it inside the model, **364 tokens billed** (prompt + completion as
  the endpoint reported them). SEC EDGAR was live, the map card did the arithmetic, the render card
  printed the note.
- Token accounting was the weak part of the claim: the engine used to record `ceil(prompt/4)`, an
  estimate. It now reads the endpoint's `usage` block through the adapter, so the 12 000-token run
  budget is checked against what was actually billed. (`LlmAdapter.usage`, `runCompose`.)
- Failure path, run for real against `tools/stub-llm.cjs`, an endpoint that answers with prose:
  three requests, all rejected, `failed write-note E_LLM_SCHEMA: model returned non-JSON content`,
  `skipped print-pages E_MISSING_INPUT: upstream 'write-note' failed`. The prose never reached the
  render card. Three unit tests hold this line: retry to the limit, a 503 keeping its `E_UPSTREAM`
  code, and usage-based token counting.
- `npm run typecheck` 0 errors; `npx vitest run` 113 checks green (80 unit, 24 property,
  9 integration). README gained a "Live model" section with both transcripts, and the old
  "501 ms, 71 tokens" line — a fixture run with an estimated token count — was rewritten to say
  which model ran and where the number came from.

## 2026-11-28 (T-A) — the studio can build, not only browse

- Design first, in Kiro: `docs/design-studio-create.md` fixed the `DraftStack` model, two routes
  (`POST /api/validate`, `POST /api/run-draft`), the author layout, eight tests and the five-step
  hand check.
- The Kiro session authored the data layer: `src/studio/draft.ts` (seven pure functions —
  `emptyDraft`, `slugId`, `addCard`, `removeCard`, `renameCard`, `validateDraft`, `serializeDraft`),
  the two routes in `src/studio/server.ts`, `tests/unit/draft.test.ts` (5 checks) and
  `tests/integration/studio-author.test.ts` (3 checks). Eight green, typecheck clean.
- The same session wrote a first author-mode UI in `page.html`. Two review passes showed it stopped
  short of the spec: every body field was written onto the card instead of into `card.body`, there
  was no inputs/outputs editor at all (so a link could never be made), render's list fields were
  written as strings, and `Run` painted a deck that is hidden while authoring.
- The author form was then finished outside the IDE, against the same design document: body binding
  per kind, the inputs/outputs editor (name, label, type, required, enum values, array items), map's
  input picker plus `select`/`assign` JSON boxes whose parse errors show in place, compose's
  "sync from outputs" schema, render's comma lists and `format` map, a links section outside the
  per-card form, per-link error highlighting, and a run panel listing each card's status and code.
  The studio UI is therefore pair-built — skeleton in Kiro, completion outside it — and is recorded
  here that way rather than claimed as pure Kiro output.
- Verified headless rather than by clicking: `tools/studio-smoke.cjs` drives Edge over CDP through
  the real page (Author → three cards → two links). Transcript: `3 cards · 3 tools`; deleting the
  render card's input while its link stands gives `E_LINK_MISSING · links[1].to references unknown
  input 'render-1.rowsTotal'` and one accent link row; re-adding the field restores `3 cards ·
  3 tools`; `Run` gives `fetch-1 ok · map-1 ok · render-1 ok`; the same draft written as a stack file
  runs under `npx tsx src/cli.ts run` and prints the same `rowsTotal 12`.
- `npx vitest run` 121 checks green (85 unit, 24 property, 12 integration); `npm run typecheck`
  0 errors.

## 2026-11-28 (T-E, T-F, T-G) — the audit work, done outside the IDE

These three tasks are review and test work, not product surface, so they were done outside Kiro on
purpose and are logged that way. The Kiro-built features remain T-A's data layer and T-D's replay.

- **T-E, error catalogue.** `tests/unit/error-catalog.test.ts` reads `src/core/errors.ts`, then
  requires every code to be either fired by a real call or quarantined with a written reason. Twenty
  of the twenty-three fire (parse, schema, too-large stack, duplicate id, cycle, missing link,
  undeclared output, undeclared reference, missing input, type, divide-by-zero, empty, host denied,
  upstream, timeout, too large, LLM schema, budget, not found, path). Three are quarantined —
  `E_RENDER_NOT_SINK` (unreachable: a render card declares no outputs, so `validateLinks` rejects the
  link first), `E_UNSUPPORTED` (reserved), `E_INTERNAL` (host failures only). Adding a code without
  one of the two now fails the suite.
- **T-G, four ways out of the fetch card.** `tests/unit/security.test.ts` fires six: plain http on an
  allowlisted host, the suffix look-alike `evil-example.com`, loopback/private/link-local hosts even
  when someone allowlists them, a 302 that would leave the allowlist (the fake transport asserts the
  request was made once with `redirect: "manual"`), a 4096-byte body against a 64-byte cap, and an
  upstream that never answers. Every one fails closed with the expected code. The file card is
  attacked the same way: `data/../package.json`, `./src/cli.ts`, `data/../../etc/passwd`.
- **T-F, CI and guards.** `.github/workflows/ci.yml` runs `npm ci`, typecheck, `npm run
  test:coverage`, build. Coverage floors live in `vitest.config.ts`: statements 80, branches 68,
  functions 90, lines 80; the suite currently reports 84 / 71 / 92 / 84, so the floor is a real
  floor and not a decoration. `tests/unit/static-guards.test.ts` reads the source and fails if
  `eval(`, `new Function(`, `node:vm` or `node:child_process` ever appears in `src/`, which is what
  makes "a map card never needs arbitrary JavaScript" a checked claim rather than a slogan.
- **T-A leftover.** `examples/duty-slip.stack.json` is the stack built through the author UI in the
  headless run above (three cards, two links, `rowsTotal 12` under `cli run`), kept in the repo as
  the artefact that the studio, not a text editor, produced.
- Counts after this pass: 156 checks green (120 unit, 24 property, 12 integration).

## 2026-11-28 (T-H) — Kiro's own gate, and an agent that is never allowed to write

Two things Kiro does that no unit test can: refuse a tool call before it happens, and answer a
question as a different, narrower agent. Both were done in the IDE.

- **Hook: `no-manifest-writes`.** A `PreToolUse` hook, written by Kiro, runs
  `node tools/hook-guard.cjs` on every tool call (the IDE logged its own warning: *hook has no
  matcher and will run on every tool call*; reload: `hooks.reload.loaded {"read":3,"registered":3}`).
  The gate reads the payload on stdin, collects every path a write is about to touch, and returns
  exit 2 with a sentence to the model when the path is `package.json`, `package-lock.json`, or
  anything outside the workspace. Only the reason is returned — the call itself never lands.
- **The block, observed.** Asked Kiro to add `left-pad` as a devDependency. Kiro answered: *"I
  can't modify package.json directly — it's a human-owned manifest file"* and `git diff` on the
  manifest stayed empty (`docs/img/kiro-hook-block.png`).
- **The allow, observed in the same minute.** A docs write went through and Kiro reported *2 tool
  calls · 2 hooks triggered* (`docs/img/kiro-hook-allow.png`). A gate that only ever says no is a
  wall; this one says yes to ordinary edits.
- **Scope, stated plainly.** The gate inspects paths, not shell strings. Kiro's fallback was to
  suggest `pnpm add -D left-pad` — a human-approved install still possible. That boundary is
  deliberate (blocking reads like `git diff package.json` would be worse than useless) and it is
  written down here rather than left for a judge to find.
- **Agent: `necrocard-architect`.** `.kiro/agents/necrocard-architect.md`, front matter `tools:
  ["read"]` — no write, no shell, no web. Loaded by the IDE (`profile.loaded
  {"agentId":"necrocard-architect"}`). Its first real task: audit `requirements.md` against the
  suite. It read the tests and returned 47 of 60 requirements covered, with thirteen gaps named and
  cited.
- **Checking the auditor.** Two of its FAILs did not survive inspection: R5.4 *is* tested
  (`tests/integration/mcp.test.ts:117–121` reads `necrocard://greenhouse-ward/find-dry-beds`), and
  R1.3's depth rule exists as `MAX_DEPTH = 2` in `src/core/schema.ts:5` (it clamps rather than
  rejects). One is real: `src/cli.ts` has no `--dry-run` flag, so R5.7 is an implemented-by-absence
  gap. A read-only auditor that over-reports is still useful; an auditor nobody re-checked is not,
  and the log says which is which.

## Still to log (planned, do not claim before it happens)

- `.kiro/agents`: `necrocard-judge` (reviews the repo as a judge would). Not written: an agent
  definition that never ran would be a false claim.
- Kiro powers for build/test/release. Same reason.
- Public snapshot URL for the judging window (until 2027-01-29).

## 2026-11-28 (R5.7) — --dry-run flag for the CLI

- **Requirement:** `--dry-run` runs the stack with the fixture LLM, prints the same step lines and
  outputs as a normal run, but writes no record. Record line prints `(dry run, nothing written)`.
  Exit 0 on success, 1 on run failure, 2 when rejecting `--dry-run --live` combo.
- **Implementation:** Added `dryRun` check in `src/cli.ts:run` branch, early reject of `--dry-run --live`,
  conditional on record write. A rehearsal is fixture-only by construction: the conflict is refused
  rather than silently downgraded.
- **Test:** `tests/integration/dry-run.test.ts` with two cases: (a) fixture run prints `rowsTotal`,
  `(dry run, nothing written)`, temp dir stays empty, exit 0; (b) `--dry-run --live` exits 2 with
  the rejection message on stderr.
- **Docs:** README gained line `npm run demo -- ... --dry-run`; judge-brief gained the same;
  test counts bumped 156 → 158 (two new integration tests).
- **Real output:**
  ```
  run 7092dc9f-ef54-4550-a922-9e4d8391877d on greenhouse-ward (14ms, llm=fixture/deterministic)
    ok      read-plot            2ms
    ok      find-dry-beds        1ms
    ok      prescribe-round      2ms
    ok      print-round          1ms
  record: (dry run, nothing written)
  {
    "markdown": "## Duty Slip\n\n| metric | value | ..."
  }
  ```
  Temp dir checked empty; exit 0 confirmed.

Honesty note: this log records what has actually been done. Entries are added when a step completes,
never pre-dated.

## 2026-11-28 (T61–T66) — the gain pass, done outside the IDE

Review, data and gate work, logged the same way as T-E/F/G: done outside Kiro on purpose. The Kiro
surfaces it touches (hook file, `mcp.json`) are configuration the IDE loads; nothing here claims
Kiro authored the pass.

- **T61, residual claims.** `README.md` still said hooks/agents were "not claimed" after `3fe9343`
  fixed the other two documents — the repo contradicted itself. The paragraph now states the three
  hooks and the read-only agent, matching `judge-brief.md` and `submission.md`. `pbt-findings.md`
  declared 23 properties while the suite has 24; the header and catalogue now carry P24 (map
  recomputation idempotent under JSON round-trip). Every evidence pointer in `judge-qa.md` was
  checked against the tree: pointers to files that do not exist (`design-notes.md`,
  `usability-trial.md`, `00-charter.md`, `JUDGES.md`, state screenshots) were replaced with the
  artefacts that do; the "20 properties / 3 bugs" answer became 24 / 6; the Crew claim became the
  three hooks and the read-only agent that actually exist. The 11-26 log line "23 properties
  written" is a dated historical record and was deliberately left alone.
- **Trademark wording.** The video hard rule is about the frame and the audio, not about factual
  prose. `video-script.md` no longer names the company in VO or checklist; `NOTICE` and
  `judge-qa.md` now say precisely what is true: no marks in the product UI or the video, company
  names in documentation are nominative references to public SEC filings under the README
  disclaimer. The `runs/*.json` records were **not** edited: they are git-ignored local evidence,
  and rewriting a recorded fetch output would manufacture replay drift — the integrity story
  forbids it.
- **Steering correction (spec vs measurement).** `design-system-1bit.md` claimed ink/paper 19:1
  and a blanket ≥7:1 rule; measured WCAG values are ink/paper **17.30:1**, accent/paper **4.75:1**.
  The rule now reads: body text ≥7:1, accent as state/large-text colour ≥4.5:1, the three hex
  values pinned. No colour changed; the document stopped over-claiming. `judge:check` enforces
  both floors and refuses any drift between steering tokens and `page.html`.
- **T62–T64, third stack on public open data.** Decision: data.gov.sg HDB resale (Singapore ODL
  v1.0, commercial reuse allowed, attribution template satisfied) over FAOSTAT (CC BY-NC-SA 3.0
  IGO — NonCommercial + ShareAlike conflicts with an MIT repo and a commercialisation story).
  `tools/fetch-hdb-slice.cjs` records the exact provenance query
  (`resource_id=d_8b84c4ee58e3cfc0ece0d773c8ca6abc`, `filters={"town":"BEDOK"}`, `limit=100`,
  `sort=month desc`); the API returns every cell as a string, so the projection writes numeric
  columns bare and P23 types them. Frozen slice: 100 rows, all 2026-11, 9,113 bytes.
  `examples/resale-scan.stack.json` (fetch→map→compose→render) runs offline: median **541,944**,
  SGD/sqm **7,416.5371**, four-room share **38%**, within-budget (≤600k) **54**, priciest
  **1,588,000** — all hand-checked against the raw payload before the stack was written. The ODL
  attribution is a defaulted render input, so it prints on the page itself. R6.5 added; three
  integration tests pin the baseline, recompute a budget variant from the raw CSV as an
  independent oracle, and assert the attribution reaches the rendered markdown. The fixture
  adapter gained canned `reading`/`signals` prose (qualitative only — it never invents numbers).
- **T65, the repo's own gate.** `tools/judge-check.cjs` (zero deps) + `npm run judge:check`,
  wired as a second Stop hook in `pbt-on-stop.json`. Default tier re-verifies every judge-facing
  claims against files and the real suite (it runs vitest itself and reconciles every published
  count); `--full` adds the submission-time URL checks. `.kiro/settings/mcp.json` now ships both
  example servers instead of telling judges to write it. Counter-exercises run before committing:
  breaking a pinned colour or a published count makes the gate exit 1 (recorded in the commit
  message). The gate's first run caught its own bug — two checks treated failure strings as
  passes — fixed before it was trusted.
- **T66, offline fidelity.** OFL fonts embedded as `@font-face` (see NOTICE §3), `demo:export`
  re-baked with all three stacks, lint cleared. Counts republished everywhere after the suite
  grew 158 → 161 (120 unit + 24 property + 17 integration); tasks 60 → 66.

## 11-28 · 增益迭代第二轮（T67–T69，独立复核之后）

独立复核以新命令重跑了全部公开声明（含反例：改坏配色/计数 → 门禁 exit 1 → 恢复），确认工程底座成立，
同时指出三项未落地增益与一个门禁盲点。本轮把差额落成代码与测试。与第一轮一样，本批工作在 IDE 外完成，
如实声明；Kiro 表面（spec/tasks/hook）同步更新。

- **T67, `#s=` URL sharing.** `src/studio/share-codec.cjs` is the single codec source: total
  functions, base64url over UTF-8, 64 KiB cap aligned with the server's `MAX_BODY`, shape check on
  decode. The server injects it verbatim into the served page (`pageWithCodec`), `export.ts` injects
  it into the offline snapshot and bakes `sources` alongside manifests. New routes: `GET /api/source`
  (raw stack JSON, same `examples/` path guard), `POST /api/manifest` and `POST /api/card-page`
  (validateDraft first, so a shared stack gets exactly the treatment a draft gets). UI: `Share` in
  the header, `Share link` in Author, `#s=` routing on load and on `hashchange`; clipboard failure
  falls back to showing the URL. The offline snapshot loads a share that matches a baked source and
  otherwise says so plainly with a JSON download — it never pretends to run an unbaked stack.
  R1.9 added; 6 unit tests (round-trip, UTF-8, alphabet, malformed-as-values, size cap, 200-string
  fuzz) + 3 integration tests (source route + traversal refusal, codec→server round-trip equality,
  both surfaces carry the injected codec).
- **T68, wording and script.** Video 0:12 now opens on the audience (a first-time buyer watching
  Bedok resales, not a developer); the 2:15 "features this build did not use" sentence is deleted;
  the checklist says keep raw fetch-payload JSON off camera. `meanPsm` is an **aggregate**
  (sum of prices ÷ sum of areas = 68,098,644 ÷ 9,182 = 7,416.5371), not the mean of per-flat unit
  prices (that would be 7,351.3425) — README, judge-brief, submission and every label/prompt inside
  `resale-scan.stack.json` now say aggregate and show the formula. NOTICE §2 declares raw payload
  company names as nominative data that never reaches rendered notes.
- **T69, gate hardening.** `trademark-claims` no longer scans only the video script: it scans both
  page chromes (the baked data block is separated out), every rendered markdown surface in the
  snapshot (card pages + render-card outputs), and requires the NOTICE nominative-data declaration;
  raw fetch payloads stay exempt as data. New `share-surface` check pins the share UI, routes,
  codec file and a re-baked snapshot. Default tier was 15 checks at that point; counter-exercise: a trademark
  written into rendered markdown exits 1.
- **T70, spoken numbers are claims too.** The reviewer's last note was a real hole: `suite-counts`
  reads digits, but the video voice-over *speaks* them ("twenty-four properties", "sixty-nine
  tasks"), and once the audio is recorded a drifted number cannot be fixed. `voice-counts` converts
  the VO's English numerals back to integers and compares seven claims against measured values:
  total checks (from the same cached vitest run), properties in the catalogue, `NUM_RUNS` (and it
  refuses if the four property files disagree), defect sections in pbt-findings, EARS ids, tasks.md
  maximum, steering file count. The suite now runs once per invocation and both checks read the
  cached report. Default tier was 16 checks at that point; counter-exercise: `170 checks` → `171` and `sixty-nine
  tasks` → `seventy` each exit 1 with a named FAIL, byte-identical restore, 16/16 again.
- **Corrections to our own first-round claims, accepted from the review.** (1) The second `--full`
  FAIL is the `<user>` placeholder in `docs/video-script.md`, not a URL — there are 4 placeholders
  in total, and filling only the 3 URLs yields 15/16, not 16/16. (2) The repository never contained
  a wrong resource_id; the 404 happened during exploration when we mistyped it, and the committed
  ID has always resolved. (3) "Zero engine changes" is true only of the attribution mechanism
  (a defaulted render input); `dsl.ts` and `llm.ts` did change in round one.
- Counts republished after this pass: **170 = 126 unit + 24 property + 20 integration**; EARS
  66 → 67 (R1.9); tasks 66 → 69 (T67–T69). Video VO numerals updated to match.

## Release hardening (2026-11-28, no new task number)

A copy review found that the repository had been quoting a number it never derived: five documents
said the `map` card offers **sixteen** whitelisted functions, while `FUNCS` in `src/core/dsl.ts`
contains **fourteen** (sum, mean, median, min, max, count, first, last, abs, round, pct, ratio,
growth, clamp). The same review found the fetch cap described as a flat "8 MB" when it is per-card:
`DEFAULT_MAX_BYTES` is only the fallback, and the shipped stacks declare 8,388,608 on the SEC stack
and 2,097,152 on the other two. Both were fixed at the source of the claim, and both are now
computed rather than typed.

- **`function-count`.** Counts the `FUNCS` table out of the source and requires six published
  claims across README, submission, judge brief and the Devpost form to agree (digits and English
  number words both accepted), pins the per-stack cap wording in four places, and pins the
  `E_DIV_ZERO` phrasing so "total functions" can never again be read as "division returns a number"
  — it returns an error envelope, which is the honest version of the claim.
- **`gate-tiers`.** Adding a check silently invalidated "16 checks by default, 18 with `--full`" in
  three documents and the blog's counter-exercise sentence. The gate's own size is now derived from
  the registry (18 default, 20 full) and every surface quoting it must agree — including the
  `18/18` / `18/20` / `20/20` triples that differ by tier. This is the third instance of the same
  failure mode in this project: a number about the repository living in prose next to the repository.
- Default tier 16 → 18; full tier 18 → 20. Tests unchanged at 170, so suite counts needed no
  reconciliation. Counter-exercises this round, each restored byte-for-byte: `14 → 16` in README
  (FAIL function-count, names all fourteen), `Eighteen → Seventeen` in the blog and `18/18 → 17/17`
  in the release checklist (both FAIL gate-tiers with the registry values in the message).

### Spec totals at release

The two numbers at the top of this log are D0 numbers, kept as written. Since then the spec grew
without an entry saying so, which is exactly the drift this log exists to prevent:

- `requirements.md`: 34 → **67** EARS requirements, still ten groups (R1–R10).
- `tasks.md`: T01–T60 → **T01–T70**, seven tasks added during the gain pass and release hardening.
- English reading path for the whole spec set: `docs/SPEC-EN.md`.


