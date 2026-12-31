import { code128, drawingSVG, qrcode } from 'bwip-js/browser'
import { LayoutList, MapPin, Plus, Printer } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { PUBLIC_URL } from '../config'
import { binPath, go } from '../lib/route'
import { useStore } from '../lib/store'
import type { Bin, Spot } from '../lib/types'
import { SpotField } from './Shelves'
import { Dialog } from './ui'

// Kept while printing, so going back shows the same bins ticked.
let kept = new Set<string>()

/** Every bin, for picking which labels to print, and for making new ones. */
export function Bins() {
  const { bins, items, createBins, moveBins, toast, ready } = useStore()
  const [moving, setMoving] = useState<Spot | null>(null)
  const [picked, setPicked] = useState(kept)
  kept = picked
  const [count, setCount] = useState('30')
  const [busy, setBusy] = useState(false)
  const all = [...bins.values()].filter((b) => !b.deleted).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n })
  const print = (ids: string[]) => go('labels?bins=' + ids.map(encodeURIComponent).join(','))
  return (
    <div className="page narrow">
      <h1>Bins and labels</h1>
      <form className="make" onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          print((await createBins({ count: Math.min(100, Math.max(1, Number(count) || 1)) }, { name: '', shelf: '', row: 0 })).map((b) => b.id))
        } catch (e) {
          toast((e as Error).message)
          setBusy(false)
        }
      }}>
        <div><h2>Make new bin labels</h2><p>Stick them on empty bins, then scan each one to say what’s in it.</p></div>
        <label>How many <input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
        <button className="btn primary" disabled={busy}>{busy ? 'Making…' : 'Make labels'}</button>
      </form>
      {all.length > 0 && (
        <div className="selectbar">
          <label className="check"><input type="checkbox" checked={picked.size === all.length} onChange={(e) => setPicked(new Set(e.target.checked ? all.map((b) => b.id) : []))} /><span>Select all {all.length}</span></label>
          <button className="btn" disabled={!picked.size} onClick={() => setMoving({ shelf: '', row: 0 })}><LayoutList /> Set shelf</button>
          <button className="btn" disabled={!picked.size} onClick={() => print(all.filter((b) => picked.has(b.id)).map((b) => b.id))}><Printer /> Print {picked.size || ''} label{picked.size === 1 ? '' : 's'}</button>
        </div>
      )}
      {moving && (
        <Dialog title={`Put ${picked.size} ${picked.size === 1 ? 'bin' : 'bins'} on a shelf`} onClose={() => setMoving(null)}>
          <SpotField value={moving} onChange={setMoving} />
          <div className="row end"><button className="btn" onClick={() => setMoving(null)}>Cancel</button><button className="btn primary" disabled={!moving.shelf || !moving.row} onClick={() => { moveBins(all.filter((b) => picked.has(b.id)), moving); setMoving(null); toast('Moved.') }}>Save</button></div>
        </Dialog>
      )}
      {!ready && <p className="muted">Loading…</p>}
      <ul className="rows bins">
        {all.map((b) => {
          const inside = items.filter((i) => i.binId === b.id && !i.deleted).map((i) => i.name)
          return (
            <li key={b.id}>
              <input type="checkbox" aria-label={`Select ${b.code}`} checked={picked.has(b.id)} onChange={() => toggle(b.id)} />
              <a href={'#/' + binPath(b.code)}><span className="name"><b>{b.code}</b> {b.name || inside.join(', ') || <span className="muted">Empty</span>}{b.off && <span className="tag off">Off shelf</span>}</span><small><MapPin /> {b.location || 'No shelf yet'}</small></a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

interface Size { name: string; w: number; h: number; page?: { w: number; h: number; cols: number; rows: number; left: number; top: number; dx: number; dy: number } }
const SIZES: Record<string, Size> = {
  s30: { name: 'Letter sheet, 30 labels (2⅝ × 1 in, Avery 5160)', w: 2.625, h: 1, page: { w: 8.5, h: 11, cols: 3, rows: 10, left: 0.1875, top: 0.5, dx: 2.75, dy: 1 } },
  s10: { name: 'Letter sheet, 10 labels (4 × 2 in, Avery 5163)', w: 4, h: 2, page: { w: 8.5, h: 11, cols: 2, rows: 5, left: 0.15625, top: 0.5, dx: 4.1875, dy: 2 } },
  small: { name: 'Label printer, 2⅛ × 1 in', w: 2.125, h: 1 },
  roll: { name: 'Label printer, 2¼ × 1¼ in', w: 2.25, h: 1.25 },
  custom: { name: 'Label printer, other size', w: 3, h: 1 }
}
interface Settings { size: string; w: string; h: string; kind: 'barcode' | 'qr'; text: boolean; place: boolean }
const saved = (): Settings => ({ size: 's30', w: '3', h: '1', kind: 'barcode', text: true, place: true, ...JSON.parse(localStorage.getItem('dorna-labels') ?? '{}') })

export function Labels({ ids }: { ids: string[] }) {
  const { bins, items } = useStore()
  const [s, setS] = useState(saved)
  const [copies, setCopies] = useState('1')
  const [skip, setSkip] = useState('0')
  const set = (v: Partial<Settings>) => setS((o) => { const n = { ...o, ...v }; localStorage.setItem('dorna-labels', JSON.stringify(n)); return n })
  const inches = (v: string, d: number) => Math.min(8, Math.max(0.5, Number(v) || d))
  const base = SIZES[s.size] ?? SIZES.s30
  const size: Size = s.size === 'custom' ? { ...base, w: inches(s.w, 3), h: inches(s.h, 1) } : base
  const chosen = ids.map((i) => bins.get(i)).filter((b): b is Bin => !!b)
  const per = size.page ? size.page.cols * size.page.rows : 1
  const list: (Bin | null)[] = [...Array<null>(size.page ? Math.min(per - 1, Number(skip) || 0) : 0).fill(null), ...chosen.flatMap((b) => Array<Bin>(Math.min(20, Math.max(1, Number(copies) || 1))).fill(b))]
  const pages: (Bin | null)[][] = []
  for (let i = 0; i < list.length; i += per) pages.push(list.slice(i, i + per))
  const paper = size.page ?? size
  const what = (b: Bin) => b.name || items.filter((i) => i.binId === b.id && !i.deleted).map((i) => i.name).join(', ')

  const sheets = pages.map((p, n) => (
    <div className="sheet" key={n} style={{ width: `${paper.w}in`, height: `${paper.h}in` }}>
      {p.map((b, i) => b && (
        <div key={i} className="slot" style={{ width: `${size.w}in`, height: `${size.h}in`, left: size.page ? `${size.page.left + (i % size.page.cols) * size.page.dx}in` : 0, top: size.page ? `${size.page.top + Math.floor(i / size.page.cols) * size.page.dy}in` : 0 }}>
          <Label bin={b} kind={s.kind} h={size.h} text={s.text ? what(b) : ''} place={s.place ? b.location : ''} />
        </div>
      ))}
    </div>
  ))
  useEffect(() => {
    const st = document.createElement('style')
    st.textContent = `@page { size: ${paper.w}in ${paper.h}in; margin: 0 }`
    document.head.append(st)
    return () => st.remove()
  }, [paper.w, paper.h])
  return (
    <div className="page labels">
      <section className="labelset">
        <h1>Print {chosen.length === 1 ? 'label' : `${chosen.length} labels`}</h1>
        <label className="field">Label size<select value={s.size} onChange={(e) => set({ size: e.target.value })}>{Object.entries(SIZES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label>
        {s.size === 'custom' && <div className="two"><label className="field">Width (in)<input inputMode="decimal" value={s.w} onChange={(e) => set({ w: e.target.value })} /></label><label className="field">Height (in)<input inputMode="decimal" value={s.h} onChange={(e) => set({ h: e.target.value })} /></label></div>}
        <label className="field">Code<select value={s.kind} onChange={(e) => set({ kind: e.target.value as Settings['kind'] })}><option value="barcode">Barcode</option><option value="qr">QR code (any phone camera can open it)</option></select></label>
        <label className="check"><input type="checkbox" checked={s.text} onChange={(e) => set({ text: e.target.checked })} /><span>Show what’s inside</span></label>
        <label className="check"><input type="checkbox" checked={s.place} onChange={(e) => set({ place: e.target.checked })} /><span>Show the location</span></label>
        <div className="two">
          <label className="field">Copies of each<input inputMode="numeric" value={copies} onChange={(e) => setCopies(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>
          {size.page && <label className="field">Labels already used on sheet<input inputMode="numeric" value={skip} onChange={(e) => setSkip(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>}
        </div>
        <button className="btn primary big" disabled={!chosen.length} onClick={() => print()}><Printer /> Print</button>
        <a className="btn" href="#/new"><Plus /> Add another item</a>
        <p className="muted">In the print window, set scale to 100% and margins to none.</p>
      </section>
      <section className={'preview' + (size.page ? '' : ' roll')} aria-label="Preview">{sheets}</section>
      {createPortal(<div id="print">{sheets}</div>, document.body)}
    </div>
  )
}

function Label({ bin, kind, h, text, place }: { bin: Bin; kind: 'barcode' | 'qr'; h: number; text: string; place: string }) {
  const svg = useMemo(() => {
    // Stretched to fill the space it's given: the bars stay crisp at any size.
    const svg = drawingSVG()
    const out = kind === 'qr' ? qrcode<string>({ bcid: 'qrcode', text: `${PUBLIC_URL}#/${binPath(bin.code)}` }, svg) : code128<string>({ bcid: 'code128', text: bin.code, height: 12 }, svg)
    return 'data:image/svg+xml,' + encodeURIComponent(kind === 'qr' ? out : out.replace('<svg ', '<svg preserveAspectRatio="none" '))
  }, [bin.code, kind])
  return (
    <div className={`label ${kind}`} style={{ fontSize: `${Math.min(h, 2) * 0.13}in` }}>
      <img src={svg} alt={bin.code} />
      <div>
        <b>{bin.code}</b>
        {text && <span className="what">{text}</span>}
        {place && <span className="place">{place}</span>}
      </div>
    </div>
  )
}
