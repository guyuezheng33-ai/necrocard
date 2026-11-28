# Tasks — NecroCard（D0–D8 + 增益迭代，70 项）

勾选规则：**只有"完成判据"能当场演示或可被一条命令验证时才能打勾。** 估时按"专注工时"，不含环境折腾。

## D0 · 11-26 周四 · 立案（3h）

| # | 任务 | 需求 | 完成判据 | 估时 |
|---|---|---|---|---|
| T01 | Devpost 注册，姓名与证件逐字一致 | — | 能进 "Enter a Submission" 草稿页 | 0.3h |
| T02 | Kiro 账号 → 取 Kiro user ID → 提交 4,000 额度申请 → 完成 Didit 实名 | — | 表单提交成功截图 | 0.5h |
| T03 | GitHub 建公开仓 `necrocard`，选 MIT，确认 About 显示 License | R7.5 | 隐身浏览器可 clone，About 有 MIT | 0.3h |
| T04 | `README.md` 骨架（一句话 + 边界 + 不做清单；charter 段并入 README 首节，未单独建文件） | R7.5 | 首个 commit 落在 11-26 | 0.4h |
| T05 | 装 Kiro IDE + `kiro-cli`，建 `.kiro/{specs,steering,hooks,agents}`，`.gitignore` 不排除 `.kiro` | R10.1 | `git ls-files .kiro` 有输出 | 0.3h |
| T06 | 把本方案 `spec/*` 拷入 `.kiro/specs/necrocard/`，逐节用 Kiro 追问修订一次 | R10.1 | 出现 ≥3 次修订 commit | 0.8h |
| T07 | 查 2025 Kiroween 是否注册过（决定 Ghost of Past） | — | 结论记入 `docs/kiro-log.md`（未单独建 notes 文件） | 0.1h |

**G0**：仓库公开 / `.kiro` 在根 / License 可见 / 额度已申请。任一失败，当晚修完再睡。

## D1 · 11-27 周五 · 核心可调用（8h）

| # | 任务 | 需求 | 完成判据 | 估时 |
|---|---|---|---|---|
| T08 | `@necrocard/core` 脚手架（TS + vitest + fast-check，零 React 依赖） | R2.1 | `pnpm test` 可跑 | 0.5h |
| T09 | Stack/Field/Card 类型 + 反序列化（未知字段保留） | R2.2 R2.3 | 单测：未知字段 round-trip 一致 | 1h |
| T10 | 规范化序列化（键序固定、2 空格） | R2.3 | 两次 serialize 字节一致 | 0.5h |
| T11 | `slugify` + 工具名冲突消解 | R3.6 | PBT：任意 Unicode 标题 → 合法名 | 1h |
| T12 | `schema.ts`：Field→JSON Schema 映射 + `additionalProperties:false` | R3.2 R3.4 | 单测覆盖 8 种类型 | 1.5h |
| T13 | `dsl.ts`：select 五步 + assign 文法（手写递归下降，无 eval） | R4.4 | 表达式单测 20 例 | 2h |
| T14 | `engine.ts`：拓扑排序 + 逐卡执行 + 失败隔离 | R4.9 R4.10 | 单测：一环失败其余继续 | 1h |
| T15 | `mcp.ts`：stdio server + `tools/list` + `tools/call`（用官方 SDK） | R5.1 R5.2 | **MCP Inspector 里能调通一张 map 卡** | 1.5h |

**G1（命门）**：`pnpm mcp --stack examples/filings-grimoire.stack.json --stdio` 后，任意 MCP client 能 `tools/list` 看到 3 个工具并成功 `tools/call` 一个返回正确数字。

## D2 · 11-28 周六 · 能造出来（8h）

