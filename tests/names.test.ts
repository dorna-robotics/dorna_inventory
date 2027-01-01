import { describe, expect, it } from 'vitest'
import { listItems } from '../src/lib/core'
import { houseName, lookalikes } from '../src/lib/names'
import type { Item } from '../src/lib/types'

describe('house style', () => {
  it.each([
    ['m5x8 socket head', 'M5 x 8mm SH'],
    ['M5 x 8mm SH', 'M5 x 8mm SH'],
    ['m3 x 12mm fastner socket', 'M3 x 12mm SH'],
    ['M3×10 socket head cap screws', 'M3 x 10mm SH'],
    ['m4 x 16 button head', 'M4 x 16mm BH'],
    ['button head socket cap screw M4-16', 'M4 x 16mm BH'],
    ['m2.5 6mm flathead', 'M2.5 x 6mm FH'],
    ['M3x0.5x12 countersunk screw', 'M3 x 12mm FH'],
    ['m10x1.0x20 shcs', 'M10-1 x 20mm SH'],
    ['m3 x 12 socket head stainless', 'M3 x 12mm SH Stainless'],
    ['m3 x 12 pan head', 'M3 x 12mm PH'],
    ['m3x12 pan head phillips screw', 'M3 x 12mm PH Phillips'],
    ['m6 x 30 hex head bolt', 'M6 x 30mm HH'],
    ['m6 x 30 hex socket head', 'M6 x 30mm SH'],
    ['m3 x 10 hex standoff', 'M3 x 10mm Hex Standoff'],
    ['m3x5 set screw', 'M3 x 5mm Set Screw'],
    ['m3 x 20 screw', 'M3 x 20mm Screw'],
    ['m3 x 12mm standoff brass', 'M3 x 12mm Standoff Brass'],
    ['1/4-20 x 1/2" socket head', '1/4-20 x 1/2in SH'],
    ['nema 17 stepper motor', 'NEMA 17 Stepper Motor'],
    ['usb-c cables', 'USB-C Cables'],
    ['LIMIT SWITCHES', 'Limit Switches'],
    ['24v power supply', '24V Power Supply'],
    ['TB6600 driver', 'TB6600 Driver'],
    ['m12 4 pin connector', 'M12 4 Pin Connector'],
    ['m3 nut', 'M3 Nut'],
    ['ic socket', 'IC Socket'],
    ['pipette tips 200ul', 'Pipette Tips 200uL']
  ])('%s → %s', (a, b) => expect(houseName(a).name).toBe(b))
  it('leaves a name it already fixed alone', () => {
    for (const n of ['M5 x 8mm SH', 'M10-1 x 20mm SH', '1/4-20 x 1/2in SH', 'M3 x 5mm Set Screw', 'M3 x 20mm Screw', 'USB-C Cables', 'NEMA 17 Stepper Motor', '5m Cable']) expect(houseName(n).name).toBe(n)
  })
})

const item = (name: string): Item => ({ id: name, name, binId: '', tracked: true, qty: 50, min: null, links: [], notes: '', request: null, ordered: null, deleted: false, created: 0 })
const items = ['M3 x 12mm SH', 'M3 x 12mm BH', 'M3 x 10mm SH', 'M30 x 12mm SH', 'M5 x 8mm FH', 'Stepper Motor', 'Limit Switches', 'M3 Nut'].map(item)

it('spots what we already have, however it is typed', () => {
  const names = (q: string) => lookalikes(q, items).map((i) => i.name)
  expect(names('m3 x 12mm fastner socket')).toEqual(['M3 x 12mm SH'])
  expect(names('M3x12 screw')).toEqual(['M3 x 12mm SH', 'M3 x 12mm BH'])
  expect(names('limit switch')).toEqual(['Limit Switches'])
  expect(names('nema stepper motors')).toEqual(['Stepper Motor'])
  expect(names('m3 x 16 socket')).toEqual([])
  expect(names('power supply')).toEqual([])
})

it('finds screws by any of their names', () => {
  const find = (q: string) => listItems(items, new Map(), 'all', q).map((i) => i.name).sort()
  expect(find('m3x12 socket head')).toEqual(['M3 x 12mm SH'])
  expect(find('m3 12')).toEqual(['M3 x 12mm BH', 'M3 x 12mm SH'])
  expect(find('m3')).toEqual(['M3 Nut', 'M3 x 10mm SH', 'M3 x 12mm BH', 'M3 x 12mm SH'])
  expect(find('m5 countersunk')).toEqual(['M5 x 8mm FH'])
  expect(find('button head')).toEqual(['M3 x 12mm BH'])
  expect(find('socket head')).toEqual(['M3 x 10mm SH', 'M3 x 12mm SH', 'M30 x 12mm SH'])
  expect(find('bolts').length).toBe(5)
  expect(find('M3 x 12mm SH')).toEqual(['M3 x 12mm SH'])
})
