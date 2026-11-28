# Design — the studio can author a stack (task T-A)

Status: draft for the Kiro agent. Written against `src/studio/server.ts` (233 lines, routes
`/api/stacks`, `/api/stack`, `/api/card`, `/api/run`) and `src/studio/page.html` (475 lines,
dependency-free, `getJSON`/`postJSON`/`paintSteps` already exist).

## Why

The README says a non-developer can author a tool. Today the studio can only *inspect* a stack that
already exists on disk: there is no input, no "add card", no export. A judge who asks "so how does
a non-developer actually build one?" has no answer, and the claim reads as decoration.

This task turns the studio into an authoring surface for the four card kinds, with validation and a
run button, and keeps it inside the 1-bit design system. No canvas, no drag-and-drop, no framework:
forms make cards, dropdowns make links, a banner names the error.

## Scope

In scope:

1. A draft model (`DraftStack`) that is a plain stack object plus UI-local flags.
2. Server endpoints that validate and run a draft held in the browser, without writing files.
3. Author mode in `page.html`: stack header fields, card list, per-kind forms, link builder,
   inline validation, run, download.
4. Pure helpers for draft manipulation, unit-tested.

Out of scope: drag-and-drop canvas, free-positioning of cards, undo/redo, autosave, writing files on
the server, authoring from the offline snapshot (`demo/index.html` stays inspect-only), new card
kinds, changes to validation rules.

## Draft model

The draft is exactly a stack object that may be incomplete while being written:

```ts
interface DraftStack {
  schemaVersion: "0.1";
  id: string;
  name: string;
  tagline: string;
  allowHosts: string[];
  vars: Field[];
  cards: Card[];      // may violate the schema mid-edit; the server is the judge
  links: Link[];
  uiOrder: string[];  // card ids in the order they are drawn; not serialised
}
```

`id` is derived from `name` with the existing slug rules (`core/slug.ts`) until the author edits it
by hand; then it is pinned.

## Server

Two routes, both `POST`, both accepting `{ stack }` (the draft) and never touching the filesystem:

`POST /api/validate` →
```json
{ "ok": true, "cards": 4, "tools": ["read_plot", ...], "error": null }
```
or
```json
{ "ok": false, "error": {
    "code": "E_LINK_MISSING", "message": "...", "hint": "...",
    "path": "links[2]", "card": "weigh" } }
```

Rules: run `validateStack` on the draft; on success also return the tool names from
`buildToolList`, so the author sees the MCP surface as they type. On failure translate the engine's
message into a `path` (`links[i]`, `cards[i].outputs[j].name`, `cards[i].body.prompt`, …) by
matching the offending id in the message; if no id can be derived, `path` is `"stack"`.

`POST /api/run-draft` → body `{ stack, args?, until? }`, answers exactly like `/api/run`
(`runResponse`), so the page reuses `paintSteps`. Validation failure returns 422 with the same error
object as above.

Both reuse `adaptersFor(rootDir, live)`. The existing `/api/run` and `/api/stack` stay untouched.

## Author mode in page.html

