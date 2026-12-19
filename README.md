# WordWave

上滑学单词，拍照学身边的英文。WordWave 把插画词卡、拍照识词和拼写复习放在同一个可安装的 Web 应用中。

## 运行

使用 Node.js 24（已在 24.12.0 验证）。

```sh
npm ci
npm run dev
```

打开终端显示的本机地址。手机预览时，可以在同一局域网运行 `npm run dev -- --host 0.0.0.0`，访问电脑局域网 IP 和对应端口。HTTP 局域网地址可预览页面；正式离线与安装功能要求 HTTPS（localhost 除外）。

## 页面与任务

| 入口 | 可以做什么 |
| --- | --- |
| 刷词 `#mode/feed` | 左上角选词库和单元，上下滑换词，左滑标记我会了，右滑收藏。点词卡详情查看释义和例句。 |
| 探索 `#mode/explore` | 拍照、选图或试用早餐桌示例，点选物品并把新词加入词库。 |
| 练习 `#today` | 调整每日目标、继续未完成的练习、按单元选词、进入复习本或查看每日记录。 |
| 我的 `#progress` | 登录或切换学员，查看收藏和我会的词，切换日间、夜间和刷词背景。 |

练习用中文提示拼写英文，支持提示、查看答案和重新拼写。按词条规则判断变体与大小写，首次错误和辅助完成分别记录。复习间隔为 1、3、7、14、30 天，同日正确不重复升级。

发音优先使用课程提供的录音。美式发音有对应内置录音时可以播放本地资源，缺少录音时使用设备朗读。浏览器可能要求先点按页面以允许播放。

## 教材内容状态

已按用户提供的《外研版3-6年级上/下册英语单词表.pdf》导入 **8 / 8 册、49 个分组、1,100 条词条**，并为每条词条补充英式音标与词性。三至五年级沿用原表“2024新版”标注，六年级沿用“旧版”标注。保留 Welcome、Unit、专有名词分组和跨单元重复词。

来源采用独立的 `provided` 类型，保留原文件 SHA-256 和逐条段落位置，不冒称出版社官方核验。生产书目已移除此前猜测的孙有中系列 ID 和网上来源链接；没有继续检索或导入网上词表。来源、核对过程和原表疑点仅保留在 [内容台账](docs/content/audit.md)，不出现在用户界面。

原文表格归档位于 `docs/content/source/2026-11-15-fltrp-pdf.json`（含上下册 PDF 的 SHA-256）。重新生成词库：`npm run content:import-provided`，再运行 `content:check` / `content:export`。应用不提供整书扫描件、出版社音频或插图。

## 验证

```sh
npm test
npm run content:check
npm run content:export
npm run build
npx playwright install chromium firefox webkit
npm run test:e2e
```

本机已安装 Chrome 时可运行 `npm run test:e2e -- --project=chrome-desktop --project=chrome-mobile`。完整命令还运行 Firefox / WebKit，要求对应测试浏览器安装成功。E2E 使用隔离浏览器状态，不操作个人浏览器资料。更新验收暂时修改并恢复 `dist/sw.js`，请勿与发布流程并行。

测试夹具仅位于 `tests/`，不进入生产教材目录。代码格式化：`npm run format`。

## 构建与部署

```sh
npm run build
npm run preview -- --host 127.0.0.1
```

项目提供 Docker 预览服务和 Vercel 函数两种运行方式，Supabase 同步可选。部署前需核对目标站点实际使用的方式和环境配置。Vercel 与 Supabase 的配置示例见 [部署说明](docs/deployment.md)。前端部署在域名根路径；子目录部署需要同时调整 Vite base、manifest scope / start_url、Service Worker 和词库 URL。

建议 `index.html`、`sw.js` 和 `lexicons/catalog.json` 使用可重新验证的缓存头；带 hash 的 assets 可长期缓存。版本更新始终在后台自动下载和接管，不显示更新按钮、更新横幅或保存进度提示。正在拼写或编辑词表时保持当前页面；回到教材、首页等安全页面后，等待已有写入和草稿保存完成再自动刷新。同源记录继续保留。

## 记录与备份

游客记录保存在当前浏览器、当前站点的 IndexedDB。手机登录后按家长和学员分别保存练习、选书、收藏和目标。家长服务导入在学单词和历史，学生课程使用当前选中的学员身份。未配置相关环境变量时，家长和学生接口沿用项目的 QA 地址。清除站点数据、卸载或使用无痕浏览可能丢失本机记录。

