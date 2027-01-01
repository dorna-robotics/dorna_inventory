import { createPortal } from 'react-dom'
import { Minus, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ago, needsOrder, statusOf } from '../lib/core'
import { useStore } from '../lib/store'
import type { Bin, Item, LogEntry } from '../lib/types'

/** Count with − and +, or type it. Quick taps are saved together as one change. */
export function Stepper({ item }: { item: Item }) {
  const { adjust, count } = useStore()
  const [pending, setPending] = useState(0) // tapped, not saved yet
  const [sent, setSent] = useState(0) // saved, not shown by the store yet
  const [typed, setTyped] = useState<string | null>(null)
  const live = useRef({ item, pending, adjust })
  live.current.item = item
  live.current.adjust = adjust
  const timer = useRef(0)
  const shown = item.qty + pending + sent

  const flush = useRef(() => {
    clearTimeout(timer.current)
    const { item, pending, adjust } = live.current
    if (!pending) return
    live.current.pending = 0
    setPending(0)
    setSent((s) => s + pending)
    adjust(item, pending)
  }).current
  useEffect(() => setSent(0), [item.qty])
  useEffect(() => {
    // Leaving the page or the app saves straight away.
    addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [flush])

  const tap = (d: number) => {
    if (shown + d < 0 && d < 0) return
    live.current.pending += d
    setPending(live.current.pending)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 900)
  }
  const type = () => {
    if (typed === null) return
    const n = parseInt(typed, 10)
    setTyped(null)
    if (!Number.isFinite(n) || n === shown) return
    clearTimeout(timer.current)
    live.current.pending = 0
    setPending(0)
    const to = Math.min(Math.max(n, 0), 9999999)
    setSent(to - item.qty)
    count(item, to)
  }
  return (
    <div className="stepper" role="group" aria-label={`Count of ${item.name}`}>
      <button onClick={() => tap(-1)} disabled={shown <= 0} aria-label="Remove one"><Minus /></button>
      <input
        inputMode="numeric"
        aria-label="Count"
        value={typed ?? String(shown)}
        onFocus={(e) => {
          setTyped(String(shown))
          const el = e.currentTarget
          setTimeout(() => el.select(), 0)
        }}
        onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 7))}
        onBlur={type}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setTyped(null)
        }}
      />
      <button onClick={() => tap(1)} aria-label="Add one"><Plus /></button>
    </div>
  )
}

const WORDS = { out: 'Out of stock', low: 'Running low', requested: 'Requested', ordered: 'On order', ok: '' }
export function StatusTag({ item }: { item: Item }) {
  const s = statusOf(item)
  return s === 'ok' ? null : <span className={`tag ${s}`}>{WORDS[s]}</span>
}
export const OffTag = ({ bin }: { bin?: Bin }) => (bin?.off ? <span className="tag off">Off shelf</span> : null)

/** Request more → Mark ordered → Refilled. Things nobody counts can be marked refilled any time, so refills are still on record. */
export function OrderButtons({ item, small }: { item: Item; small?: boolean }) {
  const { request, order, refilled, cancelRequest, toast } = useStore()
  const [ask, setAsk] = useState<'request' | 'refilled' | null>(null)
  return (
    <>
      {(item.ordered || needsOrder(item) || !item.tracked) && <button className={'btn' + (item.ordered ? ' primary' : '')} onClick={() => setAsk('refilled')}>Refilled</button>}
      {item.ordered ? null : item.request && small ? (
        <button className="btn" onClick={() => cancelRequest(item)}>Cancel request</button>
      ) : (
        <>
          {!small && needsOrder(item) && <button className="btn primary" onClick={() => order(item)}>Mark ordered</button>}
          {!item.request && <button className={'btn' + (small || needsOrder(item) ? '' : ' primary')} onClick={() => setAsk('request')}>Request more</button>}
        </>
      )}
      {!small && (item.request || item.ordered) && <button className="btn quiet" onClick={() => cancelRequest(item)}>{item.ordered ? 'Cancel order' : 'Cancel request'}</button>}
      {ask === 'request' && (
        <Ask title={`Request more ${item.name}`} label="How many, or anything else to know (optional)" ok="Request more" onClose={() => setAsk(null)} onOk={(v) => {
          request(item, v)
          toast('Requested. It’s at the top of Inventory.')
        }} />
      )}
      {ask === 'refilled' && <Refill item={item} onClose={() => setAsk(null)} onOk={(added, count) => { refilled(item, added, count); toast('Refill noted.') }} />}
    </>
  )
}

