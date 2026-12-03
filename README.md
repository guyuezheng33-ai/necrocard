# NecroCard

**One card = one MCP tool.** Write a stack of declarative cards; every card becomes a tool an
agent can call. Data flows along explicit links, a language model appears only on the card that
needs judgement, and the last card prints the result as a 1-bit page.

A revival of the 1987 card-stack authoring model — the *thinking pattern*, not the artwork — for
the agent era. Not affiliated with, endorsed by, or containing assets from Apple or HyperCard.

```
            ┌─────────────┐   data   ┌─────────────┐  numbers  ┌─────────────┐  prose  ┌─────────────┐
  agent ──▶ │  fetch card │ ───────▶ │   map card  │ ────────▶ │ compose card│ ──────▶ │ render card │
            └─────────────┘          └─────────────┘           └─────────────┘         └─────────────┘
                 pure IO              pure maths                  the only LLM            presentation
```

![The studio, mid-run: four cards, live SEC data, the printed note](docs/img/studio.png)

Real run, nothing mocked: Apple's CIK went in, SEC EDGAR answered, the map card did the arithmetic,
`deepseek-chat` wrote three paragraphs that may only cite what the map card produced, and the render
card printed it. 2.06 s end to end — 1.42 s of it inside the model — for 364 tokens, as the endpoint
reported them. Same stack with the fixture model: 501 ms, no network, no bill.

## TL;DR

- **See it without installing:** open `demo/index.html`. One 1.7 MB file, four stacks and their runs
  baked in — no network, no server, no build.
- **Run the suite:** `npm test` → 170 tests across 23 files, all green (about 9 s after a one-off
  `npm install`; that install measured 66 s on a cold cache here, faster warm).
- **Run one real stack:** `npm run demo -- --stack examples/resale-scan.stack.json` → six metrics from
  100 frozen HDB registrations, ending in the data-licence line; 20 ms, no network.

A stranger's first minute, with expected screens and numbers: `docs/FIRST-30-SECONDS.md`.

## Why this exists

Most "AI tool" builders hand a model a blank cheque: arbitrary code, arbitrary network, arbitrary
output. NecroCard does the opposite. Four card kinds, a closed declarative pipeline, every function
total (errors are values, never exceptions), every run recorded and replayable. A non-developer can
author a tool; an agent can call it without guessing; a reviewer can read it in one sitting.

## Quick start

```bash
npm install
npm test                 # 170 unit / property / integration checks
npm run demo -- --stack examples/filings-grimoire.stack.json      # live SEC EDGAR, real numbers
npm run demo -- --stack examples/greenhouse-ward.stack.json       # bundled CSV, no network
npm run demo -- --stack examples/resale-scan.stack.json           # frozen HDB resale slice, no network
npm run demo -- --stack examples/greenhouse-ward.stack.json --dry-run   # same, no record written
npm run judge:check      # the repo's own gate: every published claim re-verified
```

Expected output of the greenhouse stack (deterministic, fixture LLM):

```
run 6f0c… on greenhouse-ward (73ms, llm=fixture/deterministic)
  ok      read-plot            30ms
  ok      find-dry-beds         5ms
  ok      prescribe-round       9ms
  ok      print-round           0ms
```

## Audit a run

Every run is archived and can be replayed without the network or a model:

```bash
npm run demo -- --stack examples/greenhouse-ward.stack.json   # prints record: runs/<runId>.json
npx tsx src/cli.ts replay <runId>                            # re-executes offline, card by card
```

`replay` serves `fetch` and `compose` outputs from the record, recomputes `map` and `render`, and
prints one line per card. Anything that differs is named:

```
replay <runId>  stack=greenhouse-ward  cards=4  llm=recorded
  ok       read-plot         match
  ok       find-dry-beds     match
  ok       prescribe-round   match
  DRIFT    print-round       outputs.markdown  recorded=## Duty Slop ...  recomputed=## Duty Slip ...
replay: 1 drift across 4 cards (stack unchanged)
```

Exit 0 means the record and the engine still agree; exit 1 means something moved. `--json` prints
the same report as a machine-readable object. See `docs/design-replay.md` for the rules.

## Live model (and what happens when it breaks its own contract)

Any OpenAI-compatible endpoint works. The engine owns the retries and the schema check; the adapter
is one HTTP call.

```bash
export OPENAI_BASE_URL=https://api.deepseek.com/v1
export OPENAI_API_KEY=...        # or NECROCARD_LLM_KEY / NECROCARD_LLM_BASE_URL / NECROCARD_LLM_MODEL
npm run demo -- --stack examples/filings-grimoire.stack.json --live
```

