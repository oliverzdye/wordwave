# wordslash H5/PWA Implementation Plan

> 2026-10-22 最新实施：应用显示名为 WordSlash；已按用户 DOCX 导入八册 1,232 条，覆盖本文先前的待词表状态。原表版次、来源及核对记录见 `docs/content/audit.md`。面向用户的页面不展示内部来源与核验过程。

> 最新用户指示（2026-10-22）：应用更名 wordslash；停止检索教材词表，等待用户提供实际词表。先前搜索资料被用户指出不匹配，以下教材系列假设须在收到词表后重新确认。软件实现继续按已批准范围完成，内容任务暂不标记完成。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为西城区三至六年级学生实现看中文拼英文、错词复习、离线练习及本地备份的 H5/PWA，并逐册交付经过正式教材核验的词库。

**Architecture:** 单个静态 React 应用，词库、判定、复习与存储分别建立边界。学习记录保存为具有稳定 ID 的事件，复习状态由事件重建，避免导入合并时重复计数。官方内容是否开放取决于逐册审核状态，软件开发不依赖填入未经核验的词表。

**Tech Stack:** React、TypeScript、Vite；IndexedDB（idb）；Zod 校验外部数据；Vitest、fake-indexeddb、Testing Library；Playwright；vite-plugin-pwa（生成 Service Worker）。实施时验证 Node 兼容性，选择稳定版本并提交 package-lock.json，不追逐预发布版本。

**Spec:** [已批准首版设计](../specs/2026-10-22-wordsslash-design.md)。状态：用户已批准 Native 执行，正在实施。日期：2026-10-22。

## Global Constraints

- 覆盖电脑、手机浏览器 H5/PWA；免登录、本地记录＋备份。原生安装包、云同步、排行榜、聊天和付费不在首版。
- 覆盖目标为外研社《英语》（新标准）小学修订版、孙有中主编，三至六年级上下八册；具体版次逐册核验，不推断全西城区统一选用。
- “没有正式词表的分册显示内容准备中并禁用开始，不显示虚假的词数或学习进度。” 不把测试夹具、OCR 草稿或第三方整理表作为正式词库。
- “每轮默认 10 个词”；短语、戏剧扩展词和专有名词默认关闭。默认不显示字母数、不自动播放英文发音。
- “第一次提交只记录一次本题结果。” 首字母提示、查看答案均算辅助完成；重输不得覆盖首次结果；不用模糊匹配或在线 AI 判题。
- 复习间隔为“1、3、7、14、30 天”；同一天不重复推进；错误或辅助回到次日；完成 30 天间隔后的独立正确才标记掌握。
- “记录在反馈前完成本地保存”；保存失败提示并保留可导出的会话数据。备份先校验、展示摘要、确认后去重合并；不兼容文件不得修改原数据。
- “缓存更新在当前轮结束后提示”；触摸按钮至少 44px；键盘可操作、状态可播报、支持减少动态效果。
- 不分发教材整书、出版社音频和插图。软件验收与内容验收分开；八册未全部通过不得宣称完整交付。

## Review Focus

1. 中文输入法组合输入时按 Enter，不应误提交或跳题（Task 4）。
2. 双击、刷新、重复导入同一备份，不应增加答题次数或覆盖首次错误（Task 2、3）。
3. 午夜、夏令时及设备时间回退，不应提前推进复习；日期按设备本地日历，事件同时保存时间戳与本地日期（Task 2）。
4. 同一事件 ID 内容冲突、损坏词库或不兼容备份，应整批拒绝，原数据不变（Task 1、3）。
5. 离线缺词库、存储失败及练习中发现更新，应有可操作的提示，不丢当前会话（Task 3、5）。

---

## 文件边界与交付顺序

