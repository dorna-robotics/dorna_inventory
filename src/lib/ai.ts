import type Anthropic from '@anthropic-ai/sdk'
import type { Item } from './types'

// Claude, called straight from the browser. The key is kept in the database behind the team code
// (never in this code), and each device reads it from there.

export const MODEL = 'claude-sonnet-5-6'
const base = import.meta.env.VITE_AI_URL as string | undefined

let cached: { key: string; client: Anthropic } | undefined
export async function aiClient(key: string): Promise<Anthropic> {
  if (cached?.key === key) return cached.client
  const { default: Sdk } = await import('@anthropic-ai/sdk')
  cached = { key, client: new Sdk({ apiKey: key, dangerouslyAllowBrowser: true, ...(base ? { baseURL: base } : {}) }) }
  return cached.client
}
/** If a safety check wrongly declines a request, another Claude model answers instead. */
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }

export async function aiProblem(e: unknown): Promise<string> {
  const { default: Sdk } = await import('@anthropic-ai/sdk')
  if (e instanceof Sdk.AuthenticationError || e instanceof Sdk.PermissionDeniedError) return 'The AI key isn’t working. Change it below.'
  if (e instanceof Sdk.RateLimitError) return 'The AI is getting too many questions right now. Try again in a minute.'
  if (e instanceof Sdk.APIConnectionError) return 'Can’t reach the AI. Check your internet connection.'
  if (e instanceof Sdk.APIError && /credit|billing|spend/i.test(e.message)) return 'The Anthropic account is out of credit or at its spending limit.'
  return 'The AI had a problem. Try again.'
}

export async function checkKey(key: string): Promise<void> {
  await (await aiClient(key)).messages.create({ model: MODEL, max_tokens: 200, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Say ok.' }] })
}

export const STYLE = `House style for item names:
- Screws and bolts: "M5 x 8mm SH". Size, " x ", length in mm, then the head: SH for socket head (also called cap head, allen or SHCS), BH for button head, FH for flat head or countersunk. Leave out words like screw, bolt, fastener and head. Set screws: "M3 x 5mm Set Screw". Inch sizes: "1/4-20 x 1/2in SH". Put material or finish at the end when given: "M3 x 12mm SH Stainless".
- If the head type wasn't given, don't guess one: "M3 x 12mm Screw".
- Everything else: Every Word Capitalized, with acronyms and units written properly (USB-C, NEMA 17, 24V, mm). Correct spelling mistakes.
- When similar items exist, follow their wording and word order exactly.
- Keep every detail that was typed (size, color, material, part number) and never add details that weren't.`

const numbered = (items: Item[]): Item[] => items.filter((i) => !i.deleted).sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))

async function ask<T>(key: string, job: string, items: Item[], input: string, properties: Record<string, unknown>, signal: AbortSignal): Promise<{ out: T; list: Item[] }> {
  const list = numbered(items)
  const r = await (await aiClient(key)).beta.messages.create(
    {
      ...FALLBACK,
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } } },
      system: [
        { type: 'text', text: job },
        // The same for every request until an item changes, so it's cached.
        { type: 'text', text: `Items in the inventory, by number:\n${list.map((i, n) => `${n}: ${i.name}${i.notes ? ` (${i.notes.replace(/\s+/g, ' ').slice(0, 80)})` : ''}`).join('\n') || 'none yet'}`, cache_control: { type: 'ephemeral' } }
      ],
      messages: [{ role: 'user', content: input }]
    },
    { signal }
  )
  if (r.stop_reason !== 'end_turn') throw new Error(`stopped: ${r.stop_reason}`)
  return { out: JSON.parse(r.content.map((b) => (b.type === 'text' ? b.text : '')).join('')) as T, list }
}

const pick = (list: Item[], numbers: number[]): Item[] => [...new Set(numbers)].map((n) => list[n]).filter(Boolean)

/** A name in the house style, and items that are probably the same thing. */
export async function aiName(key: string, typed: string, items: Item[], signal: AbortSignal): Promise<{ name: string; same: Item[] }> {
  const { out, list } = await ask<{ name: string; same: number[] }>(
    key,
    `You name parts for a robotics company's inventory. Someone is typing the name of an item to add. Give the name it should have, and the numbers of existing items that are most likely the very same part under this or another name (usually none; a different size, length or head type is a different part).\n\n${STYLE}`,
    items,
    `Typed: ${typed}`,
    { name: { type: 'string' }, same: { type: 'array', items: { type: 'integer' } } },
    signal
  )
  return { name: out.name.trim().slice(0, 200), same: pick(list, out.same).slice(0, 5) }
}

/** Items someone might mean when the ordinary search comes up short. */
export async function aiSearch(key: string, query: string, items: Item[], signal: AbortSignal): Promise<Item[]> {
  const { out, list } = await ask<{ matches: number[] }>(
    key,
    'You search a robotics company\'s inventory. Give the numbers of the items the person could mean, best first. Understand other names, abbreviations, brands, spelling mistakes, and what a part is used for (SH is socket head, BH button head, FH flat head). Leave out items that only loosely relate. An empty list is a fine answer. At most 15.',
    items,
    `Search: ${query}`,
    { matches: { type: 'array', items: { type: 'integer' } } },
    signal
  )
  return pick(list, out.matches).slice(0, 15)
}
