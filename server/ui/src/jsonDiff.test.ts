import { diffJsonLines } from './jsonDiff.js'

function assert(condition: unknown, message: string) {
  if (!condition) throw Error(message)
}
const baseline = '{"id":9007199254740993,"nested":{"list":[1,2],"old":null},"same":"a, { }"}'
const current = '{"id":9007199254740994,"nested":{"list":[0,1,2],"new":false},"same":"a, { }"}'
const rows = diffJsonLines(baseline, current)
for (const [side, input] of [['before', baseline], ['after', current]] as const) {
  const lines = rows.flatMap(row => row[side] ? [row[side]!] : [])
  assert(lines.every((line, i) => line.number === i + 1), 'Continuous line numbering')
  assert(lines.map(line => line.text.trim()).join('').replace(/": /g, '":') === input, 'Preserve original JSON tokens')
}
assert(rows.some(r => r.changed && r.before?.text.includes('9007199254740993') && r.after?.text.includes('9007199254740994')), 'Lossless number change')
assert(rows.some(r => r.changed && !r.before && r.after?.text.trim() === '0,'), 'Align array insertion')
assert(rows.some(r => !r.changed && r.after?.text.trim() === '1,'), 'Unchanged suffix')
assert(diffJsonLines('[1]', '[1,2]').filter(r => r.changed).length === 1, 'Ignore comma-only change')
assert(diffJsonLines('[[],{},"a\\\"b"]', '[ [], {}, "a\\\"b" ]').every(r => !r.changed), 'Ignore whitespace outside strings')
assert(diffJsonLines('null', 'false')[0].changed, 'Scalar roots')
