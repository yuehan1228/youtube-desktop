简体中文 | [English](./README.en.md)

# YouTube Desktop (macOS / Ubuntu)

基于 Electron + TypeScript + Vite 构建的非官方 YouTube 桌面客户端，支持 macOS 与 Ubuntu/Linux，完整保留 YouTube 网页版全部功能，并针对 Google 账号登录、会话持久化与原生桌面体验做了专门适配。

## 核心特性

- **完整 YouTube 网页版功能**：首页推荐、订阅动态、Shorts、播放列表、评论区、字幕、直播聊天、YouTube Studio 与账号设置等全部原生可用。
- **Google 账号登录与会话持久化**：
  - 使用独立的 Firefox 配置（按平台匹配 macOS / Linux）登录窗口共享同一持久化分区（`persist:youtube` / `persist:youtube-dev`），并剥离 `Sec-CH-UA*` 客户端提示头及残留拒绝 Cookie，避免触发 Google“此浏览器或应用可能不安全”拦截；
  - 主视图保持清洗后的标准 Chrome User-Agent 与匹配的 `Sec-CH-UA` 请求头，同时放行 `accounts.google.*`、`myaccount.google.*`、`consent.google.*`、`gds.google.com`、`ogs.google.com`、`accounts.youtube.com` 等认证域名与二次验证弹窗；
  - macOS 构建关闭 `EnableCookieEncryption` 熔丝（避免未签名构建因 Keychain ACL 变化导致重启丢失登录态），配合 Cookie 变更防抖落盘与退出前强制刷新存储；权限检查仅限 HTTPS YouTube 来源，摄像头/麦克风（`media`）需弹窗确认，退出登录时同步清空缓存、存储与 Cookie。
- **桌面端原生集成**：
  - **macOS**：隐藏式标题栏（`hiddenInset`）与红绿灯对齐，支持深浅色自适应、拖拽移动、全屏自动隐藏顶部栏、点击关闭自动暂停并隐藏到 Dock、点击 Dock 快速恢复；
  - **Ubuntu / Linux**：原生窗口图标与桌面入口（`.desktop`）、自动隐藏系统菜单栏（按 `Alt` 呼出）、系统默认浏览器与 `youtubedesktop://` 协议注册；
  - 通用支持：原生菜单、页面右键菜单、画中画（PiP）、窗口置顶、页面缩放记忆、多显示器及全屏/最大化常规窗口边界恢复，以及支持后台节流与崩溃恢复的多层视图栈。
- **版本更新检测**：启动时静默检查 GitHub Releases 最新版本（也可通过菜单栏 **检查更新...** 手动触发；窗口隐藏时不强弹模态框），仅接受 HTTPS GitHub 链接并严格匹配当前架构 DMG/DEB（无匹配时回退至 Releases 页面）。

## 下载与安装

### macOS

前往 [Releases 页面](https://github.com/yuehan1228/youtube-desktop/releases) 下载 `YouTube-Desktop-1.0.4-arm64.dmg`：

1. 双击打开 `.dmg` 镜像，将 `YouTube Desktop.app` 拖入右侧 `Applications` 文件夹。
2. 由于本地/开源构建未使用付费 Apple Developer ID 签名，首次打开若遇到“已损坏”或“无法验证开发者”提示，可在终端执行以下命令移除隔离属性后再打开：
   ```bash
   xattr -cr "/Applications/YouTube Desktop.app"
   ```

### Ubuntu / Debian (.deb)

下载或本地构建 `YouTube-Desktop-1.0.4-amd64.deb` 后执行：

```bash
sudo apt install ./out/YouTube-Desktop-1.0.4-amd64.deb
```

## 开发与构建

```bash
pnpm install
pnpm start
```

### 常用脚本

- `pnpm typecheck`：TypeScript 类型检查
- `pnpm test`：运行域名白名单、User-Agent 清洗、版本更新解析与本地配置存储单元测试
- `pnpm generate:icon`：生成 macOS `assets/icon.png` 与 `assets/icon.icns`
- `pnpm package`：构建并打包为平台目录（macOS `.app` / Linux 未压缩目录）
- `pnpm make`：生成 `.zip` 分发包
- `pnpm build:dmg`：在 macOS 上打包并生成 `.dmg` 安装镜像
- `pnpm build:deb`：在 Ubuntu/Linux 上打包并生成 `.deb` 安装包

## 常用快捷键

| 功能 | macOS | Ubuntu / Linux |
| --- | --- | --- |
| 后退 / 前进 | `⌘ [` / `⌘ ]` | `Ctrl [` / `Ctrl ]` |
| 刷新 / 强制刷新 | `⌘ R` / `⇧ ⌘ R` | `Ctrl R` / `Ctrl Shift R` |
| 返回首页 | `⇧ ⌘ H` | `Ctrl Shift H` |
| 复制当前链接 | `⇧ ⌘ C` | `Ctrl Shift C` |
| 在浏览器中打开 | `⇧ ⌘ O` | `Ctrl Shift O` |
| 画中画 (PiP) | `⇧ ⌘ P` | `Ctrl Shift P` |
| 窗口置顶 | `⇧ ⌘ T` | `Ctrl Shift T` |
| 缩放（放大 / 缩小 / 重置） | `⌘ +` / `⌘ -` / `⌘ 0` | `Ctrl +` / `Ctrl -` / `Ctrl 0` |
| 切换全屏 | `⌃ ⌘ F` | `F11` |

## 许可证

[MIT](./LICENSE)