| 文件/目录 | 职责 |
| --- | --- |
| `src/content/{types,schema,catalog}.ts`、`public/lexicons/` | 词条、书目、版本、校验与内容开放条件 |
| `scripts/{validate-content,export-content}.ts`、`docs/content/` | 内容审核、可校对 CSV 导出与八册台账 |
| `src/learning/{types,answer,session,review}.ts` | 答案、会话状态、确定性复习计算 |
| `src/storage/{db,repository,backup}.ts` | IndexedDB、持久化失败回退、备份事务 |
| `src/app/`、`src/features/{library,practice,review,settings}/` | 导航和完整练习体验 |
| `src/pwa/`、`public/icons/`、`vite.config.ts` | 离线缓存、安装说明及安全更新时机 |
| `tests/unit/`、`tests/ui/`、`tests/e2e/`、`tests/fixtures/` | 领域、存储与真实浏览器测试；夹具不进入正式词库 |
| `README.md`、`docs/acceptance/` | 运行部署、测试证据、内容范围和待办 |

任务依赖为 1 → 2 → 3 → 4 → 5；Task 6 的原文核验可独立持续进行，最终验收依赖前五项。当前目录没有 Git 仓库；实施启动时初始化本地仓库与开发分支，再按任务提交。已有研究和设计文件先纳入基线，不覆盖用户文件；不自动推送、上线或创建远端仓库。

### Task 1: 可校验的教材和词库目录

**Files:** 新建 `package.json`、`package-lock.json`、`tsconfig.json`、`vite.config.ts`、`vitest.config.ts`、`index.html`、`src/main.tsx`、`.gitignore`；新建上表 content、scripts 文件与 `tests/unit/content.test.ts`、`tests/fixtures/lexicon.ts`、`public/lexicons/catalog.json`。

**Interfaces:**
- `Book`: `id, seriesId, grade: 3|4|5|6, volume: 'upper'|'lower', title, edition: string|null, isbn: string|null, readiness: 'pending'|'verified', contentVersion: string|null, lexiconUrl: string|null, sourceUrls: string[]`。正式可用书必须有明确版次、内容版本及来源；待核项不填猜测值。
- `Entry`: `id, bookId, unitId, order, english, chinese, context?, acceptedAnswers: string[], casePolicy: 'insensitive'|'exact', kind: 'word'|'phrase'|'properNoun'|'play', source: {url,page}, audit: 'draft'|'verified'`。
- `Lexicon`: `schemaVersion: 1, id, origin: 'official'|'custom', contentVersion, book: Book|null, units: {id,title,order}[], entries: Entry[]`。官方词条必须引用 book；自定义来源记用户文件名、page 可为 null，不冒充正式教材。
- `parseLexicon(input: unknown): Lexicon`；`loadCatalog(): Promise<Book[]>`；`loadLexicon(book: Book): Promise<Lexicon>`。验证报错包含可读字段位置；官方练习入口只接受全部 verified 的内容。

- [ ] 建立最小 React/TypeScript 构建与 Vitest 环境；补内容测试：重复 ID、空中文/答案、错误单元/书目引用、官方条目缺来源、错误 casing 均拒绝；待核书不能加载练习；正确自定义数据可以导入。
- [ ] 运行 `npm test -- tests/unit/content.test.ts`，确认因未实现 schema/loader 而失败。
- [ ] 实现上述 schema 和 loader，八册书目先按核查台账标为 pending；测试样例仅置于 fixtures。实现 `npm run content:check` 与 `npm run content:export`，CSV 列包含 ID、册次、单元、英文、中文、类别、来源页码、审核状态，处理引号、换行及表格公式注入。
- [ ] 运行该测试、`npm run content:check`、`npm run build`；必须通过，校验输出明确“可用 0 册”也属于如实状态，不能当作八册内容完成。
- [ ] 提交本任务文件：`git commit -m "feat: add validated textbook catalog and lexicon schema"`。

### Task 2: 拼写判定、会话与复习算法

**Files:** 新建 learning 文件、`tests/unit/{answer,session,review}.test.ts`。

