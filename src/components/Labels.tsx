import { Download, LayoutList, MapPin, Plus, Printer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { drawLabel, hand, LABEL, pdf, png } from '../lib/label'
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
      <h1 className="sr">Bins</h1>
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

/** `auto` opens the print window by itself, for Ctrl+P on an item or bin. */
export function Labels({ ids, auto }: { ids: string[]; auto?: boolean }) {
  const { bins, items, ready, noteLabels, toast } = useStore()
  const [labels, setLabels] = useState<{ bin: Bin; canvas: HTMLCanvasElement; src: string }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = ids.map((i) => bins.get(i)).filter((b): b is Bin => !!b)
  const what = (b: Bin) => b.name || items.filter((i) => i.binId === b.id && !i.deleted).map((i) => i.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ')
  // Drawn again only when something printed on them changes.
  const key = JSON.stringify(chosen.map((b) => [b.id, what(b), b.location]))
  useEffect(() => {
    let current = true
    void Promise.all(chosen.map(async (bin) => {
      const canvas = await drawLabel(bin, what(bin))
      return { bin, canvas, src: canvas.toDataURL() }
    })).then((l) => current && setLabels(l))
    return () => void (current = false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => {
    const st = document.createElement('style')
    st.textContent = `@page { size: ${LABEL.w}in ${LABEL.h}in; margin: 0 }`
    document.head.append(st)
    return () => st.remove()
  }, [])
  // However printing starts (the button, Ctrl+P or the browser's menu), it goes in the history.
  const note = useRef(() => undefined as unknown)
  note.current = () => noteLabels(chosen, 'printed')
  useEffect(() => {
    const f = () => note.current()
    addEventListener('beforeprint', f)
    return () => removeEventListener('beforeprint', f)
  }, [])
  const drawn = !!labels?.length
  useEffect(() => {
    if (!auto || !drawn) return
    // Once only: going back or reloading shouldn't print again.
    go('labels?bins=' + ids.map(encodeURIComponent).join(','), true)
    void Promise.all([...document.querySelectorAll<HTMLImageElement>('#print img')].map((i) => i.decode().catch(() => undefined))).then(() => print())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, drawn])
  const name = chosen.length === 1 ? `Dorna label ${chosen[0].code}` : `Dorna labels ${chosen[0]?.code} to ${chosen[chosen.length - 1]?.code}`
  const give = async (how: string, files: () => Promise<File[]>) => {
    setBusy(true)
    try {
      await hand(await files())
      noteLabels(chosen, how)
    } catch (e) {
      toast(`That didn’t work: ${(e as Error).message}`)
    }
    setBusy(false)
  }
  const off = busy || !labels?.length
  return (
    <div className="page labels">
      <section className="labelset">
        <h1>Print {chosen.length === 1 ? 'label' : `${chosen.length} labels`}</h1>
        <button className="btn primary big" disabled={off} onClick={() => print()}><Printer /> Print</button>
        <div className="two">
          <button className="btn" disabled={off} onClick={() => give('saved a PDF of', async () => [await pdf(labels!.map((l) => l.canvas), name)])}><Download /> Save PDF</button>
          <button className="btn" disabled={off} onClick={() => give('saved a PNG of', () => Promise.all(labels!.map((l) => png(l.canvas, `Dorna label ${l.bin.code}`))))}><Download /> Save PNG</button>
        </div>
        <p className="muted">For 2⅛ × 1 in labels. Ctrl+P works too, here or on any item or bin.</p>
        <details className="fold">
          <summary>Wrong size, or asking for settings every time?</summary>
          <div className="setup">
            <p>Each computer needs the label size saved once. After that, just print.</p>
            <h2>Windows</h2>
            <ol><li>Open <b>Settings → Bluetooth & devices → Printers & scanners</b> and pick the label printer.</li><li>Open <b>Printing preferences</b>.</li><li>Set the paper or label size to <b>2.125 × 1 in</b> (make a new size if it isn’t listed) and save.</li></ol>
            <h2>Mac</h2>
            <ol><li>Press <b>Print</b> here and pick the label printer. In Chrome, choose <b>Print using system dialog</b>.</li><li>Under <b>Paper Size</b>, choose <b>Manage Custom Sizes</b> and add <b>2.125 × 1 in</b> with margins of 0.</li><li>Under <b>Presets</b>, save the current settings.</li></ol>
            <p>Then use the <b>Print</b> button instead of the PDF. If the print window still shows them, scale is 100% and margins are none.</p>
          </div>
        </details>
        <a className="btn" href="#/new"><Plus /> Add another item</a>
      </section>
      <section className="preview" aria-label="Preview">
        {labels?.length ? labels.map((l) => <img key={l.bin.id} src={l.src} alt={`Label for ${l.bin.code}: ${what(l.bin) || 'empty bin'}`} />) : <p className="muted">{ready && !chosen.length ? 'No bins picked.' : 'Drawing…'}</p>}
      </section>
      {createPortal(<div id="print">{labels?.map((l) => <img key={l.bin.id} src={l.src} alt="" />)}</div>, document.body)}
    </div>
  )
}
