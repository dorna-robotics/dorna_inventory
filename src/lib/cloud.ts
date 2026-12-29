import { initializeApp } from 'firebase/app'
import {
  collection,
  connectFirestoreEmulator,
  doc,
  increment,
  initializeFirestore,
  limit as max,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  where,
  writeBatch
} from 'firebase/firestore'
import { firebaseConfig } from '../config'
import { binIdOf, nextCode } from './core'
import type { Backend, Bin, LogEntry, Snapshot, Table } from './types'

// Everything lives in Firestore. Each device keeps its own copy, so the app opens instantly and keeps
// working with no signal; changes made offline are sent when the connection is back.

const emulator = import.meta.env.VITE_FIRESTORE_EMULATOR as string | undefined
/** `npm run dev` uses test mode (see .env.development), so trying things out never touches the real inventory. */
export const useCloud = !!emulator || !import.meta.env.VITE_TEST_MODE

export function cloudBackend(): Backend {
  const app = initializeApp(emulator ? { projectId: 'demo-dorna', apiKey: 'x' } : firebaseConfig)
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  if (emulator) connectFirestoreEmulator(db, emulator.split(':')[0], Number(emulator.split(':')[1]))
  const log = collection(db, 'log')

  return {
    synced: true,
    subscribe(cb, onError) {
      const s: Snapshot = { items: [], bins: [], people: [], ready: false }
      const seen = new Set<Table>()
      const stops = (['items', 'bins', 'people'] as const).map((t) =>
        onSnapshot(
          collection(db, t),
          // Metadata too: an empty answer from this device's own copy isn't "no items" until the server agrees.
          { includeMetadataChanges: true },
          (r) => {
            if (!r.empty || !r.metadata.fromCache || !navigator.onLine) seen.add(t)
            ;(s[t] as unknown[]) = r.docs.map((d) => ({ ...d.data(), id: d.id }))
            s.ready = seen.size === 3
            cb({ ...s })
          },
          (e) => onError(e.message)
        )
      )
      return () => stops.forEach((f) => f())
    },
    async commit(ops, entries) {
      const b = writeBatch(db)
      for (const o of ops) b.set(doc(db, o.table, o.id), { ...o.set, ...(o.inc ? { qty: increment(o.inc) } : {}) }, { merge: true })
      for (const { id, ...e } of entries) b.set(doc(log, id), e)
      await b.commit()
    },
    async createBins(want, bin, entryFor) {
      if (!navigator.onLine) throw new Error('Making a new bin barcode needs an internet connection.')
      return runTransaction(db, async (tx) => {
        const counter = doc(db, 'meta', 'counter')
        const codes: string[] = []
        let next = 0
        if ('code' in want) {
          const old = await tx.get(doc(db, 'bins', binIdOf(want.code)))
          if (old.exists() && !old.data().deleted) throw new Error(`${want.code} is already in use.`)
          codes.push(want.code)
        } else {
          next = ((await tx.get(counter)).data()?.next as number | undefined) ?? 1
          while (codes.length < want.count) {
            const code = nextCode(next++)
            if (!(await tx.get(doc(db, 'bins', binIdOf(code)))).exists()) codes.push(code)
          }
          tx.set(counter, { next })
        }
        const made = codes.map((code) => {
          const b: Bin = { id: binIdOf(code), code, ...bin, off: null, deleted: false, created: Date.now() }
          const { id, ...rest } = b
          tx.set(doc(db, 'bins', id), rest)
          return b
        })
        const { id: lid, ...e } = entryFor(made)
        tx.set(doc(log, lid), e)
        return made
      })
    },
    history(w, limit, cb) {
      const q = w.itemId ? query(log, where('itemId', '==', w.itemId), max(limit)) : w.binId ? query(log, where('binId', '==', w.binId), max(limit)) : query(log, max(limit))
      return onSnapshot(q, (r) => cb(r.docs.map((d) => ({ ...(d.data() as LogEntry), id: d.id }))), () => cb([]))
    }
  }
}
