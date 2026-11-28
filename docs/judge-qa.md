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

## 一句话总纲（回答任何问题的收尾）

> "它不是让人多一个 AI 功能，是让不会写代码的人第一次拥有**给别人（Agent）用的接口**。"

## 反问清单（如果时间够，主动抛一个）

- "你刚才在 MCP Inspector 里点的那张卡，如果字段名写错，会发生什么？" → 现场演示 `E_MISSING_INPUT` + hint。这一下能证明"工程"而不是"演示"。