**Interfaces:**
- `normalizeAnswer(value: string): string`：修剪、统一弯撇号和连续空白；不删除词内空格、连字符，不做拼写纠错。
- `gradeAnswer(entry: Entry, input: string): 'empty'|'correct'|'incorrect'`，只比较 english 与显式 acceptedAnswers，依据 casePolicy 判大小写。
- `Attempt`: `id, sessionId, entryId, lexiconId, contentVersion, answeredAt: ISOString, localDate: YYYY-MM-DD, outcome: 'independent'|'incorrect'|'assisted', answer`；不存孩子身份信息。
- `Session`: `id, lexiconId, contentVersion, queue: string[], index, answers: Attempt[], assisted: boolean, phase: 'answering'|'feedback'|'finished'`。
- `createSession(entries: Entry[], options: {shuffle:boolean; kinds: Entry['kind'][]}, rng?:()=>number): Session[]`：按选择分成每轮最多 10 词，无重复漏词；rng 可注入。`reduceSession(session, action: {type:'hint'}|{type:'submit',attempt:Attempt}|{type:'next'}): Session`；同题重复提交无效。
- `ReviewState`: `entryId, stage: 0|1|2|3|4|5, dueDate: string|null, lastAdvancedDate: string|null, mistakes: number, mastered: boolean`。
- `projectReview(attempts: Attempt[]): Record<string,ReviewState>`、`isDue(state: ReviewState, today: string): boolean`，以稳定 entryId 分组，按 answeredAt、id 排序计算，去重事件。实际条目 ID 含词库命名空间。

- [ ] 写失败测试：`'  Apple  '` 可接受普通 apple；`i` 不接受 exact 的 I；明确变体 color/colour 可接受但 colur 不行；smart apostrophe 与重复空格归一；空输入不生成 Attempt；提示后正确是 assisted；错后重输/双提交保持首次 incorrect；21 词分为 10/10/1 且集合相等。
- [ ] 写复习失败测试：2026-10-22 首次独立正确 → 10-23；10-23 正确 → 10-26；后续按 7/14/30 天推进，第六次达期正确掌握；提前或同日正确不提前推进；任何错误/辅助回次日；日期回退不缩短已有未来 dueDate；跨月、闰日和夏令时使用日历加天而非 24 小时毫秒。
- [ ] 运行 `npm test -- tests/unit/answer.test.ts tests/unit/session.test.ts tests/unit/review.test.ts`，确认失败后实现纯函数。错误重置 stage=0；只有达到 dueDate 且晚于 lastAdvancedDate 的独立正确才前进一步；新词首次正确进入 stage=1。辅助/错误次数单独统计，mistakes 只累计 incorrect。
- [ ] 运行相同测试，全部通过；记录本地日期是设备时间、离线无法验证真实时钟的边界。
- [ ] 提交：`git commit -m "feat: implement spelling sessions and spaced review"`。

### Task 3: 本地记录、恢复与自定义词库

**Files:** 新建 storage 文件、`tests/unit/{repository,backup}.test.ts`。

**Interfaces:**
- `Snapshot`: `attempts: Attempt[], sessions: Session[], customLexicons: Lexicon[], preferences: {selectedBookId:string|null; includeKinds:Entry['kind'][]; shuffle:boolean}`。
- `Repository`: `read(): Promise<Snapshot>`、`saveAttempt(attempt: Attempt, session: Session): Promise<{durable:boolean}>`、`saveSession(session:Session): Promise<{durable:boolean}>`、`savePreferences(value: Snapshot['preferences']): Promise<{durable:boolean}>`、`importLexicon(lexicon: Lexicon): Promise<{durable:boolean}>`、`mergeBackup(backup: Backup): Promise<{durable:boolean}>`、`clear(): Promise<void>`；`openRepository(): Promise<Repository>`。
- `Backup`: `format:'wordsslash-backup', schemaVersion:1, exportedAt:string, data:Snapshot`；`serializeBackup(snapshot:Snapshot): string`；`parseBackup(json:string): Backup`；`summarizeBackup(backup:Backup): {attempts:number;sessions:number;lexicons:number}`。
- IndexedDB stores 为 attempts、sessions、lexicons、settings；答题事件与会话位置在同一事务写入。内存回退由 Repository 封装，read/导出同时包含未持久化事件，durable=false 明确通知界面。

