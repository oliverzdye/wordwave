# WordWave iOS

支持 iOS 17 及以上。使用 Capacitor 8 和 Swift Package Manager，包内包含 React 页面、内置教材与插画。学习数据保存在应用独立的 WebKit 存储中，与 Safari 分开。卸载前请备份。

## 开发与运行

在项目根目录使用 Node.js 24 和完整 Xcode。首次运行需联网解析 Swift 包。

```sh
npm ci
npm run ios:open
```

在 Xcode 选择 App scheme 和模拟器后运行。真机需在 Signing & Capabilities 中选择 Team，按需替换 com.wordwave.learning，并同步修改 capacitor.config.ts。修改前端或环境变量后执行 npm run ios:sync，再从 Xcode 运行。dist-ios 与 Web 发布目录独立。

## 服务

在根目录 .env.ios.local 中设置 VITE_IOS_API_ORIGIN 为已授权的 HTTPS 站点根地址，后端需提供 /api/explore 和 /api/word-example。模型密钥仅保存在服务端。未配置时可学习早餐桌示例和本地例句。账号和学生词库默认使用项目 QA 环境，发布前按 .env.example 配置生产地址并验证登录、同步与照片处理。

## 验证

安装 Playwright WebKit 后运行 npm run ios:test，检查断网时包内页面和主导航。以下命令验证未签名真机构建。

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'generic/platform=iOS' -configuration Release CODE_SIGNING_ALLOWED=NO build
```

发版前在真机检查相机授权与取消、相册选图、发音、拼写键盘、重启续练和断网学习。用签名后的 Archive 分发。
