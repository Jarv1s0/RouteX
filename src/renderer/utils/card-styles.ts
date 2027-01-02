const GLASS_POPOVER_CONTENT =
  'rt-glass-popover backdrop-blur-2xl backdrop-saturate-150 bg-white/88 dark:bg-[#1A1E26]/92 rounded-2xl border border-default-200/70 dark:border-white/[0.09] shadow-[0_12px_32px_-4px_rgba(0,0,0,0.12),0_2px_6px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_20px_48px_-8px_rgba(0,0,0,0.68)] animate-pop-in justify-start max-h-[300px] overflow-y-auto'
const GLASS_DROPDOWN_CONTENT =
  'rt-glass-popover backdrop-blur-2xl backdrop-saturate-150 bg-white/92 dark:bg-[#1B1F27]/94 rounded-xl border border-default-200/80 dark:border-white/[0.1] shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16),0_2px_8px_-2px_rgba(15,23,42,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_36px_-8px_rgba(0,0,0,0.65)] animate-pop-in justify-start min-w-[132px] p-1 max-h-[300px] overflow-y-auto'
const GLASS_CONTROL_BASE =
  'rt-glass-control bg-white/40 dark:bg-white/[0.045] backdrop-blur-md border border-white/60 dark:border-white/[0.075] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.045),0_1px_2px_rgba(0,0,0,0.22)]'
const GLASS_INPUT_STATE =
  'group-data-[hover=true]:bg-white/60 dark:group-data-[hover=true]:bg-white/[0.08] group-data-[focus=true]:bg-white dark:group-data-[focus=true]:bg-white/[0.095] group-data-[focus=true]:border-primary/50 dark:group-data-[focus=true]:border-primary/60 group-data-[focus=true]:shadow-[0_0_0_1px_hsl(var(--heroui-primary)),0_4px_12px_rgba(0,0,0,0.05)] dark:group-data-[focus=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_0_0_3px_hsl(var(--heroui-primary)/0.14)]'
const SETTING_INPUT_WRAPPER = `${GLASS_CONTROL_BASE} ${GLASS_INPUT_STATE} !bg-white/60 dark:!bg-white/[0.045] rounded-2xl !h-8 !min-h-8 transition-colors duration-200`
const SETTING_INPUT_STYLE = {
  inputWrapper: SETTING_INPUT_WRAPPER,
  input: 'bg-transparent text-sm text-foreground',
  innerWrapper: 'bg-transparent'
}
const GLASS_SELECT_STATE =
  'data-[hover=true]:bg-white/75 dark:data-[hover=true]:bg-white/[0.08] data-[hover=true]:border-default-300/80 dark:data-[hover=true]:border-white/[0.12] data-[open=true]:bg-white dark:data-[open=true]:bg-[#222730]/95 data-[open=true]:border-primary/70 data-[open=true]:ring-2 data-[open=true]:ring-primary/15 data-[focus=true]:border-primary/60'
const CARD_TRANSITION = 'transition-[background-color,border-color,box-shadow,opacity] duration-300'
const GLASS_SURFACE_STATIC =
  'bg-white/40 border-white/40 dark:bg-[#1B1F26]/84 dark:border-white/[0.065]'
const GLASS_SURFACE_NEUTRAL = `${GLASS_SURFACE_STATIC} hover:bg-white/60 hover:border-white/60 dark:hover:bg-[#222730]/92 dark:hover:border-white/[0.105]`
const GLASS_SURFACE_PRIMARY =
  'bg-primary/[0.08] hover:bg-primary/[0.11] data-[hover=true]:bg-primary/[0.11] dark:bg-primary/[0.13] dark:hover:bg-primary/[0.17] dark:data-[hover=true]:bg-primary/[0.17] border-transparent! dark:border-primary/30! shadow-none! dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_4px_14px_rgba(0,0,0,0.28)]! backdrop-blur-none!'
const SIDEBAR_SELECTION =
  'border border-transparent bg-primary/[0.09] dark:bg-primary/[0.14] hover:bg-primary/[0.13] dark:hover:bg-primary/[0.19] data-[hover=true]:bg-primary/[0.13] dark:data-[hover=true]:bg-primary/[0.19] dark:border-primary/28! shadow-none! dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]! backdrop-blur-none! transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] data-[pressed=true]:scale-[0.98] motion-reduce:transition-none'
