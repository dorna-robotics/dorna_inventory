import type { Bin, Item, Link, LogEntry } from './types'

// ---------- ordering ----------

export type Status = 'ordered' | 'requested' | 'out' | 'low' | 'ok'

export const isLow = (i: Pick<Item, 'tracked' | 'qty' | 'min'>): boolean => i.tracked && (i.qty <= 0 || (i.min !== null && i.qty <= i.min))

export function statusOf(i: Item): Status {
  if (i.ordered) return 'ordered'
  if (i.tracked && i.qty <= 0) return 'out'
  if (i.request) return 'requested'
  return isLow(i) ? 'low' : 'ok'
}

export const needsOrder = (i: Item): boolean => !i.ordered && (!!i.request || isLow(i))

/** What a change in the count means for the item: a line for the history, and whether an order is now finished. */
export function countChange(i: Item, to: number, how: 'adjust' | 'count'): { text: string; clearOrder: boolean } {
  const d = to - i.qty
  const span = `(${i.qty} → ${to})`
  let text = how === 'count' ? `set the count to ${to} (was ${i.qty})` : d > 0 ? `added ${d} ${span}` : `took ${-d} ${span}`
  const before = isLow(i)
  const after = isLow({ ...i, qty: to })
  if (!before && after && !i.ordered) text += to <= 0 ? '. Out of stock, flagged to order' : `. Flagged to order (at or below ${i.min})`
  const clearOrder = d > 0 && !after && ((before && !!i.request) || !!i.ordered)
  return { text, clearOrder }
}

// ---------- barcodes ----------

export const nextCode = (n: number): string => 'B' + String(n).padStart(4, '0')

/** Barcodes are record ids too, and those can't contain a slash. */
export const binIdOf = (code: string): string => encodeURIComponent(code)

/** What a scan or typed code refers to. QR labels hold a link to the bin; barcodes hold just the code. */
export function readCode(raw: string): string {
  let s = raw.trim()
  const m = s.match(/#\/bin\/([^/?#\s]+)/)
  if (m) {
    try {
      s = decodeURIComponent(m[1])
    } catch {
      s = m[1]
    }
  }
  // Typed by hand: "b12" and "12" both mean B0012.
  const short = s.match(/^b?(\d{1,4})$/i)
  if (short) return nextCode(Number(short[1]))
  if (/^b\d+$/i.test(s)) return s.toUpperCase()
  return s.slice(0, 80)
}

// ---------- links ----------

/** Only ordinary web links are kept, so a saved link can never run anything. */
export function cleanUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+:\d/.test(s) ? s : 'https://' + s)
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null
  } catch {
    return null
  }
}

export const linkLabel = (l: Link): string => l.label || new URL(l.url).hostname.replace(/^www\./, '')

// ---------- search ----------

const norm = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
const words = (s: string): string[] => norm(s).split(/[^a-z0-9.]+/).filter(Boolean)

/** True if a and b differ by at most one letter added, missing, changed or swapped. */
export function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  const ra = a.slice(i)
  const rb = b.slice(i)
  return ra.slice(1) === rb || ra === rb.slice(1) || ra.slice(1) === rb.slice(1) || (ra.length > 1 && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2))
}

/** 0 for no match, higher for better. Every word typed has to match something. */
export function score(query: string, fields: { text: string; weight: number }[]): number {
  const q = words(query)
  if (!q.length) return 1
  let total = 0
  for (const w of q) {
    let best = 0
    for (const f of fields) {
      const text = norm(f.text)
      const ws = words(f.text)
      let s = 0
      if (ws.includes(w)) s = 4
      else if (ws.some((x) => x.startsWith(w))) s = 3
      else if (text.includes(w)) s = 2
      // Typos: letters only, so "m3" never finds "m4".
      else if (w.length >= 4 && !/\d/.test(w) && ws.some((x) => oneTypo(w, x) || oneTypo(w, x.slice(0, w.length)))) s = 1
      best = Math.max(best, s * f.weight)
    }
    if (!best) return 0
    total += best
  }
  return total
}

export const itemScore = (q: string, i: Item, b?: Bin): number =>
  score(q, [
    { text: i.name, weight: 5 },
    { text: b?.location ?? '', weight: 3 },
    { text: b ? `${b.code} ${b.name}` : '', weight: 3 },
    { text: `${i.notes} ${i.links.map((l) => l.label).join(' ')}`, weight: 1 }
  ])

export type Filter = 'all' | 'order' | 'ordered' | 'off' | 'deleted'

export function listItems(items: Item[], bins: Map<string, Bin>, filter: Filter, query: string): Item[] {
  const rank: Record<Status, number> = { out: 0, requested: 1, low: 1, ordered: 2, ok: 3 }
  return items
    .filter((i) => {
      if (filter === 'deleted') return i.deleted
      if (i.deleted) return false
      if (filter === 'order') return needsOrder(i)
      if (filter === 'ordered') return !!i.ordered
      if (filter === 'off') return !!bins.get(i.binId)?.off
      return true
    })
    .map((i) => ({ i, s: itemScore(query, i, bins.get(i.binId)) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => (query.trim() ? b.s - a.s : 0) || rank[statusOf(a.i)] - rank[statusOf(b.i)] || a.i.name.localeCompare(b.i.name, undefined, { numeric: true }))
    .map((x) => x.i)
}

export type Suggestion = { kind: 'item'; item: Item } | { kind: 'bin'; bin: Bin } | { kind: 'location'; location: string }

export function suggest(q: string, items: Item[], bins: Map<string, Bin>): Suggestion[] {
  if (!q.trim()) return []
  const top = <T,>(xs: T[], s: (x: T) => number, n: number): T[] =>
    xs.map((x) => ({ x, s: s(x) })).filter((y) => y.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map((y) => y.x)
  const live = [...bins.values()].filter((b) => !b.deleted)
  return [
    ...top(items.filter((i) => !i.deleted), (i) => itemScore(q, i, bins.get(i.binId)), 5).map((item) => ({ kind: 'item' as const, item })),
    ...top(locations(live), (l) => score(q, [{ text: l, weight: 1 }]), 2).map((location) => ({ kind: 'location' as const, location })),
    ...top(live, (b) => score(q, [{ text: `${b.code} ${b.name}`, weight: 1 }]), 2).map((bin) => ({ kind: 'bin' as const, bin }))
  ]
}

export const locations = (bins: Iterable<Bin>): string[] =>
  [...new Set([...bins].filter((b) => !b.deleted && b.location).map((b) => b.location))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

export const personId = (name: string): string => binIdOf(name.toLowerCase()).slice(0, 60)

// ---------- history ----------

export const uid = (): string => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('')

/** Ids count down with time, so the database hands back the newest entries first without an extra index. */
export const logId = (t: number): string => String(1e14 - t).padStart(15, '0') + '-' + uid()

export const entry = (by: string, text: string, about: { item?: Pick<Item, 'id' | 'binId' | 'name'>; bin?: Bin }, t = Date.now()): LogEntry => ({
  id: logId(t),
  t,
  by,
  itemId: about.item?.id ?? '',
  binId: about.bin?.id ?? about.item?.binId ?? '',
  name: about.item?.name ?? (about.bin ? about.bin.name || about.bin.code : ''),
  text
})

export function ago(t: number, now = Date.now()): string {
  const m = Math.round((now - t) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const d = new Date(t)
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === new Date(now).toDateString()) return `today ${time}`
  if (d.toDateString() === new Date(now - 864e5).toDateString()) return `yesterday ${time}`
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' })}, ${time}`
}
