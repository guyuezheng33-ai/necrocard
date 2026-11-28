# Design — archived runs and replay (task T-D)

Status: draft to be implemented by the Kiro agent. Written against the code as it stands
(`src/cli.ts`, `src/core/engine.ts`, `src/core/types.ts`), commit `2d5171d`.

## Why

`runStack` already returns a `RunRecord` (`runId`, `stackId`, `startedAt`, `args`, `steps`, `ok`,
`ms`, `tokens`, `model`), but the record lives only in memory: nothing persists it, and nothing can
re-run it. The product claim "every run is recorded and replayable" is therefore half true.

The half that is missing is the interesting half: **given a record from last week, prove today's
engine still produces the same numbers without touching the network or calling a model.**

## Scope

In scope:

1. Persist every CLI run to `runs/<runId>.json`.
2. `necrocard replay <runId>` — re-execute the archived run with IO and LLM served from the record,
   recompute the pure cards, and report per-card drift.
3. Drift report that names the card, the field path, the recorded value and the recomputed value.
4. Tests for: record shape, offline replay matches, tampered record drifts, changed stack file is
   reported.

Out of scope: Studio UI for replay, MCP surface for replay, run compression, retention policy,
cross-machine record sharing.

## Record file

Path: `runs/<runId>.json`, relative to the working directory. Overridable with
`NECROCARD_RUNS_DIR`. `runs/` must be added to `.gitignore` (records are data, not source).

Shape — extend the existing `RunRecord` with two optional fields, nothing else:

```jsonc
{
  "runId": "run_...",                 // as produced today
  "stackId": "filings-grimoire",
  "stackFile": "examples/filings-grimoire.stack.json",  // NEW, relative path as passed to --stack
  "stackSha256": "<hex>",             // NEW, sha256 of canonical serialisation of the stack
  "startedAt": "2026-11-28T...",
  "args": { "cik": "320193" },
  "ok": true,
  "ms": 501,
  "tokens": 71,
  "model": "fixture/deterministic",
  "steps": [
    {
      "cardId": "sec",
      "status": "ok",
      "ms": 260,
      "outputs": { "raw": "{...}" },
      "source": "https://data.sec.gov/...",
      "tokens": 0
    }
  ]
  // failed/skipped steps keep code/message/hint exactly as today
}
```

`stackSha256` is computed from the stack through the existing canonical serialiser
(`core/canonical.ts`), so a whitespace-only edit does not count as a change, but a changed card
does.

## Replay semantics

`necrocard replay <runId> [--json]`

1. Load `runs/<runId>.json`. Missing file → `E_NOT_FOUND`, exit 2, message names the path tried.
2. Load the stack from `stackFile` (fall back to `--stack <path>` if the recorded path no longer
   exists). Recompute `stackSha256`; if it differs, print one line
   `stack changed since run: <old12> -> <new12>` and continue (a diff is reportable, not fatal).
3. Execute the stack again with the recorded `args`, in **replay mode**:
   - `fetch` and `compose` cards: **never** call the adapter. Take `outputs` from the recorded step
     for that `cardId`. If the recorded step is `failed`/`skipped`, replay stops at the same point
     and marks everything downstream `skipped`, exactly as the original run did.
   - `map` and `render` cards: recompute from upstream values, then deep-compare against
     `outputs` in the record.
4. Comparison is structural: sort object keys, compare numbers numerically with a tolerance of
   `1e-9`, strings exactly, arrays element-wise. A missing key and a key present with `null` are
   different.
5. Output (text mode):

```
replay run_abc123  stack=filings-grimoire  cards=4  llm=recorded
  ok       sec               match
  ok       ratios            match
  DRIFT    note              outputs.text  recorded=<first 40 chars>...  recomputed=<first 40 chars>...
  ok       print             match
replay: 1 drift across 4 cards (stack unchanged)
```

Exit 0 when everything matches, 1 when at least one drift was reported, 2 on usage/IO errors.
`--json` prints `{ runId, stackId, stackChanged, drifts: [{cardId, path, recorded, recomputed}], ok }`.

6. Replay must work with the network unplugged and with no API key in the environment. If any code
   path tries to reach the network during replay, that is a bug and the test suite must fail.

## Files to touch

- `src/core/types.ts` — add optional `stackFile` and `stackSha256` to `RunRecord`.
- `src/core/engine.ts` — accept `replay?: { record: RunRecord }` in `RunOptions`; serve recorded
  `outputs` for `fetch`/`compose`, recompute for `map`/`render`, collect drifts into a
  `ReplayReport`; export `compareSteps` (pure).
- `src/run-store.ts` (new) — `saveRun(record, dir)`, `loadRun(runId, dir)`, `runsDir(env)`.
- `src/cli.ts` — `run` saves the record and prints `record: runs/<runId>.json`; add `replay`
  subcommand and `--json`; update the usage line.
- `.gitignore` — add `runs/`.
- `docs/kiro-log.md` — one entry after it works (see "Done means").
- `README.md` — one short section "Audit a run" with the three commands.

Do not touch: card kinds, DSL grammar, error code set, MCP server, Studio. This task adds a
reader, not a new engine.

## Tests

`tests/unit/run-store.test.ts`

1. `saveRun` then `loadRun` round-trips byte-identical JSON (keys sorted, 2-space indent).
2. `loadRun` of an unknown id returns `E_NOT_FOUND` and the path it tried.

`tests/unit/replay.test.ts`

3. Replay the recorded greenhouse run with the network adapter replaced by one that throws if
   called → all cards match, `ok: true`.
4. Tamper the saved record (change `note.outputs.text` by one character) → exactly one drift, at
   `cardId=note`, `path=outputs.text`.
5. Change the stack file (edit a template string) → `stackChanged: true` and the drift names the
   affected card.
6. Recorded step `failed` (wrong CIK) → replay stops at that card, downstream `skipped`, and the
   original `E_UPSTREAM` code is preserved.

`tests/property/replay.property.test.ts`

7. For any value produced by a `map` card, `replay(map(replay(x)) == map(x)` — recomputation is
   idempotent under serialisation round-trip.

## Done means

```
npm run typecheck                      # 0 errors
npx vitest run                         # all green, including the 7 above
npm run demo -- --stack examples/greenhouse-ward.stack.json   # prints record: runs/<id>.json
necrocard replay <id>                  # offline, all match, exit 0
```

Plus: a tampered record produces exactly one drift line and exit 1. Paste that output into
`docs/kiro-log.md` under a new dated entry, and commit the task as its own commit
(`feat(replay): archive runs and replay them offline`).
