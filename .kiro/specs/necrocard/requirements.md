# Requirements — NecroCard (Kiroween 2026)

Status: v0.1 (2026-11-26) · Owner: single entrant
Format: EARS（`WHEN … THE SYSTEM SHALL …`），每条验收标准都必须能在一次演示或一次自动化测试中被判定为通过/不通过。
Priority: **P0** = 不上就别提交；**P1** = 有则加分；**P2** = 只在 D6 设计日之后有余力再做。

---

## R1 卡片堆叠创作（Authoring）

**R1.1** [P0] WHEN 用户在 Studio 中新建一个 stack，THE SYSTEM SHALL 在 6 秒内呈现一个空栈编辑界面，含栈名、tagline、以及"添加第一张卡"的空态引导。

**R1.2** [P0] THE SYSTEM SHALL 允许用户在单张卡片上定义 1–8 个输入字段，字段类型限于 `string | number | integer | boolean | enum | date | object | array`。

**R1.3** [P0] WHEN 用户创建一个 `array` 或 `object` 字段，THE SYSTEM SHALL 允许其声明一层子字段（`items` / `props`），且不允许无限嵌套（最深 2 层）。

**R1.4** [P0] WHEN 用户编辑卡片内容，THE SYSTEM SHALL 在 800ms 防抖后自动保存到本地，且不产生浏览器对话框。

**R1.5** [P0] WHEN 用户点击"试跑一张卡"，THE SYSTEM SHALL 在 3 秒内返回结果或结构化错误，且不阻塞界面（进度以步进式动画呈现）。

**R1.6** [P1] THE SYSTEM SHALL 支持导出/导入单个 stack 为 UTF-8 JSON 文件，导出文件可直接由 `git diff` 阅读。

**R1.7** [P1] WHEN 用户删除或重命名某张卡，THE SYSTEM SHALL 同步修复所有指向它的连线（links），且不静默丢弃连线。

**R1.8** [P2] THE SYSTEM SHALL 提供 3 个内置栈模板，可在 30 秒内 fork 成自己的栈。

**R1.9** [P1] WHEN 用户点击 Share，THE SYSTEM SHALL 生成一条 `#s=<base64url>` 链接，把整个 stack JSON 携带在 URL 片段中；打开该链接时，live studio 经服务端校验后渲染并可运行该栈，离线快照对已烘焙栈直接加载、对未烘焙栈诚实说明并提供 JSON 下载；编解码必须是全函数（错误是值），且浏览器与测试运行同一份 codec 源文件。

## R2 栈格式与版本化

**R2.1** [P0] THE SYSTEM SHALL 使用 `schemaVersion: "0.1"` 的单文件 JSON 表述一个 stack，且该文件即是唯一事实来源（无隐藏数据库）。

**R2.2** [P0] WHEN 反序列化遇到未识别的字段，THE SYSTEM SHALL 原样保留并在再次序列化时输出（前向兼容）。

**R2.3** [P0] THE SYSTEM SHALL 对 stack 做规范化序列化（键序固定、缩进 2 空格、行尾 `\n`），使语义相同的栈字节一致。

**R2.4** [P0] IF 一个 stack 的卡片数 > 64，THEN THE SYSTEM SHALL 拒绝执行并返回 `E_STACK_TOO_LARGE`，不得静默降级或耗尽内存。

**R2.5** [P1] THE SYSTEM SHALL 为每个 stack 生成稳定 `id`（slug，`[a-z0-9-]{3,32}`），并在 id 冲突时追加确定性后缀。

## R3 Schema 推导（产品的技术心脏）

**R3.1** [P0] WHEN 一张卡的 `kind ∈ {fetch, map, compose}`，THE SYSTEM SHALL 将其判定为"可导出为工具"，并为其生成 `inputSchema`。

**R3.2** [P0] THE SYSTEM SHALL 严格按类型映射生成 JSON Schema：`string→string`、`number→number`、`integer→integer`、`boolean→boolean`、`enum→{type:"string",enum}`、`date→{type:"string",format:"date"}`、`object→object with properties`、`array→{type:"array",items}`。

**R3.3** [P0] WHEN 字段标记 `required:true`，THE SYSTEM SHALL 将其写入 `required` 数组；可选字段不得出现在 `required` 中。

**R3.4** [P0] THE SYSTEM SHALL 输出 `additionalProperties:false` 的入参 Schema，且所有 `description` 非空（缺省时由字段 label 补齐）。

**R3.5** [P0] THE SYSTEM SHALL 保证推导是**幂等**的：`infer(infer(x)) === infer(x)`；以及对同一栈内字段顺序不敏感。

**R3.6** [P0] WHEN 卡片标题含中文、空格或符号，THE SYSTEM SHALL 生成合法 MCP 工具名 `^[a-z0-9_]{1,64}$`，且同栈内不冲突。

