# Devpost 填写稿 — 复制粘贴级

字段名以 Devpost 表单实际顺序为准；本文件按「一个字段一段、可直接粘」组织。所有数字都已与仓库门禁对齐（`npm run judge:check`）。

---

## 1. Project name

```
NecroCard
```

## 2. Elevator pitch / tagline（≤200 字符）

```
One card = one MCP tool. The card-stack authoring model of 1987, rebuilt as a declarative tool surface an agent can call. No bitmaps, three colours, errors are values.
```

## 3. Category declarations（必须全部勾上，少勾等于放弃对应奖）

- **Primary category: Resurrection** — 复活 1987 卡片堆叠式创作范式。本条目同时作为 **Resurrection 类别下的 Best Student Project** 参评（官方要求学生项目指明所属类别）。
- **Bonus / additional: Best Student Project** — 勾选后在 §14 填在读信息（学生邮箱、学位、年级、学校、LinkedIn）；solo 参赛即「全员学生」。
- **Bonus / additional: Best Demo** — 只需勾选；评选口径：先进入整体 top 10%，再在其中取 **Presentation 最高**者，视频是唯一载体。

不要勾 Ambassador / Crew / Startup，本轮没有对应材料。互斥规则：一个条目可拿一个 Overall 或一个 Category 奖，外加任意数量的 Bonus 奖。

## 4. Built with（Devpost 的 tag 框，逗号分隔）

```
TypeScript, Node.js, Kiro, MCP (Model Context Protocol), JSON Schema, Vitest, fast-check, HTML/CSS, GitHub Pages
```

## 5. Inspiration

```
In 1987 a "stack of cards" was how a non-developer wrote software: one screen, small cards, each card doing one thing, the stack itself being the program. That model did not die because it was wrong. It died because the cards had nowhere to be called from.

In 2026 they do. An MCP tool is exactly "one unit of work, declarable, callable by something else". So the resurrection is not a redrawn screen — it is the same authoring model, re-homed on a protocol. One card is one MCP tool; a stack compiles into a tool surface an agent can list, inspect and call. What I wanted to keep was the part that mattered: a person who is not a developer can build something an agent will actually use, and can see why it failed when it fails.
```

## 6. What it does

```
NecroCard is a studio and a tool server. You write a stack as one JSON file: cards of four kinds only — fetch (an allowlisted https host), map (a closed pipeline over fourteen arithmetic and string functions), compose (one model call whose output is schema-validated and retried), render (a printed note). The stack is validated before it runs, then executed card by card, with every intermediate value visible.

Run it three ways. `npm run studio` opens a 1-bit browser page at 127.0.0.1:4173 with the stack, its cards and the run log. `npm run demo -- --stack …` runs a stack headless and prints the note. `necrocard serve` exposes the stack over real stdio MCP, so Kiro, Claude Desktop or an IDE panel can call the cards as tools and get JSON back.

Three stacks ship and run: SEC filings to an analyst note (real XBRL from data.sec.gov, revenue $478.83B, R&D intensity 9.56%), a sensor CSV to an irrigation duty slip, and a frozen data.gov.sg slice of the 100 most recent Bedok HDB resales to a buyer's screening note (median S$541,944, aggregate S$7,416.54/sqm, 54 deals within budget, open-data attribution printed on the page). A share button puts the whole stack in the URL fragment, so a stack travels as one link.
```

## 7. How we built it（Kiro 视角，与技术视角分开写，评委会分别读）

```
Spec first, and the spec was the contract. `.kiro/specs/necrocard/requirements.md` holds 67 EARS requirements, `design.md` holds the architecture, `tasks.md` holds 70 numbered tasks — every task traceable to a commit and a test name in `docs/kiro-log.md`.

Three steering documents were constraints the code had to satisfy, not decoration: the 1-bit design system (three colours, zero radius, 2 px shadows without blur, animation only in `steps(4)`), the MCP contract, and the test policy.

Four hooks in three files did the enforcing: typecheck on save; the property suite and the self-gate on stop; a PreToolUse gate that blocks writes to the manifest. One custom agent, scoped to `read`. No powers — none were run, so none are claimed.

The last two hardening rounds happened in a plain terminal against that spec, and `docs/kiro-log.md` says so. That is the point of writing the spec down: the work survived leaving the IDE.
```

## 8. Challenges