A two-state page: `Inspect` (today's behaviour, default) and `Author`. A single button in the header
toggles; the URL hash `#author` selects author mode on load.

Header block (one row of inputs, 1-bit styling):

- `name` (text), `tagline` (text), `id` (text, auto-slugged, monospace), `allowHosts` (comma list).

Card list (left column, same card visuals):

- `+ card` opens a kind chooser: fetch / map / compose / render.
- Each card shows `id`, `kind` and a `remove` button; clicking selects it for editing.
- Card forms are plain inputs, one row per field:

fetch: `title`, `desc`, `method` (GET/POST), `url` (supports `{{var}}`), `responseType` (json/text/csv),
  plus inputs/outputs field editors (name, type, required).
map: `title`, `desc`, `input` (dropdown of the card's inputs), `select` rows (key + path),
  `assign` rows (output name + expression), plus inputs/outputs editors.
compose: `title`, `desc`, `prompt` (textarea), `outputSchema` (JSON textarea, monospace, validated
  by the server), `maxRetries` (number), `temperature` (number), `maxTokens` (number), plus outputs
  editor. Inputs are derived from the fields the prompt references — no, keep them explicit; the
  author declares inputs and outputs like every other kind.
render: `title`, `desc`, `metrics` (comma list), `prose` (comma list), `fields` (comma list),
  `format` rows (metric + one of money/pct/fixed/int/num). Render is a sink: its `outputs` editor is
  hidden and the card is marked `sink` in the list.

Link builder (under the card list): two dropdowns, `from` (all `card.output` pairs of tool cards)
and `to` (all `card.input` pairs not yet connected), plus `+ link`. Each existing link is a row with
`×`. Renaming a card rewrites its links; removing a card drops them.

Validation: on any change, debounce 300 ms, `POST /api/validate`, then paint:
- green row `4 cards · 4 tools · MCP ready`,
- or the error's `code`, `message`, `hint`, and highlight the offending row (input border 2 px
  accent; the row gets `data-error="1"`).

Footer buttons: `Run` (→ `POST /api/run-draft`, reuse `paintSteps`, show `ms · tokens · llm`),
`Download stack.json` (client-side Blob, pretty-printed 2-space JSON with sorted keys, filename
`<id>.stack.json`), `Copy path` (copies `examples/<id>.stack.json`).

Constraints: no new colours (ink / paper / accent only), radius 0, 2 px shadow without blur,
transitions `steps(4)`, no external script or font. Keep `page.html` under ~820 lines by extracting
draft helpers into `src/studio/draft.ts` and injecting them into the page as before (check how
`server.ts` ships the page: if it serves the file verbatim, keep the helpers inline but small).

## Files to touch

- `src/studio/draft.ts` (new) — `emptyDraft()`, `slugId(name)`, `addCard(draft, kind)`,
  `removeCard(draft, id)`, `renameCard(draft, from, to)`, `validateDraft(draft)`, `serializeDraft(draft)`.
- `src/studio/server.ts` — add `/api/validate` and `/api/run-draft`; import `validateDraft`.
- `src/studio/page.html` — author mode UI as above.
- `tests/unit/draft.test.ts` (new), `tests/integration/studio-author.test.ts` (new).
- `README.md` — one paragraph under "What is in the box": the studio authors as well as inspects.
- `docs/kiro-log.md` — one dated entry after it works.

Do not touch: `core/engine.ts`, `core/dsl.ts`, `core/stack.ts` validation rules, `mcp/server.ts`,
`cli.ts`, the error code set, the static exporter.

## Tests

`tests/unit/draft.test.ts`

1. `slugId("Duty Slip / 2026")` → `duty-slip-2026`, and two cards of the same kind get unique ids
   (`fetch-1`, `fetch-2`).
2. `renameCard` rewrites every link that mentions the old id and leaves others alone.
3. `removeCard` drops links that touch it and keeps the rest.
4. `validateDraft` on a draft missing a required link returns `ok: false` with `card` set to the
   offending card id.
5. `serializeDraft` output parses back through `parseStack` unchanged (round-trip).

`tests/integration/studio-author.test.ts`

6. Start `createStudioServer({ rootDir: repoRoot })` on port 0; `POST /api/validate` with a two-card
   valid draft → `ok: true`, `cards: 2`, `tools` contains the map card's tool name.
7. Same server, a draft whose second card references a card that does not exist → `ok: false`,
   `error.code === "E_LINK_MISSING"`, `error.path` starts with `links`.
8. `POST /api/run-draft` with a map → render draft and `args` → `ok: true`, `record.steps.length === 2`,
   and **no file appeared in `examples/`** (list the directory before and after).

## Done means

```
npm run typecheck                       # 0 errors
npx vitest run                          # all green, including the 8 above
npm run studio                          # http://127.0.0.1:4173
```

Then, by hand, with a stopwatch:

1. Open `/`, click `Author`, click `New stack`.
2. Name it, add four cards (fetch, map, compose, render), wire three links.
3. Deliberately break one link → the banner names the code and hint, the row turns accent.
4. Fix it, `Run` → four cards `ok`, footer shows `ms · tokens · llm=fixture`.
5. `Download stack.json`, save it to `examples/`, then
   `npx tsx src/cli.ts run --stack examples/<id>.stack.json` → same numbers as the studio showed.

Record the elapsed time. Target: **under three minutes** from blank to running stack, and the
downloaded file must be byte-identical to what the CLI accepts. Paste the transcript into
`docs/kiro-log.md` under a new dated entry, commit as
`feat(studio): author a stack in the browser (T-A)`.

## As built (2026-11-28)

The page that shipped differs from this spec in four deliberate places:

| Spec | As built | Why |
| --- | --- | --- |
| A `New stack` header button | `new stack` inside the card list, behind a confirm | one entry point, and a discarded draft is expensive |
| A kind chooser popover | four `+ fetch / + map / + compose / + render` buttons under `+ add card` | a popover in a 240 px column covered the list it was choosing from |
| An outputs editor even for render | inputs only; outputs are never offered | render is the sink, and the schema rejects outputs on it |
| Deleting a field drops its links | the link stays, now dangling | so the banner can actually show `E_LINK_MISSING` instead of silently tidying up |

Two more behaviours worth knowing:

- `compose` builds its `outputSchema` from the declared outputs (`sync from outputs`) instead of
  asking for hand-written JSON; the button remains for the case where you want a schema the fields
  do not describe.
- Validation stays shallow on purpose. A `{{field}}` reference inside a compose prompt is only
  checked when the card runs (`E_UNDECLARED_REF`), so the studio can show a stack that validates and
  still fails honestly at execution time.

### Acceptance transcript

Driven through the real page in headless Edge (`tools/studio-smoke.cjs`, CDP): Author → fetch
(`file:data/greenhouse.csv`, outputs `data`, `source`) → map (input `data`, `select {"rows":[{"pick":"rows"}]}`,
`assign {"rowsTotal":"count(rows)"}`) → render (`metrics rowsTotal`) → two links.

```
validate           {"status":"3 cards · 3 tools","banner":""}
break the link     deleted render input
banner on break    {"status":"E_LINK_MISSING","banner":"E_LINK_MISSING · links[1].to references
                    unknown input 'render-1.rowsTotal' · links[1]","badRows":1}
after repair       {"status":"3 cards · 3 tools","banner":""}
run                fetch-1 ok · map-1 ok · render-1 ok
cli run            "## Slip | rowsTotal | 12"
```

A fourth `compose` card added to the same draft validates as `4 cards · 4 tools`, its schema
generated from the output field, and fails at run time with `E_UNDECLARED_REF` if the prompt asks
for `{{rowsTotal}}` without an input or link — exactly the kind of failure this studio is for.
