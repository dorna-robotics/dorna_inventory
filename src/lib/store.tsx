import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { checkCode, cleanCode, cloudBackend, useCloud } from './cloud'
import { countChange, entry, personId, uid } from './core'
import { localBackend } from './local'
import type { Backend, Bin, Item, Kind, Link, LogEntry, Op, Person, Shelf, Spot } from './types'

/** Nothing is loaded until this device has a team code. */
const noBackend: Backend = { synced: true, subscribe: () => () => undefined, commit: async () => undefined, createBins: async () => [], history: () => () => undefined, readHistory: async () => [], aiKey: () => () => undefined, saveAiKey: async () => undefined }
const local = useCloud ? null : localBackend()

const fullItem = (i: Partial<Item> & { id: string }): Item => ({ name: '?', binId: '', tracked: false, qty: 0, min: null, links: [], notes: '', request: null, ordered: null, deleted: false, created: 0, ...i })
const quote = (s: string): string => (s ? `“${s.length > 250 ? s.slice(0, 250) + '…' : s}”` : 'none')
const linksSaid = (a: Link[], b: Link[]): string => {
  const at = (l: Link) => `${l.label ? l.label + ' ' : ''}${l.url}`.slice(0, 150)
  const gone = a.filter((x) => !b.some((y) => at(x) === at(y))).map(at)
  const more = b.filter((x) => !a.some((y) => at(x) === at(y))).map(at)
  return `links (${[more.length && `added ${more.slice(0, 2).join(', ')}${more.length > 2 ? ` and ${more.length - 2} more` : ''}`, gone.length && `removed ${gone.slice(0, 2).join(', ')}${gone.length > 2 ? ` and ${gone.length - 2} more` : ''}`].filter(Boolean).join('; ') || 'reordered'})`
}
const fullBin = (b: Partial<Bin> & { id: string }, shelves: Map<string, Shelf>): Bin => {
  const s = shelves.get(b.shelf ?? '')
  return { code: b.id, name: '', shelf: '', row: 0, off: null, deleted: false, created: 0, ...b, location: s ? spotName(s, b.row ?? 0) : (b.location ?? '') }
}
export const spotName = (s: Shelf, row: number): string => `${s.name}, row ${row}`

export type ItemEdit = Pick<Item, 'name' | 'binId' | 'tracked' | 'qty' | 'min' | 'links' | 'notes'>

interface Actions {
  /** `via` is added to the history line, e.g. when Ask AI did it. */
  adjust(i: Item, delta: number, via?: string): void
  count(i: Item, n: number): void
  request(i: Item, note: string, via?: string): void
  cancelRequest(i: Item): void
  order(i: Item, via?: string): void
  /** `added` is how many went in, `count` what's there now (they can differ if the old count was off). */
  refilled(i: Item, added: number, count: number): void
  noteLabels(bs: Bin[], how: string): void
  addItem(v: ItemEdit): string
  editItem(i: Item, v: ItemEdit): void
  setItemDeleted(i: Item, deleted: boolean): void
  editBin(b: Bin, v: { name: string } & Spot): void
  /** Puts several bins on one shelf and row. */
  moveBins(bs: Bin[], to: Spot): void
  addShelf(name: string, rows: number): Shelf
  editShelf(s: Shelf, name: string, rows: number): void
  deleteShelf(s: Shelf): void
  saveAiKey(key: string): Promise<void>
  setOff(b: Bin, off: boolean): void
  deleteBin(b: Bin): void
  createBins(want: { count: number } | { code: string }, v: { name: string } & Spot): Promise<Bin[]>
}

interface Store extends Actions {
  synced: boolean
  ready: boolean
  /** Why the shared inventory can't be reached, if it can't. */
  problem: string
  online: boolean
  items: Item[]
  bins: Map<string, Bin>
  people: Person[]
  shelves: Map<string, Shelf>
  aiKey: string
  me: string
  setMe(name: string): void
  /** False until this device has given the team code. */
  joined: boolean
  join(name: string, code: string): Promise<void>
  toast(message: string): void
  history: Backend['history']
  readHistory: Backend['readHistory']
}

const Ctx = createContext<Store>(null!)
export const useStore = (): Store => useContext(Ctx)

