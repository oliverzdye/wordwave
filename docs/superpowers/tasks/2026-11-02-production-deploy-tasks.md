# 生产部署：把最新版 WordSlash 上线 — Task List

**Goal:** 把 commit `1702d14` 发布到 `https://wordslash-ashy.vercel.app`，并验证线上 bundle 含 Supabase 与新文案。

**Spec:** `docs/superpowers/specs/2026-11-02-production-deploy-design.md`

## Global Constraints

- 本轮**不修改任何产品代码**（`src/**`、`tests/**` 一律不动）。
- 不提交 `docs/acceptance/screenshots/*.png`（测试产物 churn）与 `codex-desktop-retry-main/`（无关项目）。
- 部署必须用 `vercel --prod`（push 不触发部署）。
- 部署后必须逐条核对 spec 的验收标准，任一不匹配即判失败。

## Review Focus

- 线上 bundle 必须含 `ptbljojvnagyqpgiwdsj.supabase.co` / `eyJhbGciOiJIUzI1NiI` / `GoTrueClient`，证明 Supabase 未被 tree-shake。
- 线上 bundle 必须含新文案「当前无法启用离线缓存，联网后仍可正常练习。」，证明 PWA Bug 修复已上线。
- 3 个 pre-existing e2e 失败只报告、不在本轮修复。

---

### Task 1: 发布前本地验证

**Files:**
- Read: `package.json`、`vercel.json`、`.vercel/project.json`
- Verify: `src/storage/supabase.ts`（确认 env 读取路径）

- [x] **Step 1: 运行生产构建**：`npm run build`（含 `tsc --noEmit`），确认无类型错误、无构建失败。→ 通过：`index-BgYogsLW.js` 634.85 kB，构建耗时 222ms。
- [x] **Step 2: 确认本地 bundle 含 Supabase 标记**：在 `dist/assets/*.js` 中检索 `supabase.co`、`eyJhbGciOiJIUzI1NiI`、`GoTrueClient`，三项均应命中。→ 通过：分别命中 2 / 1 / 3 次；`ptbljojvnagyqpgiwdsj.supabase.co` 命中 1 次；新文案「当前无法启用离线缓存，联网后仍可正常练习。」命中 1 次。
- [x] **Step 3: 确认 Vercel 环境变量齐备**：`vercel env ls` 显示 `VITE_SUPABASE_URL` 与 `VITE_SUPABASE_ANON_KEY` 均覆盖 Development/Preview/Production。→ 通过：两个变量各覆盖三环境。
- [x] **Step 4: 确认工作区状态**：`git status --short` 中仅有 `docs/acceptance/screenshots/*.png` 修改与 `codex-desktop-retry-main/` untracked。→ 通过：无其他改动。

### Task 2: 推送代码

**Files:**
- Modify: 无（仅 git ref 更新）

- [x] **Step 1: 确认待推送范围**：`git log --oneline origin/main..HEAD` 应只有 `1702d14`。→ 通过：仅 `1702d14`。
- [x] **Step 2: 推送**：`git push origin main`。→ 输出 `Everything up-to-date`（该提交在前序窗口已推送）；`git ls-remote origin refs/heads/main` 复核远端确为 `1702d149b879ada828b4304210e4cb5f8d7f199f`，与本地 HEAD 一致。
- [x] **Step 3: 复核**：`git log origin/main -1` 显示 `1702d14`。

### Task 3: 生产部署

**Files:**
- Read: `vercel.json`（部署契约，部署过程只读不改）

- [x] **Step 1: 执行生产部署**：`vercel --prod`，等待输出 Ready 与 deployment URL。→ 通过：线上构建 `tsc --noEmit && vite build` 成功，产物 `dist/assets/index-BgYogsLW.js` 634.85 kB。
- [x] **Step 2: 记录 deployment URL 与状态**，供回滚使用。→ Deployment URL：`https://wordslash-8u2w0ulup-oliveryes-projects.vercel.app`；生产别名已切换：`Aliased: https://wordslash-ashy.vercel.app`。

### Task 4: 线上校验

**Files:**
- 无（只读线上产物）

