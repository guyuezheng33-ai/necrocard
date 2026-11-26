---
inclusion: always
---

# 测试政策（合并前置条件）

## 不可协商
1. `pnpm test` 全绿 + `pnpm test:pbt` 全绿 + `pnpm lint` 无 warning，才允许提交 commit。
2. 新增或修改 `dsl.ts` / `schema.ts` 时，**必须**同时新增至少一条性质测试；没有测试的 PR 直接拒。
3. 修复任何 bug 时，先写一条能复现的测试（单测或性质测试），再改实现。顺序反了视为无效修复。
4. **禁止**用 `try/catch` 吞掉错误来让测试变绿。错误必须是返回值（`Result<T, Code>`）。
5. 禁止 `any`；禁止 `as unknown as`；禁止关闭 `strict`。遇到类型难题先改数据形状。

## 性质测试最低清单（20 条）
1. `parse(serialize(s)) === s`（任意合法 s）
2. `serialize` 幂等（两次结果字节一致）
3. `infer(infer(x)) === infer(x)`（schema 推导幂等）
4. 推导出的 schema 能校验由同一 Field 生成的实例
5. 推导出的 schema 拒绝缺少 required 的实例
6. 卡 id 唯一性在任意增删序列后成立
7. links 图无环（或建环时返回 `E_CYCLE`，不 panic）
8. 任意 Unicode 卡标题 → 合法 `[a-z0-9_]{1,64}` 工具名
9. 工具名冲突消解确定性（同输入同输出）
10. 表达式：任意数除以 0 → `E_DIV_ZERO`，不返回 Infinity/NaN
11. 表达式：空序列上的 `sum/mean/median/min/max` → `Err`，不抛异常
12. 表达式：`pct`/`growth` 输出为有限数或 `Err`
13. `map` 输出与输入数组顺序无关的步骤（`filter`+`sum`）结果不变
14. 渲染任意用户数据 → 输出中 `<` 全部被转义（XSS 性质）
15. `tools/list` 在字段重排后集合相等
16. 缺 required 入参 → `E_MISSING_INPUT` 且指明字段名
17. stack > 64 卡 → `E_STACK_TOO_LARGE`，不 OOM
18. 未知字段在 round-trip 中保留
19. 连续两次同输入 `map` 执行 → 输出逐字节相同（确定性）
20. 并发执行同一卡两次 → 互不影响（无共享可变状态）

## 记录要求
- 每抓住一个"单测没发现"的 bug，写进 `docs/pbt-findings.md`：性质编号、构造方式、实际行为、修复 commit。
- 至少 3 条。这条会直接进入提交材料的 Kiro write-up。

## 黄金测试
- 两个示例栈的 fixture 输出必须与 `tests/golden/*.json` 逐字节一致；不一致时需显式 `pnpm golden:update` 并在 commit message 说明原因。
