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

## Still to log (planned, do not claim before it happens)

- `.kiro/agents`: `necrocard-architect` (keeps the spec honest) and `necrocard-judge` (reviews the
  repo as a judge would). Not written: an agent definition that never ran would be a false claim.
- Kiro powers for build/test/release. Same reason.
- Public snapshot URL for the judging window (until 2027-01-29).

Honesty note: this log records what has actually been done. Entries are added when a step completes,
never pre-dated.
