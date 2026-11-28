---
inclusion: always
---

# 1-bit 视觉与交互规则

这些是硬规则，不是建议。任何违反它的产出都视为缺陷，请直接修改而不是先解释。

## Tokens（唯一允许的来源）
- ink `#0B0B0B`、paper `#F4F0E6`、accent `#B6461E`。**不允许第三种颜色**，包括 hover/disabled 态（用抖动或透明度表达）。
- 圆角恒为 `0`。不允许 `border-radius` 出现在任何文件里。
- 阴影只有一种：`box-shadow: 2px 2px 0 0 var(--ink)`。**禁止模糊**（`blur` 一律为 0）。
- 禁止线性渐变、禁止毛玻璃、禁止 emoji 图标。图标用 8×8 或 16×16 的像素网格绘制（SVG path 手绘，不用图标库）。

## 排版
- 标题/按钮/标签：`Silkscreen`（OFL）。字号只取 12 / 16 / 24。
- 正文与数字：`IBM Plex Mono`（OFL），14px，行高 1.55。
- **不允许用像素字体排正文**，理由是可读性；看到正文用 Silkscreen 就是缺陷。
- 数字一律等宽对齐；表格中的数字列 `text-align: right`。

## 动效
- 时间函数只能是 `steps(4, end)`，时长只取 120ms 或 240ms。
- 禁止 `ease` / `ease-in-out` / `cubic-bezier` / spring。
- `prefers-reduced-motion: reduce` 时：动画时长 0，且必须有一条可见文字说明状态（不能只是"没动静"）。

## 状态完整性
任何异步组件必须实现并展示这 5 态：`loading` / `ok` / `partial` / `error` / `empty`。
- `partial` 必须显示"哪一步失败了"以及可执行的下一步（hint 文案）。
- `error` 必须带错误码（`E_*`），不得只显示"出错了"。

## 无障碍底线
- 全流程可用键盘完成；可交互元素有 `:focus-visible` 2px 实心描边。
- 运行结果容器必须有 `aria-live="polite"`。
- 正文（ink on paper）对比度 ≥ 7:1，实测 17.3:1；accent 只作状态色/大字/描边，accent on paper 下限 4.5:1，实测 4.75:1。**不改这三个色值**；任何状态的文字对比度低于 4.5:1 即缺陷。

## 文案
- 所有可见文案用英文，句子短、动词开头。禁止 lorem、禁止 "Coming soon"。
- 空态文案必须告诉用户**下一步做什么**，而不是解释为什么空。
