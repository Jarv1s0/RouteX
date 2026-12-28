<p align="center">
  <img src="resources/icon.png" width="112" height="112" alt="RouteX Logo">
</p>

<h1 align="center">RouteX</h1>

<p align="center">
  基于 <a href="https://github.com/MetaCubeX/mihomo">Mihomo</a> 的跨平台桌面代理客户端，使用 Tauri 2 与 Rust 构建。
</p>

<p align="center">
  <a href="https://github.com/Jarv1s0/RouteX/releases">
    <img src="https://img.shields.io/github/v/release/Jarv1s0/RouteX?style=flat-square&color=007AFF&label=Release" alt="Release">
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-333333?style=flat-square" alt="Platform">
  <img src="https://img.shields.io/github/license/Jarv1s0/RouteX?style=flat-square" alt="License">
</p>

<p align="center">
  <a href="#核心特性">核心特性</a> ·
  <a href="#下载安装">下载安装</a> ·
  <a href="#本地开发">本地开发</a> ·
  <a href="docs/changelog.md">更新日志</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/preview-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/preview-light.png">
    <img alt="RouteX 主界面预览" src="docs/screenshots/preview-light.png" width="880">
  </picture>
</p>

<p align="center">
  <img src="docs/screenshots/stats.png" width="436" alt="统计中心">&nbsp;
  <img src="docs/screenshots/topology.png" width="436" alt="网络拓扑">
</p>

---

## 核心特性

- **轻量桌面架构**：基于 Tauri 2 与 Rust 宿主构建，支持自动轻量模式（关闭窗口 60 秒后自动释放渲染进程），兼顾低占用与响应速度。
- **代理与策略控制**：顶栏一键切换出站模式、系统代理与 TUN；支持策略组拖拽排序、按需测速、节点筛选与代理链预览。
- **多订阅聚合与覆写**：支持将多个附加订阅的节点与 Provider 合并至主订阅指定策略组并输出变更报告；支持本地/远程订阅、YAML/JS 覆写与文件拖放导入。
- **内核、规则与按需资源**：可视化配置 Mihomo 内核、DNS 与嗅探，管理快速规则与 Rule Provider；GeoData 支持按需下载、备用源、断点续传与跨配置共享。
- **实时观测与脱敏诊断**：提供流量趋势与账期统计、内核 DNS 探测、实时/历史连接与交互式拓扑、多维日志筛选，以及一键生成脱敏 AI 诊断包。
- **桌面体验与同步**：内置系统托盘快捷控制、网速悬浮窗、全局快捷键、WebDAV 手动与自动备份同步，以及浅色/深色与减弱透明主题。

## 下载安装

前往 [GitHub Releases](https://github.com/Jarv1s0/RouteX/releases) 下载对应平台的安装包（实际产物以当期 Release 为准）：

| 平台 | 安装包格式 |
| --- | --- |
| Windows | `.exe` |
| macOS | `.dmg`（Apple Silicon） |
| Linux | `.deb` / `.rpm` |

> **安装提示**：开源构建安装包未包含商业代码签名。Windows 若触发 SmartScreen 提示，可点击「更多信息 → 仍要运行」；macOS 若提示应用已损坏或无法验证开发者，可先执行 `xattr -cr /Applications/RouteX.app` 后再打开。

## 本地开发

**环境要求**：Node.js · Rust stable · pnpm · 当前平台所需的 [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)

**技术栈**：Tauri 2 · Rust · React 19 · TypeScript · Vite 8 · HeroUI · Tailwind CSS v4 · Zustand · ECharts

```bash
# 安装依赖
pnpm install

# 首次启动或更新内置文件前，准备内核与静态资源
pnpm run prepare:resources

# 启动桌面端开发环境（Tauri 宿主 + Vite 前端）
pnpm dev

# 运行全量检查（Lint、TypeScript、Clippy、IPC 契约、死代码、前后端测试与前端构建）
pnpm verify

# 构建当前平台安装包（产物输出至 src-tauri/target/release/bundle）
pnpm build
```

## 致谢与许可证

- 感谢开源项目 [Mihomo](https://github.com/MetaCubeX/mihomo)、[Tauri](https://tauri.app/)、[React](https://react.dev/) 与 [HeroUI](https://www.heroui.com/)。
- 本项目基于 [GPL-3.0](LICENSE) 许可证开源。
