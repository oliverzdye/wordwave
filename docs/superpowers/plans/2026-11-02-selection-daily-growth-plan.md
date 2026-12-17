# 教材切换、每日续练与成长徽章 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 修复教材/单元选择被旧请求覆盖、每日目标完成后无法继续练习的问题，并用成长等级驱动一套有图形身份的徽章展示。

**Architecture:** 保留现有 Snapshot、Repository 和学习计划结构；在 AppProvider 内串行化偏好写入，在 plans.ts 增加当前单元的额外练习计划生成函数；在 rewards.ts 增加纯函数成长等级模型，徽章只增加展示元数据，BadgesList/ProgressPage 负责渲染。

**Tech Stack:** React 19、TypeScript、Vitest、Testing Library、Vite、Lucide React、IndexedDB Repository。

**Spec:** `docs/superpowers/specs/2026-11-02-selection-daily-growth-design.md`

## Global Constraints

- 每日目标仍为 5/10/15；额外练习不改变 `goalMetDates` 的完成判定。
- “继续练习”允许当前单元重复出词，今日进度可显示超过目标，例如 `15 / 10`。
- 成长等级只作徽章分类展示，不作为解锁门槛；最高等级显示“大树 · 已满级”。
- 不新增图片资源，不改变备份格式，不改复习算法和既有 XP 数值规则。

## Review Focus

- 教材 A → B 快速切换时旧异步写入不能覆盖最后选择；由 Task 1 的并发偏好测试覆盖。
- 从教材页切换单元后回到“今天”必须保持新单元；由 Task 1 的 UI 测试覆盖。
- 已达成每日目标仍能创建新的当前单元练习，且目标完成日期只存在一份；由 Task 2 的计划和 UI 测试覆盖。
- 当前单元为空或没有词表时不能创建空练习；由 Task 2 的边界测试覆盖。
- 0 XP、等级边界、最高等级和未解锁徽章的视觉状态必须稳定；由 Task 3 的纯函数和 UI 测试覆盖。

### Task 1: 串行化教材/单元选择

**Files:**

- Modify: `src/app/AppProvider.tsx`（偏好持久化入口）
- Modify: `src/features/library/WordList.tsx`（统一选择写入）
- Test: `tests/ui/selection-start.test.tsx`
- Test: `tests/unit/journey-storage.test.ts`

**Interfaces:**

- Produces: `preferences(value)` 按调用顺序完成持久化，内存快照始终反映最后一次调用。

- [ ] **Step 1: 写并发偏好写入的失败测试**：让 Repository 的 `patchPreferences` 延迟返回，连续提交教材 A、教材 B，断言最终快照为 B。
- [ ] **Step 2: 运行目标测试确认失败**：`npm test -- --run tests/unit/journey-storage.test.ts tests/ui/selection-start.test.tsx`。
- [ ] **Step 3: 在 `AppProvider.tsx` 增加偏好写入队列**：用 Promise 链或等价串行器保证每次 `patchPreferences` 按调用顺序完成，同时保留 selection draft 和错误处理。
- [ ] **Step 4: 在 `WordList.tsx` 收敛入口**：挂载时只为无效单元补一次默认选择；单元按钮和“开始练习”复用同一个 `preferences` 调用，不再产生重复的竞态写入。
- [ ] **Step 5: 增加教材 A → B、单元切换后回到今天的 UI 断言**。
- [ ] **Step 6: 运行 Task 1 测试确认通过**。

### Task 2: 每日目标后的继续练习

**Files:**

- Modify: `src/learning/plans.ts`
- Modify: `src/app/AppProvider.tsx`
- Modify: `src/features/today/TodayPage.tsx`
- Test: `tests/unit/journey.test.ts`
- Test: `tests/ui/journey.test.tsx`

**Interfaces:**