```
Three, in ascending order of difficulty.

The look. A 1-bit interface without bitmaps means the whole page is drawn live from three colours — ink #0B0B0B, paper #F4F0E6, accent #B6461E. My first accent (#C4562A) measured 3.92:1 against paper. The gate refused it; I changed the colour, not the floor.

The DSL. Cards must be declarative data a non-developer can edit, which rules out `eval`. So `assign` expressions go through a real tokenizer and recursive-descent parser and are evaluated by total functions — division by zero returns an `E_DIV_ZERO` error envelope, never a thrown exception. `tests/unit/static-guards.test.ts` reads the source and refuses `eval`, `new Function` or `node:vm`, so "no arbitrary JavaScript" is checked rather than asserted.

The claims. A hackathon repo drifts from its own README within hours. So I wrote a zero-dependency gate that recomputes every published number from the files and the real suite — `npm run judge:check`. It fails the build when the README, the submission text and the engine disagree. It has rejected my own work more than once, which is the only reason I trust it.
```

## 9. Accomplishments

```
170 checks (126 unit, 24 property at 60 runs each, 20 integration) across 23 files, all green; property tests caught six real defects, two of which would have broken any realistic stack (`docs/pbt-findings.md`).

The self-gate: 18 checks by default, 20 with `--full`, and every one of them has been broken on purpose to confirm it fails loudly, then restored byte-for-byte.

Security that is tested, not promised: six escape attempts filed as tests — plain http on an allowlisted host, a suffix look-alike host, loopback, a 302 pointing inward, an oversized body, a hung upstream — each must fail closed.

A stack that travels as a URL: `#s=` carries the stack JSON in the fragment, validated server-side on open.
```

## 10. What we learned

```
That "errors are values" is a product decision, not a style one. Every failure is a Result with a code and a hint naming the field to change — `E_MISSING_INPUT: pass 'cik' as a string of 10 digits`. An agent never receives a stack trace as an answer, and a first-time buyer never receives a blank panel.

And that a claim you cannot recompute is a claim you should not make. The gate did not make the work slower; it made the work true.
```

## 11. What's next

```
Stack composition (a card that calls another stack), signed stacks so a shared card can be trusted, and a diff view between two runs of the same stack — the replay record already makes the third one cheap.
```

## 12. Kiro write-up — 五条标准逐条作答（每条 80–120 词 + 一个证据指针）

> 用途：Devpost 的 "How did you use Kiro?" 类长文本框，或评委在仓库里翻答案时给他们的最短路径。每条都指向一个可以立刻打开的文件或可以立刻跑的命令，评委不需要自己在仓库里找。

### (1) Theme fit — what was resurrected, and why it counts

```
The card-stack authoring model, not its screen. A stack of small cards, each doing one unit of work, the stack itself being the program — that is the 1987 idea, and in 2026 its natural home is an MCP tool. So one card compiles to one MCP tool, and a stack compiles to a tool surface: `necrocard_manifest` tells an agent what the stack contains and which card to call first. Nothing is a redraw; there are no bitmaps at all. The interface is drawn live from three colours, and the revival is structural: cards are declarative data, links replace implicit globals, and the stack is validated before it runs.
```
**证据：** `.kiro/specs/necrocard/requirements.md` 的 R1 段（67 条 EARS 的第一条就是「卡片即工具」）；`src/mcp/server.ts`。

### (2) Kiro usage — what Kiro actually carried

```
Kiro carried the definition of done, not the typing. 67 EARS requirements, a design, 70 numbered tasks — every task traceable to a commit and a test name in `docs/kiro-log.md`. Three steering documents (design system, MCP contract, test policy) were constraints the code had to satisfy. Four hooks in three files enforced them: typecheck on save, the property suite and the self-gate on stop, and a PreToolUse gate that blocks manifest writes, with both the block and the allow captured in `docs/img/`. One custom agent, scoped to `read`. No powers: none were run, so none are claimed.
```
**证据：** `docs/kiro-log.md`（每条 T 号对应 commit 与测试名）；`.kiro/hooks/`；`docs/img/kiro-hook-*.png`。

### (3) Technological implementation — the part a judge can measure

```
Four card types only, no fifth. `fetch` is allowlisted by host, https-only, 15 s timeout, a per-stack body cap (8 MB on the SEC stack, 2 MB on the other two), no cross-host redirects. `map` has no JavaScript at all: a closed pipeline plus fourteen arithmetic functions. `compose` output is validated against a schema and retried. `render` cannot feed another card. Expressions are parsed by a tokenizer and recursive-descent parser, never `eval`, and evaluated by total functions rounded to four decimals. 170 checks across 23 files: 126 unit, 24 property at 60 runs each, 20 integration — including six escape attempts and a real-stdio MCP round trip.
```
**证据：** `npm test` → 170；`tests/unit/security.test.ts`；`tests/unit/static-guards.test.ts`。

### (4) Presentation — what the first thirty seconds look like

```
The offline snapshot opens on a finished product, not on an empty panel: `demo/index.html` lands on the resale-scan stack, auto-runs it, and the right-hand pane is already holding the printed buyer's note with its open-data attribution. No install, no network, no key. The same page carries the studio: pick a stack, edit a card, run it, and watch each step's value appear. Sharing is one button — the whole stack goes into the URL fragment, and the next person opens that stack, not a screenshot of it. The three-minute video tells the same story in the same order, so a judge who watches it and then clicks the link finds what the video promised.
```
**证据：** `demo/index.html`（`npm run demo:export` 烘焙；门禁 `demo-includes-resale` 断言落地栈的整栈运行与 ODL 句都在）；`src/studio/share-codec.cjs`。

### (5) Originality & impact — why this and not another dashboard

```
Most agent tooling optimises for the developer who already writes code. This optimises for the person who does not: the first-time buyer screening Bedok resales, the lab tech reading a sensor CSV. They get the same guarantees a developer gets — validation before execution, a hint naming the field to fix, a run record that replays — without writing a line. That is the resurrection's actual claim: the card-stack model was a way for non-developers to build software, and MCP is the first protocol since 1987 that gives those cards somewhere to be called from. Impact is measured in who can ship a working tool, not in how many features it has.
```
**证据：** `examples/resale-scan.stack.json` + `data/hdb-resale-bedok.csv`；`docs/judge-brief.md` Q8（真实数据、真实数字）。

## 13. Testing instructions（Devpost 必填，评委会照着点）

```
Fastest path, no install: open the demo URL. It loads offline, lands on the resale-scan stack and has already run it — the printed note on the right is the output. Click any card on the left to inspect that step's inputs and outputs; press the share button to see the stack encoded into the URL.

