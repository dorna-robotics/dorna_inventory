import { useSyncExternalStore } from 'react'

// Pages live in the address after the #, so the phone's back button works and any page can be linked to.
const sub = (f: () => void) => {
  addEventListener('hashchange', f)
  return () => removeEventListener('hashchange', f)
}

// Each page remembers how many came before it, so Back knows whether there's one to return to inside the app.
let step = (history.state as { step?: number } | null)?.step ?? 0
let replacing = false
history.replaceState({ step }, '')
addEventListener('hashchange', () => {
  const known = (history.state as { step?: number } | null)?.step
  step = known ?? (replacing ? step : step + 1)
  replacing = false
  if (known === undefined) history.replaceState({ step }, '')
})

export function go(path: string, replace = false): void {
  if (!replace) location.hash = '/' + path
  else if (location.hash !== '#/' + path) {
    replacing = true
    location.replace('#/' + path)
  }
}
/** The page before this one, or `otherwise` when the app was opened right here (from a scanned QR label, say). */
export const back = (otherwise: string): void => (step > 0 ? history.back() : go(otherwise, true))

export interface Route {
  page: string
  arg: string
  params: URLSearchParams
}
export function useRoute(): Route {
  const hash = useSyncExternalStore(sub, () => location.hash)
  const [path, q] = hash.replace(/^#\/?/, '').split('?')
  const [page, arg = ''] = path.split('/')
  let a = arg
  try {
    a = decodeURIComponent(arg)
  } catch {
    /* keep as typed */
  }
  return { page: page || 'scan', arg: a, params: new URLSearchParams(q) }
}
export const binPath = (code: string): string => 'bin/' + encodeURIComponent(code)
