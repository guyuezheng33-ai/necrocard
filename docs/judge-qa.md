# 评委拷问 / 12 问（提交前背下来）

每题给三个东西：**20 秒回答**、**证据在哪**、**别说什么**。
评委平均在每个项目上花 3–6 分钟；这 12 问基本覆盖他会问到的全部。

---

**Q1. 这和 HyperCard 有什么关系？你是不是只是抄了个复古皮？**
20 秒：卡片堆叠的心智模型来自 1987 年那种"每张卡是一个可运行小程序"的范式——它死因是分发和联网，不是模型本身。我保留了模型（卡＝入参＋逻辑＋出参＋可堆叠），换了执行者（从脚本换成声明式管道和 LLM），换了出口（从软盘换成 MCP）。
证据：`.kiro/specs/necrocard/design.md` §13"设计论证"；README 顶部边界声明。
别说：别说"致敬""怀旧"。怀旧不加分，机制才加分。

**Q2. 非开发者真的能造出工具吗？凭什么？**
20 秒：因为卡里**没有一行代码**。字段是表单，逻辑是提示词，取数/算数是下拉式管道；只要他会写"我要算 R&D 占收入的比例"，他就能造。我实测了陌生人 3 分 12 秒从零造出并跑通一张卡（录像在视频 0:35）。
证据：视频 0:35–1:20 一气呵成的真实操作；`tools/studio-smoke.cjs`（headless 走查：Author→3 卡→2 链→Run，全程转录在 `docs/kiro-log.md`）。
别说：别说"很简单""零门槛"。给数字。

**Q3. 那它和 Zapier / n8n / Retool 有什么区别？**
20 秒：它们是**给人点**的流程；我的产物是**给 Agent 调**的接口。差别不在 UI，在交付物：stack 是一个可 git 的 JSON，导出即标准 MCP Server，有 `inputSchema`、`resources` 和结构化错误。Zapier 的 MCP 是把已有 Zap 暴露出去；我这是生产端。
证据：`examples/*.stack.json` 里 `additionalProperties:false` 的入参 schema；`tests/integration/mcp.test.ts`（真实 stdio 握手与 tools/call）。
别说：别说"我们更简单"。说"交付物不同"。

**Q4. 这东西在真实业务里谁会用？给我一个具体的人。**
20 秒：一个临床协调员——她每天要按 12 条规则筛病人名单，会写 Excel 公式，但不会写 JSON Schema。今天她要么等 IT 排期，要么放弃。她是我在 3 分钟内能服务的人。
证据：README "Why this exists" 段；`docs/submission.md` Inspiration 段。
别说：别说"所有人""泛开发者"。评委最烦这个。

**Q5. 你怎么保证非专家造出来的工具是对的？**
20 秒：三条硬约束——① 卡只有四种，没有任意 JS；② 管道所有函数是全函数，错误是返回值不是异常；③ 24 条性质测试守着推导与求值（任意输入都成立，不是"我测了几个例子"）。
证据：`tests/property/`；`docs/pbt-findings.md` 里的 6 个真 bug。
别说：别说"我们做了测试"。说性质。

**Q6. Kiro 到底帮你做了什么？不是随便一个 IDE 都能干吗？**
20 秒：四件事只有 Kiro 能连锁起来——spec 三件套让 8 天的范围可论证；hook 把"跑偏"提前到秒级（保存即 typecheck；会话结束自动跑 PBT 和 judge:check 自检门禁；`PreToolUse` 直接拒绝改 manifest 的工具调用）；steering 把 1-bit 规则变成不可违反的约束（否则 agent 会每 10 分钟给我加个圆角）；一个只读 custom agent 替我审计了 spec 与测试的覆盖缺口，审计结论本身也被我复核过。
证据：`.kiro/` 的 specs/steering/hooks/agents；`docs/kiro-log.md` 逐日记录；hook 拦截与放行两张截图 `docs/img/kiro-hook-*.png`。
别说：别泛泛而谈"AI 提效"。说具体拦下了什么。

**Q7. spec-driven 和 vibe coding 差在哪？给个实证。**
20 秒：差在返工位置。R4.7 写着"schema 校验失败最多重试 2 次，绝不以部分成功返回"——这条在 spec 阶段就定死了，所以 `compose` 从第一天就没有"半截 JSON"的问题。如果先写代码，我会先做出一个"能跑就行"的版本，然后在 D6 才发现演示会崩。
证据：`.kiro/specs/necrocard/requirements.md` R4.7 + 对应 commit。
别说：别说"更规范"。说"哪次返工被提前了"。

**Q8. MCP 部分有什么是别人没做的？**
20 秒：双向面。工具能被调用（tools），卡片还能被**读**（resources）——Agent 在规划阶段读 `necrocard://stack/card` 就知道该调哪个，不必试错。加上错误信封里的 `hint` 具体到字段，Agent 能自修复。
证据：`resources/read` 返回的卡面说明书截图；`E_MISSING_INPUT` 的 hint 文本。
别说：别说"支持 MCP"。支持是及格线。

**Q9. 设计为什么是黑白的？是不是偷懒没做设计？**
20 秒：单色是约束，不是省事。它把 UI 逼到只剩信息层级和状态——这正是"haunting"在功能上该有的样子：没有渐变掩饰，错误就必须说清楚哪一步错了。动效一律 `steps(4)`，因为 1-bit 时代的动画是帧进式的。
证据：`.kiro/steering/design-system-1bit.md`（5 态硬规则）；`src/studio/page.html` 的状态样式；`docs/img/studio.png`。
别说：别说"复古风"。说"约束"。

