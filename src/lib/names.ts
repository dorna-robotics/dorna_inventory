// The house style for item names, worked out without AI so it's instant, free and works offline.
//   Screws:          M5 x 8mm SH   (SH socket, BH button, FH flat, PH pan, HH hex, TH truss, RH round head)
//   Everything else: Every Word Capitalized, with units and acronyms as they should be

export type Head = 'SH' | 'BH' | 'FH' | 'PH' | 'HH' | 'TH' | 'RH'
export interface Spec {
  size: string
  length: string
  head: Head | ''
}

/** True if a and b differ by at most one letter added, missing, changed or swapped. */
export function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  const ra = a.slice(i)
  const rb = b.slice(i)
  return ra.slice(1) === rb || ra === rb.slice(1) || ra.slice(1) === rb.slice(1) || (ra.length > 1 && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2))
}

const COARSE: Record<string, number> = { 'M1.6': 0.35, M2: 0.4, 'M2.5': 0.45, M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75, M14: 2, M16: 2, M20: 2.5 }
const VOCAB = ['socket', 'button', 'fastener', 'countersunk', 'flathead', 'screw', 'screws', 'bolts']
const fixTypos = (s: string): string => s.replace(/[a-z]{5,}/gi, (w) => (VOCAB.includes(w.toLowerCase()) ? w : (VOCAB.find((v) => oneTypo(v, w.toLowerCase())) ?? w)))

// "Button head socket cap screw" is a button head, so socket is looked for last.
const HEADS: [Head, RegExp][] = [
  ['BH', /\b(button[\s-]*head|button|bhcs|bhs|bh)\b/i],
  ['FH', /\b(flat[\s-]*head|flat|counter[\s-]?sunk|csk|fhcs|fhs|fh)\b/i],
  ['PH', /\b(pan[\s-]*head|pan|phms|ph)\b/i],
  ['TH', /\b(truss[\s-]*head|truss|th)\b/i],
  ['RH', /\b(round[\s-]*head|rh)\b/i],
  ['HH', /\b(hex(?:agon)?[\s-]*head|hex[\s-]*bolt|hhcs|hh)\b/i],
  ['SH', /\b(socket[\s-]*head|socket|cap[\s-]*head|allen|shcs|shs|sh)\b/i]
]
const FASTENER = /\b(screws?|bolts?|fasteners?|shcs|bhcs|fhcs)\b/i
const SET = /\b(?:socket\s+)?(?:set|grub)[\s-]*screws?\b/i
const FILLER = /\b(pan|phms|truss|round|hexagon|hhcs|ph|th|rh|hh|button|flat|counter[\s-]?sunk|csk|socket|cap|allen|hex|head|headed|flathead|shcs|bhcs|fhcs|shs|bhs|fhs|sh|bh|fh|machine|screws?|bolts?|fasteners?)\b/gi

const tidy = (n: string): string => (n.includes('.') ? n.replace(/\.?0+$/, '') : n)

