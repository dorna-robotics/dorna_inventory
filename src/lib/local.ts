import { binIdOf, nextCode } from './core'
import type { Backend, Bin, Item, LogEntry, Person, Shelf, Snapshot } from './types'

// Test mode: everything stays in this browser. Used by `npm run dev`.

interface Db {
  items: Record<string, Item>
  bins: Record<string, Bin>
  people: Record<string, Person>
  shelves: Record<string, Shelf>
  key?: string
  log: LogEntry[]
  next: number
}
const KEY = 'dorna-inventory-test'
const load = (): Db => ({ items: {}, bins: {}, people: {}, shelves: {}, log: [], next: 1, ...JSON.parse(localStorage.getItem(KEY) ?? 'null') })

export function localBackend(): Backend {
  let db = load()
  const subs = new Set<() => void>()
  const save = () => {
    db.log = db.log.slice(0, 2000)
    localStorage.setItem(KEY, JSON.stringify(db))
    subs.forEach((f) => f())
  }
  addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    db = load()
    subs.forEach((f) => f())
  })
  const sub = (f: () => void) => {
    subs.add(f)
    f()
    return () => void subs.delete(f)
  }
  return {
    synced: false,
    subscribe: (cb) => sub(() => cb({ items: Object.values(db.items), bins: Object.values(db.bins), people: Object.values(db.people), shelves: Object.values(db.shelves), ready: true } satisfies Snapshot)),
    async commit(ops, log) {
      for (const o of ops) {
        const t = db[o.table] as Record<string, object>
        const cur = { ...t[o.id], ...o.set, id: o.id } as { qty?: number }
        if (o.inc) cur.qty = (cur.qty ?? 0) + o.inc
        t[o.id] = cur
      }
      db.log.unshift(...log)
      save()
    },
    async createBins(want, bin, log) {
      const made: Bin[] = []
      const add = (code: string) => {
        const b: Bin = { id: binIdOf(code), code, ...bin, location: '', off: null, deleted: false, created: Date.now() }
        db.bins[b.id] = b
        made.push(b)
      }
      if ('code' in want) {
        const old = db.bins[binIdOf(want.code)]
        if (old && !old.deleted) throw new Error(`${want.code} is already in use.`)
        add(want.code)
      } else
        while (made.length < want.count) {
          const code = nextCode(db.next++)
          if (!db.bins[binIdOf(code)]) add(code)
        }
      db.log.unshift(log(made))
      save()
      return made
    },
    history: (w, limit, cb) => sub(() => cb(db.log.filter((l) => (!w.itemId || l.itemId === w.itemId) && (!w.binId || l.binId === w.binId) && (!w.binOnly || !l.itemId)).slice(0, limit))),
    readHistory: async (w, limit) => db.log.filter((l) => !w.itemId || l.itemId === w.itemId).slice(0, limit),
    aiKey: (cb) => sub(() => cb(db.key ?? '')),
    async saveAiKey(key) {
      db.key = key
      save()
    }
  }
}
