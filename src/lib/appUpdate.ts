export const APP_BUILD = (import.meta.env.VITE_APP_BUILD as string | undefined) || 'dev'

export async function reloadIfUpdated(): Promise<void> {
  if (import.meta.env.DEV) return
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
    if (!response.ok) return
    const data = (await response.json()) as { build?: string }
    if (data.build && data.build !== APP_BUILD && sessionStorage.getItem('slaborraw.reloaded') !== data.build) {
      sessionStorage.setItem('slaborraw.reloaded', data.build)
      window.location.reload()
    }
  } catch {
    // Stay on the current build if the version check cannot run.
  }
}
