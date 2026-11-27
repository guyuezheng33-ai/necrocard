# Design — NecroCard

Version 0.1 · 2026-11-26 · 对应 `requirements.md` v0.1

---

## 1. 定位与边界

复活 1987–2004 年的**卡片堆叠创作范式**：一个人在一个单色工作台里把业务流程拆成若干张"卡"，每张卡声明自己的入参、逻辑、出参；整堆卡片可以**导出为一个 MCP Server**，被任何 Agent 当作工具调用。

**产品的一句话边界**：它是一个**工具作坊**，不是一个应用搭建平台。因此只有四种卡、只有一种声明式 DSL、只导出标准协议。

四张面孔（同一份代码）：

| 部件 | 职责 | 形态 |
|---|---|---|
| Studio | 创作：建栈、加卡、定义字段、写提示、试跑 | 浏览器端 |
| Runtime | 执行：拓扑调度、管道求值、LLM 校验、结果呈现 | 服务端 + 客户端 |
| MCP Bridge | 导出：卡片 → 工具 / 资源 | 独立 CLI + 库 |
| Keeper | 守护：栈文件变更 → 重生成 manifest/测试/文档 → PR | Kiro Crew 任务 |

---

## 2. 架构总览

```
┌─────────────────────────────── Studio (Vercel, Next.js) ───────────────────────────────┐
│  ┌────────────┐   ┌──────────────┐   ┌───────────────┐   ┌──────────────────────────┐  │
│  │ Stack 编辑 │ → │ 卡面渲染器   │ → │ Run 面板/回放 │ ← │ /api/run  (edge route)   │  │
│  └────────────┘   └──────────────┘   └───────────────┘   └────────────┬─────────────┘  │
└───────────────────────────────────────────────────────────────────────┼────────────────┘
                                                                        │
                              ┌─────────────────────────────────────────▼──────────────┐
                              │            @necrocard/core (纯函数库)                  │
                              │  stack.ts   schema.ts   dsl.ts   engine.ts   mcp.ts    │
                              └───────┬─────────────────────┬──────────────────────────┘
                                      │                     │
                     ┌────────────────▼───┐        ┌────────▼─────────────────┐
                     │  fetch (allowlist) │        │ compose (LLM adapter)    │
                     │  + 15s / 8MB / SSRF│        │  + outputSchema 校验 x3  │
                     └────────────────────┘        └──────────────────────────┘
                                      │
                     ┌────────────────▼───────────────────────────────────────┐
                     │  @necrocard/mcp  (stdio | streamable-http)             │
                     │  tools/list · tools/call · resources/list·read ·       │
                     │  necrocard_manifest                                    │
                     └────────────────────────────────────────────────────────┘
```

**分层原则**：`@necrocard/core` 不依赖 React、不依赖网络；所有 IO 通过注入的 adapter 完成。这使 100% 的逻辑可以用性质测试覆盖——也是"能写 20 条 PBT"的前提。

---

## 3. 数据模型

```ts
type Stack = {
  schemaVersion: "0.1";
  id: string;                    // slug, [a-z0-9-]{3,32}
  name: string;
  tagline: string;
  theme: { ink: string; paper: string; accent: string };
  allowHosts: string[];          // 外部 host 白名单；空数组 = 只允许 file: 数据目录
  vars: Field[];                 // 栈级共享输入
  cards: Card[];
  links: Link[];                 // 可选；同名自动绑定时可省略
};

type Field = {
  name: string;                  // ^[a-z][A-Za-z0-9_]{0,31}$（小写开头，允许 camelCase，与 schema.ts 一致）
  label: string;
  type: "string"|"number"|"integer"|"boolean"|"enum"|"date"|"object"|"array";
  desc?: string;
  required: boolean;
  default?: unknown;
  enum?: string[];
  min?: number; max?: number; minLength?: number; maxLength?: number;
  items?: Field;                 // array 的元素声明（1 层）
  props?: Field[];               // object 的字段声明（1 层）
};

type Card = {
  id: string;                    // ^[a-z][a-z0-9-]{0,31}$
  title: string;
  desc: string;                  // 必填：它会成为 MCP 工具描述
  kind: "fetch"|"map"|"compose"|"render";
  inputs: Field[];
  outputs: Field[];
  body: FetchBody | MapBody | ComposeBody | RenderBody;
  ui: { x: number; y: number; w: number; h: number };
};
```

