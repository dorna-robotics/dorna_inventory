import { useEffect, useState } from 'react'

// Every release ships a new service worker. Once it has downloaded, the app shows an Update button;
// tapping it switches to the new version. (Same approach as Concrete Calendar.)

declare const __BUILD__: string
let ready = false
const listeners = new Set<(r: boolean) => void>()
let reg: ServiceWorkerRegistration | null = null
const setReady = () => {
  ready = true
  listeners.forEach((l) => l(true))
}

async function check(): Promise<void> {
  if (ready) return
  try {
    await reg?.update()
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })
    // Newer version online, even if the service worker hasn't noticed yet.
    if (r.ok && ((await r.json()) as { build: string }).build !== __BUILD__) setReady()
  } catch {
    /* offline: try again later */
  }
}

export async function registerUpdates(): Promise<void> {
  if (!import.meta.env.PROD) return
  setInterval(check, 15 * 60 * 1000)
  setTimeout(check, 3000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
  if (!('serviceWorker' in navigator)) return
  reg = await navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => null)
  if (reg?.waiting && navigator.serviceWorker.controller) setReady()
  reg?.addEventListener('updatefound', () => {
    const w = reg!.installing
    w?.addEventListener('statechange', () => w.state === 'installed' && navigator.serviceWorker.controller && setReady())
  })
}

export async function installUpdate(): Promise<void> {
  const sw = navigator.serviceWorker
  if (reg?.waiting) {
    const switched = new Promise((r) => sw.addEventListener('controllerchange', r, { once: true }))
    reg.waiting.postMessage('skip-waiting')
    await Promise.race([switched, new Promise((r) => setTimeout(r, 4000))])
  } else {
    // The new version is online but not downloaded: drop the offline copy and load fresh. Inventory data is stored elsewhere.
    for (const r of (await sw?.getRegistrations()) ?? []) await r.unregister()
    for (const k of await caches.keys()) await caches.delete(k)
  }
  location.reload()
}

export function useUpdateReady(): boolean {
  const [r, set] = useState(ready)
  useEffect(() => {
    listeners.add(set)
    set(ready)
    return () => void listeners.delete(set)
  }, [])
  return r
}
