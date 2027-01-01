import { ExternalLink, MapPin, Plus, Printer, Search, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { ago, cleanUrl, linkLabel, listItems, needsOrder, suggest, type Filter } from '../lib/core'
import { back, binPath, go } from '../lib/route'
import { useStore, type ItemEdit } from '../lib/store'
import type { Item, Link, Spot } from '../lib/types'
import { NameField, useSmartSearch } from './Name'
import { SpotField } from './Shelves'
import { Confirm, History, HistoryList, OffTag, OrderButtons, StatusTag, Stepper, Suggest } from './ui'

// Kept while moving between pages, so going back shows the same list.
let kept: { q: string; filter: Filter } = { q: '', filter: 'all' }

export function Inventory({ openId }: { openId?: string }) {
  const { items, bins, ready } = useStore()
  const [{ q, filter }, setState] = useState(kept)
  const set = (v: Partial<typeof kept>) => setState((s) => (kept = { ...s, ...v }))
  const live = items.filter((i) => !i.deleted)
  const n: Record<Filter, number> = {
    all: live.length,
    order: live.filter(needsOrder).length,
    ordered: live.filter((i) => i.ordered).length,
    off: live.filter((i) => bins.get(i.binId)?.off).length,
    deleted: items.length - live.length
  }
  const chips: [Filter, string][] = [['all', 'All'], ['order', 'Need to order'], ['ordered', 'On order'], ['off', 'Off shelf']]
  const list = listItems(items, bins, filter, q)
  const smart = useSmartSearch(filter === 'all' ? q : '', list)
  const selected = items.find((i) => i.id === openId)
  const choices = suggest(q, items, bins).map((s) =>
    s.kind === 'item'
      ? { key: s.item.id, title: s.item.name, detail: bins.get(s.item.binId)?.location || bins.get(s.item.binId)?.code, onPick: () => go(`item/${s.item.id}`) }
      : s.kind === 'bin'
        ? { key: 'b' + s.bin.id, title: s.bin.name || s.bin.code, detail: `Bin ${s.bin.code}`, onPick: () => go(binPath(s.bin.code)) }
        : { key: 'l' + s.location, title: s.location, detail: 'Location', onPick: () => set({ q: s.location }) }
  )
  const row = (i: Item) => {
    const b = bins.get(i.binId)
    return (
      <li key={i.id}>
        <a href={`#/item/${i.id}`} aria-current={i.id === openId || undefined}>
          <span className="name">{i.name}<StatusTag item={i} /><OffTag bin={b} /></span>
          <small><MapPin /> {b?.location || 'No shelf yet'}<i>{b?.code}</i></small>
          <span className="qty">{i.tracked ? i.qty : '–'}</span>
        </a>
      </li>
    )
  }
  return (
    <div className={'page inventory' + (openId ? ' has-open' : '')}>
      <section className="list">
        <div className="tools">
          <Suggest value={q} onChange={(q) => set({ q })} choices={choices} label="Search inventory" placeholder="Search items, bins or locations" icon={<Search />} onEnter={() => (document.activeElement as HTMLElement)?.blur()} />
          <a className="btn primary" href="#/new"><Plus /> Add item</a>
        </div>
        <div className="chips" role="group" aria-label="Filter">
          {chips.map(([f, label]) => (
            <button key={f} aria-pressed={filter === f} className={f === 'order' && n.order ? 'alert' : ''} onClick={() => set({ filter: f })}>{label} <span>{n[f]}</span></button>
          ))}
        </div>
        {!ready ? <p className="muted">Loading…</p> : !items.length ? (
          <div className="blank"><img src="icons/bin.svg" alt="" /><h1>Nothing here yet</h1><p>Add your first item, or print a sheet of bin labels first and fill the bins as you go.</p><div className="row"><a className="btn primary" href="#/new"><Plus /> Add item</a><a className="btn" href="#/bins"><Printer /> Print bin labels</a></div></div>
        ) : !list.length && smart.thinking ? null : !list.length && smart.more.length ? null : !list.length ? (
          <p className="muted empty">{q.trim() ? `Nothing matches “${q.trim()}”${filter === 'all' ? '' : ' in this filter'}.` : { all: 'No items.', order: 'Nothing needs ordering.', ordered: 'Nothing is on order.', off: 'Every bin is on its shelf.', deleted: 'Nothing deleted.' }[filter]}</p>
        ) : (
          <ul className="rows">
            {list.map(row)}
          </ul>
        )}
        {smart.thinking && <p className="thinking" role="status"><Sparkles /> Looking for other names…</p>}
        {smart.more.length > 0 && <><h2 className="also"><Sparkles /> {list.length ? 'You might also mean' : 'You might mean'}</h2><ul className="rows">{smart.more.map(row)}</ul></>}
        {/* Out of the way at the bottom: only needed to get something back. */}
        {ready && (filter === 'deleted' ? <button className="olddeleted" onClick={() => set({ filter: 'all' })}>Hide deleted items</button> : filter === 'all' && !q.trim() && n.deleted > 0 && <button className="olddeleted" onClick={() => set({ filter: 'deleted' })}>Deleted items ({n.deleted})</button>)}
      </section>
      {openId && (
        <section className="detail" key={openId}>
          {selected ? <ItemDetail item={selected} /> : <p className="muted">{ready ? 'This item doesn’t exist.' : 'Loading…'}</p>}
        </section>
      )}
    </div>
  )
}

function ItemDetail({ item }: { item: Item }) {
  const { bins, setItemDeleted, setOff, toast } = useStore()
  const [deleting, setDeleting] = useState(false)
  const bin = bins.get(item.binId)
  const links = item.links.flatMap((l) => {
    const url = cleanUrl(l.url)
    return url ? [{ label: l.label, url }] : []
  })
  return (
    <>
      <header className="detailhead"><h1>{item.name}</h1><a className="icon" href="#/inventory" aria-label="Close"><X /></a></header>
      {item.deleted && <p className="notice"><b>Deleted.</b> <button className="textlink" onClick={() => setItemDeleted(item, false)}>Restore it</button></p>}
      <div className="tags"><StatusTag item={item} /><OffTag bin={bin} /></div>
      {item.request && <p className="notice"><b>{item.request.by}</b> asked for more {ago(item.request.at)}{item.request.note ? `: ${item.request.note}` : '.'}</p>}
      {item.ordered && <p className="notice"><b>{item.ordered.by}</b> ordered it {ago(item.ordered.at)}.</p>}
      {bin?.off && <p className="notice"><b>{bin.off.by}</b> took the bin off the shelf {ago(bin.off.at)}.</p>}
      <dl>
        <div><dt>Count</dt><dd>{item.tracked ? <Stepper item={item} /> : 'Not counted'}</dd></div>
        {item.tracked && <div><dt>Flag to order at</dt><dd>{item.min === null ? 'Only when it runs out' : `${item.min} or fewer`}</dd></div>}
        <div><dt>Location</dt><dd className="loc">{bin?.location || 'No shelf yet'}</dd></div>
        <div><dt>Bin</dt><dd>{bin ? <a href={'#/' + binPath(bin.code)}>{bin.code}{bin.name && ` · ${bin.name}`}</a> : 'None'}</dd></div>
      </dl>
      <div className="row"><OrderButtons item={item} /></div>
      {(links.length > 0 || item.ordered || needsOrder(item)) && (
        <section>
          <h2>Where to buy</h2>
          {links.length ? <ul className="links">{links.map((l, n) => <li key={n}><a href={l.url} target="_blank" rel="noopener noreferrer"><ExternalLink /> {linkLabel(l)}</a></li>)}</ul> : <p className="muted">No links yet. <a href={`#/edit/${item.id}`}>Add one</a></p>}
        </section>
      )}
      {item.notes && <section><h2>Other notes</h2><p className="notes">{item.notes}</p></section>}
      <div className="row">
        <a className="btn" href={`#/edit/${item.id}`}>Edit item</a>
        {bin && <button className="btn" onClick={() => setOff(bin, !bin.off)}>{bin.off ? 'Put bin back on shelf' : 'Take bin off shelf'}</button>}
        {bin && <a className="btn" href={`#/labels?bins=${encodeURIComponent(bin.id)}`}><Printer /> Print label</a>}
        {!item.deleted && <button className="btn danger" onClick={() => setDeleting(true)}>Delete</button>}
      </div>
      <History where={{ itemId: item.id, shelf: bin && { binId: bin.id, since: item.created } }} />
      {deleting && <Confirm title={`Delete ${item.name}?`} text="If it’s a mistake, anyone can restore it from Deleted items at the bottom of the list." ok="Delete" onOk={() => { setItemDeleted(item, true); toast('Deleted.'); go('inventory') }} onClose={() => setDeleting(false)} />}
    </>
  )
}

export function ItemForm({ item, startBin }: { item?: Item; startBin?: string }) {
  const { bins, items, addItem, editItem, editBin, createBins, toast } = useStore()
  const first = bins.get(item?.binId ?? startBin ?? '')
  const [name, setName] = useState(item?.name ?? '')
  const [tracked, setTracked] = useState(item?.tracked ?? true)
  const [qty, setQty] = useState(item ? String(item.qty) : '')
  const [min, setMin] = useState(item?.min == null ? '' : String(item.min))
  const [binId, setBinId] = useState(first?.id ?? '')
  const [binText, setBinText] = useState('')
  const { shelves } = useStore()
  // Starts on the shelf used last, since bins are usually filled a shelf at a time. The row is always picked.
  const lastShelf = shelves.get(localStorage.getItem('dorna-shelf') ?? '')
  const [spot, setSpot] = useState<Spot>(first?.shelf ? { shelf: first.shelf, row: first.row } : { shelf: !item && lastShelf && !lastShelf.deleted ? lastShelf.id : '', row: 0 })
  const [links, setLinks] = useState<Link[]>(item?.links.length ? item.links : [{ label: '', url: '' }])
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const bin = bins.get(binId)
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 7)
  const q = binText.trim().toLowerCase()
  const inBin = (id: string) => items.filter((i) => i.binId === id && !i.deleted).map((i) => i.name).join(', ')
  const choices = [...bins.values()]
    .filter((b) => !b.deleted)
    .map((b) => ({ b, inside: inBin(b.id) }))
    .filter(({ b, inside }) => `${b.code} ${b.name} ${b.location} ${inside}`.toLowerCase().includes(q))
    .sort((x, y) => x.b.code.localeCompare(y.b.code, undefined, { numeric: true }))
    .map(({ b, inside }) => ({ key: b.id, title: b.code, detail: [b.name || inside || 'Empty', b.location].filter(Boolean).join(' · '), onPick: () => { setBinId(b.id); if (b.shelf) setSpot({ shelf: b.shelf, row: b.row }); setBinText('') } }))

  const save = async () => {
    if (!name.trim()) return setError('Give the item a name.')
    if (binText.trim()) return setError('Pick a bin from the list, or clear that box to make a new one.')
    // An older bin without a shelf can still be edited; anything new needs its place.
    if ((!item || spot.shelf || !bin) && (!spot.shelf || !spot.row)) return setError('Pick the shelf and row it goes on.')
    const clean: Link[] = []
    for (const l of links) {
      if (!l.url.trim()) continue
      const url = cleanUrl(l.url)
      if (!url) return setError(`“${l.url.trim()}” isn’t a web link.`)
      clean.push({ label: l.label.trim(), url })
    }
    setBusy(true)
    try {
      let b = bin
      if (!b) [b] = await createBins({ count: 1 }, { name: '', ...spot })
      else if (spot.shelf && (spot.shelf !== b.shelf || spot.row !== b.row)) editBin(b, { name: b.name, ...spot })
      if (spot.shelf) localStorage.setItem('dorna-shelf', spot.shelf)
      // While editing, the count is only taken from here when counting is being turned on.
      const v: ItemEdit = { name: name.trim(), binId: b.id, tracked, qty: item?.tracked || !tracked ? (item?.qty ?? 0) : Number(qty) || 0, min: tracked && min !== '' ? Number(min) : null, links: clean, notes: notes.trim() }
      if (item) editItem(item, v)
      const id = item?.id ?? addItem(v)
      if (!item && startBin) go(binPath(b.code), true)
      else go(`item/${id}`, true)
      toast(item ? 'Saved.' : bin ? `Added to ${b.code}.` : `Added in new bin ${b.code}.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="page narrow">
      <h1>{item ? 'Edit item' : 'Add item'}</h1>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <NameField value={name} onChange={setName} item={item} autoFocus={!item} />
        <label className="check"><input type="checkbox" checked={tracked} onChange={(e) => setTracked(e.target.checked)} /><span>Keep a count<small>Turn off for things nobody counts, like loose screws. You can still request more.</small></span></label>
        {tracked && (
          <div className="two">
            {!item?.tracked && <label className="field">How many now<input inputMode="numeric" value={qty} onChange={(e) => setQty(digits(e.target.value))} placeholder="0" /></label>}
            <label className="field">Flag to order at or below<input inputMode="numeric" value={min} onChange={(e) => setMin(digits(e.target.value))} placeholder="Only when it runs out" /></label>
          </div>
        )}
        <div className="field"><span>Bin</span>
          {bin ? (
            <div className="picked"><b>{bin.code}</b> {bin.name || inBin(bin.id) || 'Empty'}<button type="button" className="textlink" onClick={() => { setBinId('') }}>Change</button></div>
          ) : (
            <>
              <Suggest label="Bin" value={binText} onChange={setBinText} choices={choices} openOnFocus placeholder="Search for an existing bin" />
              <small>Leave empty to make a new bin with its own barcode.</small>
            </>
          )}
        </div>
        <div className="field"><SpotField value={spot} onChange={setSpot} />{bin && !!inBin(bin.id) && <small>Changing this moves the whole bin.</small>}</div>
        <fieldset className="field"><legend>Where to buy</legend>
          {links.map((l, n) => (
            <div className="linkrow" key={n}>
              <input aria-label="Link" type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" value={l.url} maxLength={2000} placeholder="Paste a link" onChange={(e) => setLinks(links.map((x, m) => (m === n ? { ...x, url: e.target.value } : x)))} />
              <input aria-label="Link name" value={l.label} maxLength={80} placeholder="Name (optional)" onChange={(e) => setLinks(links.map((x, m) => (m === n ? { ...x, label: e.target.value } : x)))} />
              {links.length > 1 && <button type="button" className="icon" aria-label="Remove link" onClick={() => setLinks(links.filter((_, m) => m !== n))}><X /></button>}
            </div>
          ))}
          {links.length < 20 && <button type="button" className="textlink" onClick={() => setLinks([...links, { label: '', url: '' }])}>Add another link</button>}
        </fieldset>
        <label className="field">Other notes<textarea rows={4} value={notes} maxLength={5000} onChange={(e) => setNotes(e.target.value)} placeholder="Part number, sizes, what it’s used for" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : item ? 'Save' : 'Add item'}</button><button type="button" className="btn" onClick={() => back('inventory')}>Cancel</button></div>
      </form>
    </div>
  )
}

export function AllChanges() {
  const [limit, setLimit] = useState(100)
  const [shown, setShown] = useState(0)
  return (
    <div className="page narrow">
      <h1 className="sr">Changes</h1>
      <HistoryList where={{}} limit={limit} names onShown={setShown} />
      {shown >= limit && <button className="btn" onClick={() => setLimit(limit + 200)}>Show older</button>}
    </div>
  )
}
