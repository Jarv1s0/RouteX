import React from 'react'
import { version } from '@renderer/utils/init'
import appIcon from '@renderer/assets/app-icon.png'
import UpdaterButton from '@renderer/components/updater/updater-button'

interface LatestVersion {
  version: string
  releaseNotes: string
}

interface Props {
  latest?: LatestVersion
}

const SidebarNameplate: React.FC<Props> = ({ latest }) => {
  return (
    <section
      aria-label="RouteX Nameplate"
      className="mt-auto flex shrink-0 items-center gap-2.5 px-1.5 py-1"
    >
      <img
        src={appIcon}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="h-7 w-7 shrink-0 object-contain"
      />

      <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
        <span className="truncate text-[13px] font-bold leading-4 tracking-tight bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-600 bg-clip-text text-transparent dark:from-cyan-400 dark:via-blue-400 dark:to-indigo-400">
          RouteX
        </span>
        {version ? (
          <span className="truncate text-[10.5px] leading-3.5 font-data-numeric text-foreground/50">
            v{version}
          </span>
        ) : null}
      </div>

      {latest && latest.version ? (
        <div className="shrink-0">
          <UpdaterButton latest={latest} compact />
        </div>
      ) : null}
    </section>
  )
}

export default SidebarNameplate
