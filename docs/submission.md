# Devpost submission copy — NecroCard

Category: **Resurrection**. Every field below is in the exact order Devpost asks for. Word counts are
for the box, not for me; trim from the bottom if a field is tight.

---

## Title

NecroCard — one card is one MCP tool

## Tagline (≤ 60 chars)

Reviving the 1987 card stack as a deck of agent tools.

## Inspiration

In 1987, HyperCard let a non-programmer build a working thing out of cards: a card held content, a
button ran a script, a stack was the program. It died because sharing a stack meant floppy disks and
because running it meant owning a Macintosh. The idea did not die — it was waiting for an executor
that reads structure instead of clicking pixels.

That executor now exists. An agent reads a schema, picks a field, calls a tool. So the interesting
question in 2026 is not "how do we give a model more power", it is "how do we give it a tool it
cannot misuse". Almost every agent-tool builder answers that by handing the model a blank cheque:
generate code, allow any URL, accept any output. We went the other way and rebuilt the card stack
with four cards, no free-form code, and an error envelope.

## What it does

You write a stack as one JSON file. Each card is one of four kinds:

- **fetch** — one HTTP GET/POST (host allowlist, https only, 15 s timeout, per-stack body cap:
  8 MB on the SEC stack, 2 MB on the other two, no cross-host redirect) or one local CSV/JSON read.
- **map** — a declarative pipeline: `select` (`pick / filter / sort / take / pluck / flat / count`)
  and `assign` arithmetic over fourteen whitelisted functions. No JS, no `eval`. Every function is
  total: division by zero returns an `E_DIV_ZERO` error envelope, never a thrown exception.
- **compose** — the only card allowed to call a model. Its output is validated against a declared
  `outputSchema`, retried on mismatch, and the token budget is checked *before* the call.
- **render** — a presentation sink. It can never feed another card.

Every card becomes an **MCP tool** named `{stack}__{card}`, and every card is also an **MCP
resource** (`necrocard://stack/card`) that returns a markdown page: inputs, outputs, an example call,
what it depends on. Calling the last card runs the whole chain, so an agent can ask for the answer
instead of orchestrating four calls. Errors come back as `{code, message, hint, card}` — never as a
stack trace.

A stack also fits in a link. `Share` encodes the whole JSON into `#s=<base64url>` in the URL
fragment — no upload, no account — and the live studio validates it server-side before rendering
or running it. The offline snapshot loads baked shares and honestly declines the rest with a JSON
download. One codec file serves the browser and the test suite alike.

Three example stacks ship in the repo, all running for real:

- `filings-grimoire`: pulls Apple's XBRL facts from SEC EDGAR, computes revenue, R&D intensity and
  YoY, has a model draft a 150-word note that may only cite the computed numbers, and prints a 1-bit
  memo. Live run: revenue **$478.83B**, R&D intensity **9.56 %**, YoY **15.06 %**.
- `greenhouse-ward`: a 12-bed greenhouse CSV where four beds are below the moisture threshold; the
  stack names the dry beds and prints tonight's watering round.
- `resale-scan`: a frozen data.gov.sg slice of the 100 most recent Bedok HDB resale registrations
  (Nov 2026, Singapore ODL v1.0). The map card computes median **S$541,944**, an aggregate
  **S$7,416.54/sqm** (total prices ÷ total area), four-room share **38 %** and **54** deals within
  a S$600k budget; the licence attribution is
  printed on the rendered page, and the provenance query is re-runnable via `tools/fetch-hdb-slice.cjs`.

## How we built it (and how Kiro was used)

Kiro was the contract, not the decoration. Before any source file existed we wrote the spec set in
`.kiro/specs/necrocard/`: **67 EARS requirements** (R1–R10, each with WHEN/SHALL and a priority),
a design document with data model, DSL grammar, error catalogue and the argument for why the
architecture is the way it is, and **70 numbered tasks**. Implementation followed that order —
`errors → types → canonical → slug → schema → dsl → stack → engine → adapters → mcp → cli` —
and `docs/kiro-log.md` records each day's work, including the parts that failed.

Three steering files were treated as review criteria, not suggestions: `design-system-1bit.md`
(three colours, zero radius, 2 px blurless shadows, `steps(4)` motion, contrast ≥ 4.5:1),
`mcp-contract.md` (naming, argument schema, result envelope, read-only promise) and `test-policy.md`
(a merge precondition of typecheck + 24 properties + coverage). When code violated a steering file,
the code changed. When the *spec* was wrong, the spec changed and the disagreement was written down
in `design.md` §15 — six entries, each naming which side won and why.

