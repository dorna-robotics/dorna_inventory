import { ArrowLeft, CloudOff, History, LayoutList, Package, RefreshCw, ScanLine, Sparkles, Tags } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { AllChanges, Inventory, ItemForm } from './components/Inventory'
import { BinPage, Scan } from './components/Scan'
import { Shelves } from './components/Shelves'
import { Dialog } from './components/ui'
import { binIdOf, needsOrder } from './lib/core'
import { back, go, useRoute } from './lib/route'
import { cleanName, useStore } from './lib/store'
import { installUpdate, useUpdateReady } from './lib/updates'

declare const __VERSION__: string
const Bins = lazy(() => import('./components/Labels').then((m) => ({ default: m.Bins })))
const Chat = lazy(() => import('./components/Chat').then((m) => ({ default: m.Chat })))
const Labels = lazy(() => import('./components/Labels').then((m) => ({ default: m.Labels })))

// The parts of Inventory, side by side on one page.
const PARTS = [['inventory', 'Items', Package], ['shelves', 'Shelves', LayoutList], ['bins', 'Bins', Tags], ['history', 'Changes', History]] as const

export default function App() {
  const { me, joined, items, bins, synced, online, ready, problem } = useStore()
  const r = useRoute()
  const update = useUpdateReady()
  const [updating, setUpdating] = useState(false)
  const [who, setWho] = useState(false)
  const [chat, setChat] = useState(false)
  const [chatUsed, setChatUsed] = useState(false)
  // Ctrl+P on an item or bin prints its label, not a picture of the page.
  const showing = r.page === 'item' ? items.find((i) => i.id === r.arg)?.binId : r.page === 'bin' ? binIdOf(r.arg) : undefined
  const label = showing && bins.get(showing) && !bins.get(showing)!.deleted ? showing : undefined
  useEffect(() => {
    if (!label) return
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'p') return
      e.preventDefault()
      go(`labels?bins=${encodeURIComponent(label)}&print`)
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [label])
  if (!me || !joined) return <div className="welcome"><img src="icons/icon-192.png" alt="" /><h1>Dorna Inventory</h1><WhoForm /></div>

  const inScan = r.page === 'scan' || r.page === 'bin'
  const toOrder = items.filter((i) => !i.deleted && needsOrder(i)).length
  const item = items.find((i) => i.id === r.arg)
  // Where Back goes when there's no earlier page.
  const parent = ({ bin: 'scan', labels: 'bins', scan: '', inventory: '', shelves: '', bins: '', history: '' } as Record<string, string>)[r.page] ?? 'inventory'
  const part = r.page === 'item' ? 'inventory' : r.page
  const loading = <p className="page muted">Loading…</p>
  return (
    <div className={'app' + (chat ? ' chatting' : '')}>
      <header className="top">
        <a className="brand" href="#/scan"><img src="icons/icon-192.png" alt="" /><span><b>DORNA</b> INVENTORY</span></a>
        <div className="right">
          {!online && <span className="offline"><CloudOff /> Offline</span>}
          {update && <button className="btn primary update" disabled={updating} onClick={() => { setUpdating(true); void installUpdate() }}><RefreshCw /> {updating ? 'Updating…' : 'Update'}</button>}
          <button className="askai" aria-pressed={chat} onClick={() => { setChat(!chat); setChatUsed(true) }}><Sparkles /> Ask AI</button>
          <button className="me" onClick={() => setWho(true)} aria-label={`Signed in as ${me}. Change`}>{me}</button>
        </div>
      </header>
      <nav className="tabs">
        <a href="#/scan" aria-current={inScan ? 'page' : undefined}><ScanLine /> Scan</a>
        <a href="#/inventory" aria-current={inScan ? undefined : 'page'}><Package /> Inventory{toOrder > 0 && <span className="badge" aria-label={`${toOrder} to order`}>{toOrder}</span>}</a>
      </nav>
      <main key={r.page === 'item' ? 'inventory' : r.page}>
        {!synced && <p className="testmode"><b>Test mode.</b> Changes stay on this device.</p>}
        {problem && <p className="testmode" role="alert"><b>Can’t reach the shared inventory</b> ({problem}). Changes made now are kept on this device and sent when it’s back.</p>}
        {parent && <div className={`backbar on-${r.page}`}><button className="btn" onClick={() => back(parent)}><ArrowLeft /> Back</button></div>}
        {PARTS.some(([p]) => p === part) && (
          <nav className={`parts on-${r.page}`} aria-label="Inventory">
            {/* Switching doesn't add to Back: it's all one page. */}
            {PARTS.map(([p, label, Icon]) => <a key={p} href={`#/${p}`} aria-current={p === part ? 'page' : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(p, true) }}><Icon /> {label}</a>)}
          </nav>
        )}
        <Suspense fallback={loading}>
          {r.page === 'scan' ? <Scan />
            : r.page === 'bin' ? <BinPage key={r.arg} code={r.arg} />
            : r.page === 'new' ? (ready ? <ItemForm startBin={r.params.get('bin') ?? undefined} /> : loading)
            : r.page === 'edit' ? (item ? <ItemForm key={item.id} item={item} /> : loading)
            : r.page === 'bins' ? <Bins />
            : r.page === 'labels' ? <Labels ids={(r.params.get('bins') ?? '').split(',').filter(Boolean)} auto={r.params.has('print')} />
            : r.page === 'shelves' ? <Shelves />
            : r.page === 'history' ? <AllChanges />
            : <Inventory openId={r.page === 'item' ? r.arg : undefined} />}
        </Suspense>
      </main>
      {chatUsed && <Suspense fallback={null}><Chat open={chat} onClose={() => setChat(false)} /></Suspense>}
      {who && <Dialog title="Who’s using this device?" onClose={() => setWho(false)}><WhoForm onDone={() => setWho(false)} /><p className="muted">Version {__VERSION__}</p></Dialog>}
    </div>
  )
}

function WhoForm({ onDone }: { onDone?(): void }) {
  const { me, people, setMe, joined, join } = useStore()
  const [name, setName] = useState(joined ? '' : me)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const enter = async () => {
    setBusy(true)
    setError('')
    await join(name, code).catch((e) => {
      setError((e as Error).message)
      setBusy(false)
    })
  }
  const pick = (n: string) => {
    if (!cleanName(n)) return
    // "jude" and "Jude" are the same person.
    setMe(people.find((p) => p.name.toLowerCase() === cleanName(n).toLowerCase())?.name ?? n)
    onDone?.()
  }
  const others = people.filter((p) => p.name !== me)
  return (
    <form className="who" onSubmit={(e) => { e.preventDefault(); if (joined) pick(name); else void enter() }}>
      {others.length > 0 && <div className="people">{others.map((p) => <button type="button" key={p.id} className="btn" onClick={() => pick(p.name)}>{p.name}</button>)}</div>}
      <label className="field">{!joined ? 'Your name' : me ? 'Someone else' : others.length ? 'Not listed? Type your name' : 'Your name'}<input value={name} maxLength={60} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label>
      {!joined && <label className="field">Team code<input value={code} maxLength={60} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy || !cleanName(name) || (!joined && !code.trim())}>{!joined ? (busy ? 'Checking…' : 'Start') : me ? 'Switch' : 'Start'}</button>
      {(!me || !joined) && <p className="muted">Your name goes next to the changes you make. This device remembers it, so you only do this once.</p>}
    </form>
  )
}
