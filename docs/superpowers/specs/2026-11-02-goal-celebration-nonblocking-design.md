# 目标庆祝层非阻塞化设计

## 意图

修复 3 个既有 e2e 失败暴露的产品缺陷：达成每日目标时，app 级 `Celebration` 以 `role="dialog" aria-modal="true"` 全屏弹窗弹出，盖住练习页「看看本轮收获」等主要按钮，用户必须点击关闭才能继续。这违反既有设计约束：

- `docs/superpowers/specs/2026-10-30-answer-celebration-design.md:18` —「不把庆祝层做成必须点击关闭的弹窗；用户应能自然继续下一词。」
- 同文件 `:32` —「庆祝层自动结束，不遮挡输入区和主要按钮。」
- `docs/superpowers/plans/2026-10-30-answer-celebration.md:19` —「庆祝层不能阻塞用户继续点击"下一词"。」

## 根因

`src/features/rewards/Celebration.tsx` 渲染 `.celebration-overlay`（`position: fixed; inset: 0` + 半透明深色背板 + 居中卡片），在 `src/app/App.tsx` 的 goal-met 检测触发时于练习中途弹出。Playwright 的点击要求目标可接收指针事件，被 aria-modal 覆盖的按钮永远等不到 stable → 30s 超时。

受影响用例（基线 `c238edf` 上同样失败，非本次回归）：

- `tests/e2e/journey.spec.ts:16` 11词补练支线
- `tests/e2e/journey.spec.ts:63` 先补练首轮错词
- `tests/e2e/journey.spec.ts:171` 年级/单元保留

## 方案比较

### 方案 A：改为非阻塞顶部 toast（采用）

弹窗改为顶部居中的非模态提示条：无背板、无 `aria-modal`、`pointer-events: none` 容器 + `pointer-events: auto` 卡片，4.2s 自动消失，Esc / × 可提前关闭。彩带层保持不变（本就 `pointer-events: none`）。

- 完全满足上述三条约束；`Celebration` 的两个使用点（App.tsx goal-met、ResultPage 徽章解锁）同时受益，ResultPage 的「继续下一轮 / 再练这些词」也不再被弹窗打断。
- 无 API 变化（`open/title/subtitle/onClose` 不变），App.tsx 与 ResultPage.tsx 无需改动。

### 方案 B：推迟到非练习路由再弹

弹窗保留但只在 today/progress 页出现。不采用：仍然是要点击关闭的模态弹窗，违反约束第 18 行；且 goal 达成的瞬间反馈最有力。

### 方案 C：改 e2e 先关弹窗再点击

不采用：把缺陷写进测试基线，产品问题依旧存在。

## 具体设计

### 组件（`src/features/rewards/Celebration.tsx`）

- 移除 `role="dialog" aria-modal="true"` 与全屏背板；改为 `role="status" aria-labelledby` 的顶部 toast。
- 新增 4.2s 自动关闭：`useEffect` 在 `open` 变 true 时起 `setTimeout(() => onCloseRef.current(), 4200)`，`onClose` 存 ref 避免父组件内联回调重建导致计时器重置。
- 保留 Esc 关闭与 × 按钮（提前关闭仍是可选项，不是必经路径）。
- 卡片内容精简为横向布局：小圆章 ✓ + 标题/副文 + ×；移除 eyebrow 与「好的，歇一下」主按钮。
- 彩带逻辑不变：`open=false` 后再停留 2.8s。

### 样式（`src/app/styles.css`）

- 删除 `.celebration-overlay`、`.celebration-card .eyebrow`、`.celebration-card h2`、`.celebration-card .primary`。
- 新增 `.celebration-toast`（`top: 88px` 于 topbar 之下、水平居中、`pointer-events: none`、`width: min(400px, calc(100vw - 28px))`）。
- `.celebration-card` 改横向 flex、`pointer-events: auto`；`.celebration-seal` 缩为 40px；新增 `.celebration-body`。

## 受影响文件

- `src/features/rewards/Celebration.tsx`（重写渲染结构 + 自动关闭）
- `src/app/styles.css`（toast 化）
- `tests/ui/celebration.test.tsx`（断言从 role=dialog 改为非阻塞语义 + 自动关闭 + Esc/×）
- `docs/superpowers/specs|tasks`（本工单）

`src/app/App.tsx`、`src/features/practice/ResultPage.tsx` 不改（组件 API 不变）。

## 验收标准

- [ ] `tests/ui/celebration.test.tsx`：open 时存在 `role="status"` 且无 `aria-modal`；4.2s 后自动调用 `onClose`；Esc 与 × 立即调用 `onClose`；`open=false` 后彩带再停留 2.8s。
- [ ] 全量 `npm test -- --run` 通过。
- [ ] `npx playwright test`（4 个 project）0 failed，尤其上述 3 个用例。
- [ ] 练习中 goal-met toast 出现时，「看看本轮收获」「下一词」无需等待即可点击。

## 已知取舍

- goal-met toast 与 ResultPage 徽章 toast 可能在极短时间内（≤4.2s）同位叠放，属瞬时视觉重叠，自动消失，不阻塞交互；不做去重编排（避免引入全局状态）。

## 回滚

单提交 revert 即可；无数据、无 API 变化。