**R3.7** [P1] THE SYSTEM SHALL 为每张工具卡额外生成一个 `example` 调用示例（由 Schema + 默认值推导），供 Agent 自发现。

## R4 执行与管道 DSL

**R4.1** [P0] THE SYSTEM SHALL 只支持四种卡片：`fetch`（IO）、`map`（纯计算）、`compose`（LLM）、`render`（呈现）；不提供任意 JavaScript 执行能力。

**R4.2** [P0] WHEN 执行 `fetch`，THE SYSTEM SHALL 只允许访问栈中显式声明的 host 白名单；IF 目标 host 不在白名单，THEN 返回 `E_HOST_DENIED`。

**R4.3** [P0] WHEN 执行 `fetch`，THE SYSTEM SHALL 强制超时 15s、响应体上限 8MB，并在响应非 2xx 时返回 `E_UPSTREAM` 且保留状态码。

**R4.4** [P0] THE SYSTEM SHALL 将 `map` 实现为声明式管道：`select`（pick/filter/sort/take/pluck 组合）产出命名序列，`assign`（白名单函数算术）产出命名标量。

**R4.5** [P0] THE SYSTEM SHALL 保证 `map` 的所有函数是**全函数**——对任意输入返回 `Ok(value)` 或 `Err(code)`，绝不抛出未捕获异常。

**R4.6** [P0] IF 任意 `assign` 引用了不存在的 `select` 名，THEN THE SYSTEM SHALL 在保存时即报错（`E_UNDECLARED_REF`），而非运行时报错。

**R4.7** [P0] WHEN 执行 `compose`，THE SYSTEM SHALL 以声明的 `outputSchema` 校验模型输出；IF 校验失败，THEN 重试最多 2 次后返回 `E_LLM_SCHEMA`，绝不以"部分成功"返回。

**R4.8** [P0] WHEN 执行 `compose`，THE SYSTEM SHALL 只把 `select`/上游输出中出现的数值与文本注入提示词，禁止把原始网页/文件全文注入（防提示注入与成本失控）。

**R4.9** [P0] WHEN 执行整条链，THE SYSTEM SHALL 按连线拓扑排序，缺输入时返回 `E_MISSING_INPUT` 并指明具体字段名。

**R4.10** [P0] WHEN 任一卡片失败，THE SYSTEM SHALL 只停下该分支，其他分支继续，并在结果里标记失败节点（部分成功必须显式）。

**R4.11** [P0] THE SYSTEM SHALL 为每次执行生成一条可复现记录：`runId`、输入参数、每步输出、来源 URL、耗时、模型标识；可在 UI 上一键回放。

**R4.12** [P1] THE SYSTEM SHALL 对纯 `map`/`render` 步骤做内容寻址缓存，同输入同字节输出。

## R5 MCP 导出与服务

**R5.1** [P0] WHEN 用户点击 `Export as MCP`，THE SYSTEM SHALL 生成可运行的 MCP Server 配置，支持 `stdio` 与 `streamable-http` 两种传输。

**R5.2** [P0] THE SYSTEM SHALL 实现 `initialize`、`tools/list`、`tools/call`、`resources/list`、`resources/read` 五个方法，且 `tools/list` 结果对字段顺序重排保持不变。

**R5.3** [P0] WHEN `tools/call` 收到非法入参，THE SYSTEM SHALL 返回 `isError:true` 与 `{code, message, hint}` 结构，hint 必须给出"下一个该改哪个字段"。

**R5.4** [P0] THE SYSTEM SHALL 把每张卡作为 MCP resource（`necrocard://{stack}/{card}`，`text/markdown`）暴露，内容含输入、输出、示例调用与来源说明。

**R5.5** [P0] THE SYSTEM SHALL 暴露一个 `necrocard_manifest` 工具，返回栈元信息、卡片清单与推荐调用顺序，供 Agent 自发现。

**R5.6** [P0] WHEN 被 Kiro 调用，THE SYSTEM SHALL 在 5 秒内（不含 LLM 步骤）返回结果，并在返回体中带 `source` 字段。

**R5.7** [P1] THE SYSTEM SHALL 支持 `--dry-run`：不真实调用外部 API，用录制的 fixture 返回，用于离线评审与演示。

## R6 示例栈（演示资产）

**R6.1** [P0] THE SYSTEM SHALL 随仓库提供 2 个可直接运行的示例栈，且二者输入形态不同（一个 HTTP API、一个本地 CSV）。

**R6.2** [P0] WHEN 运行示例栈 A（`filings-grimoire`），THE SYSTEM SHALL 从 SEC EDGAR 公开接口取到真实数据，并产出一份含数字、来源与风险提示的备忘。

**R6.3** [P0] WHEN 运行示例栈 B（`greenhouse-ward`），THE SYSTEM SHALL 从仓库内 CSV 读入并产出异常点与处置建议（合成数据，无隐私内容）。

