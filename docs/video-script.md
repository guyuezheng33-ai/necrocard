# Video script — 2:45, one take of real work

Rules this script is built to satisfy: under 3 minutes, public on YouTube, the target device actually
running (screen recording of this machine, not slides), no third-party trademarks or music in frame
or audio, English throughout, and every claim visible on screen at the moment it is spoken.

Record at 1440×900 or 1280×800, 30 fps. Zoom the terminal to 16–18 pt so text survives compression.
Cursor movements slow and deliberate; no mouse jitter, no scrolling while talking.

---

## 0:00–0:12 — cold open, no logo animation

**Screen:** `demo/index.html` already open, four cards on screen, the printed analyst note visible.

**VO:** "In 1987, a stack of cards was a program anyone could write. NecroCard is that idea, rebuilt
for agents: every card you see is a tool a model can call."

## 0:12–0:25 — who it is for, said once

**Screen:** `demo/index.html`, switch the stack selector to **Resale Scan**, the printed screening
note visible; cursor rests on the attribution line at the bottom.

**VO:** "Who is this for? A first-time buyer watching Bedok resales, not a developer. A hundred
real government registrations, arithmetic only, and the data licence printed right on the page."

## 0:25–0:50 — a stack, run for real against live data

**Screen:** terminal, `npm run demo -- --stack examples/filings-grimoire.stack.json`, wait for the
four `ok` lines and the printed memo.

**VO:** "Four card kinds, no free-form code. This stack pulls a real company's XBRL facts from SEC EDGAR. Fetch card: a real request. Map card:
revenue, R&D intensity, year-over-year — arithmetic only, no model. Compose card: the one place a
model writes prose, and it may only cite the numbers it was given. Render card: the page."

**On screen by now:** `revenue $478.83B · rndIntensity 9.56% · revenueYoY 15.06%`.

## 0:50–1:10 — the same stack inside an agent

**Screen:** terminal, `npx tsx src/cli.ts serve --stack examples/greenhouse-ward.stack.json`, then a
second pane showing an MCP client's `tools/list` and one `tools/call`.

**VO:** "Every card is also an MCP tool. An agent calls the last card and the engine runs everything
it depends on, so it never has to orchestrate four calls. Errors come back as a code, a message and
a hint — never a stack trace."

## 1:10–1:25 — the tool is readable before it is callable

**Screen:** `resources/read` on `necrocard://greenhouse-ward/find-dry-beds` — the markdown card page
with inputs, outputs and an example call.

**VO:** "Every tool also answers as a resource: inputs, outputs, one example call, what it depends
on. An agent can read a card before it spends a call on it."

## 1:25–1:55 — the failure case, on purpose

**Screen:** studio (`http://127.0.0.1:4173`), filings stack, replace the CIK with `0000000001`, hit
Run.

**VO:** "Now the interesting part. A wrong CIK is not a crash and not an empty answer — it is a typed
failure with a hint, and the run log shows exactly which card stopped the chain."

**Do not cut away** before the red state, code and hint are legible.

## 1:55–2:15 — why the tests are the argument

**Screen:** terminal, `npm test`, let the property-test block scroll past, then stop on the summary.

**VO:** "170 checks. Twenty-four of them are properties, sixty runs each, and they found six real
defects — including a map card that could not see its own inputs and an MCP call that silently
dropped an argument. Both are fixed and pinned."

## 2:15–2:30 — Kiro, precisely

**Screen:** editor, `.kiro/specs/necrocard/requirements.md` (R1–R10 visible), then
`.kiro/steering/design-system-1bit.md`, then `design.md` §15.

**VO:** "Kiro's spec and steering files were the contract: sixty-seven requirements, three steering
docs, seventy tasks. Where the code and the spec disagreed, section fifteen says which one won."

## 2:30–2:45 — close

**Screen:** back to `demo/index.html`, the printed note filling the right panel.

**VO:** "One card is one tool. A stack is a program a person can read, an agent can call, and a
reviewer can check. That is the resurrection."

**End card (2 s, still):** `NecroCard · MIT · github.com/guyuezheng33-ai/necrocard` — no music, no logo sting.

---

## Recording checklist

1. `npm install` in a clean clone, so the terminal shows real work, not a cached shell.
2. Kill any API key in the environment so the run is deterministic (`Remove-Item Env:OPENAI_API_KEY`).
3. Have the studio already running before recording starts (`npx tsx src/cli.ts studio`).
4. Record system audio only if you speak live; otherwise mute and add VO in post. No music.
5. Frame must contain no third-party wordmark, no OS wallpaper with a logo, no browser tabs
   with third-party brands. Keep raw fetch-payload JSON off camera: show the rendered note,
   not the data panel.
6. Export at 1080p, upload as **public**, confirm it plays logged out before pasting the link.
7. Re-watch at 1× with the sound off: every spoken number must appear on screen.
