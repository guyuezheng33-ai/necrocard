# Recording kit — eight shots, one take, no hunting

This exists so the recording session is mechanical: every shot states what is on screen, the exact
command, the output that must appear, how long to hold, and the subtitle line to lay under it.

Measured on 2026-11-28 on this machine. Run ids and millisecond figures change every run; **never read
a run id or a millisecond count aloud**. The six resident figures (170 tests across 23 files, $478.83B,
9.56%, 15.06%, 100 registrations, 7416.54) are stable and are the ones the subtitles use.

Screen: 1440×900 or 1280×800, 30 fps, terminal at 16–18 pt. No third-party wordmark in frame: keep
browser chrome off, or use a clean window. Mute the microphone if the voice-over is added in post.

## Before you press record

```powershell
cd 'D:\桌面\NecroCard-Kiroween2026\necrocard'
Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue   # deterministic fixture model
npm run judge:check                                            # 18/18 PASS, exit 0
```

Have open: the repo folder, one terminal in it, and `demo/index.html` already loaded. Start the
studio only when you reach shot 6 — a server left running for twenty minutes invites a stray tab.

| # | clock | shot | command (copy-paste) | exit |
| --- | --- | --- | --- | --- |
| 1 | 0:00–0:12 | cold open | `Start-Process .\demo\index.html` | 0 |
| 2 | 0:12–0:25 | who it is for | `npm run demo -- --stack examples/resale-scan.stack.json --dry-run` | 0 |
| 3 | 0:25–0:50 | live stack | `npm run demo -- --stack examples/filings-grimoire.stack.json --dry-run` | 0 |
| 4 | 0:50–1:10 | inside an agent | `npx vitest run tests/integration/stdio.test.ts --reporter=verbose` | 0 |
| 5 | 1:10–1:25 | readable before callable | `npx vitest run tests/integration/mcp.test.ts -t "serves every card as a markdown resource page" --reporter=verbose` | 0 |
| 6 | 1:25–1:55 | the failure, on purpose | studio block below | 0 |
| 7 | 1:55–2:15 | why the tests argue | `npm test` | 0 |
| 8 | 2:15–2:45 | Kiro, then close | `git ls-files .kiro` | 0 |

All eight exit 0. Shot 6 is the only one where the *content* is a failure — the HTTP call succeeds, the
run inside it does not.

---

## Shot 1 · 0:00–0:12 · cold open

**On screen:** the offline snapshot, already loaded. Four card tiles, selector on **Resale Scan**, the
printed note filling the right panel. Cursor stays still for the first four seconds.

**Command and its result**

```
Start-Process .\demo\index.html
(no output; the file is 1,771,842 bytes and requests nothing from the network)
```

**Hold:** 12 s, no cut. The note is legible from the first frame — that is the claim.

**Subtitle:** "In 1987, a stack of cards was a program anyone could write. NecroCard is that idea,
rebuilt for agents: every card you see is a tool a model can call."

## Shot 2 · 0:12–0:25 · who it is for

**On screen:** still the page. The cursor moves to the metric table, rests on `txCount 100`, then
travels to the attribution line at the bottom and stops there. Do not scroll.

**Command (for reconciliation only — the terminal is not in frame here)**

```
npm run demo -- --stack examples/resale-scan.stack.json --dry-run
```

```
run 66ce50cf-7b0f-448a-b0c7-36e50a273ef5 on resale-scan (20ms, llm=fixture/deterministic)
  ok      read-registrations   8ms
  ok      scan-market          2ms
  ok      write-scan           2ms
  ok      print-scan           0ms
record: (dry run, nothing written)

"markdown": "## Resale Scan — Bedok (SGD) ... | txCount | 100 | | medianPrice | $541.94K | |
meanPsm | 7416.54 | | fourShare | 38.00% | | affordableShare | 54.00% | | priciest | $1.59M |
... Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence"
```

The six figures in this output are the six figures visible on the page. If they disagree, the page is
stale — stop and re-export the snapshot instead of recording.

**Hold:** 13 s. The attribution line needs ~4 s of stillness to be readable at 1080p.

**Subtitle:** "Who is this for? A first-time buyer watching Bedok resales, not a developer. A hundred
real government registrations, arithmetic only, and the data licence printed right on the page."

## Shot 3 · 0:25–0:50 · a stack, run for real

**On screen:** terminal only. Command typed at human speed, then hands off the keyboard.

**Command**

```
npm run demo -- --stack examples/filings-grimoire.stack.json --dry-run
```

**Actual output (this run; run id and ms will differ)**

```
run 0287900f-4dda-42a4-9014-c14781c192d9 on filings-grimoire (963ms, llm=fixture/deterministic)
  ok      draw-facts           952ms
  ok      weigh-ratios         2ms
  ok      write-note           3ms
  ok      print-pages          1ms
record: (dry run, nothing written)

{
  "markdown": "## Analyst Note\n\n| metric | value |\n| --- | --- |\n| revenue | $478.83B |\n| rndIntensity | 9.56% |\n| revenueYoY | 15.06% |\n\n### thesis\n\nRevenue keeps compounding while R&D intensity holds flat, so the margin story is scale rather than invention. Growth, not mix, is the only figure that moved."
}
```

