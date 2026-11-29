简体中文 | [English](./README.en.md)

# YouTube Desktop (macOS)

基于 Electron + TypeScript + Vite 构建的 macOS 非官方 YouTube 桌面客户端，完整保留 YouTube 网页版全部功能，并针对 Google 账号登录、会话持久化与 macOS 原生体验做了专门适配。

## 核心特性

- **完整 YouTube 网页版功能**：首页推荐、订阅动态、Shorts、播放列表、评论区、字幕、直播聊天、YouTube Studio 与账号设置等全部原生可用。
- **Google 账号登录与会话持久化**：
  - 使用独立的 macOS Firefox 配置登录窗口共享同一持久化分区（`persist:youtube` / `persist:youtube-dev`），并剥离 `Sec-CH-UA*` 客户端提示头及残留拒绝 Cookie，避免触发 Google“此浏览器或应用可能不安全”拦截；
  - 主视图保持清洗后的标准 Chrome User-Agent 与匹配的 `Sec-CH-UA` 请求头，同时放行 `accounts.google.*`、`myaccount.google.*`、`consent.google.*`、`gds.google.com`、`ogs.google.com`、`accounts.youtube.com` 等认证域名与二次验证弹窗；
  - macOS 构建关闭 `EnableCookieEncryption` 熔丝（避免未签名构建因 Keychain ACL 变化导致重启丢失登录态），配合 Cookie 变更防抖落盘与退出前强制刷新存储。
- **macOS 原生桌面集成**：
  - 隐藏式标题栏（`hiddenInset`）与红绿灯对齐，支持深浅色自适应、拖拽移动、全屏自动隐藏顶部栏；
  - 支持原生菜单栏、页面右键菜单、画中画（PiP）、窗口置顶、页面缩放记忆、点击关闭自动暂停播放并隐藏到 Dock、点击 Dock 快速恢复、多显示器安全窗口边界恢复及 `youtubedesktop://` 深链接。
  - 从博主频道/首页/订阅/搜索结果打开视频时采用多层视图栈保活原列表页，返回时不刷新页面并精确保留滚动位置。
- **版本更新检测**：启动时静默检查 GitHub Releases 最新版本（也可通过菜单栏 **检查更新...** 手动触发），发现新版时在顶部栏和弹窗中提示更新日志并提供一键下载链接。

## 下载与安装

前往 [Releases 页面](https://github.com/yuehan1228/youtube-desktop/releases) 下载 `YouTube-Desktop-1.0.3-arm64.dmg`：

1. 双击打开 `.dmg` 镜像，将 `YouTube Desktop.app` 拖入右侧 `Applications` 文件夹。
2. 由于本地/开源构建未使用付费 Apple Developer ID 签名，首次打开若遇到“已损坏”或“无法验证开发者”提示，可在终端执行以下命令移除隔离属性后再打开：
   ```bash
   xattr -cr "/Applications/YouTube Desktop.app"
   ```

## 开发与构建

```bash
pnpm install
pnpm start
```

### 常用脚本

- `pnpm typecheck`：TypeScript 类型检查
- `pnpm test`：运行域名白名单、User-Agent 清洗与请求头单元测试
- `pnpm generate:icon`：生成 macOS `assets/icon.png` 与 `assets/icon.icns`
- `pnpm package`：构建并打包为 `out/YouTube Desktop-darwin-arm64/YouTube Desktop.app`
- `pnpm make`：生成 `.zip` 分发包
- `pnpm build:dmg`：打包并生成 `.dmg` 安装镜像

## 常用快捷键

| 功能 | 快捷键 |
| --- | --- |
| 后退 / 前进 | `⌘ [` / `⌘ ]` |
| 刷新 / 强制刷新 | `⌘ R` / `⇧ ⌘ R` |
| 返回首页 | `⇧ ⌘ H` |
| 复制当前链接 | `⇧ ⌘ C` |
| 在浏览器中打开 | `⇧ ⌘ O` |
| 画中画 (PiP) | `⇧ ⌘ P` |
| 窗口置顶 | `⇧ ⌘ T` |
| 缩放（放大 / 缩小 / 重置） | `⌘ +` / `⌘ -` / `⌘ 0` |
| 切换全屏 | `⌃ ⌘ F` |

## 许可证

[MIT](./LICENSE)