| # | 任务 | 需求 | 完成判据 | 估时 |
|---|---|---|---|---|
| T16 | Next.js 壳 + 1-bit tokens（ink/paper/accent/grid/shadow） | R9.1 | 页面无圆角、无模糊阴影 | 1h |
| T17 | 卡面渲染器（4 种 kind 各自的卡面） | R9.3 | 4 张卡并排不串行 | 1.5h |
| T18 | 字段编辑器（1–8 字段、8 类型、enum/array/object 子声明） | R1.2 R1.3 | 建出 8 字段的卡 | 1.5h |
| T19 | 试跑面板（流式回显、失败卡红框 + hint） | R1.5 R4.10 | 失败态能看到 hint | 1.5h |
| T20 | 导出/导入 JSON + 复制 MCP 配置按钮 | R1.6 R5.1 | 导出文件能被 CLI 直接 serve | 0.8h |
| T21 | PBT 第一批 8 条（round-trip / schema 幂等 / 工具名 / 无环 / 转义） | R10.5 | `pnpm test:pbt` 8 条绿 | 1.5h |
| T22 | 陌生人计时测试：新用户 3 分钟造一张卡并试跑（录屏） | R1.1 | 一次成功，耗时 <3min | 0.5h |

**G2**：8 条 PBT 绿；3 分钟造卡录像在手。

## D3 · 11-29 周日 · 真数据 + 上线（8h）

| # | 任务 | 需求 | 完成判据 | 估时 |
|---|---|---|---|---|
| T23 | 示例栈 A `filings-grimoire`（fetch 卡接 SEC EDGAR companyfacts） | R6.2 | 取到 AAPL 真实 revenue 数值 | 1.5h |
| T24 | A 栈 map 卡：revenue / R&D / 强度 / YoY 四项 | R4.4 | 数字与手算一致（附校验截图） | 1.5h |
| T25 | A 栈 compose 卡：150 词投研备忘 + `outputSchema{thesis,evidence[],risk}` | R4.7 | 3 次运行全部通过 schema | 1h |
| T26 | A 栈 render 卡：1-bit 表格 + 来源脚注 | R6.2 | 表里每个数字可点回 source | 0.8h |
| T27 | allowlist + SSRF 守卫 + 15s/8MB 限制 | R4.2 R4.3 | 非白名单 host 返回 `E_HOST_DENIED` | 0.8h |
| T28 | 部署 Vercel + `/api/health` + `?demo=1` | R8.3 R8.4 | 隐身窗口 + 手机 4G 都可跑 | 1h |
| T29 | `JUDGES.md` 首版（60 秒走查） | R8.1 | 别人按文档能一次走通 | 0.5h |

**G3（定稿闸）**：真实数据闭环成立 → **类别锁定 Resurrection**；不成立 → 切 Costume Contest（同代码，换叙事）。

## D4 · 11-30 周一 · 第二个形态 + 自动化（8h）

| # | 任务 | 需求 | 完成判据 | 估时 |
|---|---|---|---|---|
| T30 | 示例栈 B `greenhouse-ward`（CSV fetch + map 异常检测 + compose 处置建议） | R6.3 | 在 CSV 上找出 2 个异常点 | 1.5h |
| T31 | CSV 读取 adapter（<2MB，UTF-8，表头校验） | R6.3 | 坏表头返回 `E_SCHEMA` | 1h |
| T32 | hook #1：卡片 JSON 保存 → schema 校验 + 跑相关 PBT | R10.3 | 改坏字段名时当场报错 | 1h |
| T33 | hook #2：任务完成 → 重生成 `mcp-manifest.json`；卡片说明文件未做（改由 `necrocard schema` 现场输出，不再落静态副本） | R10.3 | 产物随任务自动更新 | 1h |
| T34 | hook #3：pre-commit → lint + license 头 + 无商标素材扫描 | R10.3 | 故意放个 mock 商标 → 被拦 | 1h |
| T35 | PBT 补到 14 条（含 XSS 转义、除零、空序列、字段重排稳定） | R10.5 | 14 条绿 | 1.5h |
| T36 | `docs/pbt-findings.md` 记前 2 个真 bug | R10.5 | 每个 bug 有复现命令 | 0.5h |

**G4**：hook 在录像里真实触发一次；B 栈跑通。

## D5 · 12-01 周二 · Kiro 深度证据（8h）