**五条不变量**（全部由性质测试守）
1. `id` 在栈内唯一；`name` 在卡内唯一。
2. `render` 卡必须是 DAG 的汇点（不作为任何卡的输入源）。
3. 每个 `outputs` 字段必须能在 `body` 中被产出（静态可判定：fetch→`data`/`source`；map→`assign` 的键；compose→`outputSchema.properties`）。
4. 所有 `links` 的端点必须存在，且整图无环。
5. 序列化是规范化的：键序固定 → 同语义栈字节一致。

---

## 4. 四种卡片

| kind | 语义 | 输入 | 输出 | 失败语义 |
|---|---|---|---|---|
| `fetch` | 纯 IO：一次 HTTP 调用 | 栈 vars / 上游标量 | `data`(object/array), `source`(string) | `E_HOST_DENIED` / `E_UPSTREAM` / `E_TIMEOUT` / `E_TOO_LARGE` |

`fetch` 支持两种 scheme：`https://`（受 `allowHosts` 约束）与 `file:data/…`（只读仓库内 `data/` 目录，做路径穿越校验，不触网）。后者让第二个示例栈可以只用一份 CSV 就跑通，也让评委在无网环境下仍能演示。
| `map` | 纯计算：声明式管道 | 上游任意 | 若干标量/序列 | `E_MISSING_FIELD` / `E_TYPE` / `E_DIV_ZERO` |
| `compose` | LLM：受约束写作/抽取 | 上游标量与短文本 | `outputSchema` 声明的字段 | `E_LLM_SCHEMA` / `E_BUDGET` |
| `render` | 呈现：表格/备忘/条形 | 上游 | 无（视图） | 永不失败（降级为纯文本） |

**为什么只有四种**：这是范围控制，也是合规设计。没有任意 JS 就没有代码注入面；`map` 全函数化意味着"非专家造的工具也满足确定性契约"——这正是评委问"would someone actually use this"时要的答案。

---

## 5. 管道 DSL（`map` 的实现）

### 5.1 结构

```json
{
  "input": "data",
  "select": {
    "revSeries": [
      { "pick": "facts['us-gaap'].Revenues.units.USD" },
      { "filter": { "fp": "FY" } },
      { "sort": { "by": "end", "dir": "asc" } },
      { "pluck": "val" }
    ]
  },
  "assign": {
    "revenue": "last(revSeries)",
    "revenueYoY": "growth(revSeries[-2], revSeries[-1])",
    "rndIntensity": "pct(last(rndSeries), last(revSeries))"
  }
}
```

`select` 产出**命名序列**（有序数组），`assign` 产出**命名标量**。两段分离，使"取数"和"算数"各自可测。

### 5.2 `select` 步骤

| step | 参数 | 语义 |
|---|---|---|
| `pick` | JSONPath 子集字符串 | 在当前值上取子值；`['k']`、`.k`、`[i]`、`[-1]`，不支持通配与函数 |
| `filter` | `{field: literal}` | 仅对数组：保留 `field === literal` 的元素（多键为 AND） |
| `sort` | `{by, dir:"asc"\|"desc"}` | 稳定排序；`by` 缺失或不可比时保持原序（不报错） |
| `take` | `{n}` | `n>0` 取前 n，`n<0` 取后 \|n\| |
| `pluck` | `field` | 数组→数组：抽出每项该字段 |
| `flat` | — | 一层展平 |

`filter` 的完整形态是 `{ field, op, value }` 或 `{ field, op, valueVar }`，`op ∈ {eq, ne, lt, lte, gt, gte}`，`valueVar` 指向栈级 `vars`（用于"阈值可调"这类业务参数）。这是唯一的条件能力——没有 `if/else`，没有循环。

### 5.3 `assign` 表达式文法（EBNF）

```
expr    := term (("+"|"-") term)*
term    := factor (("*"|"/") factor)*
factor  := number | string | name ("[" int "]")? | call | "(" expr ")"
call    := fname "(" [expr ("," expr)*] ")"
fname   := "sum"|"mean"|"median"|"min"|"max"|"count"|"first"|"last"
         | "abs"|"round"|"pct"|"growth"|"ratio"|"clamp"
number  := "-"? digit+ ("." digit+)?
```

求值规则（全部可测）：
- 所有函数**全函数**：数组为空 → `Err(E_EMPTY)`，不抛异常。
- `/` 除以 0 → `Err(E_DIV_ZERO)`，不返回 `Infinity`。
- `pct(a,b) = a/b*100`（b=0 → `Err`）；`growth(a,b) = (b-a)/|a|*100`（a=0 → `Err`）。
- 数字统一按 double 计算，输出时 `round(x, 4)`。
- 字符串只允许出现在 `E_TYPE` 场景，不允许隐式转换。