```
run b065d32d… on filings-grimoire (2058ms, llm=openai:deepseek-chat)
  ok      draw-facts           631ms
  ok      weigh-ratios           2ms
  ok      write-note          1419ms
  ok      print-pages            0ms
```

Token counts come from the endpoint's `usage` field, not from an estimate, so the run budget is
checked against what was actually billed.

Failure path — point the same stack at an endpoint that answers with prose instead of JSON
(`node tools/stub-llm.cjs 4181`):

```
run 899c12f5… on filings-grimoire (515ms, llm=openai:stub/bad)
  ok      draw-facts           473ms
  ok      weigh-ratios           2ms
  failed  write-note           E_LLM_SCHEMA: card 'write-note': model returned non-JSON content
  skipped print-pages          E_MISSING_INPUT: upstream 'write-note' failed
```

Three requests were made, all rejected, and the render card was skipped rather than fed unvalidated
prose. The same guard is asserted in `tests/unit/llm-schema.test.ts` for three cases: schema
violation to the retry limit, a 503 from the endpoint keeping its `E_UPSTREAM` code, and token
accounting from the reported usage.

## Use it from an agent (MCP)

```bash
npx tsx src/cli.ts serve --stack examples/greenhouse-ward.stack.json   # stdio MCP server
```

Kiro / any MCP client config (`.kiro/settings/mcp.json`):

```json
{
  "mcpServers": {
    "necrocard-ward": {
      "command": "npx",
      "args": ["tsx", "src/cli.ts", "serve", "--stack", "examples/greenhouse-ward.stack.json"],
      "cwd": "<this repo>"
    }
  }
}
```

Or, without any MCP client, open the studio: `npx tsx src/cli.ts studio --port 4173` and browse
`http://127.0.0.1:4173`. Cards render as a physical stack, clicking one runs it and everything it
depends on, and the render card prints the note the way a card would.

Click `Author` and the same page becomes an editor: name the stack, `+ add card` to pick a kind,
declare inputs and outputs field by field, fill the body, wire outputs to inputs in the `Links`
section, and 300 ms later the banner either says `N cards · M tools` or names the first error —
`E_LINK_MISSING` comes with a hint, and the offending link row turns accent. `Run` executes the
draft without writing to disk; `Download` gives you the `stack.json` the CLI will accept.

`Share` puts the whole stack in a URL: `#s=<base64url>` carries the JSON in the fragment, so nothing
is uploaded and no account is needed. Opening the link in the live studio validates the stack
server-side, then renders and runs it like any example; the offline snapshot loads a shared stack
that matches a baked one, and for anything else says so plainly and offers the JSON download. The
codec is one file (`src/studio/share-codec.cjs`) injected into both surfaces and run by the unit
tests, so the browser and the suite cannot disagree.

**No install at all:** open `demo/index.html` in a browser. It is the same page with the runs baked
in — every stack executed for real when it was generated, inputs then frozen, and the page says so
in the footer. Regenerate with `npm run demo:export`.

The server exposes two faces:

- **tools** — one per tool-shaped card (`greenhouse_ward__find_the_thirsty_beds`, …) plus
  `necrocard_manifest`, which enumerates every card and the recommended first call.
- **resources** — `necrocard://<stack>/<card>` returns a markdown page for that card: inputs,
  outputs, an example call, and what it depends on.

Calling a card also runs everything it depends on, so an agent can ask for the last card and get
the whole chain. Errors come back as `{ code, message, hint, card }`, never as a stack trace.

## The four card kinds

| kind | does | guarantees |
| --- | --- | --- |
| `fetch` | HTTP GET/POST or a local `file:data/...` read | host allowlist, https only, 15 s timeout, per-stack body cap (8 MB SEC, 2 MB others), no cross-host redirects |
| `map` | `select` pipelines (`pick/filter/sort/take/pluck/flat/count`) + `assign` arithmetic over 14 whitelisted functions | no JS, no `eval`, total functions, 4-decimal rounding |
| `compose` | one model call, validated against `outputSchema`, retried | schema-checked, token-budgeted, deterministic under a fixture model |
| `render` | markdown/metric card | presentation sink: it can never feed another card |

A stack is a JSON file: `vars` (stack-level parameters), `cards`, `links` (`card.output → card.input`),
`allowHosts`, `theme`. `necrocard validate` checks structure, links, cycles, output declarations and
assign references before anything runs.

## What is in the box