const TOPBAR_CAPSULE_BASE = `${GLASS_CONTROL_BASE} relative inline-flex h-8 shrink-0 items-center rounded-full antialiased !bg-white/55 !border-white/75 dark:!bg-white/[0.045] dark:!border-white/[0.08]`

export const CARD_STYLES = {
  // Base styles shared by all cards (transitions, borders, overflow)
  ROUNDED: 'rounded-2xl',
  BASE: 'relative overflow-hidden border antialiased transition-[background-color,border-color,box-shadow,opacity] duration-300 ease-out',

  // Shared glass surfaces for subscription, override, and auxiliary management cards.
  MANAGEMENT_CARD:
    'relative overflow-hidden rounded-2xl border antialiased backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_8px_rgba(0,0,0,0.04)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_6px_16px_rgba(0,0,0,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.055),0_2px_10px_rgba(0,0,0,0.3)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.085),0_8px_20px_rgba(0,0,0,0.44)] transition-[background-color,border-color,box-shadow] duration-200 ease-out data-[pressed=true]:scale-100 motion-reduce:transition-none',
  MANAGEMENT_NEUTRAL: `rt-glass-surface ${GLASS_SURFACE_NEUTRAL}`,
  MANAGEMENT_PRIMARY: `rt-glass-selected ${GLASS_SURFACE_PRIMARY}`,
  CONNECTION_ITEM_CARD: `rt-glass-list ${GLASS_SURFACE_NEUTRAL} shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_6px_rgba(0,0,0,0.04)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_4px_12px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.26)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_6px_16px_rgba(0,0,0,0.38)]`,
  CONNECTION_ITEM_SELECTED: `rt-glass-selected ${GLASS_SURFACE_PRIMARY}`,

  // Static glass panels (dashboard, tools, topology) aligned with management cards without hover lift
  INACTIVE: `rt-glass-panel backdrop-blur-md ${GLASS_SURFACE_STATIC} shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_8px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.055),0_2px_10px_rgba(0,0,0,0.3)] ${CARD_TRANSITION}`,

  // Static sidebar section container without hover elevation
  SIDEBAR_SECTION:
    'rt-glass-panel border bg-white/30 dark:bg-[#191D24]/82 backdrop-blur-md border-white/30 dark:border-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.045),0_2px_8px_rgba(0,0,0,0.24)]',

  // Shared glass control surface for inputs, selects, tabs, and capsules
  GLASS_CONTROL: GLASS_CONTROL_BASE,

  TOPBAR_CAPSULE_GROUP: TOPBAR_CAPSULE_BASE,
  TOPBAR_CAPSULE: `${TOPBAR_CAPSULE_BASE} hover:!bg-white/75 dark:hover:!bg-white/[0.085] dark:hover:!border-white/[0.12] transition-[background-color,border-color,color,transform] duration-150`,

  // Scope pill-shaped inputs to shared toolbars.
  GLASS_TOOLBAR: 'glass-toolbar',
  GLASS_TOOLBAR_BUTTON: 'rounded-full',
  TOOLBAR_ICON_BUTTON:
    'rounded-full text-foreground/80 hover:text-foreground hover:bg-default-200/50 dark:hover:bg-white/10',
  TOOLBAR_PRIMARY_ACCENT:
    'rounded-full bg-primary/[0.11] text-primary hover:bg-primary/[0.17] dark:bg-primary/[0.18] dark:text-primary-600 dark:hover:bg-primary/[0.24]',

  // Input style: Matches the glass toolbar aesthetic
  GLASS_INPUT: {
    inputWrapper: `${GLASS_CONTROL_BASE} ${GLASS_INPUT_STATE} rounded-2xl !h-8 !min-h-8 transition-colors duration-300`,
    input: 'text-sm text-foreground',
    innerWrapper: 'bg-transparent'
  },

  // Form input & select styles: Unified controls for modal/settings forms
  FORM_INPUT: {
    inputWrapper: `${GLASS_CONTROL_BASE} ${GLASS_INPUT_STATE} !bg-white/60 dark:!bg-white/[0.045] !rounded-full !h-9 !min-h-9 transition-colors duration-300`,
    input: 'text-sm text-foreground',
    innerWrapper: 'bg-transparent'
  },

  SETTING_INPUT: SETTING_INPUT_STYLE,

  SUB_PANEL:
    'rounded-xl border border-default-200/50 bg-default-100/45 dark:border-white/[0.055] dark:bg-[#222730]/65',

  SUB_LIST_PANEL:
    'rounded-lg border border-default-200/45 bg-white/55 dark:border-white/[0.055] dark:bg-[#171A21]/85',

  STATS_ICON_CHIP:
    'flex shrink-0 items-center justify-center border border-default-200/60 bg-default-100/75 text-foreground/75 dark:border-white/[0.075] dark:bg-white/[0.055]',

  FILTER_PILL_BASE:
    'px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer border',
  FILTER_PILL_ACTIVE: 'bg-primary/15 text-primary border-primary/30',
  FILTER_PILL_INACTIVE:
    'bg-default-100/60 dark:bg-white/[0.055] text-foreground/75 border-transparent hover:text-foreground hover:bg-default-200/60 dark:hover:bg-white/[0.09]',

  FORM_SELECT: {
    trigger: `${GLASS_CONTROL_BASE} ${GLASS_SELECT_STATE} !bg-white/65 dark:!bg-white/[0.045] !rounded-full !h-9 !min-h-9 transition-[background-color,border-color,box-shadow,color] duration-200`,
    value: 'text-sm font-medium text-foreground/55 group-data-[has-value=true]:text-foreground',
    selectorIcon: 'text-foreground/60',
    listbox: 'p-1',
    popoverContent: GLASS_POPOVER_CONTENT
  },

  // Tabs style: Matches GLASS_CONTROL_BASE so switching capsules share the same surface as inputs
  GLASS_TABS: {
    tabList: `${GLASS_CONTROL_BASE} p-0 overflow-visible rounded-full`,
    cursor:
      'w-full bg-background dark:bg-[#262B35] dark:border dark:border-white/[0.07] shadow-md dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_6px_rgba(0,0,0,0.35)] rounded-full',
    tabContent:
      'font-medium text-foreground/75 group-data-[selected=true]:text-primary transition-colors',
    tab: 'h-8 px-3'
  },

  COMPACT_TABS: {
    tabList: `${GLASS_CONTROL_BASE} p-0 overflow-visible rounded-full`,
    cursor:
      'w-full bg-background dark:bg-[#262B35] dark:border dark:border-white/[0.07] shadow-md dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_6px_rgba(0,0,0,0.35)] rounded-full',
    tabContent:
      'font-medium text-foreground/75 group-data-[selected=true]:text-primary transition-colors',
    tab: 'h-7 px-3'
  },

  // Small item cards (like tools connectivity check)
  GLASS_ITEM_CARD:
    'rt-glass-surface bg-white/55 dark:bg-[#1B1F26]/84 border border-white/65 dark:border-white/[0.065] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.26)] transition-[transform,background-color,border-color,box-shadow,opacity] duration-150 ease-out',

  // Lightweight surface for inner cards inside secondary modals
  MODAL_ITEM_CARD:
    'rounded-2xl border border-default-200/80 bg-white/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_1px_3px_rgba(15,23,42,0.04)] dark:border-white/[0.07] dark:bg-[#1D2129]/88 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_10px_rgba(0,0,0,0.3)]',

  // Interactive option rows nested inside modals
  MODAL_OPTION_CARD:
    'rounded-xl border border-default-200/75 bg-white/65 shadow-sm transition-[background-color,border-color,box-shadow] duration-200 hover:border-default-300/80 hover:bg-white/95 hover:shadow-md dark:border-white/[0.07] dark:bg-[#1E222A]/88 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.045),0_2px_8px_rgba(0,0,0,0.28)] dark:hover:border-white/[0.115] dark:hover:bg-[#252A34]/95 dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_6px_16px_rgba(0,0,0,0.42)]',

  // Unified style for list items (connections, logs) without spatial translation
  LIST_CARD: `rt-glass-list bg-default-100/60 dark:bg-[#1B1F26]/80 border border-default-200/60 dark:border-white/[0.065] hover:bg-default-200/70 dark:hover:bg-[#222730]/92 hover:border-default-300/80 dark:hover:border-white/[0.105] hover:shadow-md dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_6px_16px_rgba(0,0,0,0.38)] ${CARD_TRANSITION}`,

  // Style for proxy nodes and proxy group cards (unified hover & selected feedback)
  PROXY_ITEM_CARD:
    'rt-glass-list bg-white/40 border-white/40 dark:bg-[#1B1F26]/84 dark:border-white/[0.065] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_8px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.28)] hover:-translate-y-px data-[hover=true]:-translate-y-px hover:bg-white/68 data-[hover=true]:bg-white/68 dark:hover:bg-[#232832]/94 dark:data-[hover=true]:bg-[#232832]/94 hover:border-primary/25 data-[hover=true]:border-primary/25 dark:hover:border-primary/32 dark:data-[hover=true]:border-primary/32 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_6px_16px_rgba(0,111,238,0.08)] data-[hover=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_6px_16px_rgba(0,111,238,0.08)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.085),0_8px_20px_rgba(0,0,0,0.44)] dark:data-[hover=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.085),0_8px_20px_rgba(0,0,0,0.44)] transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] data-[pressed=true]:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none',

  PROXY_ITEM_SELECTED: `rt-glass-selected ${GLASS_SURFACE_PRIMARY} z-10 transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] data-[pressed=true]:scale-[0.98] motion-reduce:transition-none`,
  PROXY_ITEM_FIXED:
    'rt-glass-selected-secondary bg-secondary/[0.08] dark:bg-secondary/[0.13] border border-transparent! dark:border-secondary/30! hover:bg-secondary/[0.11] dark:hover:bg-secondary/[0.17] shadow-none! dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_4px_14px_rgba(0,0,0,0.28)]! backdrop-blur-none! transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out data-[pressed=true]:scale-[0.98] motion-reduce:transition-none',

  // Sidebar hero cards (ProxyCard, ConnCard) with pure Liquid Glass hover
  SIDEBAR_HERO_CARD:
    'rt-glass-surface relative overflow-hidden border antialiased bg-white/35 dark:bg-[#191D24]/86 backdrop-blur-md border-white/40 dark:border-white/[0.065] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_1px_3px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.28)] hover:-translate-y-px data-[hover=true]:-translate-y-px hover:bg-white/62 data-[hover=true]:bg-white/62 dark:hover:bg-[#21262E]/94 dark:data-[hover=true]:bg-[#21262E]/94 hover:border-white/80 data-[hover=true]:border-white/80 dark:hover:border-white/[0.11] dark:data-[hover=true]:border-white/[0.11] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_6px_18px_rgba(0,0,0,0.07)] data-[hover=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_6px_18px_rgba(0,0,0,0.07)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.085),0_8px_22px_rgba(0,0,0,0.45)] dark:data-[hover=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.085),0_8px_22px_rgba(0,0,0,0.45)] transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] data-[pressed=true]:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none',

  SIDEBAR_HERO_ACTIVE: `relative overflow-hidden antialiased ${SIDEBAR_SELECTION}`,

  // Sidebar row hover state: neutral frosted glass highlight without colored border framing
  SIDEBAR_ITEM:
    'border border-transparent hover:bg-white/55 dark:hover:bg-white/[0.055] hover:border-white/60 dark:hover:border-white/[0.075] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none',

  // Sidebar active state: Match the lightweight TUN capsule highlight
  SIDEBAR_ACTIVE: SIDEBAR_SELECTION,

  // Glass card style (used for tooltips, popovers etc)
  GLASS_CARD:
    'rt-glass-popover bg-background/78 dark:bg-[#1A1E26]/92 border border-default-200/45 dark:border-white/[0.09] shadow-lg dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_20px_48px_-8px_rgba(0,0,0,0.68)] backdrop-blur-2xl backdrop-saturate-150',

  // Compact desktop context menu surface
  GLASS_CONTEXT_MENU:
    'rt-glass-popover bg-white/92 dark:bg-[#1B1F27]/94 border border-default-200/80 dark:border-white/[0.1] shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16),0_2px_8px_-2px_rgba(15,23,42,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_36px_-8px_rgba(0,0,0,0.65)] backdrop-blur-2xl backdrop-saturate-150',

  // Management card typography
  MANAGEMENT_TITLE:
    'text-ellipsis whitespace-nowrap overflow-hidden text-md font-bold leading-[32px] text-foreground',
  MANAGEMENT_TYPE_BADGE:
    'inline-flex max-w-full items-center truncate rounded-md bg-default-200/55 px-2 py-0.5 text-[11px] font-medium tracking-tight text-foreground/75 dark:bg-white/[0.06] dark:text-foreground/80',
  MANAGEMENT_ACTION_BUTTON: 'h-[28px] w-[28px] min-w-[28px] rounded-full p-0',
  MANAGEMENT_ACTION_ICON: 'text-[14px] text-foreground/75',
  MANAGEMENT_STATUS_BUTTON: 'h-6 min-w-0 px-3 text-[12px]',
  MANAGEMENT_STATUS_PRIMARY: 'bg-primary text-white font-semibold shadow-xs',
  MANAGEMENT_STATUS_ENABLED:
    'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 font-medium shadow-none hover:bg-emerald-500/20',
  MANAGEMENT_STATUS_INACTIVE:
    'border-default-200 bg-default-100/70 text-foreground/75 shadow-none hover:border-default-300 hover:bg-default-200/70 hover:text-foreground dark:border-white/[0.08] dark:bg-white/[0.055] dark:hover:bg-white/[0.085]',
  MANAGEMENT_META_TEXT: 'text-sm text-foreground',
  MANAGEMENT_META_BUTTON: 'h-[20px] p-1 m-0 text-xs text-foreground',
  MANAGEMENT_FOOTER_ROW: 'flex items-center justify-between text-sm text-foreground',

  // 详情弹窗 / 面板内的中性信息卡片底座
  DETAIL_SURFACE:
    'rounded-[12px] border border-default-200/85 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.075] dark:bg-[#1B1F26]/90 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.045),0_2px_8px_rgba(0,0,0,0.28)]',
  DETAIL_SURFACE_HOVER:
    'hover:bg-white dark:hover:bg-[#222730]/95 hover:border-default-300 dark:hover:border-white/[0.115]',

  GLASS_SELECT: {
    trigger: `${GLASS_CONTROL_BASE} ${GLASS_SELECT_STATE} bg-white/60 dark:bg-white/[0.045] rounded-full h-8 min-h-8 transition-[background-color,border-color,box-shadow,color] duration-200`,
    value: 'text-sm font-medium text-foreground/55 group-data-[has-value=true]:text-foreground',
    selectorIcon: 'text-foreground/60',
    listbox: 'p-1',
    popoverContent: GLASS_POPOVER_CONTENT
  },

  // Dropdown / Popover style: Compact desktop menu surface aligned with context menus
  GLASS_POPOVER: GLASS_POPOVER_CONTENT,
  GLASS_DROPDOWN: {
    content: GLASS_DROPDOWN_CONTENT
  },
  GLASS_DROPDOWN_MENU: {
    base: 'p-0',
    list: 'gap-0.5'
  },
  GLASS_DROPDOWN_ITEM: {
    base: 'min-h-[30px] rounded-lg px-2.5 py-1.5 gap-2 transition-colors duration-100 after:bg-default-200/80 dark:after:bg-white/[0.08]',
    title: 'text-[13px] font-medium leading-tight',
    description: 'text-[11px] text-foreground/60'
  },

  // Data Grid Style
  GLASS_TABLE_HEADER:
    'rt-glass-surface group relative px-3 py-2 text-start text-xs font-semibold tracking-wide text-foreground/75 bg-white/78 dark:bg-[#161920]/90 backdrop-blur-md border-b border-default-200/60 dark:border-white/[0.065] select-none',
  GLASS_TABLE_ROW:
    'group relative transition-[background-color,box-shadow] duration-150 ease-out cursor-pointer hover:bg-default-100/55 dark:hover:bg-white/[0.045] data-[selected=true]:bg-primary/[0.08] dark:data-[selected=true]:bg-primary/[0.13]'
}
