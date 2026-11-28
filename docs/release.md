# 发布清单 — 谁做什么

截止：**2026-12-05 06:00（新加坡时间）**。评审 12-16 起；应用 URL 必须免费公开到 **2027-01-29 13:00 PST**。

本文件分两栏：仓库里已经做完的（可验证、可重跑），和只有你能做的（需要你的账号、声音、身份证件）。

---

## A. 已完成（代码与文案都在仓库里，`npm run judge:check` 可复核）

| 项 | 状态 | 复核方式 |
| --- | --- | --- |
| 落地页「打开即有成品」 | 完成 | 快照落在 `resale-scan` 并自动跑整栈；门禁 `demo-includes-resale` 断言落地栈的整栈运行存在、末步 markdown 带 ODL 句 |
| 发布脚手架（GitHub Pages workflow） | 完成 | `.github/workflows/pages.yml`，无构建步骤，直接发布已提交的 `demo/` |
| 填占位符脚本 | 完成 | `node tools/fill-submission.cjs`，见 B-4 |
| Devpost 全字段文案（含五条标准逐条作答） | 完成 | `docs/devpost-form.md` §1–§13 |
| Blog 稿（前 100 高分那条） | 完成 | `docs/blog-draft.md`，含 3 个标题候选、资格声明句与配图/链接要求 |
| 3 分钟视频脚本（含口播数字口径） | 完成 | `docs/video-script.md`，VO 数字已被门禁 `voice-counts` 对账 |
| 许可证 / `.kiro` 在树 / 门禁 18 项 | 完成 | `LICENSE`（MIT）、`.gitignore` 注释「.kiro MUST stay tracked」、`npm run judge:check` |

**当前门禁实况（本轮实测，未填占位符时）：**

```
node tools/judge-check.cjs         → 18/18 PASS, exit 0
node tools/judge-check.cjs --full  → 18/20 PASS, exit 1
                                     FAIL submission-urls（3 个 URL 占位符）
                                     FAIL video-endcard（<user> 占位符）
```

首屏另做了一次真实 DOM 渲染（jsdom，分别以 `https://<owner>.github.io/necrocard/` 与 `file://` 打开同一份 `demo/index.html`），实测：选中的栈是 `resale-scan.stack.json`，`#panel` 在脚本跑完后已有 772 字符的成品 note（txCount 100 / medianPrice $541.94K / meanPsm 7416.54 / fourShare 38.00% / affordableShare 54.00% / priciest $1.59M，末段带 ODL 署名），状态为 `ok`，那句 "click a card, or run the whole stack" 的空白提示已不出现。这条验证不入仓（要引 jsdom 依赖，会改变门禁与计数），需要重现时脚本在会话目录 `new-chat/verify-demo/check.cjs`。

注意目标数：**填完占位符后 `--full` 应看到 20/20 PASS**（全档 20 = 默认档 18 + 只在此档运行的 `submission-urls`、`video-endcard` 两项）。默认档这轮从 16 增到 18（新增 `function-count`：函数数直接从 `FUNCS` 数出来；新增 `gate-tiers`：门禁自身项数也从注册表数出来，防止文档继续漂）。

---

## B. 只有你能做（按顺序，预计 8–10h）

> 人侧资格已于 2026-11-28 由本人确认：solo 参赛，学生身份申请 Best Student Project。**硬前提：提交那一刻仍须是在读状态并能拿出在读证明**（官方原文 *attending classes in a recognised academic institution*、*all members must be students*，可抽查）；若入学时间与提交时点错开，以学籍/在读证明为准，不要只靠自述。下面只剩账号、录制与表单动作。

### B-1 推 GitHub（约 30 min，含检查）

```powershell
cd 'D:\桌面\NecroCard-Kiroween2026\necrocard'
git status                # 确认 .kiro/ 在待提交列表里，runs/ 不在
git log --oneline -3      # 确认最新提交是本轮 release 提交
```

