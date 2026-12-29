import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { checkCode, cleanCode, cloudBackend, useCloud } from './cloud'
import { countChange, entry, personId, uid } from './core'
import { localBackend } from './local'
import type { Backend, Bin, Item, LogEntry, Op, Person } from './types'

/** Nothing is loaded until this device has a team code. */
const noBackend: Backend = { synced: true, subscribe: () => () => undefined, commit: async () => undefined, createBins: async () => [], history: () => () => undefined }
const local = useCloud ? null : localBackend()

const fullItem = (i: Partial<Item> & { id: string }): Item => ({ name: '?', binId: '', tracked: false, qty: 0, min: null, links: [], notes: '', request: null, ordered: null, deleted: false, created: 0, ...i })
const fullBin = (b: Partial<Bin> & { id: string }): Bin => ({ code: b.id, name: '', location: '', off: null, deleted: false, created: 0, ...b })

export type ItemEdit = Pick<Item, 'name' | 'binId' | 'tracked' | 'qty' | 'min' | 'links' | 'notes'>

interface Actions {
  adjust(i: Item, delta: number): void
  count(i: Item, n: number): void
  request(i: Item, note: string): void
  cancelRequest(i: Item): void
  order(i: Item): void
  arrived(i: Item, n: number): void
  addItem(v: ItemEdit): string
  editItem(i: Item, v: ItemEdit): void
  setItemDeleted(i: Item, deleted: boolean): void
  editBin(b: Bin, v: Pick<Bin, 'name' | 'location'>): void
  setOff(b: Bin, off: boolean): void
  deleteBin(b: Bin): void
  createBins(want: { count: number } | { code: string }, v: Pick<Bin, 'name' | 'location'>): Promise<Bin[]>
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
  me: string
  setMe(name: string): void
  /** False until this device has given the team code. */
  joined: boolean
  join(name: string, code: string): Promise<void>
  toast(message: string): void
  history: Backend['history']
}

const Ctx = createContext<Store>(null!)
export const useStore = (): Store => useContext(Ctx)

export const cleanName = (s: string): string => s.trim().replace(/\s+/g, ' ').slice(0, 60)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<{ items: Item[]; bins: Map<string, Bin>; people: Person[]; ready: boolean }>({ items: [], bins: new Map(), people: [], ready: false })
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
        (s) => setData({ ready: s.ready, items: s.items.map(fullItem), bins: new Map(s.bins.map((b) => [b.id, fullBin(b)])), people: [...s.people].sort((a, b) => a.name.localeCompare(b.name)) }),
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
    const item = (i: Item, set: Op['set'], text: string, inc?: number) => commit([{ table: 'items', id: i.id, set, inc }], [entry(me, text, { item: i })])
    const now = () => ({ by: me, at: Date.now() })
    const cleared = { request: null, ordered: null }
    const a: Actions = {
      adjust(i, d) {
        if (!d) return
        const { text, clearOrder } = countChange(i, i.qty + d, 'adjust')
        // Added on the server, so two people adjusting at once both count.
        item(i, clearOrder ? cleared : {}, text, d)
      },
      count(i, n) {
        if (n === i.qty) return
        const { text, clearOrder } = countChange(i, n, 'count')
        item(i, { qty: n, ...(clearOrder ? cleared : {}) }, text)
      },
      request: (i, note) => item(i, { request: note ? { ...now(), note } : now(), ordered: null }, note ? `requested more: ${note}` : 'requested more'),
      cancelRequest: (i) => item(i, cleared, i.ordered ? 'cancelled the order' : 'cancelled the request'),
      order: (i) => item(i, { ordered: now() }, 'marked it ordered'),
      arrived: (i, n) => item(i, cleared, n ? `received ${n} (${i.qty} → ${i.qty + n})` : 'marked it arrived', n),
      addItem(v) {
        const i: Item = { id: uid(), ...v, request: null, ordered: null, deleted: false, created: Date.now() }
        const { id, ...set } = i
        commit([{ table: 'items', id, set }], [entry(me, v.tracked ? `added this item with ${v.qty}` : 'added this item', { item: i })])
        return id
      },
      editItem(i, v) {
        const set: Record<string, unknown> = {}
        const said: string[] = []
        const labels: Record<keyof ItemEdit, string> = { name: 'name', binId: 'bin', tracked: 'counting', qty: 'count', min: 'order point', links: 'links', notes: 'notes' }
        for (const k of Object.keys(labels) as (keyof ItemEdit)[]) {
          if (JSON.stringify(v[k]) === JSON.stringify(i[k])) continue
          set[k] = v[k]
          said.push(k === 'name' ? `name (was ${i.name})` : k === 'binId' ? `bin (${decodeURIComponent(i.binId)} → ${decodeURIComponent(v.binId)})` : k === 'min' ? `order point (${i.min ?? 'none'} → ${v.min ?? 'none'})` : k === 'qty' ? `count (${i.qty} → ${v.qty})` : k === 'tracked' ? (v.tracked ? 'turned counting on' : 'turned counting off') : labels[k])
        }
        if (said.length) commit([{ table: 'items', id: i.id, set }], [entry(me, `edited ${said.join(', ')}`, { item: { ...i, ...v } })])
      },
      setItemDeleted: (i, deleted) => item(i, { deleted }, deleted ? 'deleted this item' : 'restored this item'),
      editBin(b, v) {
        const said = [v.name !== b.name && `name (${b.name || 'none'} → ${v.name || 'none'})`, v.location !== b.location && `location (${b.location || 'none'} → ${v.location || 'none'})`].filter(Boolean)
        if (said.length) commit([{ table: 'bins', id: b.id, set: v }], [entry(me, `changed the bin's ${said.join(' and ')}`, { bin: { ...b, ...v } })])
      },
      setOff: (b, off) => commit([{ table: 'bins', id: b.id, set: { off: off ? now() : null } }], [entry(me, off ? 'took the bin off the shelf' : 'put the bin back on the shelf', { bin: b })]),
      deleteBin: (b) => commit([{ table: 'bins', id: b.id, set: { deleted: true } }], [entry(me, 'deleted the bin', { bin: b })]),
      createBins: (want, v) => backend.createBins(want, v, (made) => entry(me, made.length === 1 ? 'made this bin' : `made ${made.length} bins, ${made[0].code} to ${made[made.length - 1].code}`, { bin: made[0] }))
    }
    return a
  }, [me, toast, backend])

  const setMe = useCallback((name: string) => {
    const n = cleanName(name)
    localStorage.setItem('dorna-name', n)
    saveMe(n)
    if (n) void backend.commit([{ table: 'people', id: personId(n), set: { name: n } }], []).catch(() => undefined)
  }, [backend])
  const join = useCallback(async (name: string, typed: string) => {
    const c = cleanCode(typed)
    const n = await checkCode(c, cleanName(name))
    localStorage.setItem('dorna-code', c)
    localStorage.setItem('dorna-name', n)
    void cloudBackend(c).commit([{ table: 'people', id: personId(n), set: { name: n } }], []).catch(() => undefined)
    saveMe(n)
    setCode(c)
  }, [])

  return (
    <Ctx.Provider value={{ ...data, ...actions, synced: backend.synced, problem, online, me, setMe, joined: !!local || !!code, join, toast, history: backend.history }}>
      {children}
      <div className={'toast' + (message ? ' show' : '')} role="status">{message}</div>
    </Ctx.Provider>
  )
}
