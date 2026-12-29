import { ArrowRight, Camera as CameraIcon, ChevronRight, Flashlight, MapPin, Pencil, Plus, Printer, ScanLine } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { binIdOf, locations, readCode } from '../lib/core'
import { binPath, go } from '../lib/route'
import type { Camera } from '../lib/scanner'
import { useStore } from '../lib/store'
import type { Bin } from '../lib/types'
import { Confirm, Dialog, History, OrderButtons, StatusTag, Stepper, Suggest } from './ui'

export function Scan() {
  const { bins, items } = useStore()
  const video = useRef<HTMLVideoElement>(null)
  const cam = useRef<Camera | null>(null)
  const [state, setState] = useState<'off' | 'starting' | 'on'>('off')
  const [error, setError] = useState('')
  const [hasLight, setHasLight] = useState(false)
  const [light, setLight] = useState(false)
  const [text, setText] = useState('')
  const alive = useRef(true)

  const open = (raw: string) => {
    const code = readCode(raw)
    if (code) go(binPath(code))
  }
  const start = async () => {
    setError('')
    setState('starting')
    try {
      const { startCamera } = await import('../lib/scanner')
      const c = await startCamera(video.current!, (raw) => {
        cam.current?.stop()
        open(raw)
      })
      if (!alive.current) return c.stop()
      cam.current = c
      setHasLight(!!c.light)
      setState('on')
      localStorage.setItem('dorna-camera', '1')
    } catch (e) {
      if (!alive.current) return
      localStorage.removeItem('dorna-camera')
      setError((e as Error).message)
      setState('off')
    }
  }
  useEffect(() => {
    alive.current = true
    // After the first time, the camera opens by itself.
    if (localStorage.getItem('dorna-camera')) void start()
    return () => {
      alive.current = false
      cam.current?.stop()
      cam.current = null
    }
  }, [])

  const q = text.trim().toLowerCase()
  const choices = q
    ? [...bins.values()]
        .filter((b) => !b.deleted)
        .map((b) => ({ b, names: items.filter((i) => i.binId === b.id && !i.deleted).map((i) => i.name).join(', ') }))
        .filter(({ b, names }) => `${b.code} ${b.name} ${b.location} ${names}`.toLowerCase().includes(q))
        .slice(0, 6)
        .map(({ b, names }) => ({ key: b.id, title: b.code, detail: [b.name || names, b.location].filter(Boolean).join(' · '), onPick: () => go(binPath(b.code)) }))
    : []

  return (
    <div className="page scan">
      <div className={`viewfinder ${state}`}>
        <video ref={video} playsInline muted />
        {state === 'on' && <div className="aim" />}
        {state === 'on' && hasLight && (
          <button className={'light' + (light ? ' on' : '')} aria-pressed={light} aria-label="Light" onClick={() => { void cam.current?.light?.(!light); setLight(!light) }}><Flashlight /></button>
        )}
        {state !== 'on' && (
          <div className="cover">
            <ScanLine size={56} strokeWidth={1.5} />
            {error && <p role="alert">{error}</p>}
            <button className="btn primary big" onClick={start} disabled={state === 'starting'}><CameraIcon /> {state === 'starting' ? 'Starting camera…' : 'Scan a bin'}</button>
          </div>
        )}
      </div>
      <div className="or">
        {/* Handheld scanners type the code and press Enter, so they work here too. */}
        <Suggest value={text} onChange={setText} choices={choices} label="Bin code" placeholder="Or type a code" onEnter={() => text.trim() && open(text)} icon={<ScanLine />} />
        <button className="btn" disabled={!text.trim()} onClick={() => open(text)}>Open <ArrowRight /></button>
      </div>
    </div>
  )
}

