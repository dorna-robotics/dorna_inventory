import { initializeApp } from 'firebase/app'
import {
  collection,
  connectFirestoreEmulator,
  doc,
  type Firestore,
  getDocFromServer,
  getDocs,
  increment,
  initializeFirestore,
  limit as max,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  setDoc,
  where,
  writeBatch
} from 'firebase/firestore'
import { firebaseConfig } from '../config'
import { binIdOf, nextCode, personId } from './core'
import type { Backend, Bin, LogEntry, Snapshot, Table } from './types'

// Everything lives in Firestore. Each device keeps its own copy, so the app opens instantly and keeps
// working with no signal; changes made offline are sent when the connection is back.

const emulator = import.meta.env.VITE_FIRESTORE_EMULATOR as string | undefined
/** `npm run dev` uses test mode (see .env.development), so trying things out never touches the real inventory. */
export const useCloud = !!emulator || !import.meta.env.VITE_TEST_MODE

let made: Firestore | undefined
function database(): Firestore {
  if (made) return made
  const app = initializeApp(emulator ? { projectId: 'demo-dorna', apiKey: 'x' } : firebaseConfig)
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  if (emulator) connectFirestoreEmulator(db, emulator.split(':')[0], Number(emulator.split(':')[1]))
  return (made = db)
}

/** Everything is kept under the team code, and the database only answers to the right one. The code itself is never in the app. */
const team = (code: string) => doc(database(), 'teams', code)
export const cleanCode = (s: string): string => s.trim().toLowerCase()

/** Checks a team code. Gives back the name as it's already spelled, so "jude" and "Jude" are one person. */
export async function checkCode(code: string, name: string): Promise<string> {
  const wrong = new Error('That team code isn’t right.')
  if (!/^[a-z0-9-]{1,60}$/.test(code)) throw wrong
  if (!navigator.onLine) throw new Error('The first time on a device needs an internet connection.')
  try {
    const known = await getDocFromServer(doc(team(code), 'people', personId(name)))
    return (known.data()?.name as string | undefined) ?? name
  } catch (e) {
    throw (e as { code?: string }).code === 'permission-denied' ? wrong : new Error('Couldn’t check the code. Try again in a moment.')
  }
}

export function cloudBackend(code: string): Backend {
  const db = database()
  const root = team(code)
  const log = collection(root, 'log')

  return {
    synced: true,
    subscribe(cb, onError) {
      const s: Snapshot = { items: [], bins: [], people: [], shelves: [], ready: false }
      const seen = new Set<Table>()
      const stops = (['items', 'bins', 'people', 'shelves'] as const).map((t) =>
        onSnapshot(
          collection(root, t),
          // Metadata too: an empty answer from this device's own copy isn't "no items" until the server agrees.
          { includeMetadataChanges: true },
          (r) => {
            if (!r.empty || !r.metadata.fromCache || !navigator.onLine) seen.add(t)
            ;(s[t] as unknown[]) = r.docs.map((d) => ({ ...d.data(), id: d.id }))
            s.ready = seen.size === 4
            cb({ ...s })
          },
          (e) => onError(e.message, e.code === 'permission-denied')
        )
      )
      return () => stops.forEach((f) => f())
    },
    async commit(ops, entries) {
      const b = writeBatch(db)
      for (const o of ops) b.set(doc(root, o.table, o.id), { ...o.set, ...(o.inc ? { qty: increment(o.inc) } : {}) }, { merge: true })
      for (const { id, ...e } of entries) b.set(doc(log, id), e)
      await b.commit()
    },
    async createBins(want, bin, entryFor) {
      if (!navigator.onLine) throw new Error('Making a new bin barcode needs an internet connection.')
      return runTransaction(db, async (tx) => {
        const counter = doc(root, 'meta', 'counter')
        const codes: string[] = []
        let next = 0
        if ('code' in want) {
          const old = await tx.get(doc(root, 'bins', binIdOf(want.code)))
          if (old.exists() && !old.data().deleted) throw new Error(`${want.code} is already in use.`)
          codes.push(want.code)
        } else {
          next = ((await tx.get(counter)).data()?.next as number | undefined) ?? 1
          while (codes.length < want.count) {
            const code = nextCode(next++)
            if (!(await tx.get(doc(root, 'bins', binIdOf(code)))).exists()) codes.push(code)
          }
          tx.set(counter, { next })
        }
        const made = codes.map((code) => {
          const b: Bin = { id: binIdOf(code), code, ...bin, location: '', off: null, deleted: false, created: Date.now() }
          const { id, ...rest } = b
          tx.set(doc(root, 'bins', id), rest)
          return b
        })
        const { id: lid, ...e } = entryFor(made)
        tx.set(doc(log, lid), e)
        return made
      })
    },
    history(w, limit, cb) {
      const q = w.itemId ? query(log, where('itemId', '==', w.itemId), max(limit)) : w.binId ? query(log, where('binId', '==', w.binId), ...(w.binOnly ? [where('itemId', '==', '')] : []), max(limit)) : query(log, max(limit))
      return onSnapshot(q, (r) => cb(r.docs.map((d) => ({ ...(d.data() as LogEntry), id: d.id }))), () => cb([]))
    },
    async readHistory(w, limit) {
      const r = await getDocs(w.itemId ? query(log, where('itemId', '==', w.itemId), max(limit)) : query(log, max(limit)))
      return r.docs.map((d) => ({ ...(d.data() as LogEntry), id: d.id }))
    },
    aiKey: (cb) => onSnapshot(doc(root, 'config', 'ai'), (d) => cb((d.data()?.key as string | undefined) ?? ''), () => cb('')),
    saveAiKey: (key) => setDoc(doc(root, 'config', 'ai'), { key })
  }
}
