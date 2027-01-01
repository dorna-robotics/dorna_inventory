import { Sparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { aiName, aiSearch } from '../lib/ai'
import { houseName, lookalikes } from '../lib/names'
import { useStore } from '../lib/store'
import type { Item } from '../lib/types'

/** Runs an AI request once someone stops typing, keeps the answers, and drops ones that are out of date. */
function useAi<T>(input: string, enabled: boolean, wait: number, run: (input: string, signal: AbortSignal) => Promise<T>): { answer: T | null; thinking: boolean } {
  const [got, setGot] = useState<{ input: string; answer: T | null } | null>(null)
  const seen = useRef(new Map<string, T>())
  const latest = useRef(run)
  latest.current = run
  useEffect(() => {
    if (!enabled || !input) return
    const known = seen.current.get(input)
    if (known) return setGot({ input, answer: known })
    const stop = new AbortController()
    const t = setTimeout(() => {
      latest.current(input, stop.signal).then(
        (answer) => {
          seen.current.set(input, answer)
          if (!stop.signal.aborted) setGot({ input, answer })
        },
        // No AI is fine: the built-in rules still work.
        () => !stop.signal.aborted && setGot({ input, answer: null })
      )
    }, wait)
    return () => {
      clearTimeout(t)
      stop.abort()
    }
  }, [input, enabled, wait])
  const current = enabled && !!input && got?.input === input
  return { answer: current ? got.answer : null, thinking: enabled && !!input && !current }
}

/** The name box, with a suggested name in our style and a warning when we already have it. */
export function NameField({ value, onChange, item, autoFocus }: { value: string; onChange(v: string): void; item?: Item; autoFocus?: boolean }) {
  const { items, bins, aiKey, online } = useStore()
  const others = useMemo(() => items.filter((i) => !i.deleted && i.id !== item?.id), [items, item?.id])
  const typed = value.trim()
  const real = typed.length >= 3 && typed !== item?.name
  const { answer, thinking } = useAi(typed, real && !!aiKey && online, 600, (t, signal) => aiName(aiKey, t, others, signal))
  // The built-in rules answer at once; Claude, which knows what parts are really called, replaces that a moment later.
  const suggestion = !real ? '' : answer?.name.replace(/\s+/g, ' ') || houseName(typed).name
  const same = useMemo(() => (real ? [...new Map([...lookalikes(typed, others), ...(answer?.same ?? [])].map((i) => [i.id, i])).values()].slice(0, 5) : []), [real, typed, others, answer])
  return (
    <div className="field namefield">
      <label className="field">Name<input value={value} maxLength={200} autoFocus={autoFocus} autoComplete="off" autoCapitalize="words" onChange={(e) => onChange(e.target.value)} placeholder="M3 x 10mm SH" /></label>
      {suggestion && suggestion !== typed && (
        <button type="button" className="suggestion" onClick={() => onChange(suggestion)}>
          <Sparkles /> <span><small>Suggested name</small><b>{suggestion}</b></span> <em>Use</em>
        </button>
      )}
      {thinking && <small className="thinking" role="status"><Sparkles /> Checking the name…</small>}
      {same.length > 0 && (
        <div className="same" role="status">
          <b>You may already have {same.length === 1 ? 'this' : 'one of these'}</b>
          <ul>{same.map((i) => <li key={i.id}><a href={`#/item/${i.id}`}>{i.name}</a><small>{[i.tracked ? `${i.qty} in stock` : 'Not counted', bins.get(i.binId)?.location, bins.get(i.binId)?.code].filter(Boolean).join(' · ')}</small></li>)}</ul>
        </div>
      )}
    </div>
  )
}

/** When ordinary search finds little, ask Claude what was meant. */
export function useSmartSearch(query: string, found: Item[]): { more: Item[]; thinking: boolean } {
  const { items, aiKey, online } = useStore()
  const q = query.trim()
  const live = useMemo(() => items.filter((i) => !i.deleted), [items])
  const { answer, thinking } = useAi(q, q.length >= 3 && found.length < 3 && live.length > 0 && !!aiKey && online, 700, (t, signal) => aiSearch(aiKey, t, live, signal))
  const shown = new Set(found.map((i) => i.id))
  // Read again from the live list, so counts are never out of date.
  return { more: (answer ?? []).flatMap((a) => live.find((i) => i.id === a.id) ?? []).filter((i) => !shown.has(i.id)), thinking }
}