- [ ] 写失败测试：保存后重新打开库可读；同一 attempt.id 重复写入一次；事务失败时会话位置与事件不出现半保存；存储不可用时返回 durable=false 且可导出；刷新恢复反馈页不会重记。
- [ ] 写备份失败测试：导出→导入等价；重复导入零新增；非法 JSON、未知版本、重复 ID 内容冲突或悬空会话引用整批拒绝且现有 snapshot 不变；自定义词库 schema 校验及 ID 命名空间隔离；限制输入文件 5 MiB，超限直接报错。
- [ ] 运行 `npm test -- tests/unit/repository.test.ts tests/unit/backup.test.ts` 确认失败，再实现事务、合并和内存回退。备份验证只接受枚举字段及规定类型，不合并任意对象属性；未知正式词库的历史事件保留但不生成无法加载的题目。
- [ ] 重跑并通过；实现浏览器下载 JSON，不将记录发送到网络；合并会话以已有本机会话为准，外部进行中会话仅保留历史，不自动切换当前练习。
- [ ] 提交：`git commit -m "feat: persist progress and validate local backups"`。

### Task 4: 电脑和手机完整学习流程

**Files:** 新建 `src/app/{App,AppProvider}.tsx`、`src/app/styles.css`；`src/features/library/{LibraryPage,WordList}.tsx`；`src/features/practice/{PracticePage,ResultPage,AnswerFeedback}.tsx`；`src/features/review/ReviewPage.tsx`；`src/features/settings/SettingsPage.tsx`；`tests/ui/{practice,settings,library}.test.tsx`。

**Interfaces:** `AppProvider` 注入 Repository、书目 loader；导航使用 hash 路由（首页/词表/练习/结果/复习/设置），兼容静态托管刷新。PracticePage 消费 Task 2 reducer 与 Task 3 saveAttempt；提交时锁定按钮，等待持久化结果后显示反馈。所有业务状态通过 provider 提供，页面不直接操作 IndexedDB。

- [ ] 写失败交互测试：待核书显示“内容准备中”且按钮禁用；自定义词库独立标签；隐藏默认英文答案/字母数；输入法 isComposing Enter 不提交；普通 Enter 提交后下一次 Enter 才前进；hint/reveal → assisted；save 未 resolve 前不呈现答对反馈；错误练习性重输不变更统计。
- [ ] 写设置/结果测试：导入先展示摘要，取消不修改、确认才合并；清空需要二次确认；结果展示首次独立正确/辅助/错误；再练错词、下一轮都使用正确集合；今日完成量来自去重事件。
- [ ] 运行 `npm test -- tests/ui` 确认失败，再按已批准暖白/深色/绿色/橙色设计实现页面。桌面侧导航、手机底导航；练习聚焦单题；输入关闭 autocorrect、autocapitalize、spellcheck。反馈含文字与差异标注，不依赖颜色。发音只在揭示后经用户点击触发，无 voice 时不影响流程。
- [ ] 通过 UI 测试，手检键盘焦点、aria-live、44px 按钮、reduce-motion；保留正在进行会话，离开练习再返回可继续；无词库时给出自定义词库导入入口，不用演示内容冒充教材。
- [ ] 提交：`git commit -m "feat: build responsive spelling and review flows"`。

### Task 5: 离线 PWA、浏览器验收与更新

**Files:** 新建 `src/pwa/{register,cache}.ts`、`src/pwa/PwaStatus.tsx`、`public/icons/{icon-192,icon-512,maskable-512}.png`、`playwright.config.ts`、`tests/e2e/{learning,offline,backup}.spec.ts`；修改 `vite.config.ts`、`src/app/App.tsx`；新建 `README.md`。

**Interfaces:** `registerPwa(onUpdateReady:()=>void): Promise<{applyUpdate():Promise<void>}>`；`cacheLexicon(book:Book):Promise<void>`；`hasCachedLexicon(book:Book):Promise<boolean>`。词库 URL 包含 contentVersion，先下载解析校验成功再标记可离线；PWA 更新只在无进行中会话时由用户应用。

