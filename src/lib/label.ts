import { drawingCanvas, qrcode } from 'bwip-js/browser'
import { PUBLIC_URL } from '../config'
import { binPath } from './route'
import type { Bin } from './types'

// The one label: 2⅛ × 1 in, a big QR code on the left and the name as large as it fits on the right.
// Drawn once as a picture, so printing, the PDF and the PNG are always the same.
export const LABEL = { w: 2.125, h: 1 }
const DPI = 600
const W = LABEL.w * DPI
const H = LABEL.h * DPI
const MARGIN = 0.09 * DPI // white space the QR code needs around it
const QR = 0.83 * DPI

/** Breaks a name into lines no wider than the space, or null if a word doesn't fit. */
export function wrap(text: string, width: number, measure: (s: string) => number): string[] | null {
  const lines: string[] = []
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (measure(w) > width) return null
    const last = lines.length - 1
    if (last >= 0 && measure(`${lines[last]} ${w}`) <= width) lines[last] += ` ${w}`
    else lines.push(w)
  }
  return lines
}

export async function drawLabel(bin: Bin, name: string): Promise<HTMLCanvasElement> {
  await Promise.all([document.fonts.load('900 40px Satoshi'), document.fonts.load('700 40px Satoshi')]).catch(() => undefined)
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, W, H)

  const code = document.createElement('canvas')
  qrcode({ bcid: 'qrcode', text: `${PUBLIC_URL}#/${binPath(bin.code)}`, scale: 1 }, drawingCanvas(code))
  // Whole dots per square, so every edge is sharp.
  const square = code.width / 2 // the generator draws each square two dots wide
  const side = Math.floor(QR / square) * square || QR
  g.imageSmoothingEnabled = false
  g.drawImage(code, MARGIN, Math.round((H - side) / 2), side, side)

  g.fillStyle = '#000'
  g.textBaseline = 'alphabetic'
  const x = MARGIN + side + MARGIN
  const width = W - x - 0.05 * DPI
  const small = 0.105 * DPI
  const one = (s: string, weight: number, y: number) => {
    let size = small
    g.font = `${weight} ${size}px Satoshi, sans-serif`
    while (size > small * 0.6 && g.measureText(s).width > width) g.font = `${weight} ${(size -= 2)}px Satoshi, sans-serif`
    let t = s
    while (t.length > 1 && g.measureText(t).width > width) t = t.slice(0, -2).trimEnd() + '…'
    g.fillText(t, x, y)
  }
  const title = name || bin.code
  const foot = [bin.location, name ? bin.code : ''].filter(Boolean)
  const top = 0.08 * DPI
  const space = H - top - 0.08 * DPI - foot.length * small * 1.2
  // The largest size that fits.
  for (let size = 0.3 * DPI; ; size -= 3) {
    g.font = `900 ${size}px Satoshi, sans-serif`
    const last = size <= 0.085 * DPI
    let lines = wrap(title, width, (s) => g.measureText(s).width)
    const fit = Math.floor(space / (size * 1.05))
    if (last) lines = (lines ?? [title]).slice(0, fit).map((l, n, all) => (n === fit - 1 && all.length === fit ? l.slice(0, -1) + '…' : l))
    if (!lines || (lines.length > fit && !last)) continue
    lines.forEach((l, n) => g.fillText(l, x, top + size * (0.8 + n * 1.05), width))
    break
  }
  foot.reverse().forEach((s, n) => one(s, n === 0 && name ? 900 : 700, H - 0.08 * DPI - n * small * 1.2))
  return c
}

const save = (blob: Blob, name: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
/** On a phone this opens the share sheet, so a label can go straight to a printer's app. Otherwise it downloads. */
export async function hand(files: File[]): Promise<void> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files })) {
    try {
      return await navigator.share({ files })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  for (const f of files) {
    save(f, f.name)
    // Browsers drop downloads that start at the same moment.
    if (files.length > 1) await new Promise((r) => setTimeout(r, 250))
  }
}

export const png = async (c: HTMLCanvasElement, name: string): Promise<File> =>
  new File([withDpi(new Uint8Array(await (await new Promise<Blob>((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('Couldn’t make the picture.'))), 'image/png'))).arrayBuffer()))], `${name}.png`, { type: 'image/png' })

/** Notes the real size in the PNG, so it prints at 2⅛ × 1 in without resizing. */
export function withDpi(b: Uint8Array): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(21)
  const v = new DataView(chunk.buffer)
  v.setUint32(0, 9)
  chunk.set([112, 72, 89, 115], 4) // pHYs
  v.setUint32(8, Math.round(DPI / 0.0254))
  v.setUint32(12, Math.round(DPI / 0.0254))
  chunk[16] = 1
  let crc = ~0
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  v.setUint32(17, ~crc >>> 0)
  const out = new Uint8Array(b.length + 21)
  out.set(b.subarray(0, 33)) // signature and header come first
  out.set(chunk, 33)
  out.set(b.subarray(33), 54)
  return out
}

/** A PDF with one label to a page, each page exactly the size of the label. */
export async function pdf(labels: HTMLCanvasElement[], name: string): Promise<File> {
  const text = new TextEncoder()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const at: number[] = []
  let length = 0
  const put = (p: string | Uint8Array<ArrayBuffer>) => {
    const b = typeof p === 'string' ? text.encode(p) : p
    parts.push(b)
    length += b.length
  }
  const object = (n: number, head: string, data?: Uint8Array<ArrayBuffer>) => {
    at[n] = length
    put(`${n} 0 obj\n${head}\n`)
    if (data) {
      put('stream\n')
      put(data)
      put('\nendstream\n')
    }
    put('endobj\n')
  }
  const [w, h] = [LABEL.w * 72, LABEL.h * 72]
  put('%PDF-1.7\n')
  // Tells print windows: actual size, the paper this size, one side.
  object(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None /PickTrayByPDFSize true /Duplex /Simplex >> >>')
  object(2, `<< /Type /Pages /Count ${labels.length} /Kids [${labels.map((_, n) => `${3 + n * 3} 0 R`).join(' ')}] >>`)
  for (const [n, c] of labels.entries()) {
    const rgba = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    const grey = new Uint8Array(c.width * c.height)
    for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4]
    const packed = new Uint8Array(await new Response(new Blob([grey]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
    const id = 3 + n * 3
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /L ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`)
    const draw = text.encode(`q ${w} 0 0 ${h} 0 0 cm /L Do Q`)
    object(id + 1, `<< /Length ${draw.length} >>`, draw)
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${packed.length} >>`, packed)
  }
  const start = length
  put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${at.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`)
  return new File(parts, `${name}.pdf`, { type: 'application/pdf' })
}