The fetch is live (SEC EDGAR, ~950 ms) and the prose is a fixture, so the numbers are real and the
wording is repeatable. With `--live` and a key you would get model prose instead; do not do that on
camera, the wording changes every take.

**Hold:** 25 s — long enough for the four `ok` lines and the three figures to land.
**Cut:** you may cut the JSON `markdown` blob after `revenueYoY`, but **not** before the three figures
are on screen. The cut must land between two lines, never mid-line.

**Subtitle (two cues):** "Four card kinds, no free-form code. This stack pulls a real company's XBRL
facts from SEC EDGAR." / "Revenue, R&D intensity, year-over-year: arithmetic only. The model writes
prose, and may only cite the numbers it was given."

## Shot 4 · 0:50–1:10 · the same stack inside an agent

**On screen:** terminal, test output. The handshake line and the single passing case are the point;
hover the terminal, do not scroll away.

**Command**

```
npx vitest run tests/integration/stdio.test.ts --reporter=verbose
```

**Actual output**

```
 ✓ tests/integration/stdio.test.ts > stdio transport (G1) > handshakes, lists tools and calls one over stdio 2473ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
```

This is a real `Client` from the MCP SDK spawning `necrocard serve` as a child process, listing four
tools, then calling `greenhouse_ward__find_the_thirsty_beds` and reading its numbers. The pane the
audience sees as "an agent" is the studio's MCP client; the proof that it is a real process boundary is
this test.

**Hold:** 20 s. If the test prints in under a second on a warm machine, hold on the summary anyway.
**Cut:** safe anywhere after the ✓ line appears.

**Subtitle:** "Every card is also an MCP tool. An agent calls the last card and the engine runs
everything it depends on, so it never has to orchestrate four calls."

## Shot 5 · 1:10–1:25 · readable before callable

**On screen:** the markdown resource page for a card — inputs, outputs, one example call, dependencies.

**Command**

```
npx vitest run tests/integration/mcp.test.ts -t "serves every card as a markdown resource page" --reporter=verbose
```

**Actual output**

```
 ✓ tests/integration/mcp.test.ts > MCP surface > serves every card as a markdown resource page

 Test Files  1 passed (1)
      Tests  1 passed | 7 skipped (8)
```

On camera, show the rendered page (studio → card → "as resource"), not the test. The test is the
receipt: every card answers `resources/read` with a page built from the same schema the tool uses, so
the two cannot disagree.

**Hold:** 15 s.
**Subtitle:** "Every tool also answers as a resource: inputs, outputs, one example call, what it
depends on. An agent can read a card before it spends a call on it."

## Shot 6 · 1:25–1:55 · the failure, on purpose

**On screen (in the video):** studio at `http://127.0.0.1:4173`, filings stack, replace the CIK with
`0000000001`, press Run. Hold on the red state until the code and the hint are both legible.

**Command — start the studio, ask it the same question the UI asks, shut it down**

```powershell
$p = Start-Process npx.cmd -ArgumentList @("tsx","src/cli.ts","studio","--port","4173") -WorkingDirectory (Get-Location).Path -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 8
$body = '{"path":"filings-grimoire.stack.json","args":{"cik":"0000000001"}}'
$r = Invoke-WebRequest -Uri http://127.0.0.1:4173/api/run -Method Post -Body $body -ContentType 'application/json' -SkipHttpErrorCheck
$r.Content
Stop-Process -Id $p.Id -Force
```

**Actual response (http 200; the run inside it failed)**

```
{
  "ok": true,
  "record": {
    "runId": "fb45d4b1-6017-4c21-bfac-444f07395c4c",
    "stackId": "filings-grimoire",
    "ms": 1165,
    "ok": false,
    "steps": [
      { "card": "draw-facts", "status": "failed", "ms": 1164, "code": "E_UPSTREAM",
        "message": "upstream returned 404 Not Found",
        "hint": "the path does not exist — check the identifier the card put in it (a CIK, a ticker, an id)" },
      { "card": "weigh-ratios", "status": "skipped", "code": "E_MISSING_INPUT",
        "message": "upstream 'draw-facts' failed" },
      { "card": "write-note", "status": "skipped", "code": "E_MISSING_INPUT",
        "message": "upstream 'weigh-ratios' failed" },
      { "card": "print-pages", "status": "skipped", "code": "E_MISSING_INPUT",
        "message": "upstream 'weigh-ratios' failed" }
    ]
  },
  "error": { "code": "E_UPSTREAM", "message": "upstream returned 404 Not Found",
             "hint": "the path does not exist — check the identifier the card put in it (a CIK, a ticker, an id)",
             "card": "draw-facts" }
}
```