export function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const outside = useRef(false) // a tap has to start and end outside to close it
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  // Outside the page, so a dialog opened from a form isn't part of that form.
  return createPortal(
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onPointerDown={(e) => void (outside.current = e.target === ref.current)} onClick={(e) => outside.current && e.target === ref.current && onClose()}>
      <div className="dialog">
        <header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Close"><X /></button></header>
        {children}
      </div>
    </dialog>,
    document.body
  )
}

/** Marks a refill. For a counted item the count has to be right before it's saved. */
function Refill({ item, onOk, onClose }: { item: Item; onOk(added: number, count: number): void; onClose(): void }) {
  const [added, setAdded] = useState('')
  const [count, setCount] = useState<string | null>(null) // null until someone corrects it by hand
  const digits = (s: string) => s.replace(/\D/g, '').slice(0, 7)
  const now = count ?? (added ? String(item.qty + Number(added)) : '')
  if (!item.tracked)
    return <Confirm title={`Refilled ${item.name}?`} text="This goes in the history and clears any request or order." ok="Refilled" safe onOk={() => onOk(0, 0)} onClose={onClose} />
  return (
    <Dialog title={`Refilled ${item.name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onOk(added ? Number(added) : Math.max(0, Number(now) - item.qty), Number(now)); onClose() }}>
        <div className="two">
          <label className="field">How many did you add?<input autoFocus inputMode="numeric" value={added} onChange={(e) => setAdded(digits(e.target.value))} /></label>
          <label className="field">Count now<input inputMode="numeric" value={now} onChange={(e) => setCount(digits(e.target.value))} /></label>
        </div>
        <p className="newcount"><b>Make sure the count matches what’s in the bin.</b> It was {item.qty} before this refill. If the new count is off, fix it here.</p>
        <div className="row end"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!now}>Save refill</button></div>
      </form>
    </Dialog>
  )
}

export function Ask({ title, label, ok, number, onOk, onClose }: { title: string; label: string; ok: string; number?: boolean; onOk(v: string): void; onClose(): void }) {
  const [v, setV] = useState('')
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onOk(v.trim()); onClose() }}>
        <label className="field">{label}
          <input autoFocus value={v} maxLength={300} inputMode={number ? 'numeric' : undefined} onChange={(e) => setV(number ? e.target.value.replace(/\D/g, '').slice(0, 7) : e.target.value)} />
        </label>
        <div className="row end"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={number && !Number(v)}>{ok}</button></div>
      </form>
    </Dialog>
  )
}

export function Confirm({ title, text, ok, safe, onOk, onClose }: { title: string; text: string; ok: string; safe?: boolean; onOk(): void; onClose(): void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="row end"><button className="btn" onClick={onClose}>Cancel</button><button className={'btn ' + (safe ? 'primary' : 'danger')} onClick={() => { onOk(); onClose() }}>{ok}</button></div>
    </Dialog>
  )
}

export interface Choice {
  key: string
  title: string
  detail?: ReactNode
  onPick(): void
}

/** A text box that recommends as you type. Arrow keys and Enter work too. */
export function Suggest({ value, onChange, choices, placeholder, label, icon, onEnter, maxLength, openOnFocus }: { value: string; onChange(v: string): void; choices: Choice[]; placeholder?: string; label: string; icon?: ReactNode; onEnter?(): void; maxLength?: number; openOnFocus?: boolean }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(-1)
  const id = useId()
  const show = open && choices.length > 0
  // Bring the whole list into view, and again once a phone's keyboard has finished opening.
  useEffect(() => {
    if (!show) return
    const reveal = () => document.getElementById(id)?.scrollIntoView({ block: 'nearest' })
    reveal()
    const t = setTimeout(reveal, 450)
    return () => clearTimeout(t)
  }, [show, id])
  // Keep the choice picked with the arrow keys in view in a long list.
  useEffect(() => {
    if (show && at >= 0) document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' })
  }, [show, at, id])
  const pick = (c: Choice) => {
    c.onPick()
    setOpen(false)
    setAt(-1)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!choices.length) return
      e.preventDefault()
      setOpen(true)
      setAt((a) => (e.key === 'ArrowDown' ? (a + 1) % choices.length : a <= 0 ? choices.length - 1 : a - 1))
    } else if (e.key === 'Enter') {
      if (show && choices[at]) {
        e.preventDefault()
        pick(choices[at])
      } else if (onEnter) {
        e.preventDefault()
        setOpen(false)
        onEnter()
      }
    } else if (e.key === 'Escape' && show) {
      e.stopPropagation()
      setOpen(false)
    }
  }
  return (
    <div className="suggest" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      {icon}
      <input
        value={value}
        placeholder={placeholder}
        aria-label={label}
        role="combobox"
        aria-expanded={show}
        aria-controls={id}
        aria-activedescendant={show && at >= 0 ? `${id}-${at}` : undefined}
        autoComplete="off"
        maxLength={maxLength}
        enterKeyHint={onEnter ? 'search' : undefined}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setAt(-1) }}
        onFocus={() => openOnFocus && setOpen(true)}
        onKeyDown={key}
      />
      {value && <button type="button" className="icon" aria-label="Clear" onClick={() => { onChange(''); setOpen(false) }}><X /></button>}
      {show && (
        <ul id={id} role="listbox">
          {choices.map((c, i) => (
            <li key={c.key} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(c)}>
              <span>{c.title}</span>{c.detail && <small>{c.detail}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface Where { itemId?: string; binId?: string; /** For an item: also when its bin came off or went back on the shelf, since the item was added. */ shelf?: { binId: string; since: number } }

export function HistoryList({ where, limit = 60, names, onShown }: { where: Where; limit?: number; names?: boolean; onShown?(n: number): void }) {
  const { history } = useStore()
  const [own, setLog] = useState<LogEntry[] | null>(null)
  const [moves, setMoves] = useState<LogEntry[]>([])
  const { itemId, binId } = where
  const shelfBin = where.shelf?.binId
  const since = where.shelf?.since ?? 0
  useEffect(() => history({ itemId, binId }, limit, (l) => { setLog(l); onShown?.(l.length) }), [history, itemId, binId, limit, onShown])
  useEffect(() => {
    setMoves([])
    if (shelfBin) return history({ binId: shelfBin, binOnly: true }, 200, (l) => setMoves(l.filter((x) => (x.kind === 'off' || x.kind === 'on') && x.t >= since)))
  }, [history, shelfBin, since])
  if (!own) return <p className="muted">Loading…</p>
  const log = moves.length ? [...own, ...moves].sort((a, b) => b.t - a.t) : own
  if (!log.length) return <p className="muted">No changes yet.</p>
  return (
    <ul className="history">
      {log.map((l) => (
        <li key={l.id}>
          <b>{l.by}</b> {l.text}
          <small>{names && l.name && (l.itemId ? <a href={`#/item/${l.itemId}`}>{l.name}</a> : l.binId ? <a href={`#/bin/${l.binId}`}>{l.name}</a> : l.name)}{names && l.name && ' · '}{ago(l.t)} · {new Date(l.t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small>
        </li>
      ))}
    </ul>
  )
}
/** Tucked away until someone wants to know who changed what. */
export function History({ where, names }: { where: Where; names?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Who changed this</summary>
      {open && <HistoryList where={where} names={names} />}
    </details>
  )
}
