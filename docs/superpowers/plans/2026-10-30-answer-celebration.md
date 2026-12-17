# 答对即时庆祝反馈 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在独立拼对后提供短暂、明显但不打断练习的庆祝反馈，让用户清楚感受到答对、XP 奖励和连击增长。

**Architecture:** 新增无状态 `AnswerCelebration` 展示组件，由 `AnswerFeedback` 根据现有 `feedbackCopy` 和 `computeCombo` 结果决定是否渲染。庆祝层只使用 CSS 动画和现有奖励数据，不改变答题、XP 或持久化逻辑；反馈卡继续保留可访问的文字奖励，确保减少动态效果时信息仍完整。

**Tech Stack:** React 19、TypeScript、CSS、Vitest、Testing Library、Playwright、lucide-react。

**Spec:** `docs/superpowers/specs/2026-10-30-answer-celebration-design.md`

## Global Constraints

- 只对独立拼对触发强庆祝；提示答对、查看答案、答错和重试修正沿用温和反馈。
- 不改变现有 XP 计算、连击计算、答案展示、朗读和“下一词”操作。
- 不新增音效、网络资源或持久化字段。
- `prefers-reduced-motion: reduce` 下保留奖励文案、XP 和连击信息，关闭位移、缩放和彩纸动画。
- 庆祝层不能阻塞用户继续点击“下一词”。

## Review Focus

- 首次独立答对：出现庆祝层并显示本题 XP，反馈卡仍可继续操作；由 Task 2 的 UI 测试覆盖。
- 连续第 2、3、6、10 次独立答对：庆祝层使用当前连击与现有奖励值，不自行计算另一套 XP；由 Task 1 的组件测试和 Task 2 的集成测试覆盖。
- 借助提示或查看答案后答对：不出现强庆祝，原有“借助提示也拿下”反馈不变；由 Task 2 的 UI 测试覆盖。
- 动画关闭偏好：奖励信息仍可见且布局不溢出；由 Task 3 的 CSS/浏览器验证覆盖。
- 点击下一词：庆祝层随当前反馈卸载，不污染下一张卡片；由 Task 2 的 UI 测试覆盖。

### Task 1: 新增答对庆祝展示组件

**Files:**
- Create: `src/features/rewards/AnswerCelebration.tsx`
- Test: `tests/ui/practice.test.tsx`

**Interfaces:**
- Produces `AnswerCelebration({ combo: number; reward: number; tone: "perfect" | "combo" | "combo-max" })`.
- Renders a decorative `.answer-celebration` with `data-testid="answer-celebration"`, a short label (`答对啦` or `${combo} 连击`), and `+${reward} XP`.
- Does not own timers, session state, or XP calculations; it is removed when the feedback card unmounts.

- [x] **Step 1: Write failing UI assertions**
  - Add a test that answers `apple` independently and asserts the celebration marker, `答对啦`, and `+10 XP` are visible.
  - Add a test path that builds a second independent answer and asserts the marker shows `2 连击` while the existing feedback remains usable.

- [x] **Step 2: Run the focused practice tests and verify the new assertions fail**
  - Run `npm test -- --run tests/ui/practice.test.tsx`.
  - Expected: the existing answer feedback tests pass, while the new celebration assertions fail because no celebration component is rendered.

- [x] **Step 3: Implement `AnswerCelebration`**
  - Add the exact props and render the accessible visual labels inside a decorative wrapper; use `Sparkles` from `lucide-react` and a small set of decorative particle spans.
  - Keep the component free of timers and event handlers so it never delays submission or navigation.

- [x] **Step 4: Run the focused tests and verify the component assertions pass**
  - Run `npm test -- --run tests/ui/practice.test.tsx`.

### Task 2: 接入独立答对反馈并强化卡片视觉

**Files:**
- Modify: `src/features/practice/AnswerFeedback.tsx`
- Modify: `src/app/styles.css`
- Test: `tests/ui/practice.test.tsx`

**Interfaces:**
- Consumes `AnswerCelebration` from Task 1 and the existing `FeedbackCopy` returned by `feedbackCopy`.
- Keeps `AnswerFeedback` props unchanged and renders the celebration only when `attempt.outcome === "independent"` and `copy.reward > 0`.

- [x] **Step 1: Add failing integration assertions for non-independent answers**
  - Extend the hint-assisted answer test to assert `answer-celebration` is absent.
  - Extend the incorrect-answer/retry flow to assert the celebration is absent before and after retry correction.

- [x] **Step 2: Run the focused practice tests and verify the new assertions fail**
  - Run `npm test -- --run tests/ui/practice.test.tsx`.

- [x] **Step 3: Wire the component into `AnswerFeedback`**
  - Derive a narrow celebration tone from `copy.tone` and pass `combo.current` plus the existing `copy.reward`.
  - Keep the current title, subtitle, answer reveal, speaker button, retry form, and reward badge intact.

- [x] **Step 4: Add visual treatment in `styles.css`**
  - Add a high-contrast green/gold celebration pill with one-shot pop/fade animation, small particle burst, and stronger card shadows for `.feedback-perfect`, `.feedback-combo`, and `.feedback-combo-max`.
  - Add responsive placement for narrow cards and a `prefers-reduced-motion` rule that removes animation while retaining the pill and reward text.

- [x] **Step 5: Run all practice UI tests**
  - Run `npm test -- --run tests/ui/practice.test.tsx`.
  - Expected: all existing and new independent/assisted/incorrect paths pass.

### Task 3: 浏览器回归与最终验证

**Files:**
- Modify: `tests/e2e/learning.spec.ts`
- Modify: `docs/superpowers/plans/2026-10-30-answer-celebration.md`

- [x] **Step 1: Add browser-facing assertions**
  - Stub speech as the existing learning flow does, submit an independent answer, assert the celebration marker and `+10 XP`, then click “下一词” and assert the marker is gone.
  - Assert the normal assisted answer path does not render the celebration marker.

- [x] **Step 2: Run focused desktop and mobile learning E2E**
  - Run `npm run test:e2e -- --project=chrome-desktop tests/e2e/learning.spec.ts`.
  - Run `npm run test:e2e -- --project=chrome-mobile tests/e2e/learning.spec.ts`.

- [x] **Step 3: Run the complete verification suite**
  - Run `npm test`, `npm run build`, and `git diff --check`.
  - Record any pre-existing unrelated E2E failure separately; do not change its behavior as part of this feature.

- [x] **Step 4: Update this plan with completed steps and verification results**

## Verification results

- `npm test` — 22 test files, 113 tests passed.
- `npm run build` — TypeScript check and Vite production build passed. Vite emitted only the existing chunk-size advisory.
- `npm run test:e2e -- --project=chrome-desktop tests/e2e/learning.spec.ts` — 4 passed.
- `npm run test:e2e -- --project=chrome-mobile tests/e2e/learning.spec.ts` — 4 passed.
- `git diff --check` — passed with no whitespace errors.
