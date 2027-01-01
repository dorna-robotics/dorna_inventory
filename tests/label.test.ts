import { expect, it, vi } from 'vitest'
vi.mock('bwip-js/browser', () => ({}))
vi.mock('../src/lib/route', () => ({}))
import { withDpi, wrap } from '../src/lib/label'

it('breaks names between words, never inside one', () => {
  const m = (s: string) => s.length
  expect(wrap('M3 x 12mm SH', 6, m)).toEqual(['M3 x', '12mm', 'SH'])
  expect(wrap('M3 x 12mm SH', 12, m)).toEqual(['M3 x 12mm SH'])
  expect(wrap('Potentiometer', 6, m)).toBeNull()
})
it('puts the print size right after the PNG header', () => {
  const out = withDpi(new Uint8Array(60).fill(7))
  expect(out.length).toBe(81)
  expect(String.fromCharCode(...out.slice(37, 41))).toBe('pHYs')
  expect(new DataView(out.buffer).getUint32(41)).toBe(23622) // 600 dots an inch
  expect(out[54]).toBe(7)
})