**尚不支持**（写进文档，作为诚实的技术边界）：字符串拼接、条件分支、循环、正则。理由：这些会把产品退化成 low-code 平台，也破坏"工具可确定性复现"的卖点。

---

## 6. Schema 推导（`schema.ts`）

输入 = 一张卡的 `inputs` + `vars`；输出 = MCP `inputSchema`。

| Field.type | JSON Schema |
|---|---|
| string | `{type:"string"}` (+minLength/maxLength) |
| number | `{type:"number"}` (+minimum/maximum) |
| integer | `{type:"integer"}` |
| boolean | `{type:"boolean"}` |
| enum | `{type:"string", enum:[...]}`（enum 为空则降级 string 并告警） |
| date | `{type:"string", format:"date"}` |
| object | `{type:"object", properties:{...}, required:[...], additionalProperties:false}` |
| array | `{type:"array", items:<按 items 递归>, maxItems:500}` |

固定包装：
```json
{ "type":"object", "properties":{...}, "required":[...], "additionalProperties":false }
```
每个 property 必须有 `description`（缺省取 `label`）。`additionalProperties:false` 是为了让错误尽早出现——Agent 传错字段时能被明确拒绝，而不是被静默丢弃。

**工具名生成**：`slugify(card.title)` → 小写、空格转 `_`、保留 `[a-z0-9_]`、截断 64；与现有名冲突时追加 `_2`…`_n`（确定性，不随机）。栈级前缀：`{stack_id}__`（≤32+2+64，符合 MCP 建议长度）。

---

## 7. MCP 面

**传输**：`stdio`（`necrocard serve stack.json --stdio`）与 `streamable-http`（`--http :7317/mcp`）。

**方法**

| 方法 | 行为 |
|---|---|
| `initialize` | 返回 serverInfo（name=`necrocard:<stack_id>`, version=schemaVersion）、capabilities `{tools:{}, resources:{}}` |
| `tools/list` | 每张 `fetch/map/compose` 卡一项；含 `name/description/inputSchema/annotations{readOnlyHint:true}`。另加 `necrocard_manifest` |
| `tools/call` | 校验入参 → 执行 → 返回 `content:[{type:"text",text:JSON}]` |
| `resources/list` | 每张卡一项 `necrocard://{stack}/{card}`，`mimeType:"text/markdown"` |
| `resources/read` | 返回"卡面说明书"：这卡干什么、要什么、给什么、怎么调、来源哪来 |

**错误信封**（统一，`isError:true`）
```json
{ "code": "E_MISSING_INPUT", "message": "missing required field 'cik'",
  "hint": "pass cik as a 10-digit zero-padded string, e.g. '0000320193'",
  "card": "draw-facts" }
```
`hint` 必须回答"下一个该改哪个字段"——这是让 Agent 能自修复的设计，也是 Tech 分里的"深度理解"证据。

**为什么同时做 resources**：MCP 生态里工具是"能被调用"，资源是"能被阅读"。把每张卡做成可读的说明书，Agent 在规划阶段就能知道该调哪个工具，不用试错。这一条在同赛道的同类作品里没有出现过。

---

## 8. 执行引擎

```
plan(stack, entryCard?)
  → 拓扑排序（links + 同名绑定）
  → 逐节点：buildArgs → validate(ajv) → run(kind) → validate(outputs)
  → 失败隔离：该分支置 failed，其余继续
  → 生成 RunRecord
```

- **超时**：单卡 15s（fetch）/ 45s（compose）/ 200ms（map）；整链 90s。
- **重试**：仅 `compose` 的 schema 失败与 5xx 重试，最多 2 次（指数退避 300/900ms）。`map` 永不重试（确定性）。
- **缓存**：`map`/`render` 按 `hash(inputs)+cardId` 缓存，命中即回放。
- **成本闸**：单次运行 token 上限 12k；超限 `E_BUDGET`；UI 实时显示已用 token（这一条会在视频里出现 1 秒，是"专业度"信号）。
- **RunRecord**：`{runId, startedAt, args, steps:[{cardId, status, ms, out, source}], model, tokens}`，落 localStorage，可一键回放与导出 JSON。

