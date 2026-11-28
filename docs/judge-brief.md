# For judges — NecroCard in five minutes

Three commands reproduce everything:

```bash
npm install
npm test                                                        # 170 checks, ~6 s
npm run test:coverage                                            # 84% statements, floors enforced
npm run demo -- --stack examples/filings-grimoire.stack.json     # live SEC EDGAR, real revenue
npm run demo -- --stack examples/resale-scan.stack.json          # frozen HDB open-data slice, offline
npm run demo -- --stack examples/greenhouse-ward.stack.json --dry-run   # same numbers, no record
npm run judge:check                                              # the repo re-verifies its own claims
npm run studio                                                   # browser UI, http://127.0.0.1:4173
```

If you would rather not install anything, open `demo/index.html`: the same page with the runs baked
in, footer stating when they were generated and that the inputs are frozen.

## Twelve questions, twenty seconds each

**1. What did you revive, exactly?**
The card-stack authoring model: one screen holds a stack of small cards; each card is one unit of
work; the stack is the program. In 2026 the natural home for "a card that does one thing and can be
called by something else" is an MCP tool. So: one card = one MCP tool, and the stack compiles into a
tool surface.

**2. Is this just a skin?**
No. The revival is structural: cards are declarative data, links replace implicit globals, and the
stack is validated before it runs. Nothing here is a re-drawn 1987 screen — there are no bitmaps at
all; the interface is drawn live from three colours.

**3. Where is the agent?**
On the other side of the protocol. Any MCP client — Kiro, Claude Desktop, an IDE panel — lists the
stack's cards as tools, calls one, and gets JSON back. `necrocard_manifest` tells the agent what the
stack contains and which card to call first.

**4. What stops a card from going rogue?**
Four kinds only. `fetch` is allowlisted by host, https-only, 15 s timeout, a per-stack body cap
(8 MB on the SEC stack, 2 MB on the other two), no cross-host redirects. `map` has no JavaScript at
all — a closed pipeline plus fourteen arithmetic functions.
`compose` output is validated against a JSON schema and retried. `render` cannot feed another card.
Six escape attempts are filed as tests in `tests/unit/security.test.ts` — plain http on an allowlisted
host, a suffix look-alike host, loopback/link-local addresses, a 302 pointing inward, an oversized
body, a hung upstream; each must fail closed. `tests/unit/static-guards.test.ts` reads the source and
refuses any `eval`, `new Function` or `node:vm`, so the "no arbitrary JavaScript" claim is checked,
not asserted.

**5. Why is "errors are values" a feature?**
Because a tool built by a non-developer has to be predictable. Every failure is a `Result` with a
code and a *hint naming the field to change* (`E_MISSING_INPUT: pass 'cik' as a string of 10 digits`).
No exceptions cross the tool boundary, so an agent never sees a stack trace as an answer.

**6. Is the maths trustworthy?**
`assign` expressions are parsed by a real tokenizer + recursive-descent parser (no `eval`), evaluated
by total functions, and rounded to four decimals. 24 property tests assert invariants such as
"a filter can never add rows", "median stays inside min/max", "division by zero always returns an `E_DIV_ZERO` error envelope, never a throw".

**7. Reproducibility?**
A run is recorded as a `RunRecord`: ordered steps, outputs, timings, token count, model id. With a
fixed clock and fixture model the same inputs produce identical step outputs — a test asserts this.

**8. What is real, not mocked?**
`examples/filings-grimoire` fetches Apple's XBRL facts from `data.sec.gov` and computes revenue
($478.83B), R&D intensity (9.56%) and YoY growth (15.06%) from the raw filings payload.
`examples/greenhouse-ward` reads a bundled CSV of 12 beds and prescribes an irrigation round.
`examples/resale-scan` reads a frozen data.gov.sg slice of the 100 most recent Bedok HDB resale
registrations (Nov 2026, Singapore ODL v1.0, attribution printed on the page) and computes median
S$541,944, an aggregate S$7,416.54/sqm (sum of prices ÷ sum of areas) and a 54-deal within-budget
count — each pinned by an integration test.

**9. How was Kiro actually used?**
Spec first: 67 EARS requirements → design → 70 tasks, all in `.kiro/specs/necrocard/`. Three steering
documents (design system, MCP contract, test policy) were constraints the code had to satisfy, not
decoration. The MCP server is built with the official SDK and tested over real stdio. Property tests
were run continuously; their findings are in `docs/pbt-findings.md`, including the six defects they
caught: a map card blind to its own inputs; a DSL call that forced every argument to a number; CSV
cells losing whitespace; a budget checked after the model was already paid; MCP calls silently
ignoring undeclared arguments; and paths like `a..b` parsed as valid. Two of those six would have
broken any realistic stack. A fourth hook runs `npm run judge:check` when a session stops: the
repo re-verifies every published count, the colour floors and the data attribution against the
files and the real suite, and refuses to let a session end with the README and the engine
disagreeing.

**10. Does it hold up as a product?**
Three complete stacks ship and run: financial filings → analyst note, sensor CSV → duty slip, and
a frozen HDB resale slice → buyer's screening note. All finish in under a second locally. Adding a card is one JSON object; adding a stack is one file; sharing a stack is one URL — `#s=` carries the
whole JSON in the fragment, the live studio validates it server-side on open, and the offline
snapshot loads baked shares and honestly declines the rest.

**11. Where does the design rule come from?**
1-bit was a hardware constraint that became a discipline: three colours, zero radius, 2 px shadows
without blur, animation only in `steps(4)`. The rule is written down in
`.kiro/steering/design-system-1bit.md` and every state (idle/running/failed/skipped) is specified,
because a card that cannot show failure honestly is not a card.

**12. What would you build next?**
Stack composition (a card that calls another stack), signed stacks so a shared card can be trusted,
and a diff view between two runs of the same stack — the replay record already makes the third one
cheap.

## What not to say

- Don't claim "HyperCard for the web" — say "the card-stack model, rebuilt as an MCP tool surface".
- Don't claim the renderer is a UI framework. It prints cards; it does not lay out arbitrary pages.
- Don't claim the LLM is optional in general. It is optional *per stack*: a stack with no `compose`
  card never calls a model, which is exactly why the demo can run offline.
- **Don't claim Kiro features this repository does not contain — and don't undersell the ones it
  does.** The repo carries spec, steering and task files, four hooks in three files (typecheck on
  save; the property suite and `judge:check` on stop; a `PreToolUse` gate that blocks manifest
  writes, with both the block and the allow in `docs/img/kiro-hook-*.png`), and
  one custom agent scoped to `read`. It has no powers, because none were run. `docs/kiro-log.md`
  records each surface when it landed; a judge who reads it finds the same story the video tells.
