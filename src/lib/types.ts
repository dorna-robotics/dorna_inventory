export interface Mark {
  by: string
  at: number
  note?: string
}

export interface Link {
  label: string
  url: string
}

export interface Item {
  id: string
  name: string
  binId: string
  /** False for things like loose screws, where nobody counts. */
  tracked: boolean
  qty: number
  /** Flag the item to order when the count is at or below this. */
  min: number | null
  links: Link[]
  notes: string
  request: Mark | null
  ordered: Mark | null
  deleted: boolean
  created: number
}

/** One barcode. Its location is typed in, e.g. "Shelf A3" or "Screw grid C4". */
export interface Bin {
  id: string
  code: string
  name: string
  location: string
  off: Mark | null
  deleted: boolean
  created: number
}

export interface Person {
  id: string
  name: string
}

export interface LogEntry {
  id: string
  t: number
  by: string
  itemId: string
  binId: string
  /** What it was called at the time. */
  name: string
  text: string
}

export interface Snapshot {
  items: Item[]
  bins: Bin[]
  people: Person[]
  ready: boolean
}

export type Table = 'items' | 'bins' | 'people'

/** Merge `set` into a record (creating it if needed), and add `inc` to its count. */
export interface Op {
  table: Table
  id: string
  set?: Record<string, unknown>
  inc?: number
}

export interface Backend {
  /** False in test mode, where nothing leaves this device. */
  synced: boolean
  subscribe(cb: (s: Snapshot) => void, onError: (message: string, denied: boolean) => void): () => void
  /** Saves everything together or not at all. Works offline and syncs later. */
  commit(ops: Op[], log: LogEntry[]): Promise<void>
  /** Reserves bin barcodes so two people can never get the same one. Needs a connection. */
  createBins(want: { count: number } | { code: string }, bin: Pick<Bin, 'name' | 'location'>, log: (made: Bin[]) => LogEntry): Promise<Bin[]>
  history(where: { itemId?: string; binId?: string }, limit: number, cb: (l: LogEntry[]) => void): () => void
}
