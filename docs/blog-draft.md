# Blog 稿 — 「那个拒绝了我两次的门禁」

> 用途：Kiroween 2026 的 Blog 奖（**前 100 位高分入选者**各 2,000 bonus Kiro credits，按评分取前 100，不是先到先得），AWS Kiro weekly reading list 偏好的是「Kiro 做了什么 / 没做什么」的实证日志，不是功能清单。发布平台自选（dev.to / Medium / 个人站），发布后把链接贴回 Devpost 与活动指定渠道。
> **资格硬要求**：正文必须明确写出这是 Kiroween 2026 hackathon 的参赛作品（官方原文 *"The blog post must mention it is being written as part of the Kiroween 2026 hackathon"*），缺这句不参与评选。稿子第二段已按此口径写好，发布时不要删。
> 语言：英文（读者是 Kiro 社区与 AWS 编辑）。中文要点见文末。
> 标题候选（选一个，A 最贴「日志体」）：
> A. `The gate that refused my own work twice` — 主推
> B. `Four hooks, five colours, one honest log: what Kiro actually carried in a hackathon repo`
> C. `I wrote a script to fact-check my own README. It failed me twice.`

---

# The gate that refused my own work twice

Every hackathon repo starts honest and ends decorated. Somewhere between the first commit and the submission form, the README acquires a number that no longer matches the suite, the design doc acquires a contrast ratio nobody measured, and the video script acquires a claim the code stopped supporting two refactors ago. Nobody lies on purpose. The repo just drifts, and nobody is re-reading it with a calculator.

This post is written as part of the Kiroween 2026 hackathon. My entry, NecroCard, is in the Resurrection category: the 1987 card-stack authoring model rebuilt as an MCP tool surface, one card = one MCP tool. The interesting part of the build was not the DSL or the 1-bit renderer. It was a 400-line, zero-dependency file called `tools/judge-check.cjs`, wired into a Kiro `Stop` hook, whose only job is to recompute every published claim from the files and the real test suite, and to refuse to let a session end when the README and the engine disagree.

It rejected my own work twice. Both times it was right. Here is what each rejection was, because the rejections are more instructive than the features.

## Rejection one: the colour I liked

The design system is 1-bit: three colours, zero radius, 2 px shadows without blur, animation only in `steps(4)`. I picked an accent that looked right on paper — `#C4562A`, a slightly warm rust. The gate measured it against the background: 3.92:1. The floor is 4.5:1. Fail, named, with the two hex values printed so there was nothing to argue with.

The temptation at that moment is to soften the check — "close enough", "it reads fine on my monitor". That is exactly how a design system becomes a mood board. I changed the colour instead, to `#B6461E`, which measures 4.75:1, and the gate now recomputes all four pinned ratios (ink on paper 17.30, accent on paper 4.75, accent on ink 3.64, plus the rejected value as a negative control). The rule survived because the tool made softening it more work than obeying it.

## Rejection two: the number in my own README

Later, the README said `161 checks`. The suite said `158`. Three tests had been merged into others during a refactor, the README had been updated by hand from memory, and the gap was invisible to every human reader — including me, three times.

The fix was not "add three tests to make it 161 again." It was: stop hardcoding the number anywhere, and make the gate parse the actual vitest report and compare it against every surface that quotes a count — README, submission text, judge brief, and the spoken numbers in the video script. That check now covers `170 = 126 unit + 24 property + 20 integration`, and it recomputes from a single cached run of the suite rather than from a string I typed.

## The third one I did not expect: a check that was not decorative

To test the gate, I deleted the share button from the page. I expected one failure — the check that looks for the share surface. I got two: the share check, and `FAIL suite-counts — 169/170`. The integration test also pinned the button; deleting it broke a real test, which broke the count, which broke the gate. That double failure is the strongest evidence I have that the gate is measuring the repository and not my intentions.

I did the same exercise for every check afterwards: break it on purpose, confirm it fails with a named message and a non-zero exit, then restore the file byte-for-byte and confirm green again. Eighteen checks, eighteen counter-exercises. A check that has never failed is a comment.

## What the gate cannot do

This is the part worth writing down for anyone building the same thing.

It cannot tell whether a number is *the right number*. Mine said `meanPsm` and meant "aggregate S$ per sqm" — the sum of prices divided by the sum of areas, 7,416.5371. A reviewer pointed out that a reader would parse it as "average price per flat", which is a different figure (7,351.3425). The gate was perfectly happy: the number matched the fixture to four decimals, consistently, everywhere. Consistency is not meaning. Only a second reader catches meaning.

It cannot tell whether the video is any good, whether the resurrection theme actually lands, or whether the demo is pleasant to use. It protects one of the five scored dimensions — implementation — and protects it hard. The other four are still yours.

And it has its own blind spots, which is how it stays honest: the video script says "seventy tasks" in words, and the count check only read digits, so English number words sailed past it for a whole round. I added a second check that parses the spoken numbers back into integers and compares them against the repository — and immediately proved it by changing one word in the script and watching it fail.

## What Kiro actually carried

Worth being precise, because the log should be precise.

Kiro carried the definition of done: 67 EARS requirements, a design, 70 numbered tasks, three steering documents that the code had to satisfy rather than decorate, four hooks in three files, one custom agent scoped to read. The hooks are the interesting surface — typecheck on save, the property suite and the self-gate on stop, and a `PreToolUse` gate that blocks writes to the manifest, with both the block and the allow captured as screenshots in the repo.

What Kiro did not carry: the last two hardening rounds were run in a plain terminal against that spec, outside the IDE. I could have hidden that. It is in `docs/kiro-log.md` because the useful question is not "was every keystroke inside the IDE" but "did the spec survive leaving it". It did, which is the argument for writing the spec down in the first place.

No powers were run, so none are claimed. That sentence is in the repo too.

## The takeaway

A hackathon entry is a pile of claims. Most of them are unverifiable at submission time and only some are checked at judging time. The leverage is in converting the checkable ones into things a script recomputes, so the judge does not have to trust you and you do not have to trust yourself.

The gate cost about a day to write and it failed me twice. That is the best ratio in the project.

---

## 发布时要带的四样东西

1. **资格声明句**（缺了不参评）：正文第二段已含 *"This post is written as part of the Kiroween 2026 hackathon"*，发布时保留；标签带 `#KiroweenHackathon26`。
2. 开头图：`docs/img/studio.png`（studio 跑一半的截图），alt 文本写「four cards, live SEC data, the printed note」。
3. 一个可点的链接：把 `demo/` 的 Pages 地址放正文第二段之后（读者第一屏就能点开成品）。
4. 一句可复现的命令块（`npm install && npm test` + `npm run judge:check`），让读者能自己验。

## 中文要点（发布时不必带，留给你自己核对口径）

- 主线是「门禁三次拒绝我自己」，三条实证：坏配色 3.92:1、README 161 vs 实测 158、删按钮触发双 FAIL。
- 明确写门禁**做不到**什么：判断数字「对不对」（meanPsm 口径是人工评委抓到的）、判断视频好不好、判断主题贴不贴。这正好呼应「它只保护五个评分维度里的一个」。
- 诚实写「最后两轮在 IDE 外做」但不示弱：论点是 spec 离开 IDE 之后依然成立。
- 不出现第三方品牌名（正文用「the 1987 card-stack model」，不写具体产品名）。
