import { describe, expect, it } from 'vitest'
import { cleanUrl, countChange, isLow, listItems, logId, needsOrder, readCode, statusOf, suggest } from '../src/lib/core'
import { oneTypo } from '../src/lib/names'
import type { Bin, Item } from '../src/lib/types'

const bin = (code: string, location = '', name = ''): Bin => ({ id: code, code, name, shelf: '', row: 0, location, off: null, deleted: false, created: 0 })
const item = (name: string, v: Partial<Item> = {}): Item => ({ id: name, name, binId: 'B0001', tracked: true, qty: 50, min: 10, links: [], notes: '', request: null, ordered: null, deleted: false, created: 0, ...v })
const mark = { by: 'Jude', at: 1 }

describe('ordering', () => {
  it('flags at the threshold, not above it', () => {
    expect(isLow(item('a', { qty: 11 }))).toBe(false)
    expect(isLow(item('a', { qty: 10 }))).toBe(true)
  })
  it('flags at zero with no threshold, and never flags things nobody counts', () => {
    expect(isLow(item('a', { qty: 0, min: null }))).toBe(true)
    expect(isLow(item('a', { qty: 1, min: null }))).toBe(false)
    expect(needsOrder(item('a', { tracked: false, qty: 0, min: 5 }))).toBe(false)
    expect(needsOrder(item('a', { tracked: false, request: mark }))).toBe(true)
  })
  it('stops asking once ordered', () => {
    expect(needsOrder(item('a', { qty: 0, ordered: mark }))).toBe(false)
    expect(statusOf(item('a', { qty: 0, ordered: mark }))).toBe('ordered')
  })
  it('says when a change crosses the threshold, and finishes the order when stock is back', () => {
    expect(countChange(item('a', { qty: 12 }), 9, 'adjust').text).toBe('took 3 (12 → 9). Flagged to order (at or below 10)')
    expect(countChange(item('a', { qty: 9 }), 8, 'adjust').text).toBe('took 1 (9 → 8)')
    expect(countChange(item('a', { qty: 5, ordered: mark }), 60, 'count')).toEqual({ text: 'set the count to 60 (was 5)', kind: 'count', clearOrder: true })
    expect(countChange(item('a', { qty: 5, ordered: mark }), 6, 'adjust').clearOrder).toBe(false)
    // Asked for by a person while there was plenty: a small correction doesn't cancel it.
    expect(countChange(item('a', { qty: 50, request: mark }), 51, 'adjust').clearOrder).toBe(false)
  })
})

describe('codes and links', () => {
  it('reads barcodes, QR links and typed codes', () => {
    expect(readCode('B0012')).toBe('B0012')
    expect(readCode(' b12 ')).toBe('B0012')
    expect(readCode('12')).toBe('B0012')
    expect(readCode('https://inventory.developmenttest.online/#/bin/B0012')).toBe('B0012')
    expect(readCode('https://x.y/#/bin/A%2F1')).toBe('A/1')
    expect(readCode('012345678905')).toBe('012345678905')
  })
  it('only accepts web links', () => {
    expect(cleanUrl('mcmaster.com/91290A115')).toBe('https://mcmaster.com/91290A115')
    expect(cleanUrl('http://uline.com/a?b=1')).toBe('http://uline.com/a?b=1')
    expect(cleanUrl('javascript:alert(1)')).toBe(null)
    expect(cleanUrl('data:text/html,x')).toBe(null)
    expect(cleanUrl('hello')).toBe(null)
  })
})

describe('finding things', () => {
  const bins = new Map([bin('B0001', 'Shelf A3'), bin('B0002', 'Screw grid C4')].map((b) => [b.id, b]))
  const items = [item('M3 screws', { binId: 'B0002' }), item('M4 screws', { binId: 'B0002', qty: 2 }), item('Stepper motor'), item('Old part', { deleted: true })]
  const names = (q: string, f: Parameters<typeof listItems>[2] = 'all') => listItems(items, bins, f, q).map((i) => i.name)
  it('puts what needs ordering on top', () => expect(names('')).toEqual(['M4 screws', 'M3 screws', 'Stepper motor']))
  it('searches names, bins and locations', () => {
    expect(names('a3')).toEqual(['Stepper motor'])
    expect(names('b0002')).toEqual(['M4 screws', 'M3 screws'])
    expect(names('m3 grid')).toEqual(['M3 screws'])
  })
  it('forgives one typo but never mixes up sizes', () => {
    expect(names('steper')).toEqual(['Stepper motor'])
    expect(names('m3')).toEqual(['M3 screws'])
    expect(oneTypo('screw', 'scerw')).toBe(true)
    expect(oneTypo('screw', 'score')).toBe(false)
  })
  it('filters', () => {
    expect(names('', 'order')).toEqual(['M4 screws'])
    expect(names('', 'deleted')).toEqual(['Old part'])
    expect(listItems(items, new Map([['B0001', { ...bin('B0001'), off: mark }]]), 'off', '').map((i) => i.name)).toEqual(['Stepper motor'])
  })
  it('recommends items and locations', () => expect(suggest('scr', items, bins).map((s) => s.kind)).toEqual(['item', 'item', 'location']))
})

it('history ids sort newest first', () => expect([logId(1000), logId(3000), logId(2000)].map((x) => x.split('-')[0]).sort()[0]).toBe(logId(3000).split('-')[0]))
