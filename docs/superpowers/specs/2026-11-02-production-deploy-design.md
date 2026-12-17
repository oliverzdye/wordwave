# 生产部署：把最新版 WordSlash 上线

## 意图

把工作区当前积累的全部改动（两个线上 Bug 修复 + 朗读/庆祝层/成长徽章新功能）发布到生产站点 `https://wordslash-ashy.vercel.app`，并确认线上跑的是新代码、Supabase 云同步真正生效。

## 目标

- 生产站点运行 commit `1702d14` 的代码。
- 线上 bundle 里**确实包含** Supabase 客户端（不再是 tree-shake 掉的空壳）。
- 用户报告的两个 Bug 在线上生效：「联网时不再误报离线」「选 6 年级开始练习不会跳回 3 年级」。
- 部署过程可复现、可回滚（Vercel 保留上一版 deployment）。

## 非目标

- 本轮**不修改**任何产品代码，只做发布。
- 本轮**不修复** 3 个 pre-existing e2e 失败（goal-met Celebration 弹窗遮挡「看看本轮收获」按钮）。该问题在基线 `c238edf` 上同样失败，非本次引入，另开工单处理。
- 不改 Supabase Auth 的 Site URL / Redirect URLs 配置（需在 Supabase 控制台操作，不在本次范围内）。

## 约束与现状

### 已确认的环境事实

| 项 | 值 |
| --- | --- |
| Vercel 账号 | `yezhengdong-7757` |
| Vercel 项目 | `oliveryes-projects/wordslash`（`prj_k1kTxgGsG7v7VwTKitEdsJLp2ZLE`） |
| 生产域名 | `https://wordslash-ashy.vercel.app` |
| 部署方式 | **纯 CLI**（`vercel --prod`）；生产 deployment 无 `githubCommitSha`，**push 不会触发部署** |
| Vercel CLI | 50.22.1 |
| 当前分支 | `main` @ `1702d14`，`origin/main` @ `c238edf`（尚未 push） |
| Vercel 环境变量 | `VITE_SUPABASE_URL`（Development/Preview/Production）、`VITE_SUPABASE_ANON_KEY`（Development/Preview/Production）—— 均已就位 |

### 关键根因（已定位并已修复配置）

生产环境此前**缺 `VITE_SUPABASE_ANON_KEY`**。`src/storage/supabase.ts` 中 `createSupabase()` 读取 `import.meta.env.VITE_SUPABASE_ANON_KEY`，缺失时返回 `null`，导致 Vite 在构建期把整个 `@supabase/supabase-js` 模块 tree-shake 掉 —— 线上 bundle 里 `GoTrueClient` / `supabase.co` 匹配数为 **0**，体积 419 kB（本地 634 kB），**云同步在生产静默失效**。现已通过 `vercel env add` 补齐三个环境。

### 验证结论

- `npm run build` 通过。
- 单元 + UI 测试通过（`tests/ui/settings.test.tsx` 的 6000 条 attempts 导入用例在全量并行下偶发超时，单独跑 5/5 通过，属既有 flaky，非回归）。
- e2e chrome-desktop / chrome-mobile：24 passed / 6 failed / 2 skipped。6 个失败 = 3 个用例 × 2 个 project，**在基线 `c238edf` 上完全相同地失败**，确认为既有问题。

### 工作区残留

- `docs/acceptance/screenshots/*.png`（14 个）为 e2e 重跑产生的测试产物 churn，**不纳入本次发布提交**。
- `codex-desktop-retry-main/` 是与本项目无关的独立项目（Codex macOS 桌面端自动重试工具），**保持 untracked，不提交**。
- `/private/tmp/wordslash-baseline` 是本轮为做基线对照创建的 git worktree，发布后需清理。

## 采用方案

### 方案 A：CLI 直接发布当前工作区（采用）

1. `npm run build` 本地验证当前 HEAD 可构建。
2. `git push origin main` 推送 `1702d14`（保持 git 与线上代码对应，便于回滚和追溯）。
3. `vercel --prod` 触发生产部署（**这一步才真正发布**，push 不会自动部署）。
4. 拉取线上 `index.html` → 解析出实际 chunk 路径 → 下载并校验内容。
5. 清理 worktree。

优点：与现有 `vercel.json` / `.vercel/project.json` 契约完全一致，无新增配置；本地构建与线上构建同源（`npm ci` + `npm run build` + `outputDirectory: dist`）；回滚只需在 Vercel 面板 redeploy 上一版。

