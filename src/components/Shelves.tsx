import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { binPath } from '../lib/route'
import { useStore } from '../lib/store'
import type { Bin, Shelf, Spot } from '../lib/types'
import { Confirm, Dialog } from './ui'

const live = (shelves: Map<string, Shelf>): Shelf[] => [...shelves.values()].filter((s) => !s.deleted)

/** Pick a shelf that exists, or make one, then the row. Nothing is typed freely, so places always match. */
export function SpotField({ value, onChange }: { value: Spot; onChange(v: Spot): void }) {
  const { shelves } = useStore()
  const [making, setMaking] = useState(false)
  const all = live(shelves)
  const shelf = shelves.get(value.shelf)
  return (
    <div className="two spot">
      <label className="field">Shelf
        <select value={shelf ? value.shelf : ''} onChange={(e) => (e.target.value === '+' ? setMaking(true) : onChange({ shelf: e.target.value, row: 0 }))}>
          <option value="" disabled>{all.length ? 'Pick a shelf' : 'No shelves yet'}</option>
          {all.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          <option value="+">+ New shelf…</option>
        </select>
      </label>
      <label className="field">Row
        <select value={value.row || ''} disabled={!shelf} onChange={(e) => onChange({ shelf: value.shelf, row: Number(e.target.value) })}>
          <option value="" disabled>{shelf ? 'Pick a row' : ''}</option>
          {shelf && Array.from({ length: shelf.rows }, (_, n) => <option key={n} value={n + 1}>Row {n + 1}</option>)}
        </select>
      </label>
      {making && <ShelfEdit onClose={() => setMaking(false)} onDone={(s) => onChange({ shelf: s.id, row: s.rows === 1 ? 1 : 0 })} />}
    </div>
  )
}

export function ShelfEdit({ shelf, onClose, onDone }: { shelf?: Shelf; onClose(): void; onDone?(s: Shelf): void }) {
  const { shelves, bins, addShelf, editShelf, deleteShelf } = useStore()
  const [name, setName] = useState(shelf?.name ?? '')
  const [rows, setRows] = useState(shelf ? String(shelf.rows) : '')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const on = shelf ? [...bins.values()].filter((b) => !b.deleted && b.shelf === shelf.id) : []
  const save = () => {
    const n = name.trim().replace(/\s+/g, ' ')
    const r = Number(rows)
    if (!n) return setError('Give the shelf a name.')
    if (!r || r > 200) return setError('Say how many rows it has.')
    if (live(shelves).some((s) => s.id !== shelf?.id && s.name.toLowerCase() === n.toLowerCase())) return setError(`There’s already a shelf called ${n}.`)
    const highest = Math.max(0, ...on.map((b) => b.row))
    if (r < highest) return setError(`Row ${highest} still has a bin on it. Move that first.`)
    if (shelf) editShelf(shelf, n, r)
    else onDone?.(addShelf(n, r))
    onClose()
  }
  if (deleting && shelf) return <Confirm title={`Delete ${shelf.name}?`} text="It’s empty, so nothing else changes." ok="Delete shelf" onOk={() => deleteShelf(shelf)} onClose={onClose} />
  return (
    <Dialog title={shelf ? 'Edit shelf' : 'New shelf'} onClose={onClose}>
      {/* Kept separate from the form this opens over. */}
      <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); save() }}>
        <label className="field">Shelf name<input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Electrical, Robot Parts 1, Screw Grid" /></label>
        <label className="field">Number of rows<input inputMode="numeric" value={rows} onChange={(e) => setRows(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="5" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row end">
          {shelf && !on.length && <button type="button" className="btn danger" onClick={() => setDeleting(true)}>Delete</button>}
          <button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">{shelf ? 'Save' : 'Add shelf'}</button>
        </div>
      </form>
    </Dialog>
  )
}

/** Everything laid out the way it is in the room: shelf, then row, then bins. */
export function Shelves() {
  const { shelves, bins, items, ready } = useStore()
  const [edit, setEdit] = useState<Shelf | 'new' | null>(null)
  const all = live(shelves)
  const byCode = (a: Bin, b: Bin) => a.code.localeCompare(b.code, undefined, { numeric: true })
  const loose = [...bins.values()].filter((b) => !b.deleted && !all.some((s) => s.id === b.shelf) && (b.location || items.some((i) => i.binId === b.id && !i.deleted))).sort(byCode)
  const chip = (b: Bin) => (
    <a key={b.id} className={'binchip' + (b.off ? ' away' : '')} href={'#/' + binPath(b.code)}>
      <b>{b.code}</b> {b.name || items.filter((i) => i.binId === b.id && !i.deleted).map((i) => i.name).join(', ') || <span className="muted">Empty</span>}{b.off && ' (off shelf)'}
    </a>
  )
  return (
    <div className="page narrow">
      <div className="titlerow"><h1 className="sr">Shelves</h1><button className="btn primary" onClick={() => setEdit('new')}><Plus /> New shelf</button></div>
      {!ready ? <p className="muted">Loading…</p> : !all.length && <p className="muted">Add your shelves once, with how many rows each has. Then every bin gets a shelf and a row.</p>}
      {all.map((s) => {
        const on = [...bins.values()].filter((b) => !b.deleted && b.shelf === s.id).sort(byCode)
        return (
          <section className="shelf" key={s.id}>
            <header><h2>{s.name}</h2><button className="icon" aria-label={`Edit ${s.name}`} onClick={() => setEdit(s)}><Pencil /></button></header>
            <ol>
              {Array.from({ length: s.rows }, (_, n) => n + 1).map((r) => (
                <li key={r}><span>Row {r}</span><div>{on.filter((b) => b.row === r).map(chip)}{!on.some((b) => b.row === r) && <span className="muted">Empty</span>}</div></li>
              ))}
            </ol>
          </section>
        )
      })}
      {loose.length > 0 && <section className="shelf"><header><h2>Not on a shelf yet</h2></header><div className="loose">{loose.map((b) => <span key={b.id}>{chip(b)}{b.location && <small> {b.location}</small>}</span>)}</div></section>}
      {edit && <ShelfEdit shelf={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