| # | 任务 | 需求 | 完成判据 | 估时 |
|---|---|---|---|---|
| T37 | 收额度并**立即兑换**，确认 usage dashboard 出现 `kiroween` 前缀 | — | 截图 | 0.3h |
| T38 | steering ×3 落地（design-system / mcp-contract / test-policy），各配一个"生效前后"diff | R10.2 | 3 个 diff 可展示 | 1.5h |
| T39 | custom agent #1 `card-reviewer`（审不变量与 schema 合法性） | R10.4 | 拦下一次真实缺陷 | 1h |
| T40 | custom agent #2 `a11y-auditor`（键盘路径 + 对比度 + reduced-motion） | R10.4 | 输出缺陷清单 ≥3 条并修掉 | 1h |
| T41 | Kiro Crew Keeper：定时任务监听栈文件 → 重生成 manifest/测试/文档 → 开 PR | R5.7 | 真实产出一次 PR | 2h |
| T42 | 独立公开仓 `necrocard-keeper` + 与主仓同账号 + 功能说明 | — | 仓库可访问 | 0.5h |
| T43 | `docs/kiro-log.md`：四 surface 分工与差异结论 | R10.6 | 四段各 100 词 | 1h |
| T44 | PBT 补到 20 条 + 第 3 个 bug | R10.5 | 20 条绿 | 1h |

**G5**：8 项 Kiro 证据全部在仓库可查（`specs/steering/hooks/agents/PBT/Crew/powers/MCP`）。

## D6 · 12-02 周三 · 纯设计日（7h，禁止加功能）

| # | 任务 | 需求 | 完成判据 | 估时 |
|---|---|---|---|---|
| T45 | 12 个界面状态全部落地（真实文案、无 lorem） | R9.3 | 截图 12 张进 `docs/states/` | 2h |
| T46 | 步进动效全量替换 + `prefers-reduced-motion` 分支 | R9.2 R9.5 | 减动效下无动画且有提示 | 1h |
| T47 | 键盘全流程 + `aria-live` 结果播报 + 对比度校验 | R9.4 | 键盘走完造卡→试跑→导出 | 1.5h |
| T48 | OG 图 / favicon / 404 墓地页 / 音效（CC0，默认静音） | R9.6 | 分享卡有图；默认无声 | 1.5h |
| T49 | 视觉自检：对齐 8px 栅格、无圆角、无模糊阴影、无渐变 | R9.1 | 自查清单全绿 | 1h |

## D7 · 12-03 周四 · 成片与文案（9h）

| # | 任务 | 需求 | 完成判据 | 估时 |
|---|---|---|---|---|
| T50 | 视频脚本锁稿（按 §9 分镜，2:45） | — | 逐镜头台词定稿 | 1h |
| T51 | 录制（1080p，含地址栏与真实光标，≤3 条） | — | 素材无剪辑痕迹 | 2h |
| T52 | 剪辑 + 英文字幕 + CC0 音轨 + 公开上传 | — | YouTube 公开可播 | 2.5h |
| T53 | Devpost 文字描述 4 段 + Kiro write-up 8 小节 | — | 每条含仓库路径引用 | 2h |
| T54 | Blog（Dev.to）+ Social（hashtag 打头）发布并取链接 | — | 两条链接可用 | 1.5h |
| T55 | `JUDGES.md` 终版 + 测试凭据（如需） | R8.1 | 陌生人 5 分钟走通 | 0.5h |

## D8 · 12-04 周五 · 提交（2h，12:00 SGT 前）

| # | 任务 | 完成判据 |
|---|---|---|
| T56 | 表单 10 个字段逐项填完（类别 / 两个 URL / 凭据 / 描述 / 视频 / 8 条 write-up / 学生材料 / bonus 勾选 / 社媒链接） | 每项有内容 |
| T57 | 8 条出局红线自查 | 全绿 |
| T58 | 隐身窗口 + 手机 4G + 无登录 三重验证 | 全通 |
| T59 | 提交并截图留档 | 收到确认邮件 |
| T60 | 提交后：uptime 监控至 2027-01-29；每周复查一次 | 监控在线 |

## 增益迭代 · 11-28（T61–T66，提交文书之外的仓库工程）

勾选规则同上：判据可被一条命令验证才打勾。这一批的目标是把评委五项标准里"可复核的真实数据 + Kiro 表面 + 自我门禁"补齐，不加装饰性功能。

