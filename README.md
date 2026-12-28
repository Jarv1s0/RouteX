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

<details>
  <summary>查看更多页面截图（统计中心 / 网络拓扑）</summary>
  <br>
  <p align="center">
    <img src="docs/screenshots/stats.png" width="880" alt="统计中心">
    <br><br>
    <img src="docs/screenshots/topology.png" width="880" alt="网络拓扑">
  </p>
</details>

---

## 核心特性

### 差异化设计

- **轻量桌面架构**：基于 Tauri 2 与 Rust 宿主构建；支持自动轻量模式（关闭窗口 60 秒后自动释放渲染进程），兼顾常驻低占用与响应速度。
- **多订阅聚合与可观测报告**：支持将多个附加订阅的节点与 Provider 合并至主订阅指定策略组，并提供来源追踪、重命名与失效节点丢弃报告。
- **按需资源管理**：GeoData 支持按需下载、备用源、断点续传、离线导入与跨配置缓存共享，减少安装包体积与重复下载。
- **实时观测与脱敏诊断**：内置交互式连接拓扑、实时与历史连接追踪、多维日志筛选，以及一键生成脱敏后的 AI 诊断上下文包。

### 完整功能

- **代理与策略**：切换出站模式，顶栏一键启停系统代理与 TUN；支持策略组拖拽排序、按需测速、节点筛选排序及链路查看。
- **订阅与配置**：管理本地配置、远程订阅、覆写（YAML / JS）与 Proxy Provider；支持文件拖放导入与响应头流量/到期解析。
- **内核与规则**：可视化配置 Mihomo 内核、系统代理、TUN、DNS 与嗅探；管理快速规则与 Rule Provider，支持从连接快捷创建规则，缺失目标组自动回退至 `Proxy`。
- **观测与统计**：实时与历史连接追踪、流量趋势与账期统计、内核 DNS 探测与网络健康详情、出口分布与规则排行、多维日志筛选与 AI 诊断导出。
- **桌面体验**：系统托盘快捷控制、网速悬浮窗、全局快捷键、WebDAV 手动与自动备份同步，以及浅色/深色与减弱透明主题。

## 下载安装

前往 [GitHub Releases](https://github.com/Jarv1s0/RouteX/releases) 下载对应平台的安装包（实际产物以当期 Release 为准）：

| 平台 | 常见安装包格式 |
| --- | --- |
| Windows | `.exe` / `.msi` |
| macOS | `.dmg` |
| Linux | `.deb` / `.rpm` / `.AppImage` |

> **安装提示**：开源构建安装包未包含商业代码签名。Windows 若触发 SmartScreen 提示，可点击「更多信息 → 仍要运行」；macOS 若提示应用已损坏或无法验证开发者，可先执行 `xattr -cr /Applications/RouteX.app` 后再打开。

<details>
  <summary>使用说明与行为边界（多订阅聚合 / 流量统计 / 备份同步）</summary>

- **多订阅聚合**：启用多个订阅后，可在订阅页顶部的「订阅聚合 → 接入设置」中指定主订阅的接入策略组；附加订阅的节点与 Provider 会合并至目标组，原有过滤条件继续生效，其策略组、规则和 DNS 不参与合并。具体来源、重命名与失效节点丢弃情况可在「查看报告」中查看。
- **流量统计**：由 Rust 宿主按 Mihomo 流量流与累计计数计算字节增量，通常每 30 秒以紧凑 JSON 合并落盘，正常退出或停止监控时强制刷盘；异常退出可能丢失未落盘的增量数据，历史统计不会自动重算。
- **备份同步**：WebDAV 支持手动同步与配置变更自动备份（30 秒防抖上传与保留份数自动清理），默认排除单机流量统计、WebDAV 密码与本机服务认证密钥，恢复后需重新填写对应凭据。

</details>

## 本地开发

### 环境要求

- Node.js
- Rust stable 工具链
- `pnpm@10.15.0`
- 当前平台所需的 [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)

### 常用命令

```bash
# 安装依赖
pnpm install

# 首次启动或更新内置文件前，准备内核与静态资源
pnpm run prepare:resources

# 启动桌面端开发环境（Tauri 宿主 + Vite 前端）
pnpm dev

# 仅启动前端调试服务（不启动 Tauri 宿主）
pnpm dev:tauri-web

# 运行全量检查（Lint、TypeScript、Clippy、IPC 契约、死代码、前后端测试与前端构建）
pnpm verify

# 构建当前平台安装包（产物输出至 src-tauri/target/release/bundle）
pnpm build
```

<details>
  <summary>目录结构与技术栈</summary>

```text
src/
  renderer/       React 渲染层页面与组件
  shared/         前后端共享类型、默认配置与通用工具
  tauri-web/      Tauri WebView 入口
src-tauri/
  src/            Rust 宿主逻辑（内核管理、网络控制、GeoData、统计等）
  tauri.conf.json Tauri 应用、窗口与打包配置
build/            各平台安装包钩子与签名配置
config/           TypeScript、Vite 与 Vitest 配置文件
docs/             项目文档与界面截图
scripts/          资源准备、工程校验与发布辅助脚本
resources/        应用图标与静态资源
extra/            打包内置的 sidecar 与附加文件
```

**技术栈**：Tauri 2 · Rust · React 19 · TypeScript · Vite 8 · HeroUI · Tailwind CSS v4 · Zustand · ECharts

</details>

## 致谢与许可证

- 感谢开源项目 [Mihomo](https://github.com/MetaCubeX/mihomo)、[Tauri](https://tauri.app/)、[React](https://react.dev/) 与 [HeroUI](https://www.heroui.com/)。
- 本项目基于 [GPL-3.0](LICENSE) 许可证开源。