/** What you get after a scan: everything in the bin, ready to adjust. */
export function BinPage({ code }: { code: string }) {
  const { bins, items, ready, setOff, createBins, deleteBin, toast } = useStore()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const bin = bins.get(binIdOf(code))
  const scanNext = <a className="btn primary" href="#/scan"><ScanLine /> Scan next</a>

  if (!bin || bin.deleted) {
    if (!ready) return <p className="page muted">Loading…</p>
    return (
      <div className="page narrow blank">
        <img src="icons/bin.svg" alt="" />
        <h1>No bin has the barcode {code}</h1>
        <p>If this label is on a bin already, you can start using it as that bin’s barcode.</p>
        <div className="row"><button className="btn" disabled={busy} onClick={async () => {
          setBusy(true)
          await createBins({ code }, { name: '', location: '' }).catch((e) => toast((e as Error).message))
          setBusy(false)
        }}>Make a bin with this barcode</button>{scanNext}</div>
      </div>
    )
  }
  const inside = items.filter((i) => i.binId === bin.id && !i.deleted).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  return (
    <div className="page narrow">
      <header className="binhead">
        <div>
          <p className="code">{bin.code}</p>
          <h1>{bin.name || (inside.length === 1 ? inside[0].name : inside.length ? `${inside.length} items` : 'Empty bin')}</h1>
          <p className="where"><MapPin /> {bin.location || 'No location yet'}<button className="icon" aria-label="Edit bin name and location" onClick={() => setEditing(true)}><Pencil /></button></p>
        </div>
        {scanNext}
      </header>
      {bin.off && <p className="notice"><b>Off the shelf.</b> {bin.off.by} took it.</p>}
      <ul className="cards">
        {inside.map((i) => (
          <li key={i.id} className="card">
            <div className="cardtop">
              <div><h2>{i.name}</h2><StatusTag item={i} /></div>
              <a className="btn details" href={`#/item/${i.id}`} aria-label={`Details of ${i.name}`}>Details <ChevronRight /></a>
            </div>
            <div className="cardrow">
              {i.tracked ? <Stepper item={i} /> : <span className="muted">Not counted</span>}
              <OrderButtons item={i} small />
            </div>
          </li>
        ))}
      </ul>
      <div className="row">
        <a className={'btn' + (inside.length ? '' : ' primary')} href={`#/new?bin=${encodeURIComponent(bin.id)}`}><Plus /> Add an item to this bin</a>
        <button className="btn" onClick={() => setOff(bin, !bin.off)}>{bin.off ? 'Put back on shelf' : 'Take off shelf'}</button>
        <a className="btn" href={`#/labels?bins=${encodeURIComponent(bin.id)}`}><Printer /> Print label</a>
        {!inside.length && <button className="btn quiet" onClick={() => setDeleting(true)}>Delete bin</button>}
      </div>
      <History where={{ binId: bin.id }} names />
      {editing && <BinEdit bin={bin} onClose={() => setEditing(false)} />}
      {deleting && <Confirm title={`Delete ${bin.code}?`} text="Its label will stop working until someone makes a bin with it again." ok="Delete bin" onOk={() => { deleteBin(bin); go('bins', true) }} onClose={() => setDeleting(false)} />}
    </div>
  )
}

export function LocationField({ value, onChange }: { value: string; onChange(v: string): void }) {
  const { bins } = useStore()
  const all = locations(bins.values())
  const q = value.trim().toLowerCase()
  const hits = all.filter((l) => l.toLowerCase().includes(q) && l !== value).slice(0, 6)
  return <Suggest label="Location" value={value} onChange={onChange} maxLength={200} openOnFocus placeholder="Shelf A3, or Screw grid C4" choices={hits.map((l) => ({ key: l, title: l, onPick: () => onChange(l) }))} />
}

function BinEdit({ bin, onClose }: { bin: Bin; onClose(): void }) {
  const { editBin } = useStore()
  const [name, setName] = useState(bin.name)
  const [location, setLocation] = useState(bin.location)
  return (
    <Dialog title={`Bin ${bin.code}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); editBin(bin, { name: name.trim(), location: location.trim() }); onClose() }}>
        <div className="field"><span>Location</span><LocationField value={location} onChange={setLocation} /></div>
        <label className="field">Bin name (optional)<input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} /></label>
        <div className="row end"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Save</button></div>
      </form>
    </Dialog>
  )
}