- Produces: `extraPracticeGroups(data: Snapshot, lexicons: Lexicon[], today?: string): WordGroup[]`，使用当前选中教材/单元、词类偏好和打乱偏好生成普通练习词组，允许重复历史词。
- Consumes: 现有 `start(groups, { kind: "course", title: "继续练习" })`。

- [ ] **Step 1: 写失败单元测试**：目标完成后 `extraPracticeGroups` 返回当前单元词组；无选中教材、无对应单元时返回空数组；允许返回已作答词。
- [ ] **Step 2: 运行目标测试确认失败**：`npm test -- --run tests/unit/journey.test.ts`。
- [ ] **Step 3: 实现 `extraPracticeGroups`**：从当前可见 lexicon 找到选中教材与单元，按 `includeKinds` 过滤，按 `shuffle` 决定顺序，返回当前单元所有匹配 entry 分组。
- [ ] **Step 4: 在 AppProvider 暴露 `startExtraPractice`**：调用 `extraPracticeGroups`，无词时回到 today 并设置清晰提示；有词时创建 course 计划，不调用 dailySelection，不修改 rewards。
- [ ] **Step 5: 在 TodayPage 增加完成目标后的“继续练习”按钮**：仅在 `completed` 且当前单元存在词时显示；`doneCount` 继续按现有逻辑累计，因此可显示 `15 / 10`。
- [ ] **Step 6: 增加完成目标后进入练习、目标完成日期不重复写入的 UI/单元测试**。
- [ ] **Step 7: 运行 Task 2 测试确认通过**。

### Task 3: 成长等级和图形徽章

**Files:**

- Modify: `src/learning/rewards.ts`
- Modify: `src/features/rewards/BadgesList.tsx`
- Modify: `src/features/progress/ProgressPage.tsx`
- Modify: `src/app/styles.css`
- Test: `tests/unit/encouragement.test.ts` 或新增 `tests/unit/rewards.test.ts`
- Test: `tests/ui/journey.test.tsx` 或新增 `tests/ui/badges.test.tsx`

**Interfaces:**

- Produces: `growthLevelForXp(xp: number): GrowthLevel`，等级边界为 0/100/300/700 XP；返回 id、name、minXp、nextXp、progress、color；大树返回 `nextXp: null`、`progress: 1`。
- Produces: `Badge` 增加 `level: GrowthLevelId`、`icon: BadgeIcon`，不改变既有 id、name、description、progress、unlocked。

- [ ] **Step 1: 写成长等级边界和徽章元数据失败测试**：断言 0、99、100、299、300、699、700 XP 的等级，以及最高等级已满；断言每枚徽章有合法等级和图形类型。
- [ ] **Step 2: 运行目标测试确认失败**。
- [ ] **Step 3: 在 rewards.ts 实现成长等级纯函数并给 BADGE_DEFS 增加 level/icon**：等级只影响展示，不参与 `unlocked` 判定。
- [ ] **Step 4: 重做 BadgesList**：显示当前等级、XP 到下一等级进度；用 Lucide 图标和 CSS 圆章渲染已解锁/未解锁徽章，显示所属成长等级文案。
- [ ] **Step 5: 在 ProgressPage 传入 growth level summary，并保持现有统计内容不变**。
- [ ] **Step 6: 增加进步页徽章图形和“大树 · 已满级” UI 断言**。
- [ ] **Step 7: 运行 Task 3 测试确认通过**。

### Task 4: 全量验证与发布前复查

**Files:**

- Modify: only files required by failing checks.

- [ ] **Step 1: 运行格式化**：`npx prettier --write` 处理本轮修改文件。
- [ ] **Step 2: 运行全量单元/UI 测试**：`npm test -- --run`，全部通过。
- [ ] **Step 3: 运行生产构建**：`npm run build`。
- [ ] **Step 4: 运行 `git diff --check` 并检查测试生成物污染**。
- [ ] **Step 5: 复查三条验收路径：教材切换、目标后续练、成长徽章展示。`
