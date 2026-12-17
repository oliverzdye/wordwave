# 目标庆祝层非阻塞化 — Task List

**Spec:** `docs/superpowers/specs/2026-11-02-goal-celebration-nonblocking-design.md`

## Global Constraints

- 庆祝层不得使用 `role="dialog" aria-modal="true"` 全屏弹窗。
- 庆祝层必须自动结束，不遮挡输入区和主要按钮。
- 组件 API（`open/title/subtitle/onClose`）不变；App.tsx / ResultPage.tsx 不改。

---

- [x] **Task 1: 失败测试先行**：重写 `tests/ui/celebration.test.tsx` —— 断言 `role="status"` 且无 `aria-modal`、4.2s 自动 `onClose`、Esc/× 立即 `onClose`、`open=false` 后彩带停留 2.8s；运行确认失败。→ 通过：实现前 `getByRole("status")` 找不到元素，按预期失败。
- [x] **Task 2: 实现**：重写 `src/features/rewards/Celebration.tsx`（toast 结构 + `onCloseRef` 自动关闭 4.2s）；`src/app/styles.css` 删 overlay/旧卡片规则，增 `.celebration-toast` / `.celebration-body`，改 `.celebration-card` / `.celebration-seal` / `.celebration-close`。→ 通过：组件测试 2/2 绿。
- [x] **Task 3: 全量单元/UI 测试**：`npm test -- --run` 全绿。→ 通过：123 passed / 1 failed 为已知 flaky 的 settings 6000 条导入用例，单独复跑 5/5 绿，非本次回归。
- [x] **Task 4: e2e**：先跑 3 个原失败用例（chrome-desktop + chrome-mobile），再全量 4 project 确认 0 failed。→ 通过：
  - 弹窗阻塞解除后，journey:16 与 journey:171 的失败点后移，暴露出 1702d14 新行为与旧断言的两处冲突（非产品缺陷）：
    - journey:16 末尾断言「继续练习 toHaveCount(0)」与目标达成后首页新增的额外练习入口冲突（`TodayPage.tsx` completed && canContinue 分支，符合 2026-11-02 selection-daily-growth 已确认口径「允许重复出词的额外练习」）。已改为：点击「继续练习」应直接开始新一轮练习。
    - journey:171 期望旧文案「这是另一种正确表达」，1702d14 已将其改为「意思拼对了，再看一眼课本写法，掌握得更完整。」（`encouragement.ts:73`），同义表达判对的行为本身保留。已更新断言为新文案。
  - journey.spec.ts 在 chrome-desktop + chrome-mobile 12/12 全绿；全量 4 project：42 passed / 6 skipped（firefox 既有跳过）/ **0 failed**。
- [x] **Task 5: 发布**：提交（代码 + 工单文档）、push、`vercel --prod`、线上校验（新 chunk hash + `celebration-toast` 在产物中）。→ 见提交与部署记录。
