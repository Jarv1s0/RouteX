import { desktop } from '@renderer/api/desktop'
import { getVersion } from '@renderer/api/app'

export const platform: NodeJS.Platform = desktop.platform
export let version: string = ''

export async function init(): Promise<void> {
  version = await getVersion()
}