Do **not** use `--set cik=0000000001` on the CLI for this shot. The CLI coerces a numeric-looking value
to a number and fails earlier with `E_TYPE: 'cik' must be string` — a different, less interesting
failure. The studio field sends the string, which is what reaches the network.

**Hold:** 30 s total: 6 s to type and hit Run, 6 s for the red state, 12 s on the step list, 6 s on the
hint. **Do not cut away** before `E_UPSTREAM` and the hint are both fully visible: this shot is the
whole "errors are values" argument.

**Subtitle:** "Now the interesting part. A wrong CIK is not a crash and not an empty answer — it is a
typed failure with a hint, and the run log shows exactly which card stopped the chain."

## Shot 7 · 1:55–2:15 · why the tests argue

**On screen:** terminal, `npm test`, the property block scrolling. Stop the frame on the summary.

**Command**

```
npm test
```

**Actual tail**

```
 Test Files  23 passed (23)
      Tests  170 passed (170)
   Duration  8.98s (transform 2.28s, setup 0ms, collect 16.91s, tests 18.44s, environment 9ms, prepare 9.98s)
```

**Hold:** 20 s. Let it scroll for 10 s, then sit on `170 passed` for the rest.
**Cut:** safe to cut the middle of the run (per-file ✓ list), but the `Test Files 23 passed` and
`Tests 170 passed` lines must both appear after the cut — a jump cut that hides the summary looks like
editing, not like evidence.

**Subtitle (two cues):** "170 checks. Twenty-four of them are properties, sixty runs each, and they
found six real defects." / "Including a map card that could not see its own inputs, and an MCP call
that silently dropped an argument. Both fixed and pinned."

## Shot 8 · 2:15–2:45 · Kiro, then close

**On screen:** editor tabs, in this order — `.kiro/specs/necrocard/requirements.md` (R1–R10 visible),
`.kiro/steering/design-system-1bit.md`, `.kiro/specs/necrocard/design.md` §15. Then cut back to the
snapshot, note filling the right panel, and hold on the end card.

**Command (proves the spec surface is in the repository, not in a private notebook)**

```
git ls-files .kiro
```

**Actual output**

```
.kiro/agents/necrocard-architect.md
.kiro/hooks/no-manifest-writes.json
.kiro/hooks/pbt-on-stop.json
.kiro/hooks/typecheck-on-save.json
.kiro/settings/mcp.json
.kiro/specs/necrocard/design.md
.kiro/specs/necrocard/requirements.md
.kiro/specs/necrocard/tasks.md
.kiro/steering/design-system-1bit.md
.kiro/steering/mcp-contract.md
.kiro/steering/test-policy.md
```

Eleven tracked files: one agent, three hooks, one MCP config, three spec documents, three steering
documents. If this list is shorter on camera, `.kiro` is being filtered — that is a disqualifying
mistake, not a cosmetic one.

**Hold:** 25 s — 15 s over the three spec/steering screens, 8 s back on the note, 2 s on the end card.
**End card (still, 2 s):** `NecroCard · MIT · github.com/<owner>/necrocard` — fill the owner from
`docs/submission.md` after the URLs are real; no music, no logo sting.

**Subtitle:** "Kiro's spec and steering files were the contract: sixty-seven requirements, three
steering docs, seventy tasks. Where the code and the spec disagreed, section fifteen says which one
won." / close: "One card is one tool. A stack is a program a person can read, an agent can call, and a
reviewer can check. That is the resurrection."

---

## Cut decisions

| segment | 0:00–0:12 | 0:12–0:25 | 0:25–0:50 | 0:50–1:10 | 1:10–1:25 | 1:25–1:55 | 1:55–2:15 | 2:15–2:45 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| may cut | no | no | after the three figures | after the ✓ line | no | **never** before the red state | middle only, keep both summary lines | between screens |

- **Never cut** 1:25–1:55 before `E_UPSTREAM` and its hint are legible; a trimmed failure shot reads as
  a hidden failure.
- **Never cut** the transition from `170 passed` to the Kiro tabs; the adjacency is the argument.
- Between shots, cut on a still frame. No cross-fades, no zoom punches, no captions animating in.
- If a take runs long, shorten silence, not content: the script is 2:45 with 15 s of slack.

## Failure modes seen while rehearsing this kit

- The SEC fetch took 963 ms this run and 564 ms in an earlier one. Timings vary; the three figures do
  not. Do not subtitle a millisecond count.
- `npm test` printed `170 passed` after 8.98 s cold-ish and around 11 s on a loaded machine. Both fine.
- The studio needs ~6 s to bind the port before the first request; the block sleeps 8 s. If you press
  Run too early in the UI, the page shows a connection error that is not part of the story.
- A `--live` filing run rewrites the prose per take. Keep the fixture model, as above.