在 GitHub 建 **public** 仓库（名字建议 `necrocard`）。本地分支当前是 `master`，先改名为 `main` 再推，避免之后裸 `git push` 因 upstream 名不匹配被拒：

```powershell
git branch -m main
git remote add origin https://github.com/<owner>/necrocard.git
git push -u origin main
```

> 若不想改名，等价写法是 `git push -u origin HEAD:main`，但之后每次推送都必须带 `HEAD:main`；`pages.yml` 对 `main`/`master` 两个分支都触发，不影响 Pages。

推完在网页上确认三件事（每件都是失分点）：

1. **About 区显示 MIT** —— 仓库根有 `LICENSE`（已有），GitHub 会自动识别；若没显示，在 About 齿轮里手动选 "MIT License"。
2. **`.kiro/` 在文件树里可见** —— 它是仓库的一部分，不能进 `.gitignore`（已确认注释写死）。
3. 仓库 **public**，不是 private（private 仓库评审打不开 = 0 分）。

### B-2 开 GitHub Pages（约 10 min）

仓库 Settings → Pages → Build and deployment → Source 选 **GitHub Actions**（不要选 "Deploy from a branch"）。

推完 `pages.yml` 会在 Actions 里跑一次；成功后地址是：

```
https://<owner>.github.io/necrocard/
```

打开确认：页面**直接**显示 resale-scan 的成品 note（右侧面板有内容，不是 "click a card" 提示），且 footer 有「frozen inputs / generated at」字样。若 Actions 报 `Get Pages site failed`，回 Settings 再点一次 Save 触发初始化，然后重跑 job。

> 这个 URL 就是 Devpost 的 "app URL"。它必须免费、无需登录、持续可用到 2027-01-29。**提交后不要改仓库名、不要关 Pages、不要把仓库转 private** —— 任何一项都会让这个 URL 失效，等于弃赛。

### B-3 录 3 分钟视频（4–5h，含剪）

按 `docs/video-script.md` 逐镜拍（脚本已定稿：受众镜头在 0:12，2:15 的含混句已删）。三条硬约束：

1. **音频后配** —— 先录屏，后配音；口播里的数字必须与脚本逐字一致（`voice-counts` 已把这些数字钉死在仓库实测值上，念错就是自述与文件不符）。
2. **不出现第三方品牌** —— 屏幕上看不到任何公司 logo；跑 `filings-grimoire` 时把实体名裁掉或只露数字列。
3. **不看原始 payload** —— 只出现渲染后的 note，不滚 JSON 原文。

上传 YouTube，可见性选 **Public**（不是 Unlisted —— 评委可能不点链接只搜）。标题/描述里放仓库地址与 demo 地址。

### B-4 填 4 个占位符（5 min）

**注意：不带 `--set` 时脚本只检查、不写入**（输出 4 行 EMPTY、exit 1、文件零改动，这是设计如此，不是报错）。写入必须带 `--set`：

```powershell
node tools/fill-submission.cjs --set `
  --repo=https://github.com/<owner>/necrocard `
  --app=https://<owner>.github.io/necrocard/ `
  --video=https://youtu.be/<id>
