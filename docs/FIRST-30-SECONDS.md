# The first thirty seconds

What a stranger sees, in what order, and which numbers they should expect. Every number here was
produced by the command above it on this machine on 2026-11-28; nothing is rounded up.

Two kinds of reader arrive at this repository: one clicks a link, one clones. Both should reach
something real before they have spent a minute.

---

## Door 1 — no install, no network: the offline snapshot

```
Start-Process .\demo\index.html      # Windows; open file on macOS/Linux
```

| what | expected |
| --- | --- |
| file size | 1,771,842 bytes (one HTML file, fonts and stacks inlined) |
| external requests | none — no `<script src>`, no `<link href>`, no `@import` |
| first paint | four card tiles, the stack selector reading **Resale Scan** |
| right panel | a finished analyst note, no "click a card" placeholder |
| note body | `txCount 100` · `medianPrice $541.94K` · `meanPsm 7416.54` · `fourShare 38.00%` · `affordableShare 54.00%` · `priciest $1.59M` |
| footer | the data-licence line naming data.gov.sg and the Singapore Open Data Licence v1.0 |

Pull the network cable first. If anything fails to render, the file is not the one in this repo:
the shipped snapshot loads nothing from disk or wire.

The same page is what the judge clicks when they open the app URL. It runs the whole resale stack
once on load, from baked inputs, so the first screen is the product's output rather than a form.

## Door 2 — the suite: one command

```
npm install      # once; 66.3 s measured on a cold cache here
npm test
```

| what | expected |
| --- | --- |
| suites | 23 files |
| cases | 170 tests across 23 files, all green |
| split | 126 unit · 24 property (60 runs each) · 20 integration |
| wall time | 8.98 s measured (`Duration 8.98s`) |
| slowest single case | the real stdio MCP handshake, ~3.0 s |
| extra lines you will see | one PBT case and the resale baseline each printed as slow; that is the suite, not noise |

No API key is needed. Compose cards fall back to a deterministic fixture model; nothing here calls
a paid endpoint.

## Door 3 — one real stack: one command

```
npm run demo -- --stack examples/resale-scan.stack.json --dry-run
```

Expected stdout, verbatim from this machine (the run id and the milliseconds differ every run; the
six figures do not):

```
run 66ce50cf-7b0f-448a-b0c7-36e50a273ef5 on resale-scan (20ms, llm=fixture/deterministic)
  ok      read-registrations   8ms
  ok      scan-market          2ms
  ok      write-scan           2ms
  ok      print-scan           0ms
record: (dry run, nothing written)

{
  "markdown": "## Resale Scan — Bedok (SGD)\n\n| metric | value |\n| --- | --- |\n| txCount | 100 |\n| medianPrice | $541.94K |\n| meanPsm | 7416.54 |\n| fourShare | 38.00% |\n| affordableShare | 54.00% |\n| priciest | $1.59M |\n\n…\n\n### attribution\n\nContains information from Resale flat prices … Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence"
}
```

`--dry-run` writes nothing, so a curious reader cannot pollute `runs/`. Drop it and the same command
prints `record: runs/<runId>.json`, which `npx tsx src/cli.ts replay <runId>` then re-executes with
no network and a fixed clock.

Three other stacks exist for the same gesture: `greenhouse-ward` (bundled CSV, 17 ms, `dryCount 4`),
`duty-slip` (three cards, 12 ms, the smallest stack that still prints a page) and `filings-grimoire`
(live SEC EDGAR, ~1 s, `revenue $478.83B`). Only the last one needs the network, and only for its
fetch card.

---

## What will not work, and why

- **Node below 22** — `engines` says `>=22`; `tsx` and the ESM layout both assume it.
- **No network, filings stack** — the fetch card fails with `E_UPSTREAM: upstream returned 404 Not
  Found` if the CIK is wrong, and with a timeout code if the endpoint hangs. The other two stacks stay
  green offline; that is the point of the frozen slices.
- **Port 4173 busy** — the studio takes `--port 4174` and everything else is unchanged.
- **A URL that looks like it should work** — `--set cik=0000000001` is coerced to a number and fails
  earlier, with `E_TYPE: 'cik' must be string`. The 404 path needs the string form, which is what the
  studio's input field sends.
- **`npm test` on a machine without `node_modules`** — it fails immediately; that is a missing install,
  not a red suite.
