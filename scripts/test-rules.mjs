// Checks firebase/firestore.rules in Google's local emulator (npm run test:rules; needs Java).
const base = 'http://127.0.0.1:8085/v1/projects/demo-dorna/databases/(default)/documents/'
const val = (v) => v === null ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : { mapValue: { fields: fields(v) } }
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]))
const send = async (method, path, body) => (await fetch(base + (path.startsWith('/') ? path.slice(1) : 'teams/dorna/' + path) + (method === 'PATCH' ? '?' + Object.keys(body).map((k) => 'updateMask.fieldPaths=' + k).join('&') : ''), { method, body: body && JSON.stringify({ fields: fields(body) }) })).status
let failed = 0
const check = async (name, allowed, method, path, body) => {
  const s = await send(method, path, body)
  const ok = (s === 200) === allowed && (allowed || s === 403)
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${allowed ? 'can   ' : 'cannot'} ${name}${ok ? '' : ` (${s})`}`)
}
const item = { name: 'M3', binId: 'B0001', tracked: true, qty: 5, min: null, links: [], notes: '', request: null, ordered: null, deleted: false, created: 1 }
const bin = { code: 'B0001', name: '', location: 'A1', off: null, deleted: false, created: 1 }
const log = { t: 1, by: 'Jude', itemId: 'i1', binId: 'B0001', name: 'M3', text: 'took 1', kind: 'take', n: -1 }
await check('add an item', true, 'PATCH', 'items/i1', item)
await check('change a count', true, 'PATCH', 'items/i1', { qty: 4 })
await check('request more', true, 'PATCH', 'items/i1', { request: { by: 'Jude', at: 1, note: '100' } })
await check('mark an item deleted', true, 'PATCH', 'items/i1', { deleted: true })
await check('erase an item', false, 'DELETE', 'items/i1')
await check('save a count that is not a number', false, 'PATCH', 'items/i1', { qty: 'lots' })
await check('blank out a name', false, 'PATCH', 'items/i1', { name: '' })
await check('add unknown fields', false, 'PATCH', 'items/i1', { x: 1 })
await check('make a bin', true, 'PATCH', 'bins/B0001', bin)
await check('take a bin off the shelf', true, 'PATCH', 'bins/B0001', { off: { by: 'Jude', at: 1 } })
await check('put a bin on a shelf', true, 'PATCH', 'bins/B0001', { shelf: 's1', row: 2 })
await check('add a shelf', true, 'PATCH', 'shelves/s1', { name: 'Electrical', rows: 5, deleted: false, created: 1 })
await check('make a shelf with no rows', false, 'PATCH', 'shelves/s2', { name: 'X', rows: 0, deleted: false, created: 1 })
await check('erase a shelf', false, 'DELETE', 'shelves/s1')
await check('save the AI key', true, 'PATCH', 'config/ai', { key: 'sk-ant-' + 'a'.repeat(40) })
await check('save junk as the AI key', false, 'PATCH', 'config/ai', { key: 'hello' })
await check('read the AI key', true, 'GET', 'config/ai')
await check("change a bin's barcode", false, 'PATCH', 'bins/B0001', { code: 'B0002' })
await check('erase a bin', false, 'DELETE', 'bins/B0001')
await check('add to the history', true, 'PATCH', 'log/l1', log)
await check('rewrite the history', false, 'PATCH', 'log/l1', { text: 'nothing' })
await check('erase the history', false, 'DELETE', 'log/l1')
await check('add a name', true, 'PATCH', 'people/jude', { name: 'Jude' })
await check('start the barcode counter', true, 'PATCH', 'meta/counter', { next: 5 })
await check('count up', true, 'PATCH', 'meta/counter', { next: 6 })
await check('count back down', false, 'PATCH', 'meta/counter', { next: 1 })
await check('write anywhere else', false, 'PATCH', 'other/x', { a: 1 })
await check('read the items', true, 'GET', 'items')
for (const [who, at] of [['a wrong code', '/teams/guess/'], ['no code', '/']]) {
  await check(`with ${who}: read the items`, false, 'GET', at + 'items')
  await check(`with ${who}: read the AI key`, false, 'GET', at + 'config/ai')
  await check(`with ${who}: read the history`, false, 'GET', at + 'log')
  await check(`with ${who}: add an item`, false, 'PATCH', at + 'items/i9', item)
  await check(`with ${who}: make a bin`, false, 'PATCH', at + 'bins/B0009', bin)
  await check(`with ${who}: touch the counter`, false, 'PATCH', at + 'meta/counter', { next: 9 })
}
await check('list the teams', false, 'GET', '/teams')
console.log(failed ? `${failed} failed` : 'All passed')
process.exit(failed ? 1 : 0)
