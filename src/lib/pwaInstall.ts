type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
export type InstallState = 'available' | 'manual' | 'installed'
let pendingPrompt: InstallEvent | null = null
const listeners = new Set<() => void>()
let installedThisSession = false
const standalone = () => typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true)
const publish = () => listeners.forEach(listener => listener())
export const getInstallState = (): InstallState =>
  standalone() || installedThisSession ? 'installed' : pendingPrompt ? 'available' : 'manual'
export const subscribeInstallState = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function captureInstallPrompt(event: Event) {
  const prompt = event as InstallEvent
  if (typeof prompt.prompt !== 'function' || !prompt.userChoice) return
  event.preventDefault()
  pendingPrompt = prompt
  installedThisSession = false
  publish()
}
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', captureInstallPrompt)
  window.addEventListener('appinstalled', () => {
    installedThisSession = true
    pendingPrompt = null
    publish()
  })
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', publish)
}
export async function requestInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const current = pendingPrompt
  if (!current) return 'unavailable'
  // The native event is single-use. Call within the user's click, never on load.
  pendingPrompt = null
  publish()
  try {
    await current.prompt()
    return (await current.userChoice).outcome
  } catch {
    return 'unavailable'
  }
}
export function installInstructions(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints) {
  const appleMobile = /iPad|iPhone|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && touchPoints > 1)
  return appleMobile
    ? 'Open Chater in Safari, tap Share, then Add to Home Screen. Open Chater from your Home Screen.'
    : /Android/i.test(userAgent)
      ? 'Open Chater in Chrome, tap the browser menu, then Install app or Add to Home screen.'
      : 'Open your browser menu and choose Install Chater or Add to Home screen, if offered.'
}
