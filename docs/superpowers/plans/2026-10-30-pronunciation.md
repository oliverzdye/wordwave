# 练习卡片发音支持 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在提示和作答反馈阶段为当前单词提供可重复的英文发音，并在用户点击提示后自动朗读一次。

**Architecture:** 新增一个无副作用的 `speakEnglish` 工具，集中处理浏览器语音 API 是否可用、取消旧语音和英文语音参数。`PracticePage` 在提示保存成功后调用它，`AnswerFeedback` 通过传入的回调显示统一的小喇叭按钮；语音不可用时按钮隐藏，练习流程不受影响。

**Tech Stack:** React 19、TypeScript、Vitest、Testing Library、浏览器 Web Speech API、lucide-react。

**Spec:** `docs/superpowers/specs/2026-10-30-pronunciation-design.md`

## Global Constraints

- 使用浏览器内置 Web Speech API，不新增音频文件、音频 URL 或数据库字段。
- 点击“给我一点提示”后只自动朗读一次；反馈区的朗读只由用户点击小喇叭触发。
- 语音 API 不存在或调用失败时，作答、保存、下一词和统计行为保持不变。
- 朗读按钮必须提供明确的无障碍名称；朗读正确答案时不要求先显示英文答案。

## Review Focus

- `speechSynthesis` 或 `SpeechSynthesisUtterance` 不存在：练习仍可提交，按钮不阻塞页面。测试归 Task 1。
- 连续快速点击喇叭：旧语音应被取消，只保留最新一次朗读。测试归 Task 1。
- 提示保存失败：不应在提示未保存时误触发自动朗读。测试归 Task 2。
- 作答未查看答案：反馈区仍可朗读正确答案，但不能因此把英文文本直接展示出来。测试归 Task 2。
- 反馈切换到下一词：旧反馈按钮和旧语音状态不能污染下一张卡片。测试归 Task 2。

### Task 1: 新增浏览器朗读工具

**Files:**
- Create: `src/learning/speech.ts`
- Test: `tests/unit/speech.test.ts`

**Interfaces:**
- Produces `canSpeakEnglish(): boolean` and `speakEnglish(text: string): boolean` for practice UI.
- `speakEnglish` uses `SpeechSynthesisUtterance`, sets `lang` to `en-US`, sets `rate` to `0.9`, calls `speechSynthesis.cancel()` before `speechSynthesis.speak()`, and returns `false` for unsupported or throwing environments.

- [ ] **Step 1: Write the failing tests**
  - `canSpeakEnglish` returns false when either browser speech API is unavailable.
  - `speakEnglish("apple")` creates an utterance with `text === "apple"`, `lang === "en-US"`, `rate === 0.9`, cancels queued speech, then speaks it.
  - `speakEnglish` returns false and does not throw when `speak` raises an exception.
- [ ] **Step 2: Run `npm test -- --run tests/unit/speech.test.ts` and verify the tests fail because `src/learning/speech.ts` does not exist.**
- [ ] **Step 3: Implement `canSpeakEnglish` and `speakEnglish` in `src/learning/speech.ts` with guarded global access and a `try/catch` around utterance creation and playback.**
- [ ] **Step 4: Run `npm test -- --run tests/unit/speech.test.ts` and verify all speech utility tests pass.**

### Task 2: 接入提示自动朗读和作答反馈小喇叭

**Files:**
- Modify: `src/features/practice/PracticePage.tsx:1-365`
- Modify: `src/features/practice/AnswerFeedback.tsx:1-95`
- Test: `tests/ui/practice.test.tsx`

**Interfaces:**
- Consumes `canSpeakEnglish` and `speakEnglish` from Task 1.
- `AnswerFeedback` receives an `onSpeak?: () => void` callback; it renders a speaker button whenever an attempt exists and `canSpeakEnglish()` is true, while showing `.answer-word` only when `revealed` is true.

- [ ] **Step 1: Add a failing UI regression test** named `提示后自动朗读，作答反馈可以重复朗读`.
  - Stub `speechSynthesis` and `SpeechSynthesisUtterance` with spies.
  - Start a practice card, click `给我一点提示`, wait for the first-letter hint, and assert one speech call for `apple`.
  - Submit `apple`, click `朗读正确答案`, and assert a second speech call without requiring the answer text to be visible before the click.
- [ ] **Step 2: Add a failing UI regression test** named `没有浏览器朗读能力时仍可完成作答`.
  - Remove or stub both speech globals as unavailable, submit `apple`, and assert the normal success feedback and next-word control remain usable; assert no speaker button is rendered.
- [ ] **Step 3: Run `npm test -- --run tests/ui/practice.test.tsx` and verify the new assertions fail before the integration changes.**
- [ ] **Step 4: Update the hint handler in `PracticePage.tsx` so it calls `onSave(reduceSession(...))` first and then `speakEnglish(entry.english)` inside the same successful save callback; pass `onSpeak={() => speakEnglish(entry.english)}` to `AnswerFeedback`.**
- [ ] **Step 5: Refactor `AnswerFeedback.tsx` to use the speech utility instead of constructing `SpeechSynthesisUtterance` inline; render the existing answer text only when revealed and render the accessible `朗读正确答案` button for every feedback state where speech is supported.**
- [ ] **Step 6: Run `npm test -- --run tests/ui/practice.test.tsx` and verify the new tests plus existing practice tests pass.**

### Task 3: 调整发音按钮布局并完成回归验证

**Files:**
- Modify: `src/app/styles.css:1163-1252`
- Test: `tests/e2e/learning.spec.ts` (only if the existing browser flow needs an accessibility assertion)

**Interfaces:**
- Consumes the existing `.answer-line` and `.icon-button` styling; no new persisted state.

- [ ] **Step 1: Add or update a browser-facing assertion that `朗读正确答案` is visible after a normal answer and after an incorrect answer, without requiring the answer text to be visible.**
- [ ] **Step 2: Add CSS for a stable `.feedback-audio`/`.answer-line` layout so the speaker remains a 44px hit target, does not overflow long words or narrow mobile cards, and keeps the current feedback visual hierarchy.**
- [ ] **Step 3: Run the focused E2E test with Chrome and confirm no console errors, no horizontal overflow, and the speaker button can be clicked.**
- [ ] **Step 4: Run the complete verification suite: `npm test`, `npm run build`, and the relevant Chrome E2E tests. Record any pre-existing unrelated failures separately.**