const METRIC = /\bm\s?(\d{1,2}(?:\.\d)?)(?:\s*[-x*]\s*([0-3]?\.\d+|[1-3](?:\.\d+)?)(?=\s*[x*-]\s*\d))?(\s*[x*-]\s*|\s+by\s+|\s+)(\d{1,3}(?:\.\d+)?)\s*(mm|millimet(?:er|re)s?)?(?![\w./])/i
const INCH = /(?<![\w/])(#\d{1,2}|\d{1,2}|\d\/\d{1,2})-(\d{2})(\s*[x*]\s*|\s+by\s+|\s+)(\d+[\s-]\d\/\d{1,2}|\d\/\d{1,2}|\d*\.\d+|\d+)\s*("|''|in\b|inch(?:es)?\b)?/i

function readSpec(s: string, loose: boolean): { spec: Spec; rest: string } | null {
  const fastener = loose || FASTENER.test(s) || HEADS.some(([, r]) => r.test(s))
  let size = ''
  let length = ''
  let rest = s
  const m = METRIC.exec(s)
  const i = m ? null : INCH.exec(s)
  if (m) {
    // "M12 4 pin connector": a bare number after a space is only a length on a fastener.
    if (!m[3].trim() && !m[5] && !fastener) return null
    size = 'M' + tidy(m[1])
    if (m[2] && Number(m[2]) !== COARSE[size]) size += '-' + tidy(m[2])
    length = tidy(m[4]) + 'mm'
    rest = s.replace(m[0], ' ')
  } else if (i) {
    if (!i[3].trim() && !i[5] && !fastener) return null
    size = `${i[1]}-${i[2]}`
    length = i[4].replace(/^\./, '0.').replace(/\s/, '-') + 'in'
    rest = s.replace(i[0], ' ')
  } else return null
  return { spec: { size, length, head: SET.test(s) ? '' : (HEADS.find(([, r]) => r.test(rest))?.[0] ?? '') }, rest }
}

const UNITS = new Set('mm cm m in ft mah ah ml l kg g oz lb awg x'.split(' ')) // AWG is put back below
const ACRONYMS = new Set('usb led lcd oled pcb nema hdmi ptfe pla abs petg tpu ssr dc ac gpio can psu ssd sd din rfid nfc dorna awg od id pvc ups cnc hd rgb ir uv pwm imu mcu ic poe lan vga aux xt60 xt30 jst rj45 bnc sma dna pcr'.split(' '))

function word(w: string, shouting: boolean): string {
  const bare = w.toLowerCase()
  if (bare.includes('-')) return w.split('-').map((p) => word(p, shouting)).join('-')
  if (ACRONYMS.has(bare.replace(/s$/, '')) || ACRONYMS.has(bare)) return ACRONYMS.has(bare) ? bare.toUpperCase() : bare.slice(0, -1).toUpperCase() + 's'
  if (UNITS.has(bare)) return bare
  const amount = bare.match(/^(\d+(?:\.\d+)?)(mm|cm|m|in|ft|mah|ml|ul|kg|v|a|w|awg)$/)
  if (amount) return amount[1] + ({ v: 'V', a: 'A', w: 'W', mah: 'mAh', ml: 'mL', ul: 'uL', awg: 'AWG' }[amount[2]] ?? amount[2])
  // Typed with its own capitals or as a part number (iPhone, TB6600): leave it.
  if (/\d/.test(w)) return /[a-z]/.test(w) && /[A-Z]/.test(w) ? w : w.toUpperCase()
  if (/[A-Z]/.test(w.slice(1)) && !(shouting && w.length > 3)) return w
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
}

export function titleCase(s: string): string {
  const letters = s.replace(/[^a-z]/gi, '')
  const shouting = letters.length > 3 && letters === letters.toUpperCase()
  return s.trim().replace(/\s+/g, ' ').replace(/[\p{L}\d][\p{L}\d.'-]*/gu, (w) => word(w, shouting))
}

export interface Named {
  name: string
  spec: Spec | null
}

/** A typed name in the house style. */
export function houseName(raw: string): Named {
  const s = fixTypos(raw.replace(/[×✕✖]/g, 'x').replace(/[“”″]/g, '"')).trim().replace(/\s+/g, ' ')
  const r = readSpec(s, false)
  if (!r) return { name: titleCase(s), spec: null }
  const { spec, rest } = r
  const set = SET.test(rest)
  const fastener = spec.head || FASTENER.test(rest)
  const extra = titleCase((set ? rest.replace(SET, ' ') : rest).replace(fastener ? FILLER : /$^/, ' ').replace(/^[\s,;-]+|[\s,;-]+$/g, ''))
  return { name: [`${spec.size} x ${spec.length}`, spec.head || (set ? 'Set Screw' : fastener ? 'Screw' : ''), extra].filter(Boolean).join(' '), spec }
}

const HEAD_WORDS: Record<Head, string> = { SH: 'sh socket head cap allen shcs', BH: 'bh button head bhcs', FH: 'fh flat head flathead countersunk fhcs', PH: 'ph pan head', HH: 'hh hex head hexagon hhcs', TH: 'th truss head', RH: 'rh round head' }

/** What an item can be found by: its name plus the other things people call it. */
export function searchText(name: string): string {
  const { name: styled, spec } = houseName(name)
  const screw = spec && (spec.head || /\bscrew\b/i.test(styled))
  return `${name} ${styled} ${spec?.head ? HEAD_WORDS[spec.head] : ''} ${screw ? 'screw screws bolt bolts fastener fasteners' : ''}`
}

/** A search in the same terms: "m3x12 socket fastner" becomes "M3 12mm SH". */
export function searchQuery(q: string): string {
  const s = fixTypos(q.replace(/[×✕✖]/g, 'x')).trim()
  const r = readSpec(s, /\bm\s?\d/i.test(s))
  let rest = r ? r.rest : s
  let head = r?.spec.head ?? ''
  if (!r && (/\bm\d/i.test(s) || FASTENER.test(s))) head = HEADS.find(([, re]) => re.test(s))?.[0] ?? ''
  const known = [r?.spec.size, r?.spec.length, head].filter(Boolean).join(' ')
  const others = rest.replace(FILLER, ' ').trim()
  // "Screws" on its own still means something; next to a size it adds nothing.
  if (known || (others && head)) rest = others
  return `${known} ${rest}`.trim()
}

/** Sizes and head types have to match exactly: M3 is not M30, and 2mm is not 12mm. */
export const isExact = (w: string): boolean => /^m\d|^\d+(\.\d+)?(mm|in)$|^(sh|bh|fh|ph|hh|th|rh)$/.test(w)

const stem = (w: string): string => (w.length > 3 ? w.replace(/s$/, '') : w)
const parts = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean).map(stem)

/** Things already in the inventory that this name probably means. */
export function lookalikes<T extends { name: string }>(raw: string, items: T[]): T[] {
  const me = houseName(raw)
  if (raw.trim().length < 3) return []
  const mine = parts(me.name)
  return items
    .map((i) => {
      const it = houseName(i.name)
      if (it.name.toLowerCase() === me.name.toLowerCase()) return { i, s: 3 }
      if (me.spec || it.spec) {
        const same = me.spec && it.spec && me.spec.size === it.spec.size && me.spec.length === it.spec.length
        return { i, s: same && (me.spec!.head === it.spec!.head ? 2 : !me.spec!.head || !it.spec!.head ? 1 : 0) || 0 }
      }
      const theirs = parts(it.name)
      const hits = mine.filter((w) => theirs.some((t) => t === w || (w.length > 4 && !/\d/.test(w + t) && oneTypo(t, w)))).length
      const all = Math.min(mine.length, theirs.length)
      return { i, s: hits >= all && hits / Math.max(mine.length, theirs.length) >= 0.5 ? 1 : 0 }
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 5)
    .map((x) => x.i)
}
