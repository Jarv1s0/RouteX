const GLASS_POPOVER_CONTENT =
  'rt-glass-popover backdrop-blur-2xl backdrop-saturate-150 bg-white/88 dark:bg-zinc-900/82 rounded-2xl border border-default-200/70 dark:border-white/12 shadow-[0_12px_32px_-4px_rgba(0,0,0,0.12),0_2px_6px_rgba(0,0,0,0.05)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)] animate-pop-in max-h-[300px] overflow-y-auto'
const GLASS_CONTROL_BASE =
  'rt-glass-control bg-white/40 dark:bg-white/5 backdrop-blur-md border border-white/60 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.02),0_1px_2px_rgba(0,0,0,0.2)]'
const GLASS_INPUT_STATE =
  'group-data-[hover=true]:bg-white/60 dark:group-data-[hover=true]:bg-white/10 group-data-[focus=true]:bg-white dark:group-data-[focus=true]:bg-default-100/60 group-data-[focus=true]:border-primary/50 group-data-[focus=true]:shadow-[0_0_0_1px_hsl(var(--heroui-primary)),0_4px_12px_rgba(0,0,0,0.05)]'
const SETTING_INPUT_WRAPPER = `${GLASS_CONTROL_BASE} ${GLASS_INPUT_STATE} !bg-white/60 dark:!bg-white/[0.06] rounded-2xl !h-8 !min-h-8 transition-colors duration-200`
const SETTING_INPUT_STYLE = {
  inputWrapper: SETTING_INPUT_WRAPPER,
  input: 'bg-transparent text-sm text-foreground',
  innerWrapper: 'bg-transparent'
}
const GLASS_SELECT_STATE =
  'data-[hover=true]:bg-white/75 dark:data-[hover=true]:bg-white/[0.1] data-[hover=true]:border-default-300/80 dark:data-[hover=true]:border-white/20 data-[open=true]:bg-white dark:data-[open=true]:bg-default-100/80 data-[open=true]:border-primary/70 data-[open=true]:ring-2 data-[open=true]:ring-primary/15 data-[focus=true]:border-primary/60'
const CARD_TRANSITION = 'transition-[background-color,border-color,box-shadow,opacity] duration-300'
const GLASS_SURFACE_STATIC =
  'bg-white/40 border-white/40 dark:bg-black/20 dark:border-white/10'
const GLASS_SURFACE_NEUTRAL = `${GLASS_SURFACE_STATIC} hover:bg-white/60 hover:border-white/60 dark:hover:bg-white/5 dark:hover:border-white/20`
const GLASS_SURFACE_PRIMARY =
  'bg-primary/10 hover:bg-primary/15 border-primary/20 hover:border-primary/30 dark:bg-primary/15 dark:hover:bg-primary/20 dark:border-primary/30 dark:hover:border-primary/40'