- [ ] 写浏览器失败场景：生产 preview 首次联网→导入自定义测试词库→完成练习→离线刷新继续→重开记录存在；离线未缓存书目清楚提示；进行中检测更新不 reload；结果页接受更新后记录完整。
- [ ] 写真实浏览器流程：390×844 手机和 1440×900 桌面完整选词库/单元→答错→查看→下一题→结果→错词重练→备份恢复；Chromium/Firefox/WebKit 均跑核心流程，PWA 离线以 Chromium 验证。夹具经自定义入口导入，不打包进生产官方内容。
- [ ] 运行 `npm run test:e2e` 确认功能性失败后实现缓存与更新；manifest 含名称、start_url、scope、standalone、主题色、普通及 maskable 图标。提供 iOS 分享添加、Android/桌面浏览器安装说明；安装不支持时仍可普通浏览器使用。
- [ ] 运行 `npm test`、`npm run build`、`npm run test:e2e`，保存截图与测试摘要；查看 320/390/768/1440 宽度的滚动溢出、焦点与控制台；真实手机软键盘不能用桌面模拟替代，未有实机证据则列待验收。
- [ ] 写 README 运行、静态部署 HTTPS、PWA 更新、本地数据风险与备份方式；开发预览仅本地启动并提供访问地址。提交：`git commit -m "feat: add offline PWA and browser acceptance coverage"`。

### Task 6: 八册词表逐册交付与最终审阅

**Files:** 更新 `docs/research/{2026-10-22-xicheng-textbooks.md,source-candidates.json}`；新建 `docs/content/audit.md`、`docs/content/<book-id>.csv`；核验完成后新建 `public/lexicons/<book-id>/<content-version>.json` 并更新 catalog；新建 `docs/acceptance/2026-10-22-status.md`。

**Interfaces:** 使用 Task 1 Book/Entry/Lexicon；稳定 ID 格式为 `<series-edition>:<grade-volume>:<unit>:<entry-key>`，不能用英文字符串或会变化的数组序号单独作主键；同义项不同单元分别建条目，修订时保留原 ID，换版明确另建 series-edition。

- [ ] 在台账为八册各建一行，记录正式来源、版权页版次/ISBN、词表原页、单元、单词/短语/专名/戏剧词数量、唯一词形数、审核结论；未知数填“未核实”。国家平台年度标签仅记平台元数据，不当版次。
- [ ] 先核三上，再逐册获取正式原文；通过公开资源或正常已授权访问取得，遇登录限制不猜私有资源替代地址。确需用户书页时一次说明需要版权页、目录、词表，不让用户手工整理。未拿到原页的分册保持 pending。
- [ ] 按原页录入草稿并二次逐条比对：词形/单元/中文/词组边界/大小写/接受变体/来源页码；消除双栏 OCR 乱序。自行补充的中文语境与教材正文区分。将逐词差异清单清零才标记 verified；不以脚本通过替代人工核对。
- [ ] 对每册执行 `npm run content:check` 和 `npm run content:export`；核对 JSON/CSV 数量一致及来源可追溯，记录 checksum；有真实可用书后再跑一轮使用该书的浏览器验收。课标 505 词只做另表覆盖分析，未完成覆盖分析不影响已经核实的教材来源判定。
- [ ] 完成整体验收与一次独立代码审阅；按执行技能安排 fresh reviewer，修复实质问题后重跑受影响测试。输出“软件功能”“每册内容”“实机/上线”三类状态，不把阶段完成描述为八册全部完成。没有完整原文的册次明确列出所缺资料。
- [ ] 提交已核验内容和验收报告：`git commit -m "docs: record textbook audits and release readiness"`。只有软件验收及八册词表均通过才标记项目完整交付。

## 计划自检与执行选择

- 设计的选书、练习、提示判定、错词复习、备份、离线、无障碍及逐册核验均有对应任务；外部来源未齐不会以虚假词条弥补。
- 复习、存储及界面共用上述类型；备份稳定事件 ID 去重，题目 ID 区分版本/册次/单元。
- 五项 Review Focus 已分别落入对应测试；样式不额外写镜像单元测试，由浏览器检查。
- 推荐 **Native**：当前会话按六项任务顺序实现，最后独立审阅；任务间共享状态与接口较多，避免多次交接。另一选项为 **Subagent-driven**：各任务由独立子代理实施和复核，增加上下文与审阅开销。
- 用户已批准本计划并选择 Native，2026-10-22 开始实施；随后将应用更名为 wordslash。