**确定性回放**是设计的护城河：评委点"Replay"，看到的不是录像，而是**同一份字节级重放**（除 LLM 步骤走 fixture）。这个功能同时解决"评审期 URL 挂掉"的风险。

---

## 9. 安全

| 面 | 措施 |
|---|---|
| SSRF | host 白名单（写在 stack 内、UI 可见、可一键复制到 issue 里申诉）；拒绝 `localhost` / 私网段 / 非 http(s)；不跟随跨域重定向 |
| 提示注入 | `compose` 只注入结构化字段与截断文本（≤200 字符/字段），不注入原始 HTML/全文 |
| XSS | 渲染走 React 文本节点；无 `dangerouslySetInnerHTML`；属性名白名单 |
| 密钥 | 无服务端持久化；BYO key 存 `sessionStorage`；`.env` 进 `.gitignore`；示例栈零 key 可跑 |
| 依赖 | `NOTICE` 列全；只允许 OSI 许可依赖；CI 跑 `npm audit --omit=dev` |
| 商标 | 无 Apple/HyperCard 素材；字体用 OFL（Silkscreen / IBM Plex Mono）；音效用 CC0 |

---

## 10. 前端设计系统（1-bit）

**Tokens**
```
ink      #0B0B0B      paper  #F4F0E6      accent #B6461E
line     1px solid ink          radius 0
shadow   2px 2px 0 0 ink        (无模糊)
dither   repeating-conic-gradient 2px 灰阶抖动（禁用/占位）
grid     8px
```

**字阶**：`Silkscreen`（OFL）用于标题/按钮/标签（像素感，尺寸取 12/16/24）；`IBM Plex Mono`（OFL）用于正文与数字（14px/1.55，等宽便于对齐数据）。**不用像素字体排正文**——这是刻意的：可读性优先，观感靠色块与边框撑。

**动效**：一律 `animation-timing-function: steps(4, end)`，时长 120/240ms。理由：1-bit 时代的动画是帧进式的，连续缓动会立刻"变现代"，破坏身份。`prefers-reduced-motion` 下改为无动画 + 文案提示。

**12 个状态**（全部要有真实文案与视觉，不许 lorem）
空栈 / 载入 / 成功 / 部分失败 / 错误 / 超限 / 无权限 host / 首次引导（3 步）/ 搜索无结果 / 离线 / 回放中 / 导出完成。

**交互骨架**
- ⌘K 命令面板（新建卡、试跑、导出、切换栈）
- 卡片画布：拖拽 + 键盘 `hjkl` 微调（8px 栅格）
- 运行面板：右侧抽屉，逐卡流式回显，失败卡红框 + hint 文案
- 所有可交互元素有 `:focus-visible` 2px 实心描边

---

## 11. 测试策略

| 层 | 内容 | 门槛 |
|---|---|---|
| 单测 | `dsl` 求值、`schema` 映射、`slugify`、`plan` 拓扑 | 分支覆盖 ≥85% |
| 性质测试（PBT） | 20 条（见 `test-policy.md`） | 全绿，且 fast-check 每例 ≥100 runs |
| 契约测试 | MCP 五个方法用官方 client SDK 对打 | `initialize/tools/list/tools/call/resources/*` 全通 |
| 黄金测试 | 两个示例栈的 fixture 输出字节比对 | 变更需显式更新 golden |
| 端到端 | Playwright：造卡→试跑→导出→在 MCP client 里调用 | 1 条主链路 |

**PBT 优先的原因**：`map`/`schema` 是"对任意输入都要成立"的规则，单测只能证明你想到的情况；PBT 会自己造输入。这条会写进 write-up，并配 3 个具体 bug。

---

## 12. 交付形态与可观测

**实际交付的形态（与本节最初的设想不同，以代码为准）**：一个 Node 本地服务 + 单文件页面，不是 Next.js。

- `necrocard studio --port 4173` 起一个 `node:http` 服务，默认只 bind `127.0.0.1`，页面从 `src/studio/page.html` 读出并在浏览器渲染；页面没有任何外链（无字体 CDN、无分析脚本、无第三方 JS），断网也能用。
- 端点是 `GET /`、`GET /api/stacks`、`GET /api/stack?path=`、`GET /api/card?path=&card=`、`POST /api/run`。`path` 被限制在 `examples/*.json`，请求体上限 64 KB，防止把本地服务变成任意文件读取或内存放大器。
- 运行不依赖密钥：没有 `OPENAI_API_KEY` 时 `compose` 走确定性 fixture，输出可复现；有 key 时同一份栈换 provider 即可。
- **评审期做法**：hackathon 项目是本地 dev tool，MCP server 本身无法托管成公网服务（它要跑在评委自己的客户端进程里）。因此线上可访问的是一份**静态快照页**（`npm run demo:export` 生成的 `demo/index.html`，把两个示例栈的真实运行结果烘进去，零依赖、可直接放到任意静态托管），真正的可执行演示在 README 的 quickstart 与 3 分钟视频里。
- 视频作为主证据，仓库与快照页作为辅助。