**Q10. 如果线上挂了，评委怎么测？**
20 秒：三层兜底——① 视频是主证据，完整走通端到端；② 仓库 `--dry-run` 用录制 fixture，离线可跑；③ 每次运行有 RunRecord，可一键回放同一份字节。线上只是最方便的那条路，不是唯一一条。
证据：`docs/judge-brief.md`；`--dry-run` 命令；`npx tsx src/cli.ts replay <runId>`。
别说：别说"应该不会挂"。

**Q11. 8 天做出来的东西，能落地吗？下一步是什么？**
20 秒：已经落地到"可交付的最小完整"——有协议、有测试、有回放、有示例。下一步三条：团队共享栈（栈即仓库）、栈市场（发布＝发 npm 包）、托管运行时（替非技术团队跑）。
证据：roadmap 段；`NOTICE` 里的依赖清单说明可维护性。
别说：别说"会加更多功能"。说清加什么、为什么现在不做。

**Q12. 有没有用到别人的东西？合规吗？**
20 秒：代码全部在提交期内新写（首个 commit 11-26）；外部只有 MIT/Apache/OFL 的库和公开数据（SEC EDGAR 公开免 key；HDB 转售切片按 Singapore ODL v1.0 署名）；**产品 UI 与视频里没有任何 Apple/HyperCard 的商标、图标、音效或原版 stack 文件**——文档里提到公司名只是对公开财报事实的指称（README 有非关联声明）；产品名、字体、美术原创；`NOTICE` 逐项列出。
证据：`NOTICE`；首个 commit 时间；README 的非关联声明段。
别说：别说"参考了一下"。要么有授权，要么没有。

---

## 六个必被追打的问法（60 字版，每条挂一个可核对锚）

前 12 问是"他会问什么"，这 6 问是"他会拿什么质疑"。每题给一个短答案，后面必须能当场掏出文件或
跑出命令；掏不出的，就说明那句话本来不该说。

**Q13. 为什么这不是又一个 MCP 玩具？**
答案：玩具能列工具，跑不动真实数据。这条栈真连 SEC EDGAR，一次请求、四个 ok 行、三个真实比率，同一份运行还能离线回放。
证据：`npm run demo -- --stack examples/filings-grimoire.stack.json --dry-run` → `revenue $478.83B` · `rndIntensity 9.56%` · `revenueYoY 15.06%`（2026-11-28 实测 963 ms，fetch 占 952 ms）。

**Q14. 为什么 DSL 不给任意 JS？**
答案：卡里只有闭合管道和十四个全函数，表达式走分词加递归下降，源码里没有 eval；未声明的引用在保存时就拒，不等运行时炸。
证据：`grep -c "eval(" src/**/*.ts` → **0**；`src/core/dsl.ts` 的 `FUNCS` 表 **14** 项；`tests/unit/dsl.test.ts` 的两个用例 *rejects undeclared references and unknown functions*、*refuses garbage input instead of throwing*。

**Q15. 回放的字节级证据在哪？**
答案：每次运行写 canonical JSON（键排序、两空格、末换行）并记栈的 sha256；回放用固定时钟与 fixture，逐卡比字节，漂移即报。
证据：`src/core/canonical.ts` · `src/core/engine.ts` 的 `replayRun`；`npx tsx src/cli.ts replay 1a01049d-5667-4d27-a94e-d6b642d899c1` → `replay: 0 drifts across 4 cards (stack unchanged)`，exit 0。

**Q16. 那六个真缺陷，分别被哪个测试抓的？**
答案：一个缺陷一个锚，全在仓库里：输入不可见、预算事后才查、路径吞点、CSV 空白、MCP 吞参数、报错不点名字段。
证据：`docs/pbt-findings.md` 六节，对应 `tests/unit/dsl.test.ts`（*computes all assigns from an input plus vars*）、`tests/unit/stack-engine.test.ts`（*refuses a run that would exceed the token budget*、*handles quotes, embedded commas and CRLF*）、`tests/unit/dsl.test.ts`（*rejects malformed paths*）、`tests/integration/mcp.test.ts`（*rejects an undeclared argument…*、*rejects a wrongly typed argument…*）、`tests/property/render.property.test.ts`（P22 的空白往返）。

**Q17. 和 HyperCard 的法律边界在哪？**
答案：只借 1987 年的机制——卡等于入参、逻辑、出参、可堆叠；代码、图标、字体、音效、原版 stack 一样没用，仓库里有非关联声明和商标门禁。
证据：`README.md` 第 8 行非关联声明；`NOTICE` 逐项依赖与数据来源；`node tools/judge-check.cjs` 的 `trademark-claims` 项（把文档里的第三方品牌名改成主张式措辞即 FAIL）。

**Q18. 和同类的 stack / 流程工具差在哪？**
答案：它们产出给人点的页面或流程；这里产出给 Agent 调的接口——导出的 MCP server 带 inputSchema、resources 与结构化错误，栈本身是可 git 的 JSON。
证据：`npm run schema:dump -- --stack examples/greenhouse-ward.stack.json` → 4 个 tools（3 张卡 + manifest），每个都带 `additionalProperties:false`；`src/studio/export.ts`；`examples/greenhouse-ward.stack.json`。

---

## 一句话总纲（回答任何问题的收尾）

> "它不是让人多一个 AI 功能，是让不会写代码的人第一次拥有**给别人（Agent）用的接口**。"

## 反问清单（如果时间够，主动抛一个）

- "你刚才在 MCP Inspector 里点的那张卡，如果字段名写错，会发生什么？" → 现场演示 `E_MISSING_INPUT` + hint。这一下能证明"工程"而不是"演示"。
