# Property-test findings

Property-based testing is the part of this build that changed the code rather than decorating it.
Each entry: the property, the counterexample fast-check shrank to, the defect behind it, and the fix.

Harness: `fast-check 3.23` inside `vitest`, 60 runs per property, 24 properties (P01–P24).
Commands: `npm run test:pbt` (properties only) · `npm test` (everything).

## 1. A map card could not see its own inputs — P08 / engine unit test

- **Property**: any pipeline over any rows either returns a value or an error, never throws.
- **Counterexample**: `{ input: "a", assign: { b: "a * 2" } }` with `a = 21`.
- **Defect**: `evaluateMap` was called with the stack vars only. The card's own input was validated
  by `checkAssignRefs` (which allows vars **and** inputs) and then invisible at run time, so every
  map card that used its input failed with `E_UNDECLARED_REF`.
- **Fix**: `runMap` passes `{ ...vars, ...args }` as the scope. Regression: the end-to-end run test
  now asserts `21 → 42`.

## 2. CSV cells lost leading/trailing whitespace — P22

- **Property**: every generated row round-trips verbatim through `parseCsv`.
- **Counterexample**: `[["a", " a"]]` → parsed value `"a"`.
- **Defect**: cells were `.trim()`ed before storage, silently rewriting user data (`" EMEA"`,
  `"0 "`). Numeric detection also used the trimmed value, so `"0 "` became `0`.
- **Fix**: cells keep their exact text; only numeric *detection* looks at a trimmed probe, and the
  probe must match `/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/`. Hex, `NaN` and `Infinity`
  stay strings. These are now explicit tests rather than accidents of a regex.

## 3. The token budget was checked after the model had been paid for — P-budget unit test

- **Property**: a run whose cards request more tokens than the budget must fail *without* calling
  the model.
- **Counterexample**: `maxTokens: 20000`, run budget `100` → run reported success.
- **Defect**: `tokens > budget` was evaluated after `runCard` returned; with a fixture model that
  reports a small count, the over-budget card never tripped, and with a real model the money was
  already spent.
- **Fix**: a `compose` card is pre-checked against the remaining budget (`E_BUDGET`, with the
  shortfall in the message) before the call. Post-check retained as a belt-and-braces guard.

## 4. MCP calls silently dropped undeclared arguments — integration test

- **Property**: an agent that passes a wrong key must be told, not ignored.
- **Counterexample**: `tools/call read-plot { "sneaky": 1 }` → success.
- **Defect**: `runStack` builds args from declared inputs, so extras vanished. An agent could
  believe it had filtered by `threshold` when the stack never saw the value.
- **Fix**: `CallTool` rejects any key that is neither a card input nor a stack var:
  `E_SCHEMA: unknown argument 'sneaky'` + hint listing what the card accepts.

## 5. Path parsing accepted stray dots — P-path unit test

- **Property**: malformed paths are rejected (`a..b`).
- **Defect**: `.` was skipped unconditionally, so `a..b` parsed as `a.b` and `a.` as `a`.
  Silent acceptance is worse than a crash when the path comes from a non-developer's JSON.
- **Fix**: `parsePath` fails with `E_PATH` on a leading, doubled or trailing dot.

## 6. Schema errors did not name the field — unit test

- **Property**: a validation error must contain the offending field name.
- **Defect**: messages read `invalid arguments at '/'`; a non-developer had nothing to act on.
- **Fix**: `validateArgs` maps AJV keywords to messages that name the field
  (`missing required input 'cik'`, `'threshold' must be number`, `unknown argument 'extra'`) and to
  distinct codes (`E_MISSING_INPUT`, `E_TYPE`, `E_SCHEMA`), each with a hint.

## Property catalogue

| id | property |
| --- | --- |
| P01 | sum is invariant under permutation |
| P02 | median lies between min and max |
| P03 | mean never escapes the observed range |
| P04 | a filter can never add rows |
| P05 | sort then pluck is monotone |
| P06 | take(n) returns at most n items |
| P07 | any division by zero is an `E_DIV_ZERO` value |
| P08 | `evaluateMap` never throws on arbitrary pipelines |
| P09 | `refsOf` lists every name an expression reads |
| P10 | assign rounding is idempotent (4 decimals) |
| P11 | every tool name matches `^[a-z0-9_]{1,64}$` |
| P12 | tool names stay unique however titles collide |
| P13 | serialize → parse round-trips a valid stack |
| P14 | duplicate card ids are always rejected |
| P15 | topological order is a permutation that respects links |
| P16 | host allowlists normalise to lowercase |
| P17 | slugify is idempotent |
| P18 | a complete scope renders without leftover `{{ }}` |
| P19 | a missing key always fails with `E_UNDECLARED_REF` naming the key |
| P20 | money formatting is finite and well-formed |
| P21 | pct formatting renders exactly the requested decimals |
| P22 | CSV rows round-trip verbatim |
| P23 | numeric CSV cells become numbers |
| P24 | map recomputation is idempotent under JSON round-trip of its input |
