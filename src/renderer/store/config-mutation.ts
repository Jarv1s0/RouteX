import { notifyError } from '@renderer/utils/notify'

export async function runConfigMutation(
  action: () => Promise<void>,
  options: {
    errorTitle: string
    onAfter?: () => void | Promise<void>
  }
): Promise<boolean> {
  try {
    await action()
    return true
  } catch (error) {
    notifyError(error, { title: options.errorTitle })
    return false
  } finally {
    await options.onAfter?.()
  }
}