```

脚本会写 `docs/submission.md` 的三个链接，并从 `--repo` **自动推导**视频尾卡的 `github.com/<owner>/<repo>`（这两处过去会对不上，所以不再手填）。填完跑一次不带参数的版本核对：

```powershell
node tools/fill-submission.cjs        # 无参 = 只检查；输出 4 行 OK 才算填完；否则 exit 1
```

然后必须过全档门禁：

```powershell
node tools/judge-check.cjs --full     # 期望 20/20 PASS, exit 0
```

过了再提交这次改动（`git commit` + `git push`）。

### B-5 交 Devpost（1.5h，主要是粘贴 + 核对）

打开 `docs/devpost-form.md`，按 §1→§15 顺序粘。四个容易漏的字段：

- **Category 三勾**：Resurrection（主）+ Best Student Project + Best Demo。少勾一个就等于放弃那个奖。
- **Testing instructions**（§13）：Devpost 必填，照粘即可。
- **学生信息**（§14）：填 NTU 全称与学位全名，**LinkedIn 别漏**；在读证明/学生证提前截图存好。提交前再确认当前仍是在读状态 —— 已毕业或无法证明在读，学生奖资格直接不成立，这条比代码更硬。
- **视频与链接**：与 B-4 填进仓库的三个 URL 必须完全一致。

### B-6 Blog 帖（2h，可选但性价比高）

`docs/blog-draft.md` 已是成稿。发布到 dev.to / Medium / 个人站，然后把链接贴回活动指定渠道。注意两点官方口径：正文**必须出现「written as part of the Kiroween 2026 hackathon」**这句资格声明（缺了不参与评选，已写进稿内）；Blog 奖是 **100 位高分入选者各 2,000 bonus Kiro credits**，按评分取前 100，不是先到先得。

### B-7 两件有时限的杂事

- **4,000 credits 申请**：截止 **2026-12-01 12:00 PT ≈ 12-02 04:00 新加坡时间**。官方流程：审核约 **48 个工作日**、**12-04 前必须完成兑换**、兑换后 **12-31 23:59 PT 过期**。卡 12-01 申请会挤掉兑换窗口，**今天就交**；若还没申请，不要再等。
- **Kiro user ID**：表单若要求填，先确认你手里的是账号 ID 而不是 workspace ID。

---

## C. 提交前一分钟自检

```
[ ] demo URL 现在能打开，且第一屏就是成品 note
[ ] node tools/fill-submission.cjs        → 4 行 OK
[ ] node tools/judge-check.cjs --full     → 20/20 PASS, exit 0
[ ] 仓库 About 显示 MIT；.kiro/ 在树里；仓库 public
[ ] 视频 Public 可访问；无第三方品牌；无原始 payload
[ ] Category 三勾；学生信息已填；Testing instructions 已粘
[ ] 提交后：不改仓库名、不关 Pages、不转 private（App URL 要活到 2027-01-29）
```

---

## D. 这轮改动要不要提交（给你的判断材料）

已提交的部分：`b58c9d6`（落地页 + 发布脚手架）、`fd4a289`（首屏证据）、`3ac46f7`（清单四处修正）。

本轮工作区（未提交，6 个文件，+74/−14）：`README.md`、`docs/devpost-form.md`、`docs/judge-brief.md`、`docs/submission.md`、`docs/blog-draft.md`、`tools/judge-check.cjs`。内容是口径修正 + 两道新门禁：

- **`16 → 14` 函数**：`FUNCS` 实际是 14 个（sum/mean/median/min/max/count/first/last/abs/round/pct/ratio/growth/clamp），文档五处说 16；门禁 `function-count` 直接从 `src/core/dsl.ts` 的 `FUNCS` 表数出来对账六条声明。
- **`8 MB` → 每栈上限**：`DEFAULT_MAX_BYTES` 是 8 MB 兜底，实际由卡的 `body.maxBytes` 决定（SEC 栈 8388608、另两栈 2097152）；门禁钉住这四处的措辞。
- **除零措辞**：不是"返回数字"，是返回 `E_DIV_ZERO` 错误信封；三处措辞被钉住。
- **`gate-tiers`**：门禁自身项数也从注册表数出来，`devpost-form`、`release`、`blog` 里所有引用处必须一致（这条是被"加一项门禁导致四份文档漂"逼出来的）。

实测：`npm test` 170 passed；`typecheck` exit 0；`lint` exit 0；`npm run judge:check` **18/18 exit 0**；`--full` **18/20 exit 1**（两个 FAIL 仍是占位符）。三条反例：`14→16`、`Eighteen→Seventeen`、`18/18→17/17` 各自 `exit 1` 并报出命名 FAIL，恢复后字节级一致。没有新增测试用例，测试计数不需要再对账。

建议一条提交，信息写「docs: correct the function count and pin the gate's own size」，然后 B-1 推送。
