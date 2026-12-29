import { useSyncExternalStore } from 'react'

// Pages live in the address after the #, so the phone's back button works and any page can be linked to.
const sub = (f: () => void) => {
  addEventListener('hashchange', f)
  return () => removeEventListener('hashchange', f)
}
export const go = (path: string, replace = false): void => (replace ? location.replace('#/' + path) : void (location.hash = '/' + path))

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