风险与对策：

- **风险：`.vercelignore` 未排除 `codex-desktop-retry-main/`**，CLI 上传时会把该无关目录一并打包上传。对策：本轮先确认其体积（184K）可接受且不含构建入口，不影响产物；后续单独处理其 `.gitignore` 归属。
- **风险：SW 缓存导致用户仍看到旧版本**。对策：`vercel.json` 已对 `/sw.js`、`/manifest.webmanifest`、`/lexicons/catalog.json` 设置 `no-cache, must-revalidate`，且 `sw.js` 为 `skipWaiting: false` + `clientsClaim: true`，用户下次访问会拿到新版本。
- **风险：线上构建缺环境变量**。对策：部署后按验收标准逐条校验 bundle 内容，任一不匹配即判定部署失败。

### 方案 B：只 push 依赖 Git 集成自动部署

不采用。生产 deployment 无 `githubCommitSha`，说明该项目未开启 Git 自动部署，push 不会产生任何线上变更。

### 方案 C：本地构建产物直接上传（`vercel --prebuilt`）

不采用。本地 `dist` 不带 `VITE_*` 注入的运行时差异保障，且与 CI 构建路径不一致，增加线上与本地不一致的风险。

## 具体执行步骤

1. **本地构建验证**：`npm run build`（含 `tsc --noEmit` 类型检查 + `vite build`）。
2. **推送代码**：`git push origin main` —— 只推 `1702d14` 及之前已提交的改动；不 stage `docs/acceptance/screenshots/*.png` 与 `codex-desktop-retry-main/`。
3. **生产部署**：`vercel --prod`（使用 `.vercel/project.json` 中已链接的项目）。
4. **线上校验**：
   - `curl -s https://wordslash-ashy.vercel.app/` 取 HTML → 提取 `<script type="module" src="/assets/xxx.js">` → 下载该 chunk。
   - 断言 chunk 内含 `ptbljojvnagyqpgiwdsj.supabase.co`。
   - 断言 chunk 内含 `eyJhbGciOiJIUzI1NiI`（anon key 前缀）。
   - 断言 chunk 内含 `GoTrueClient`（supabase-js 真实进入产物）。
   - 断言 chunk 内含新文案「当前无法启用离线缓存，联网后仍可正常练习。」
   - 断言站点 HTTP 200 且 `sw.js` / `manifest.webmanifest` 可访问。
   - 记录线上 bundle 体积，与本地 634 kB 对比，确认 Supabase 未被摇掉。
5. **清理**：`git worktree remove /private/tmp/wordslash-baseline`（必要时 `--force`）并 `git worktree prune`。

## 受影响文件

- `.gitignore` / `.vercelignore`：**不改**（`codex-desktop-retry-main` 的归属另议）。
- `vercel.json`：**不改**。
- `src/**`、`tests/**`：**不改**（本轮为纯发布）。

## 验收标准

- [ ] `git log origin/main -1` 显示 `1702d14 feat: add answer celebration, pronunciation and growth stages`。
- [ ] `vercel --prod` 返回 Ready 状态的生产 deployment URL。
- [ ] 线上 HTML 引用的主 JS chunk 内含 `ptbljojvnagyqpgiwdsj.supabase.co`、`eyJhbGciOiJIUzI1NiI`、`GoTrueClient` 三个标记。
- [ ] 线上主 JS chunk 内含「当前无法启用离线缓存，联网后仍可正常练习。」新文案。
- [ ] `https://wordslash-ashy.vercel.app/` 返回 200；`/sw.js`、`/manifest.webmanifest`、`/lexicons/catalog.json` 均返回 200。
- [ ] `git worktree list` 只剩主工作区一条。
- [ ] 未提交任何 `docs/acceptance/screenshots/*.png` 与 `codex-desktop-retry-main/`。

## 回滚方案

Vercel 保留历史 deployment，可在控制台将生产别名切回上一版（对应 `c238edf`）。亦可用 `vercel rollback` 或 redeploy 指定 deployment URL。本轮不改任何线上数据格式，客户端 IndexedDB 数据不受影响。

## 已确认的口径

- 本轮只发布，不修代码；3 个 pre-existing e2e 失败在发布报告中单独列出，另开工单。
- `codex-desktop-retry-main/` 保持 untracked，不进 `.gitignore` 也不进仓库（归属未定，避免擅自处理用户其他项目）。
- `docs/acceptance/screenshots/*.png` 保持工作区 modified 状态，不提交（测试产物 churn）。