| # | 任务 | 需求 | 完成判据 | 状态 |
|---|---|---|---|---|
| T61 | 残留口径修正：README hooks 段与 judge-brief/submission 对齐；pbt-findings 补 P24；judge-qa 证据指针全部落到真实文件；商标声明改为"UI/视频无商标、文档指称性使用" | R7.5 R10.6 | `npm run judge:check` 口径项全绿 | [x] |
| T62 | 第三示例栈 `resale-scan`：data.gov.sg HDB 切片冻结入 `data/`，ODL v1.0 署名进 NOTICE/README/渲染页 | R6.5 | `npx tsx src/cli.ts run --stack examples/resale-scan.stack.json --dry-run` 四卡 ok，数字与手算一致 | [x] |
| T63 | 出处可复现：`tools/fetch-hdb-slice.cjs` 记录原始查询与投影；`data/README.md` 署名+重取命令 | R6.5 | 重跑脚本产出同构 CSV；集成测试钉住冻结切片基准 | [x] |
| T64 | `resale-scan` 集成测试 ×3：基准数字、预算变体（以原始 CSV 为独立 oracle）、署名上页 | R6.5 R10.5 | `npx vitest run tests/integration/resale-scan.test.ts` 3 绿 | [x] |
| T65 | `judge:check` 门禁入仓：`tools/judge-check.cjs` + package script + 挂进 `pbt-on-stop` hook；`.kiro/settings/mcp.json` 落地 | R10.3 R5.1 | 默认档全绿 exit 0；故意改坏一处 → exit 1 | [x] |
| T66 | 离线字体与快照：OFL 字体内嵌 `@font-face`，`demo:export` 纳入 resale-scan；lint 清零 | R9.1 R8.3 | 断网打开 demo/index.html 字体不回落；`npm run lint` 0 告警 | [x] |

## 增益迭代 · 11-28 第二轮（T67–T69，独立复核后的 1.0 分差额）

复核结论：工程底座成立，差额在一条没做的功能和两句没改的脚本。这一批把差额落成代码与测试，并把复核发现的门禁盲点补上。

| # | 任务 | 需求 | 完成判据 | 状态 |
|---|---|---|---|---|
| T67 | `#s=` URL 分享：`share-codec.cjs` 单一来源注入 page 与 demo；server 新增 `/api/source`、`/api/manifest`、`/api/card-page`；快照烘焙 `sources`；Share 按钮 + `hashchange` 路由 | R1.9 | unit 6 + integration 3 绿；`#s=` 链接在 live studio 可渲染可运行，离线快照诚实降级 | [x] |
| T68 | 视频脚本补受众镜头（0:12 first-time buyer）、删 2:15 含混句；meanPsm 全部文档与栈内 label/prompt 改 aggregate 口径（sum(P)/sum(A)） | R6.5 R10.6 | video-script 含 "Who is this for"；全库无 "average price per square metre" 残留；README 注明公式 | [x] |
| T69 | 门禁加固：trademark-claims 扩扫两页 chrome + 烘焙渲染 markdown（原始 payload 指称性豁免、NOTICE 须声明）；新增 share-surface 检查项 | R7.5 R10.3 | 默认档 15/15 exit 0；故意把商标写进渲染 markdown → exit 1 | [x] |

## 增益迭代 · 11-28 第三轮（T70，把口语数字也钉住）

复核发现的新盲点：`suite-counts` 只读数字写法，而视频 VO 是用英文数词念的（"twenty-four properties"、"sixty-nine tasks"）。改 spec/测试/任务数时，视频里的口播会静默漂移，而且录完就无法再改。

| # | 任务 | 需求 | 完成判据 | 状态 |
|---|---|---|---|---|
| T70 | `voice-counts` 门禁项：把 VO 里的英文数词还原成整数，逐条比对实测（checks/properties/每次 runs/缺陷数/EARS/tasks/steering）；suite 只跑一次并缓存 | R10.3 R8.3 | 默认档 16/16 exit 0；把 `170 checks` 改 `171` 或 `sixty-nine tasks` 改 `seventy` → 命名 FAIL exit 1 → 字节恢复 → 16/16 | [x] |