export const cleanName = (s: string): string => s.trim().replace(/\s+/g, ' ').slice(0, 60)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<{ items: Item[]; bins: Map<string, Bin>; people: Person[]; shelves: Map<string, Shelf>; ready: boolean }>({ items: [], bins: new Map(), people: [], shelves: new Map(), ready: false })
  const [me, saveMe] = useState(() => localStorage.getItem('dorna-name') ?? '')
  const [code, setCode] = useState(() => localStorage.getItem('dorna-code') ?? '')
  const backend = useMemo(() => local ?? (code ? cloudBackend(code) : noBackend), [code])
  const [online, setOnline] = useState(navigator.onLine)
  const [message, setMessage] = useState('')
  const [problem, setProblem] = useState('')
  const timer = useRef(0)
  const toast = useCallback((m: string) => {
    setMessage(m)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 4000)
  }, [])

  useEffect(
    () =>
      backend.subscribe(
        (s) => {
          const shelves = new Map(s.shelves.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((x) => [x.id, x]))
          setData({ ready: s.ready, items: s.items.map(fullItem), shelves, bins: new Map(s.bins.map((b) => [b.id, fullBin(b, shelves)])), people: [...s.people].sort((a, b) => a.name.localeCompare(b.name)) })
        },
        (message, denied) => {
          if (!denied) return setProblem(message)
          // The team code was changed: ask for the new one.
          localStorage.removeItem('dorna-code')
          setCode('')
        }
      ),
    [backend]
  )
  useEffect(() => {
    if (data.ready || backend === noBackend) return setProblem('')
    const t = setTimeout(() => setProblem((p) => p || 'no answer from the server'), 10000)
    return () => clearTimeout(t)
  }, [data.ready, backend])
  const [aiKey, setAiKey] = useState('')
  useEffect(() => backend.aiKey(setAiKey), [backend])
  // Changes read the shelves as they are when made.
  const shelvesNow = useRef(data.shelves)
  shelvesNow.current = data.shelves
  useEffect(() => {
    const f = () => setOnline(navigator.onLine)
    addEventListener('online', f)
    addEventListener('offline', f)
    return () => {
      removeEventListener('online', f)
      removeEventListener('offline', f)
    }
  }, [])

  const actions = useMemo(() => {
    const commit = (ops: Op[], log: LogEntry[]) => void backend.commit(ops, log).catch((e) => toast(`That change wasn't saved: ${(e as Error).message}`))
    const item = (i: Item, set: Op['set'], text: string, kind: Kind, inc?: number, n = inc ?? 0) => commit([{ table: 'items', id: i.id, set, inc }], [entry(me, text, kind, { item: i }, n)])
    const now = () => ({ by: me, at: Date.now() })
    const where = (s: Spot) => (shelvesNow.current.get(s.shelf) ? spotName(shelvesNow.current.get(s.shelf)!, s.row) : 'no spot')
    const cleared = { request: null, ordered: null }
    const a: Actions = {
      adjust(i, d, via = '') {
        if (!d) return
        const { text, kind, clearOrder } = countChange(i, i.qty + d, 'adjust')
        // Added on the server, so two people adjusting at once both count.
        item(i, clearOrder ? cleared : {}, text + via, kind, d)
      },
      count(i, n) {
        if (n === i.qty) return
        const { text, kind, clearOrder } = countChange(i, n, 'count')
        item(i, { qty: n, ...(clearOrder ? cleared : {}) }, text, kind, undefined, n - i.qty)
      },
      request: (i, note, via = '') => item(i, { request: note ? { ...now(), note } : now(), ordered: null }, (note ? `requested more: ${note}` : 'requested more') + via, 'request'),
      cancelRequest: (i) => item(i, cleared, i.ordered ? 'cancelled the order' : 'cancelled the request', 'cancel'),
      order: (i, via = '') => item(i, { ordered: now() }, 'marked it ordered' + via, 'order'),
      refilled(i, added, count) {
        if (!i.tracked) return item(i, cleared, 'refilled it', 'arrive')
        const fixed = count !== i.qty + added ? `. Corrected the count to ${count}` : ''
        // Still short after a refill: the order is finished, and the low flag stays by itself.
        item(i, cleared, `refilled it with ${added} (${i.qty} → ${count})${fixed}`, 'arrive', count - i.qty, added)
      },
      noteLabels: (bs, how) => bs.length && commit([], [entry(me, bs.length === 1 ? `${how} the label` : `${how} ${bs.length} labels: ${bs.map((b) => b.code).join(', ').slice(0, 1200)}`, 'bin', bs.length === 1 ? { bin: bs[0] } : { name: 'Labels' })]),
      addItem(v) {
        const i: Item = { id: uid(), ...v, request: null, ordered: null, deleted: false, created: Date.now() }
        const { id, ...set } = i
        commit([{ table: 'items', id, set }], [entry(me, v.tracked ? `added this item with ${v.qty}` : 'added this item', 'new', { item: i }, v.qty)])
        return id
      },
      editItem(i, v) {
        const set: Record<string, unknown> = {}
        const said: string[] = []
        const labels: Record<keyof ItemEdit, string> = { name: 'name', binId: 'bin', tracked: 'counting', qty: 'count', min: 'order point', links: 'links', notes: 'notes' }
        for (const k of Object.keys(labels) as (keyof ItemEdit)[]) {
          if (JSON.stringify(v[k]) === JSON.stringify(i[k])) continue
          set[k] = v[k]
          said.push(k === 'name' ? `name (was ${i.name})` : k === 'binId' ? `bin (${decodeURIComponent(i.binId)} → ${decodeURIComponent(v.binId)})` : k === 'min' ? `order point (${i.min ?? 'none'} → ${v.min ?? 'none'})` : k === 'qty' ? `count (${i.qty} → ${v.qty})` : k === 'tracked' ? (v.tracked ? 'turned counting on' : 'turned counting off') : k === 'notes' ? `notes (${quote(i.notes)} → ${quote(v.notes)})` : k === 'links' ? linksSaid(i.links, v.links) : labels[k])
        }
        if (said.length) commit([{ table: 'items', id: i.id, set }], [entry(me, `edited ${said.join(', ')}`, 'edit', { item: { ...i, ...v } })])
      },
      setItemDeleted: (i, deleted) => item(i, { deleted }, deleted ? 'deleted this item' : 'restored this item', deleted ? 'delete' : 'restore'),
      editBin(b, v) {
        const moved = v.shelf !== b.shelf || v.row !== b.row
        const said = [v.name !== b.name && `renamed the bin (${b.name || 'no name'} → ${v.name || 'no name'})`, moved && `moved the bin (${b.location || 'no spot'} → ${where(v)})`].filter(Boolean)
        if (said.length) commit([{ table: 'bins', id: b.id, set: { ...v, ...(moved ? { location: '' } : {}) } }], [entry(me, said.join(' and '), 'bin', { bin: { ...b, ...v } })])
      },
      moveBins(bs, to) {
        const go = bs.filter((b) => b.shelf !== to.shelf || b.row !== to.row)
        // The database saves at most 500 records at a time.
        for (let n = 0; n < go.length; n += 200) {
          const some = go.slice(n, n + 200)
          commit(some.map((b) => ({ table: 'bins', id: b.id, set: { ...to, location: '' } })), some.map((b) => entry(me, `moved the bin (${b.location || 'no spot'} → ${where(to)})`, 'bin', { bin: b })))
        }
      },
      addShelf(name, rows) {
        const s: Shelf = { id: uid(), name, rows, deleted: false, created: Date.now() }
        const { id, ...set } = s
        commit([{ table: 'shelves', id, set }], [entry(me, `added this shelf with ${rows} ${rows === 1 ? 'row' : 'rows'}`, 'edit', { name })])
        return s
      },
      editShelf(s, name, rows) {
        const said = [name !== s.name && `renamed this shelf (was ${s.name})`, rows !== s.rows && `changed its rows (${s.rows} → ${rows})`].filter(Boolean)
        if (said.length) commit([{ table: 'shelves', id: s.id, set: { name, rows } }], [entry(me, said.join(' and '), 'edit', { name })])
      },
      deleteShelf: (s) => commit([{ table: 'shelves', id: s.id, set: { deleted: true } }], [entry(me, 'deleted this shelf', 'edit', { name: s.name })]),
      async saveAiKey(key) {
        await backend.saveAiKey(key)
        commit([], [entry(me, 'changed the Ask AI key', 'edit', { name: 'Ask AI' })])
      },
      setOff: (b, off) => commit([{ table: 'bins', id: b.id, set: { off: off ? now() : null } }], [entry(me, off ? 'took the bin off the shelf' : 'put the bin back on the shelf', off ? 'off' : 'on', { bin: b })]),
      deleteBin: (b) => commit([{ table: 'bins', id: b.id, set: { deleted: true } }], [entry(me, 'deleted the bin', 'bin', { bin: b })]),
      createBins: (want, v) => backend.createBins(want, v, (made) => entry(me, made.length === 1 ? 'made this bin' : `made ${made.length} bins, ${made[0].code} to ${made[made.length - 1].code}`, 'bin', { bin: made[0] }))
    }
    return a
  }, [me, toast, backend])

  const setMe = useCallback((name: string) => {
    const n = cleanName(name)
    localStorage.setItem('dorna-name', n)
    saveMe(n)
    if (n) void backend.commit([{ table: 'people', id: personId(n), set: { name: n } }], n === me ? [] : [entry(n, me ? `took over a device from ${me}` : 'started using the app on a device', 'edit', { name: 'People' })]).catch(() => undefined)
  }, [backend, me])
  const join = useCallback(async (name: string, typed: string) => {
    const c = cleanCode(typed)
    const n = await checkCode(c, cleanName(name))
    localStorage.setItem('dorna-code', c)
    localStorage.setItem('dorna-name', n)
    void cloudBackend(c).commit([{ table: 'people', id: personId(n), set: { name: n } }], [entry(n, 'started using the app on a device', 'edit', { name: 'People' })]).catch(() => undefined)
    saveMe(n)
    setCode(c)
  }, [])

  return (
    <Ctx.Provider value={{ ...data, ...actions, aiKey, synced: backend.synced, problem, online, me, setMe, joined: !!local || !!code, join, toast, history: backend.history, readHistory: backend.readHistory }}>
      {children}
      <div className={'toast' + (message ? ' show' : '')} role="status">{message}</div>
    </Ctx.Provider>
  )
}