export const CARD_STYLES = {
  // Base styles shared by all cards (transitions, borders, overflow)
  ROUNDED: 'rounded-2xl',
  BASE: 'relative overflow-hidden border antialiased transition-[background-color,border-color,box-shadow,opacity] duration-300 ease-out',

  // Shared glass surfaces for subscription, override, and auxiliary management cards.
  MANAGEMENT_CARD:
    'relative overflow-hidden rounded-2xl border antialiased backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_8px_rgba(0,0,0,0.04)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_6px_16px_rgba(0,0,0,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.2)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_6px_16px_rgba(0,0,0,0.3)] transition-[background-color,border-color,box-shadow] duration-200 ease-out data-[pressed=true]:scale-100 motion-reduce:transition-none',
  MANAGEMENT_NEUTRAL: `rt-glass-surface ${GLASS_SURFACE_NEUTRAL}`,
  MANAGEMENT_PRIMARY: `rt-glass-selected ${GLASS_SURFACE_PRIMARY}`,
  CONNECTION_ITEM_CARD: `rt-glass-list backdrop-blur-md ${GLASS_SURFACE_NEUTRAL} shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_6px_rgba(0,0,0,0.04)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_4px_12px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_6px_rgba(0,0,0,0.2)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_4px_12px_rgba(0,0,0,0.28)]`,
  CONNECTION_ITEM_SELECTED: `rt-glass-selected backdrop-blur-md ${GLASS_SURFACE_PRIMARY} shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_2px_10px_rgba(0,111,238,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_10px_rgba(0,111,238,0.2)]`,

  // Static glass panels (dashboard, tools, topology) aligned with management cards without hover lift
  INACTIVE: `rt-glass-panel backdrop-blur-md ${GLASS_SURFACE_STATIC} shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_8px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.2)] ${CARD_TRANSITION}`,

  // Static sidebar section container without hover elevation
  SIDEBAR_SECTION:
    'rt-glass-panel border bg-white/30 dark:bg-black/20 backdrop-blur-md border-white/30 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_1px_2px_rgba(0,0,0,0.2)]',

  // Shared glass control surface for inputs, selects, tabs, and capsules
  GLASS_CONTROL: GLASS_CONTROL_BASE,

  // Scope pill-shaped inputs to shared toolbars.
  GLASS_TOOLBAR: 'glass-toolbar',
  GLASS_TOOLBAR_BUTTON: 'rounded-full',

  // Input style: Matches the glass toolbar aesthetic
  GLASS_INPUT: {
    inputWrapper: `${GLASS_CONTROL_BASE} ${GLASS_INPUT_STATE} rounded-2xl !h-8 !min-h-8 transition-colors duration-300`,
    input: 'text-sm text-foreground',
    innerWrapper: 'bg-transparent'
  },

  // Form input & select styles: Unified controls for modal/settings forms
  FORM_INPUT: {
    inputWrapper: `${GLASS_CONTROL_BASE} ${GLASS_INPUT_STATE} !bg-white/60 dark:!bg-white/5 !rounded-full !h-9 !min-h-9 transition-colors duration-300`,
    input: 'text-sm text-foreground',
    innerWrapper: 'bg-transparent'
  },

  SETTING_INPUT: SETTING_INPUT_STYLE,

  SETTING_NUMBER_INPUT: SETTING_INPUT_STYLE,

  SUB_PANEL:
    'rounded-xl border border-default-200/50 bg-default-100/45 dark:border-white/[0.06] dark:bg-white/[0.04]',

  SUB_LIST_PANEL:
    'rounded-lg border border-default-200/45 bg-white/55 dark:border-white/[0.06] dark:bg-black/20',

  STATS_ICON_CHIP:
    'flex shrink-0 items-center justify-center border border-default-200/60 bg-default-100/75 text-foreground/75 dark:border-white/10 dark:bg-white/[0.06]',

  FILTER_PILL_BASE:
    'px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer border',
  FILTER_PILL_ACTIVE: 'bg-primary/15 text-primary border-primary/30',
  FILTER_PILL_INACTIVE:
    'bg-default-100/60 dark:bg-default-100/20 text-foreground/75 border-transparent hover:text-foreground hover:bg-default-200/60',

  FORM_SELECT: {
    trigger: `${GLASS_CONTROL_BASE} ${GLASS_SELECT_STATE} !bg-white/65 dark:!bg-white/[0.06] !rounded-full !h-9 !min-h-9 transition-all duration-200`,
    value: 'text-sm font-medium text-foreground/55 group-data-[has-value=true]:text-foreground',
    selectorIcon: 'text-foreground/60',
    listbox: 'p-1',
    popoverContent: GLASS_POPOVER_CONTENT
  },

  // Tabs style: Matches GLASS_CONTROL_BASE so switching capsules share the same surface as inputs
  GLASS_TABS: {
    tabList: `${GLASS_CONTROL_BASE} p-0 overflow-visible rounded-full`,
    cursor: 'w-full bg-background dark:bg-default-100 shadow-md rounded-full',
    tabContent:
      'font-medium text-foreground/75 group-data-[selected=true]:text-primary transition-colors',
    tab: 'h-8 px-3'
  },

  COMPACT_TABS: {
    tabList: `${GLASS_CONTROL_BASE} p-0 overflow-visible rounded-full`,
    cursor: 'w-full bg-background dark:bg-default-100 shadow-md rounded-full',
    tabContent:
      'font-medium text-foreground/75 group-data-[selected=true]:text-primary transition-colors',
    tab: 'h-7 px-3'
  },

  // Small item cards (like tools connectivity check)
  GLASS_ITEM_CARD:
    'rt-glass-surface bg-white/55 dark:bg-white/[0.05] border border-white/65 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_1px_4px_rgba(0,0,0,0.03)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_2px_6px_rgba(0,0,0,0.2)] transition-[transform,background-color,border-color,box-shadow,opacity] duration-150 ease-out',

  // Lightweight surface for inner cards inside secondary modals
  MODAL_ITEM_CARD:
    'rounded-2xl border border-default-200/80 bg-white/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_1px_3px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.25)]',

  // Unified style for list items (connections, logs) without spatial translation
  LIST_CARD: `rt-glass-list bg-default-100/60 dark:bg-default-50/30 border border-default-200/60 dark:border-white/10 hover:bg-default-200/70 dark:hover:bg-default-100/50 hover:border-default-300/80 dark:hover:border-white/20 hover:shadow-md dark:hover:shadow-black/40 ${CARD_TRANSITION}`,

  // Style for proxy nodes and proxy group cards (unified hover & selected feedback)
  PROXY_ITEM_CARD:
    'rt-glass-list backdrop-blur-md bg-white/40 border-white/40 dark:bg-white/[0.04] dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_8px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_rgba(0,0,0,0.2)] hover:-translate-y-px data-[hover=true]:-translate-y-px hover:bg-white/68 data-[hover=true]:bg-white/68 dark:hover:bg-primary/[0.08] dark:data-[hover=true]:bg-primary/[0.08] hover:border-primary/25 data-[hover=true]:border-primary/25 dark:hover:border-primary/35 dark:data-[hover=true]:border-primary/35 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_6px_16px_rgba(0,111,238,0.08)] data-[hover=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_6px_16px_rgba(0,111,238,0.08)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_18px_rgba(0,0,0,0.45)] dark:data-[hover=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_18px_rgba(0,0,0,0.45)] transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] data-[pressed=true]:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none',

  PROXY_ITEM_SELECTED:
    'rt-glass-selected bg-primary/10 dark:bg-primary/15 border-primary/25 dark:border-primary/40 hover:bg-primary/[0.14] data-[hover=true]:bg-primary/[0.14] hover:border-primary/35 data-[hover=true]:border-primary/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_12px_rgba(0,111,238,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_12px_rgba(0,111,238,0.22)] backdrop-blur-md z-10 transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] data-[pressed=true]:scale-[0.98] motion-reduce:transition-none',

  // Sidebar hero cards (ProxyCard, ConnCard) with pure Liquid Glass hover
  SIDEBAR_HERO_CARD:
    'rt-glass-surface relative overflow-hidden border antialiased bg-white/35 dark:bg-black/20 backdrop-blur-md border-white/40 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_1px_3px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_1px_3px_rgba(0,0,0,0.2)] hover:-translate-y-px data-[hover=true]:-translate-y-px hover:bg-white/62 data-[hover=true]:bg-white/62 dark:hover:bg-white/[0.08] dark:data-[hover=true]:bg-white/[0.08] hover:border-white/80 data-[hover=true]:border-white/80 dark:hover:border-white/25 dark:data-[hover=true]:border-white/25 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_6px_18px_rgba(0,0,0,0.07)] data-[hover=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_6px_18px_rgba(0,0,0,0.07)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_20px_rgba(0,0,0,0.42)] dark:data-[hover=true]:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_20px_rgba(0,0,0,0.42)] transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] data-[pressed=true]:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none',

  SIDEBAR_HERO_ACTIVE:
    'rt-glass-selected relative overflow-hidden border antialiased bg-primary/10 dark:bg-primary/15 border-primary/25 dark:border-primary/35 hover:bg-primary/[0.14] data-[hover=true]:bg-primary/[0.14] hover:border-primary/35 data-[hover=true]:border-primary/35 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_rgba(0,112,243,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_4px_16px_rgba(0,112,243,0.2)] transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] data-[pressed=true]:scale-[0.98] motion-reduce:transition-none',

  // Sidebar row hover state: neutral frosted glass highlight without colored border framing
  SIDEBAR_ITEM:
    'border border-transparent hover:bg-white/55 dark:hover:bg-white/[0.08] hover:border-white/60 dark:hover:border-white/15 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none',

  // Sidebar active state: Match mode switcher active pill
  SIDEBAR_ACTIVE:
    'rt-glass-selected border border-primary/20 dark:border-primary/30 bg-primary/15 dark:bg-primary/20 hover:bg-primary/[0.18] dark:hover:bg-primary/[0.24] backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-[background-color,border-color,transform,opacity] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none',

  // Glass card style (used for tooltips etc)
  GLASS_CARD:
    'rt-glass-popover bg-background/78 dark:bg-default-100/78 border border-default-200/45 dark:border-white/8 shadow-lg backdrop-blur-[8px]',

  // Management card typography
  MANAGEMENT_TITLE:
    'text-ellipsis whitespace-nowrap overflow-hidden text-md font-bold leading-[32px] text-foreground',
  MANAGEMENT_TYPE_BADGE:
    'inline-flex max-w-full items-center truncate rounded-full border border-default-200/80 bg-default-100/70 px-2.5 py-0.5 text-[11px] font-medium tracking-tight text-foreground/80 dark:border-white/10 dark:bg-white/[0.06]',
  MANAGEMENT_ACTION_BUTTON: 'h-[28px] w-[28px] min-w-[28px] rounded-full p-0',
  MANAGEMENT_ACTION_ICON: 'text-[21px] text-foreground',
  MANAGEMENT_STATUS_BUTTON: 'h-6 min-w-0 px-3 text-[12px]',
  MANAGEMENT_STATUS_INACTIVE:
    'border-default-200 bg-default-100/70 text-foreground/75 shadow-none hover:border-default-300 hover:bg-default-200/70 hover:text-foreground dark:border-white/10 dark:bg-white/[0.06] dark:hover:bg-white/[0.09]',
  MANAGEMENT_META_TEXT: 'text-sm text-foreground',
  MANAGEMENT_META_BUTTON: 'h-[20px] p-1 m-0 text-xs text-foreground',
  MANAGEMENT_FOOTER_ROW: 'flex items-center justify-between text-sm text-foreground',

  GLASS_SELECT: {
    trigger: `${GLASS_CONTROL_BASE} ${GLASS_SELECT_STATE} bg-white/60 dark:bg-white/[0.06] rounded-full h-8 min-h-8 transition-all duration-200`,
    value: 'text-sm font-medium text-foreground/55 group-data-[has-value=true]:text-foreground',
    selectorIcon: 'text-foreground/60',
    listbox: 'p-1',
    popoverContent: GLASS_POPOVER_CONTENT
  },

  // Dropdown / Popover style: Matches GLASS_SELECT popover
  GLASS_POPOVER: GLASS_POPOVER_CONTENT,
  GLASS_DROPDOWN: {
    content: GLASS_POPOVER_CONTENT
  },

  // Data Grid Style
  GLASS_TABLE_HEADER:
    'rt-glass-surface group relative px-3 py-2 text-start text-xs font-semibold tracking-wide text-foreground/75 bg-white/78 dark:bg-zinc-900/78 backdrop-blur-md border-b border-default-200/60 dark:border-white/10 select-none',
  GLASS_TABLE_ROW:
    'group relative transition-[background-color,box-shadow] duration-150 ease-out cursor-pointer hover:bg-default-100/55 dark:hover:bg-white/[0.06] data-[selected=true]:bg-primary/[0.08] dark:data-[selected=true]:bg-primary/[0.14]'
}