- [x] **Step 1: 抓取线上 HTML**：`curl -s https://wordslash-ashy.vercel.app/`，确认 HTTP 200 并提取主 JS chunk 路径。→ 通过：HTTP 200 / 937 bytes，主 chunk `/assets/index-BgYogsLW.js`，CSS `/assets/index-1k_cFBAE.css`。
- [x] **Step 2: 下载主 chunk 并检索 Supabase 标记**：断言含 `ptbljojvnagyqpgiwdsj.supabase.co`、`eyJhbGciOiJIUzI1NiI`、`GoTrueClient`。→ 通过：`supabase.co` 2 次、`eyJhbGciOiJIUzI1NiI` 1 次、`GoTrueClient` 3 次、`ptbljojvnagyqpgiwdsj.supabase.co` 1 次。**关键结论：生产环境缺失 `VITE_SUPABASE_ANON_KEY` 导致的 tree-shake 已消除，云同步不再静默失效。**
- [x] **Step 3: 检索新文案**：断言含「当前无法启用离线缓存，联网后仍可正常练习。」→ 通过：命中 1 次（新 PWA 文案已上线）；同时命中离线分支文案「暂时无法离线使用，请保持联网练习。」2 次（两条分支都在，符合预期）。
- [x] **Step 4: 记录线上 bundle 体积**并与本地 634.85 kB 对比。→ 通过：线上 634856 bytes，与本地 `dist/assets/index-BgYogsLW.js` 634856 bytes **逐字节一致**，不再是此前 419 kB 的缩水版。
- [x] **Step 5: 校验静态资源**：`/sw.js`、`/manifest.webmanifest`、`/lexicons/catalog.json` 均返回 200，且 `sw.js` / `manifest.webmanifest` 响应头含 `Cache-Control: no-cache, must-revalidate`。→ 通过：`/sw.js` 200/1642B + `no-cache, must-revalidate`；`/manifest.webmanifest` 200/526B + `no-cache, must-revalidate`；`/lexicons/catalog.json` 200/4279B + `no-cache, must-revalidate`；`/workbox-9c191d2f.js` 200/15112B；`/assets/index-BgYogsLW.js` 为 `public, max-age=31536000, immutable`。

### Task 5: 清理与收尾

**Files:**
- Modify: 无

- [x] **Step 1: 移除基线 worktree**：`git worktree remove /private/tmp/wordslash-baseline`（必要时加 `--force`），再 `git worktree prune`。→ 通过：无残留，命令静默成功。
- [x] **Step 2: 复核**：`git worktree list` 只剩主工作区。→ 通过：仅 `/Users/xiezhengdong/Documents/WordSlash 1702d14 [main]`。
- [x] **Step 3: 汇报**：给出线上地址、部署 URL、校验结论；并单独列出 3 个 pre-existing e2e 失败（goal-met Celebration 弹窗遮挡「看看本轮收获」按钮，违反 `docs/superpowers/specs/2026-10-30-answer-celebration-design.md:18,32` 与 `docs/superpowers/plans/2026-10-30-answer-celebration.md:19` 的「庆祝层不阻塞」约束），说明其非本次引入、需另开工单。

### 补充记录

- 部署后另提一次 docs 提交 `20add55 docs: add production deployment spec and task checklist`，仅包含本 spec 与本任务清单（`docs/` 已被 `.vercelignore` 排除），**不影响线上产物**：线上运行的仍是 `1702d14` 的应用代码。
- `docs/acceptance/screenshots/*.png` 14 个文件保持 modified 未提交；`codex-desktop-retry-main/` 保持 untracked 未提交 —— 符合 spec 约束。

### 线上浏览器冒烟（追加验证）

对 `https://wordslash-ashy.vercel.app` 做真实浏览器验证，5 项全过：

| 项 | 结果 | 观察 |
| --- | --- | --- |
| 1 首页渲染 | PASS | 左侧导航（今天/教材/我的进步）、"我的学习空间"标题与卡片区正常，无白屏、无 JS 崩溃 |
| 2 在线状态文案 | PASS | **未出现**橙色离线提示「暂时无法离线使用，请保持联网练习。」或「离线模式」—— 用户报告的 Bug 1 线上已修复 |
| 3 教材 → 开始练习 | PASS | 点击"教材"出现课本列表，选"三年级上册"后进入练习页，显示中文提示与输入框 |
| 4 答题与反馈 | PASS | 输入答案提交后出现反馈文案与正确答案，可点击"下一词"进入第 2 张卡片 |
| 5 控制台错误 | PASS | 全程无 console 消息，无 Supabase / auth / 网络错误，无崩溃 |