```
src/core/      errors, types, canonical JSON, slug, schema projection, DSL, stack, engine
src/adapters/  http (allowlisted), file (sandboxed), llm (OpenAI-compatible + deterministic fixture)
src/mcp/       tool + resource server
src/cli.ts     validate | schema | run | serve | studio
src/studio/    1-bit card studio: single-file page + loopback HTTP server
examples/      filings-grimoire (SEC EDGAR) · greenhouse-ward (CSV) · resale-scan (HDB open data) · duty-slip (3-card walkthrough)
data/          bundled CSVs + provenance (data/README.md)
tools/         hook guard · provenance fetch · studio smoke · judge:check gate
.kiro/         specs (requirements/design/tasks) + steering + hooks + agents + settings/mcp.json
tests/         unit · property (24 properties) · integration (in-memory + real stdio MCP)
docs/          judge Q&A, Kiro usage log, property-test findings, release checklist, English spec page (`docs/SPEC-EN.md`)
```

## Kiro usage (the 20% that is fully controllable)

| Requirement | Where |
| --- | --- |
| Spec-driven development | `.kiro/specs/necrocard/{requirements,design,tasks}.md` — 67 EARS requirements, design, 70 numbered tasks |
| Steering | `.kiro/steering/{design-system-1bit,mcp-contract,test-policy}.md`, always-on constraints |
| Task loop | T01–T70 traced to commits and test names in `docs/kiro-log.md` |
| MCP | `src/mcp/server.ts`, `necrocard serve` — tools **and** resources, over real stdio |
| Property-based testing | `tests/property/*` (24 properties, 60 runs each), findings in `docs/pbt-findings.md` |
| CLI + IDE entry points | `necrocard validate/schema/run/serve/studio`, and the same server registered in an MCP client |
| Self-gate | `npm run judge:check` re-verifies every published claim against the files and the real suite; wired as a Stop hook |

The repo carries four hooks in three files — typecheck on save; on session stop, the property
suite and the `judge:check` gate; and a `PreToolUse` gate that refuses writes to the manifests
(the block and the allow are both in `docs/img/kiro-hook-*.png`) — and one custom agent scoped to
`read`. No powers: none were run, so none are claimed. `docs/kiro-log.md` records what actually
happened, dated, including the things that did not.

## Design system (1-bit, hard constraint)

`ink #0B0B0B` · `paper #F4F0E6` · `accent #B6461E`. No anti-aliased greys, no radius, 2 px shadows
without blur, animation only in `steps(4)`. Type: Silkscreen (display) + IBM Plex Mono (body), both
OFL and embedded as base64 woff2 so the offline snapshot keeps the pixel face with no network.
Everything is drawn from the same three colours, which is why the UI reads as a printed card
rather than a web page. Contrast is ≥ 4.5:1 in all states (measured: accent on paper 4.75:1, body
ink on paper 17.3:1; the floor is enforced by `npm run judge:check`).

## Tests

```
170 passed · unit 126 · property 24 · integration 20 (including a real stdio MCP roundtrip)
statements 84% · branches 71% · functions 92% (npm run test:coverage, floors enforced)
```

Two suites exist for sceptics. `tests/unit/security.test.ts` fires six escape attempts at the one
card that touches the network — plain http, a suffix look-alike host, loopback and link-local
addresses, a redirect, an oversized body, a hung upstream — and every one fails closed. And
`tests/unit/error-catalog.test.ts` proves that each code in the catalogue either fires from a real
call or is quarantined with a written reason, so a new code cannot be added without a demonstration.

Property tests earn their keep: they found six real defects during development — a map card that
could not see its own inputs, a DSL call that forced every argument to a number, CSV cells silently
losing whitespace, a token budget checked only after the model had been paid for, MCP calls silently
dropping undeclared arguments, and paths like `a..b` parsed as valid. All are fixed and pinned by
regression tests. Details in `docs/pbt-findings.md`.

## Data

`resale-scan` runs on a frozen public open-data slice: the 100 most recent registered HDB resale
transactions in Bedok (Nov 2026), projected from data.gov.sg. Median **S$541,944**, aggregate
**S$7,416.54/sqm** (total prices ÷ total floor area, not the mean of per-flat unit prices),
four-room share **38%**, **54** deals within a S$600k budget — all computed by
the map card, hand-checked, and pinned by integration tests. The provenance query and regeneration
command live in `data/README.md` and `tools/fetch-hdb-slice.cjs`.

Contains information from Resale flat prices based on registration date from Jan-2017 onwards
accessed on 2026-11-28 from data.gov.sg which is made available under the terms of the Singapore
Open Data Licence version 1.0 https://data.gov.sg/open-data-licence

## Licence

MIT. Fonts are used under the SIL Open Font License; no third-party artwork, audio or stack files
are included.