With a terminal (Node 22):
  npm install
  npm test                                   # 170 checks, ~6 s
  npm run demo -- --stack examples/resale-scan.stack.json      # frozen open data, offline
  npm run demo -- --stack examples/filings-grimoire.stack.json # live SEC EDGAR
  npm run judge:check                        # the repo re-verifies its own claims
  npm run studio                             # browser UI at http://127.0.0.1:4173

To see the tool surface an agent sees: npx tsx src/cli.ts serve --stack examples/resale-scan.stack.json, then list and call the tools from any MCP client.
```

## 14. 学生身份 / 在读信息（Devpost 的 Student 附加奖字段）

> 规则要点：学生奖**每条目一名、按类别评选**；**团队每位成员都必须是在读学生**，主办方可能抽查在读证明。你是 solo，成员只有你一人，所以这些字段都填你自己。

```
Name:            <你的全名>
Student email:   <学校邮箱，优先用 @e.ntu.edu.sg / @ntu.edu.sg>
School:          Nanyang Technological University (NTU), Singapore
Program:         <学位全称，例：Master of Science in Artificial Intelligence>
Year / stage:    <例：Year 1, full-time>
Expected grad:   <例：2027-06>
LinkedIn:        <你的 LinkedIn 公开主页链接>
```
> 抽查提示：评审可能要求提供在读证明（成绩单 / 在读证明信 / 学生证），提前截图存好。提交前再次确认当前仍是在读状态；已毕业或无法证明在读，学生奖资格直接不成立。

## 15. 提交前最后一眼

- [ ] 三个 URL 已填（`node tools/fill-submission.cjs` 应输出 4 行 OK）
- [ ] `node tools/judge-check.cjs --full` → **20/20 PASS**（全档 20 项 = 默认档 18 + 只在此档运行的 2 项；占位符未填时是 18/20）
- [ ] Category 三勾：Resurrection + Best Student Project + Best Demo
- [ ] 视频公开可访问（非 unlisted）、无第三方品牌、无原始 payload 上镜
- [ ] demo URL 现在能打开，且现在打开就是成品
- [ ] 仓库 About 显示 MIT；`.kiro/` 在文件树里可见（不在 `.gitignore`）