---

## 13. 设计论证（写给评委，也是 write-up 素材）

1. **为什么复活"卡片堆叠"而不是某个具体软件**：HyperCard 的死因是分发与联网，不是心智模型。心智模型（一张卡 = 一个可运行的小程序）在 Agent 时代重新变得有效，因为**执行者从人变成了模型**——模型最擅长的正是"读结构化说明 + 按字段取值"。
2. **为什么不用代码生成**：代码生成把责任推回开发者。声明式管道让"工具的正确性"成为可静态论证的命题（全函数 + 不变量 + PBT），这才是非专家敢用的前提。
3. **为什么 MCP 双向面**：单向工具只解决"调用"，双向（tools + resources）解决"发现与规划"。Agent 不需要试错就能选对卡。
4. **为什么 1-bit**：它不是装饰，而是**约束**。单色 + 无圆角 + 步进动画，把 UI 逼到只剩信息层级与状态，这正是"haunting UI"在功能上该有的样子（评委的 Design 项问的是"设计是否增强功能"，不是"好不好看"）。
5. **为什么可回放**：可复现性是把"hackathon demo"变成"能交付的工程"的分界线。

---

## 14. 范围与风险

| 风险 | 触发信号 | 处置 |
|---|---|---|
| `schema`/`dsl` 复杂度失控 | D1 结束仍不能导出可调用 server | 砍 `select` 的 `sort/pluck`，只留 `pick/filter` |
| LLM 演示不稳 | 试跑 3 次失败 ≥1 | 全量走 fixture，`compose` 标为"可替换 provider" |
| 视觉工时被功能吃掉 | D5 结束仍无 12 态 | D6 全天只做设计，砍 P2 模板市场 |
| 第二个示例栈做不完 | D4 中午未跑通 | 只留 A 栈，把 B 栈降级为 README 里的静态说明 |
| 评审期掉线 | 上线 48h 内出现 5xx | 加静态快照页 + 视频为主证据 |

---

## 15. 实现后的偏差记录（写给自己，也写给评委）

规格不是预言。以下是实现过程中与本文档不一致、并以代码为准的条目：

| 项 | 规格原文 | 实际 | 原因 |
|---|---|---|---|
| 字段名 | `^[a-z][a-z0-9_]{0,31}$` | `^[a-z][A-Za-z0-9_]{0,31}$` | 示例栈要用 `revenueYoY`、`dryCount` 这类 camelCase；下划线命名对从 XBRL/CSV 直接取值不友好 |
| `render` | 声明 outputs 才报 `E_RENDER_NOT_SINK` | 该错误码在 `validateCard` 阶段已不可达 | `render` 一旦声明 outputs 会先被 `E_SCHEMA` 拦下；错误码保留在类型里，不删，避免破坏既有调用方 |
| 渲染格式 | 只做 markdown 模板 | 增加 `format` 白名单过滤 `money/pct/fixed/int/num` | 真跑出 `478834000000` 之后才明白"数字要可读"是产品问题不是排版问题 |
| Studio | 未在规格中 | 新增 `src/studio/*` 与 `studio` 子命令 | 规格里的"12 态 UI"需要落地；单文件页面比 Next.js 更符合"零依赖、可离线" |
| 部署 | Vercel + Next.js | 本地服务 + 静态快照页 | MCP server 必须跑在评委本地进程里，托管没有意义；见第 12 节 |
| hooks | 计划使用 | **已使用**：`typecheck-on-save`（PostFileSave，agent 保存 `.ts` 时跑 `npm run typecheck`）与 `pbt-on-stop`（Stop，跑属性套件）于 2026-11-27 随 Kiro 1.5.49 加载并实际触发（日志 `hooks.reload.loaded read:2 registered:2`、`ContextualHookInvoked`） | 判据"没跑过不写"未变：跑通之后才把这条从"未使用"改成"已使用"，agents/powers 仍是未使用 |