旧版家长库保持可读。首次升级按课程和在学词库的学员标识拆分历史，未标明学员的收藏、目标和练习只分给首次恢复的学员。优先恢复名册中上次选择的学员，无法匹配时使用首位。新家长首次登录且没有旧数据时，现有游客记录只自动复制给一个学员，游客库仍保留。旧版通用的刷词位置和已会标记留在游客模式。远端记录无逐词时间，供复习调度参考，今天的练习词数和按日拼写记录只统计实际作答。

存储层保留备份校验和合并能力。当前「我的」没有备份导入导出入口。保存不可用时页面会提示，当前会话中未持久化的记录无法保证在刷新后恢复。

复习日期以设备的本地日历为准，离线应用无法验证设备真实时间。新作答附带单调递增的记录顺序，避免设备时钟回退导致旧历史重排、提前复习。旧备份仍可读取和合并；该保护不能修复用户更改系统时间造成的全部异常。

## 源码结构

- `src/content`：内容格式、来源校验、书目加载。
- `src/learning`：拼写判定、会话状态、复习计算。
- `src/storage`：本地事务、备份校验、存储失败回退。
- `src/features`：书架、词表、练习、结果、复习本、个人中心。
- `src/pwa`：离线缓存与更新时机。

本轮本地审核、验收结果和限制见 [项目审核记录](docs/acceptance/2026-12-19-local-audit.md)。

## 用户界面与错误提示

用户页面只显示教材、单元、词数及练习所需信息，不显示文件来源、内部审核进度、内容版本号或开发环境说明。未识别的网络、解析和存储异常在展示边界转成中文操作指引，不直接渲染异常消息或输入文件内容。离线不可用和记录未持久保存时会显示相应提示。

### 沉浸刷词

首次打开刷词页默认使用漫画插画。可从右上角或「我的 → 刷词外观」切换沉浸背景，保留上次选择。刷词页支持触屏上下滑、滚轮和方向键，点击信息按钮可看中文释义和双语例句。系统开启减少动态效果时，背景静止。背景均为本地资源，换词无需生图请求。

教材标签可切换 Polly 外教 S1–S3 和外研版年级词表。部分例句来自 Word Atlas contributors，采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。

「探索」支持手机系统拍照和本地选图。选择照片后，浏览器缩小图片并发送给本项目的 `/api/explore`，Polly 网关识别日常物品并返回英文、中文和例句。服务不保存照片，照片预览仅保留在当前页面。词卡缺少适用的本地例句时，通过 `/api/word-example` 补充。拍照、例句与可选的补图 API 在本地 Vite 开发和预览服务中使用 `.env.local`。部署到 Vercel 时，先配置服务端 `POLLY_API_BASE_URL`、`POLLY_API_KEY` 、`POLLY_MODEL` 和 `POLLY_IMAGE_MODEL`。仅在访问受控且配置了用量限额的环境中设置 `POLLY_ENABLE_WEB_API=true`。浏览器无需接触模型密钥。

指定单词补图可运行 `node --env-file=.env.local scripts/generate-feed-art.mjs 1 --word "dance game"`。生成优先给生图模型传入两张 Word Atlas 插画作为风格参考。若网关不支持参考图接口，会使用同一套插画风格描述生图。新增素材按英文与中文义项去重后保存，刷词时直接加载图片。

刷词页优先显示教材提供的音标，缺项使用 Word Atlas 音标或离线 eSpeak NG 英式音标估算。前端只加载预置音标数据。

## Android

使用 Android 系统 WebView 加载 APK 内置资源，支持 Android 8.0 及以上。请保持系统 WebView 为新版，并安装英文语音包。学习记录保存在应用内，卸载会清除本地记录。

在装有 Node 24、JDK 17 或更高版本、Android SDK Platform 36 和 Build Tools 36.1.0 的环境中运行以下命令。脚本默认使用 macOS 的 Android Studio JBR 和 ~/Library/Android/sdk，其他路径可设置 JAVA_HOME、ANDROID_HOME。

```sh
npm ci
npm run android:build
adb install -r android/build/WordWave-debug.apk
```

构建使用本机 Android 调试密钥。包名为 app.wordwave.mobile。正式发布前需配置专用签名和正式服务地址。

在 .env.android.local 设置 VITE_ANDROID_API_ORIGIN 为提供 /api/explore 和 /api/word-example 的 HTTPS 站点源，然后重新构建。未设置时可体验早餐桌示例和内置例句。使用本项目后端时，在有访问控制和用量限制的服务端设置 `POLLY_ALLOW_ANDROID_WEBVIEW=true`，允许来自 `https://appassets.androidplatform.net` 的 POST 请求及 OPTIONS 预检。默认关闭。家长端沿用 VITE_PARENT_API_BASE_URL，默认连接 QA 环境。不要把服务端密钥放入 VITE_ 变量。
