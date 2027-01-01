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

/** A shelf, rack or grid: any name, with numbered rows. */
export interface Shelf {
  id: string
  name: string
  rows: number
  deleted: boolean
  created: number
}

/** Where a bin goes. */
export interface Spot {
  shelf: string
  row: number
}

/** One barcode. */
export interface Bin {
  id: string
  code: string
  name: string
  shelf: string
  row: number
  /** In words, like "Electrical, row 2". Worked out from the shelf, so renaming a shelf updates every bin. */
  location: string
  off: Mark | null
  deleted: boolean
  created: number
}

export interface Person {
  id: string
  name: string
}

export type Kind = 'add' | 'take' | 'count' | 'request' | 'order' | 'arrive' | 'cancel' | 'edit' | 'new' | 'delete' | 'restore' | 'bin' | 'off' | 'on'

export interface LogEntry {
  id: string
  t: number
  by: string
  itemId: string
  binId: string
  /** What it was called at the time. */
  name: string
  text: string
  /** What happened and by how many, for adding up. */
  kind: Kind
  n: number
}

export interface Snapshot {
  shelves: Shelf[]
  items: Item[]
  bins: Bin[]
  people: Person[]
  ready: boolean
}

export type Table = 'items' | 'bins' | 'people' | 'shelves'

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
  createBins(want: { count: number } | { code: string }, bin: Pick<Bin, 'name' | 'shelf' | 'row'>, log: (made: Bin[]) => LogEntry): Promise<Bin[]>
  /** `binOnly` leaves out changes to the items inside the bin. */
  history(where: { itemId?: string; binId?: string; binOnly?: boolean }, limit: number, cb: (l: LogEntry[]) => void): () => void
  /** The same, read once and straight from the server when online, for adding up. */
  readHistory(where: { itemId?: string }, limit: number): Promise<LogEntry[]>
  /** The team's key for Claude, or '' if nobody has added one. */
  aiKey(cb: (key: string) => void): () => void
  saveAiKey(key: string): Promise<void>
}
