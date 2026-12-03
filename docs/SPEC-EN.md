# Spec in English — one page

The specification set under `.kiro/` is written in Chinese (it is the author's working language).
This page is the English reading path for reviewers: it states what the spec contains and where the
verifiable claims live. Nothing here is asserted that a command in this repository cannot re-derive.

## What the spec covers

| Surface | File | Size |
|---|---|---|
| Requirements (EARS) | `.kiro/specs/necrocard/requirements.md` | 67 requirements across 10 groups, R1–R10, each tagged P0/P1/P2 |
| Design | `.kiro/specs/necrocard/design.md` | card model, links, `allowHosts`, the four card kinds, pipeline grammar (EBNF), schema projection, MCP surface, engine contract, security posture, the 1-bit design system, test strategy, deviations after implementation (§15) |
| Tasks | `.kiro/specs/necrocard/tasks.md` | T01–T70, grouped D0–D8, each with a completion criterion |
| Steering | `.kiro/steering/design-system-1bit.md` | three colours, zero radius, `steps(4)` motion, contrast floor, copy rules |
| Steering | `.kiro/steering/mcp-contract.md` | tool naming, argument schema, result and error envelopes, read-only promise |
| Steering | `.kiro/steering/test-policy.md` | merge preconditions, minimum property catalogue, counterexamples must be written down |
| Agent | `.kiro/agents/necrocard-architect.md` | read-only audit agent (`tools: ["read"]`), answers PASS/FAIL with `file:line` citations |
| Hooks | `.kiro/hooks/*.json` | three hooks: typecheck on save, property suite on stop, `judge-check` on stop |

The EARS format is `WHEN … THE SYSTEM SHALL …`; every requirement is written so a single demo run or
a single test decides pass or fail.

## The product the spec describes

- **One card = one MCP tool.** A stack of cards compiles into an MCP server; cards may also stay
  presentation-only.
- **Four card kinds:** `fetch` (HTTP, declared hosts only), `map` (a closed DSL over the card's
  inputs), `compose` (one model call with a JSON schema), `render` (deterministic page output).
- **The DSL is closed:** 14 whitelisted functions — `sum, mean, median, min, max, count, first, last,
  abs, round, pct, ratio, growth, clamp`. No `eval`, no dynamic dispatch, no user-supplied code.
- **Errors are values:** every failure carries `code`, `message`, `hint` and the card that raised it;
  cards downstream of a failure are recorded as `skipped` with `E_MISSING_INPUT`, never filled in with
  plausible numbers.
- **Runs are replayable:** canonical JSON, sha256, a fixed clock, and a `replay` command that recomputes
  `map`/`render` cards and reports drift; the shipped sample replays with zero drifts.
- **One visual system:** ink `#0B0B0B`, paper `#F4F0E6`, accent `#B6461E`; no third colour, no
  rounded corners, no motion beyond `steps(4)`.

## What the gate re-derives

`node tools/judge-check.cjs` runs 18 checks by default (20 with `--full`) and exits non-zero on any
drift. It re-reads the files rather than trusting the prose: test counts, the function table, the
property catalogue, colour values, licence and attribution, Kiro surfaces, submission URLs.

`node tools/counts.js --check` runs the suite once, derives the counts, and fails if any of the
documents that quote them disagrees.

Current values, all machine-derived: **170 tests across 23 files** (126 unit, 24 property at 60 runs
each, 20 integration); **6 defects** found by property testing and fixed, each written up in
`docs/pbt-findings.md`; **14 DSL functions**; **18 checks** default, **20** with `--full`.

## Where to read next

- `README.md` — TL;DR, quick start, what is in the box.
- `docs/judge-brief.md` — the one-screen brief.
- `docs/kiro-log.md` — dated record of how Kiro was used, each entry naming the artefact it produced.
- `docs/pbt-findings.md` — the six defects, with the property that found them.
- `docs/FIRST-30-SECONDS.md` — three entry points measured cold.
