---
inclusion: always
---

# MCP 契约

## 命名
- 工具名：`{stack_id}__{card_slug}`，全小写，仅 `[a-z0-9_]`，总长 ≤ 64，冲突时确定性追加 `_2`、`_3`。
- 资源 URI：`necrocard://{stack_id}/{card_id}`，`mimeType: text/markdown`。
- 禁止在工具名里放版本号；版本靠 `schemaVersion` 与 `serverInfo` 表达。

## 入参 Schema
- 顶层必须是 `{type:"object", properties:{…}, required:[…], additionalProperties:false}`。
- 每个 property 必须有非空 `description`（缺省取字段 label）。
- 类型映射只允许：string / number / integer / boolean / string+enum / string+format:date / object / array。
- **任何 `oneOf` / `anyOf` / `$ref` / 嵌套超过 2 层**都不允许出现——Agent 侧的可解析性比表达力更重要。

## 出参
- `tools/call` 成功：`content:[{type:"text", text: <JSON string>}]`，`isError` 省略。
- 返回 JSON 顶层固定为 `{ result: {...}, source: [...], runId: "..." }`；`source` 里每一项是可点开的 URI。
- 禁止把 HTML 塞进 text content；需要表格就用 markdown。

## 错误信封（唯一形态）
```json
{ "code": "E_*", "message": "一句话人事描述", "hint": "下一步该改什么字段/参数", "card": "card-id" }
```
- `isError: true` 时必须带 `content[0].text` 为该 JSON 的字符串。
- `hint` 必须具体到字段名，不允许 "check your input" 这类空话。
- 错误码只允许本仓库 `errors.ts` 里定义的集合，新增需同时加测试。

## 只读承诺
- 所有工具 `annotations: { readOnlyHint: true }`。
- `fetch` 只允许 GET/POST 到白名单 host；不允许写操作（DELETE/PUT/PATCH 一律不实现）。
- 不允许在 call 过程中修改 stack 文件或产生持久副作用（除 RunRecord 日志）。
