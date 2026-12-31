import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages'
import { ArrowUp, Check, CircleAlert, LoaderCircle, Plus, Sparkles, Square, X } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { aiProblem, checkKey } from '../lib/ai'
import { runTurn, type Line, type World } from '../lib/chat'
import { useRoute } from '../lib/route'
import { useStore } from '../lib/store'

const KEY = 'dorna-chat'
interface Saved { lines: Line[]; messages: BetaMessageParam[] }
const EMPTY: Saved = { lines: [], messages: [] }
function load(): Saved {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? EMPTY
  } catch {
    return EMPTY
  }
}
const IDEAS = ['What do we need to order?', 'What did people take this week?', 'Which items did we refill the most?', 'Where are the M3 screws?']

/** Stays loaded while closed, so an answer keeps coming and the chat is as it was left. */
export function Chat({ open, onClose }: { open: boolean; onClose(): void }) {
  const store = useStore()
  const route = useRoute()
  const [saved] = useState(load)
  const [lines, setLines] = useState<Line[]>(saved.lines)
  const messages = useRef<BetaMessageParam[]>(saved.messages)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<{ label: string; answer(ok: boolean): void } | null>(null)
  const [badKey, setBadKey] = useState(false)
  const stop = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const world = useRef<World>(null!)
  world.current = { ...store, history: store.readHistory }

  useEffect(() => {
    if (!busy) try {
      localStorage.setItem(KEY, JSON.stringify({ lines, messages: messages.current }))
    } catch {
      /* too long to keep: it still works until the app is closed */
    }
    end.current?.scrollIntoView({ block: 'end' })
  }, [lines, busy, ask, open])
  useEffect(() => () => stop.current?.abort(), [])
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }, [text])

  const send = async (q: string) => {
    if (!q.trim() || busy) return
    setText('')
    setBusy(true)
    setBadKey(false)
    setLines((l) => [...l, { t: 'me', text: q.trim() }])
    const control = (stop.current = new AbortController())
    try {
      await runTurn({
        key: store.aiKey,
        world: () => world.current,
        messages: messages.current,
        text: q.trim(),
        page: `the ${route.page} page${route.arg ? ` for ${route.arg}` : ''}`,
        signal: control.signal,
        onText: (d) => setLines((l) => {
          const last = l[l.length - 1]
          return last?.t === 'ai' ? [...l.slice(0, -1), { t: 'ai', text: last.text + d }] : [...l, { t: 'ai', text: d }]
        }),
        onTool: (id, label, state) => setLines((l) => (l.some((x) => x.t === 'tool' && x.id === id) ? l.map((x) => (x.t === 'tool' && x.id === id ? { ...x, state } : x)) : [...l, { t: 'tool', id, label, state }])),
        approve: (_id, label) => new Promise<boolean>((resolve) => {
          const answer = (ok: boolean) => {
            control.signal.removeEventListener('abort', no)
            setAsk(null)
            resolve(ok)
          }
          const no = () => answer(false)
          control.signal.addEventListener('abort', no)
          setAsk({ label, answer })
        })
      })
    } catch (e) {
      if (!control.signal.aborted) {
        const problem = await aiProblem(e)
        setBadKey(problem.includes('key'))
        setLines((l) => [...l, { t: 'error', text: problem }])
      }
    }
    if (stop.current === control) setBusy(false)
  }
  const fresh = () => {
    stop.current?.abort()
    stop.current = null
    messages.current = []
    setLines([])
    setBusy(false)
    setAsk(null)
    setBadKey(false)
    box.current?.focus()
  }
  const waiting = busy && !ask && lines[lines.length - 1]?.t !== 'ai'

  return (
    <aside className="chat" aria-label="Dorna AI" hidden={!open} onClick={(e) => { if ((e.target as Element).closest('a[href^="#"]') && matchMedia('(max-width: 899px)').matches) onClose() }}>
      <header><Sparkles /><h2>Dorna AI</h2><button className="icon" aria-label="New chat" title="New chat" onClick={fresh}><Plus /></button><button className="icon" aria-label="Close" onClick={onClose}><X /></button></header>
      {!store.aiKey ? <div className="talk"><KeyForm /></div> : (
        <>
          <div className="talk">
            {!lines.length && <div className="ideas"><p>Ask what we have, where it is, what to order, or what’s been used.</p>{IDEAS.map((q) => <button key={q} className="btn" onClick={() => send(q)}>{q}</button>)}</div>}
            {lines.map((l, n) =>
              l.t === 'me' ? <p key={n} className="mine">{l.text}</p>
                : l.t === 'ai' ? <div key={n} className="reply"><Rich text={l.text} /></div>
                : l.t === 'error' ? <p key={n} className="oops" role="alert"><CircleAlert /> {l.text}</p>
                : <p key={n} className="step">{l.state === 'done' ? <Check /> : l.state === 'running' ? <LoaderCircle className="spin" /> : <X />}<span>{l.label}{l.state === 'declined' && ' (not done)'}{l.state === 'failed' && ' (didn’t work)'}</span></p>
            )}
            {ask && <div className="approve"><b>{ask.label}?</b><div className="row"><button className="btn" onClick={() => ask.answer(false)}>Decline</button><button className="btn primary" onClick={() => ask.answer(true)}>Approve</button></div></div>}
            {waiting && <p className="step" role="status"><LoaderCircle className="spin" /> <span>Thinking…</span></p>}
            {badKey && <KeyForm />}
            <div ref={end} />
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
            <textarea ref={box} rows={1} value={text} maxLength={4000} aria-label="Ask Dorna AI" placeholder={store.online ? 'Ask about the inventory' : 'Needs an internet connection'} disabled={!store.online} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text) } }} />
            {busy ? <button type="button" className="send" aria-label="Stop" onClick={() => stop.current?.abort()}><Square /></button> : <button className="send" aria-label="Send" disabled={!text.trim()}><ArrowUp /></button>}
          </form>
        </>
      )}
    </aside>
  )
}