Then the tests. **126 unit**, **24 property** (fast-check, 60 runs each), **20 integration** including
a real stdio MCP handshake against a spawned process — 170 checks, all green. Property testing paid
for itself six times; the two that mattered most:

1. A map card could not see its own inputs at runtime, even though the validator said it could. Any
   realistic stack would have failed at the second card.
2. MCP calls silently dropped arguments the card did not declare, so an agent believed a parameter
   took effect when it never reached the engine.

Both are fixed and pinned by regression tests; all six are written up in `docs/pbt-findings.md`.

## Challenges we ran into

- **Making "no arbitrary code" still expressive.** The map DSL had to cover everything the example
  stacks needed without a single `eval`. Fourteen total functions plus four-decimal rounding turned
  out to be enough — and it forced the interesting design decision: the model composes prose, the
  math is declarative.
- **A budget that was checked too late.** The first implementation checked the token budget after
  the model had already been paid for. Property tests found it; the check moved before the call and
  now reports the remaining budget in the error.
- **Silent data corruption in the CSV reader.** Cells were being `.trim()`-ed, so `" EMEA"` became
  `"EMEA"` and `"0 "` became a number. A CSV reader that quietly edits your data is worse than one
  that fails; cells now keep their bytes and only a trimmed probe decides "is this numeric".
- **1-bit design as a real constraint.** No greys, no radius, no blur meant hierarchy had to come
  from position, weight and state, not colour. The first card grid was four stretched columns of
  empty paper; the fix was to size the grid from the stack (1/2/3/4 columns, 226 px rows) so a card
  looks like a card.
- **Honesty about what we used and what we did not.** The build ran in Kiro: spec, steering and
  tasks; four hooks in three files (typecheck on save; on session stop, the property suite and a
  `judge:check` gate that re-verifies every published claim against the files and the real suite;
  and a `PreToolUse` gate that refuses writes to the manifests — the block and the allow are both in
  `docs/img/kiro-hook-*.png`); one custom agent whose tool list is `read` only, which audited the
  spec against the suite. No powers: they were never run, so they do not exist here.
  `docs/kiro-log.md` records each surface on the day it landed.

## Accomplishments we are proud of

- A tool-authoring format a non-developer can read in one sitting, where correctness is a static
  claim (total functions, declared links, validated outputs) rather than a hope.
- 170 automated checks, a real stdio MCP roundtrip, and three stacks that produce real numbers from
  real data.
- A UI that can be opened three ways — live server, offline snapshot, or nothing but a browser —
  all showing the same recorded run.
- A stack that travels as a URL fragment: `#s=` sharing with server-side validation on open, and an
  offline snapshot that never pretends to run a stack it did not bake.
- The whole thing runs with no API key: the fixture model is deterministic, so a judge can reproduce
  every screenshot byte for byte.

## What we learned

Declarative beats generative when the user is not a programmer. The 20 % of behaviour that a model
must decide (wording, judgement) is small and should be isolated on exactly one card; everything
else should be a function you can argue about. Also: property tests are not a formality — they found
the kind of defect that unit tests written by the same author never find, because the author's
assumption is the bug.

## What's next

- Host the offline snapshot at a public URL for the judging window; the MCP client config already
  ships in `.kiro/settings/mcp.json`, so registering the server in Kiro is a copy, not a setup.
- A third card kind for joins, still without free-form code.
- Stack signatures, so a stack you receive can be verified before it touches your data. The `#s=`
  share link itself already ships; trust, not transport, is what remains.

## Built with

TypeScript · Node 22 · `@modelcontextprotocol/sdk` · AJV · fast-check · Vitest · tsx · `node:http`
(no framework) · SEC EDGAR XBRL API · data.gov.sg HDB resale (Singapore ODL v1.0) · one single-file
HTML page · Silkscreen + IBM Plex Mono (OFL, embedded)

## Gallery image

`docs/img/poster.jpg` (1600×900) — 1-bit poster, sharp corners, hard offset shadow, no gradients.
Use it as the Devpost thumbnail and the video's first frame if you want a still opener.

## Try it out

- Repository: `https://github.com/guyuezheng33-ai/necrocard` (MIT, `.kiro/` committed, About shows the licence)
- Offline snapshot: `https://guyuezheng33-ai.github.io/necrocard/` — opens in a browser, no install
- Locally: `npm install && npm run demo -- --stack examples/greenhouse-ward.stack.json`
- As an agent tool: `npx tsx src/cli.ts serve --stack examples/filings-grimoire.stack.json`
- Video: `https://youtu.be/rBvyLYHmstE`