**R6.4** [P0] THE SYSTEM SHALL 让"零配置"演示可用：无任何 API key 时，`compose` 步骤走 fixture 分支，其余步骤真实执行。

**R6.5** [P1] WHEN 运行示例栈 C（`resale-scan`），THE SYSTEM SHALL 从仓库内冻结的公开开放数据切片（data.gov.sg HDB 转售，BEDOK 最近 100 条注册记录）离线算出中位价、每平米均价、四房占比与预算内套数，并在渲染页面上印出 Singapore ODL v1.0 要求的署名；切片出处与重取命令记录在 `data/README.md` 与 `tools/fetch-hdb-slice.cjs`。

## R7 权限、安全与合规

**R7.1** [P0] THE SYSTEM SHALL 把外部 host 白名单写在 stack 文件里并在 UI 上可见，新增 host 需二次确认。

**R7.2** [P0] THE SYSTEM SHALL 不在客户端持久化任何 LLM 密钥；BYO key 只存 `sessionStorage` 且可一键清除。

**R7.3** [P0] WHEN 渲染任何用户或上游数据，THE SYSTEM SHALL 转义 `<>&"'`，不提供 `dangerouslySetInnerHTML` 路径。

**R7.4** [P0] THE SYSTEM SHALL 在仓库内不含任何第三方商标素材（含 Apple/HyperCard 名称、Logo、图标、原版音效与 stack 文件）；产品名、字体（OFL）与美术全部原创。

**R7.5** [P0] THE SYSTEM SHALL 在 `NOTICE` 中列出所有第三方依赖与许可，并在 `README` 声明"本项目在 Kiroween 2026 提交期内新建，未复用作者旧项目代码"。

**R7.6** [P1] THE SYSTEM SHALL 对 `compose` 设单次运行 token 上限与单栈单日调用上限，超限返回 `E_BUDGET` 而非静默截断。

## R8 可测试性与评审友好

**R8.1** [P0] THE SYSTEM SHALL 提供 `JUDGES.md`：5 分钟内可走完的路径，含"点哪里、看什么、预期结果"。

**R8.2** [P0] THE SYSTEM SHALL 在无登录状态下完成全部演示路径（不设账号门）。

**R8.3** [P0] THE SYSTEM SHALL 在隐身窗口与移动 4G 下均可用，首屏可交互 < 2.5s。

**R8.4** [P1] THE SYSTEM SHALL 提供 `?demo=1` 参数，一次点击加载示例栈与预置数据。

## R9 设计（1-bit 视觉系统）

**R9.1** [P0] THE SYSTEM SHALL 使用单一视觉语言：`ink #0B0B0B` / `paper #F4F0E6` / 单一强调色 `#B6461E`；圆角 0；阴影为无模糊实心偏移。

**R9.2** [P0] THE SYSTEM SHALL 在所有异步状态使用**步进式动效**（`steps()`），不使用连续缓动。

**R9.3** [P0] THE SYSTEM SHALL 覆盖 12 个界面状态：空栈、载入、成功、部分失败、错误、超限、无权限、首次引导、搜索无结果、离线、回放中、导出完成。

**R9.4** [P0] THE SYSTEM SHALL 支持纯键盘完成"造一张卡 → 试跑 → 导出"全流程，并可被屏幕阅读器读出执行结果（`aria-live`）。

**R9.5** [P0] WHEN 用户开启 `prefers-reduced-motion`，THE SYSTEM SHALL 关闭步进动画但保留状态文字。

**R9.6** [P1] THE SYSTEM SHALL 默认静音，声音仅在用户显式开启后播放，且全部为 CC0/自制。

## R10 Kiro 证据（比赛的 20%）

**R10.1** [P0] THE SYSTEM SHALL 在 `.kiro/specs/necrocard/` 内含 `requirements.md`、`design.md`、`tasks.md`，且 requirements 使用 EARS 句式、tasks 可勾选并与 commit 对应。

**R10.2** [P0] THE SYSTEM SHALL 在 `.kiro/steering/` 内含 ≥3 份 steering，且每份都能指出"它改变过一次输出"的具体例子。

**R10.3** [P0] THE SYSTEM SHALL 在 `.kiro/hooks/` 内含 ≥3 个 hook：卡片文件保存、任务完成、提交前。

**R10.4** [P0] THE SYSTEM SHALL 在 `.kiro/agents/` 内含 ≥2 个自定义 agent 配置，并记录各自拦下的一次错误。

**R10.5** [P0] THE SYSTEM SHALL 在 `tests/property/` 内实现 ≥20 条性质测试，其中 ≥3 条曾抓到单测漏掉的真 bug（记录在 `docs/pbt-findings.md`）。

**R10.6** [P0] THE SYSTEM SHALL 在 `docs/kiro-log.md` 记录四个 surface（IDE/CLI/Web/Crew）各自承担的工作与差异结论。