function KeyForm() {
  const { saveAiKey } = useStore()
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const k = key.trim()
    setError('')
    if (!/^sk-ant-[\w-]{20,300}$/.test(k)) return setError('That doesn’t look like an Anthropic key. It starts with sk-ant-.')
    setBusy(true)
    try {
      await checkKey(k)
      await saveAiKey(k)
    } catch (e) {
      const p = await aiProblem(e)
      setError(p.includes('key') ? 'Anthropic didn’t accept that key. Copy the whole key and try again.' : p)
    }
    setBusy(false)
  }
  return (
    <form className="keyform" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <label className="field">Anthropic API key<input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" /></label>
      <small>Add it once and AI works on every device. Make one at <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">platform.claude.com</a>.</small>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy || !key.trim()}>{busy ? 'Checking…' : 'Save key'}</button>
    </form>
  )
}

/** Just the formatting the assistant uses: paragraphs, lists, bold, and links to items. */
export function Rich({ text }: { text: string }) {
  const out: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (list.length) out.push(<ul key={out.length}>{list.map((l, n) => <li key={n}><Inline text={l} /></li>)}</ul>)
    list = []
  }
  for (const line of text.split('\n')) {
    const item = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/)
    if (item) {
      list.push(item[1])
      continue
    }
    flush()
    if (line.trim()) out.push(<p key={out.length}><Inline text={line.replace(/^#+\s*/, '')} /></p>)
  }
  flush()
  return <>{out}</>
}
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/).map((s, n) => {
        const bold = s.match(/^\*\*([^*]+)\*\*$/)
        if (bold) return <b key={n}>{bold[1]}</b>
        const link = s.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
        // Only pages of this app and ordinary web links.
        if (link && /^#\/[a-z]+(\/[\w%.-]+)?$/.test(link[2])) return <a key={n} href={link[2]}>{link[1]}</a>
        if (link && /^https?:\/\//.test(link[2])) return <a key={n} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>
        return <Fragment key={n}>{link ? link[1] : s}</Fragment>
      })}
    </>
  )
}
