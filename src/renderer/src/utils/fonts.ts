/** 渲染层统一无衬线字体栈（与 assets/fonts.css 的 --font-sans 保持一致） */
export const APP_SANS_FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Noto Sans SC', 'Noto Sans CJK SC', 'Source Han Sans SC', system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'"

/** 渲染层统一等宽字体栈（在通用 monospace 前前置中文无衬线兜底，避免混排回退宋体） */
export const APP_MONO_FONT_FAMILY =
  "ui-monospace, 'SF Mono', SFMono-Regular, 'Cascadia Mono', Consolas, Menlo, Monaco, 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Noto Sans Mono CJK SC', 'Noto Sans SC', 'Noto Sans CJK SC', 'Liberation Mono', 'Courier New', monospace, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'"

/** 代码编辑器专用等宽字体栈（优先命中本地已安装的编程字体，并继承统一中文兜底） */
export const EDITOR_MONO_FONT_FAMILY = `'Maple Mono NF CN', 'JetBrains Mono', 'Fira Code', ${APP_MONO_FONT_FAMILY}`
