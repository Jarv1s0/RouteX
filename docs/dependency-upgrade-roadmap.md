# 依赖与工具链升级路线图

> 更新日期：2026-12-28  
> 用途：记录本轮依赖与工具链升级的已完成基线，以及仍暂缓的高风险大版本升级与长期维护跟踪项。

## 1. 已完成升级（6 个独立提交）

| 提交 | 内容 | 关键说明 |
| --- | --- | --- |
| `6bb58717` | GitHub Actions、CI 工具及兼容 npm/Rust 依赖 | Actions 升至 `checkout@v7`、`setup-node@v7`、`pnpm/action-setup@v6`、`cache@v6`、`upload-artifact@v7`、`download-artifact@v8`；`cargo-audit 0.23.0`；27 项兼容 npm 与 10 项兼容 Rust（含解除 `tauri-plugin-deep-link` 的 `=2.6.1` 锁定）；`quick-xml 0.43.0`、`rfd 0.18.0`、`walkdir 3.1.1` |
| `4fbec85f` | Node.js 26 与移除 `--configLoader runner` | CI 4 处 `node-version` 与 `@types/node` 同步升至 `26` / `26.6.12`；移除 5 处 `--configLoader runner`；`config/vite.tauri.config.ts` 按需动态导入 `rollup-plugin-visualizer` |
| `fad20b10` | `serde_yaml` → `serde-saphyr 3.2.0` | 消除已归档 `serde_yaml`（`CVE-2026-155448`）与 `unsafe-libyaml`（`RUSTSEC-2024-0449`）；统一封装 `src-tauri/src/desktop/foundation/yaml.rs`，保留 32 MiB 输入上限、`LastWins`、`Merge` 与重放/深度预算，关闭粗粒度 `enforce_alias_anchor_ratio` 并新增 7 项单测 |
| `247c733b` | ESLint 10 + `@eslint-react/eslint-plugin` | 替换已 EOL 的 `eslint@9` 与阻塞插件 `eslint-plugin-react`，净减 104 个传递包；迁至 `eslint.config.mjs` 并同步 `scripts/check-dead-code.mjs`；修复 6 处新规则报错（`lint:ci` 0 errors） |
| `4146c916` | `pnpm 10` → `12.31.0` | 将 13 项 `overrides` 与 `onlyBuiltDependencies` 迁至 `pnpm-workspace.yaml`（`allowBuilds` 显式禁用 `@heroui/shared-utils`、`esbuild`、`meta-json-schema`）；修复 `scripts/check-node-audit.mjs` 直接执行原生 `pnpm` 二进制 |
| `2789690b` | `@xyflow/react 12.12.0` → `13.1.0` | 迁至 `NodeChangeset.applyTo` 与 `FIT_VIEW_PADDING = '3%'`；重写 `TopologyMap.viewport.test.tsx` 适配细粒度 store mock；净减 58 个传递包（`map` chunk 约 `+67 kB` / gzip `+26.7 kB`） |

---

## 2. 仍暂缓的高风险升级（共 4 项）

| 依赖 | 当前版本 | 候选版本 | 风险等级 | 影响范围 | 暂缓原因与启动条件 |
| --- | --- | --- | --- | --- | --- |
| `@heroui/react` | `2.8.10` | `3.2.9` | 极高 | 133 个源文件（含 17 处 `HeroUIProvider`） | v3 为基于 React Aria 与 Tailwind v4 的彻底重写（移除 `HeroUIProvider`、改 Compound Components、拆分 `key`/`id`、移除内置 `framer-motion`）；虽已于 2026-03-21 GA 且较成熟，但重写与回归成本极高，仅在大改版 UI 或 v2 出现阻塞问题时单开专项分支 |
| `framer-motion` | `14.6.0` | `15.0.3` | 高（联动） | 无直接业务引用，仅服务 HeroUI v2 peer 与分包规则 | 不单独跨主版本升级；随 HeroUI v3 迁移一并评估移除 |
| `typescript` | `6.0.3` | `7.1.2` | 高 | 全仓 TS 编译与 Lint | `@typescript-eslint@8.77.0` 的 `peerDependencies` 仍限制 `typescript <6.1.0`（TS 7 为 Go 重写）；等待上游原生适配后再升级 |
| `windows-sys` | `0.61.2` | `0.101.0` | 高 | 2 个 Windows 文件（`icons/windows.rs`、`service/elevation.rs`） | `windows-rs` 统一版本号体系大跳变，易与 Tauri 传递依赖多版本并存且用户收益极低；仅在出现安全公告或 Tauri 同步迁出时再动 |

---

## 3. 长期跟踪项与非阻断提示

| 项目 | 位置 | 说明与建议 |
| --- | --- | --- |
| `macos-26-intel` runner | `.github/workflows/manual-release.yml`、`tauri-auto-build.yml` | macOS 26 为最后一代支持 Intel 的系统（预计维护至 2028 年）；长期规划切回 Apple Silicon 原生 runner（`macos-26` / `macos-latest`） |
| `zbus@5.19.0`（`RUSTSEC-2026-0724`） | `scripts/check-rust-audit.mjs` 跟踪项 | 修复需 `zbus >= 6.9.0`，等待上游 `tauri-plugin-single-instance` 迁离 `zbus 5.x` |
| `rustix@1.1.5`（`RUSTSEC-2026-0486`） | `Cargo.lock` 传递依赖 | `cargo audit` 信息性 `unsound` 告警（xattr 零长度缓冲区），随上游依赖更新跟踪 |
| `quick-xml@0.41.0`（传递依赖） | `Cargo.lock`（`wayland-scanner` 依赖） | 本项目直接依赖已升至 `0.43.0`，传递依赖等待 `wayland-scanner` 上游升级 |
| `configLoader: 'native'` 提示 | `config/*.ts`、`scripts/mihomo-schema-plugin.ts`、`src/shared/*.ts` | Vite 8 默认 `bundle` 加载器正常运行，仅提示未来 `native` 默认模式下的 ESM 声明规范 |
| `@eslint-react` 117 条存量警告 | `pnpm run lint:ci` | 0 errors 不阻断 CI；其中 3 条 `web-api-no-leaked-timeout` 已复核为误报，其余（`set-state-in-effect`、`naming-convention-ref-name`、`exhaustive-deps` 等）可按需逐步收敛 |
| 存量 Prettier 差异 | `src` / `config` / `scripts` 下约 111 个文件 | 未混入升级提交；如需统一格式化建议单独提交 |
| `@tanstack/react-table` skills 提示 | `pnpm install` | pnpm 12 输出的非阻断提示 `Packages awaiting approval: @tanstack/react-table skills`，不影响安装与 `--frozen-lockfile` |
