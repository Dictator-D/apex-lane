/**
 * Cross-browser Fullscreen API helper (including WebKit prefixed fallback for Safari/iOS).
 * Keeps mobile browser chrome and address bar hidden while playing.
 */
type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null
  webkitFullscreenEnabled?: boolean
  webkitExitFullscreen?: () => Promise<void> | void
}

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void
}

export function isFullscreenSupported(): boolean {
  const doc = document as FullscreenDoc
  const el = document.documentElement as FullscreenEl
  const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled
  const canRequest = typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function'
  return canRequest && enabled !== false
}

export function isFullscreenActive(): boolean {
  const doc = document as FullscreenDoc
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)
}

export async function toggleFullscreen(): Promise<boolean> {
  if (!isFullscreenSupported()) return false
  const doc = document as FullscreenDoc
  const el = document.documentElement as FullscreenEl
  try {
    if (isFullscreenActive()) {
      if (typeof doc.exitFullscreen === 'function') await doc.exitFullscreen()
      else if (typeof doc.webkitExitFullscreen === 'function') await doc.webkitExitFullscreen()
      return false
    }
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' })
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen()
    }
    return isFullscreenActive()
  } catch {
    return isFullscreenActive()
  }
}

export function onFullscreenChange(listener: (active: boolean) => void): () => void {
  const handler = () => listener(isFullscreenActive())
  document.addEventListener('fullscreenchange', handler)
  document.addEventListener('webkitfullscreenchange', handler)
  return () => {
    document.removeEventListener('fullscreenchange', handler)
    document.removeEventListener('webkitfullscreenchange', handler)
  }
}
