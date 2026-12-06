import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  EMPTY_MOCKS,
  isStarred,
  loadMockStore,
  mergeMocks,
  migrateStarredToSharedStore,
  normalizeMocks,
  parseMockStoreJson,
  stripUiOnlyFields,
} from './mockStore.js'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)} but got ${String(actual)}`)
}

const normalized = normalizeMocks({
  http: [{ id: 'h1' }],
  socket: 'bad',
})
assertEqual(normalized.http.length, 1, 'normalizeMocks keeps HTTP arrays')
assertEqual(normalized.socket.length, 0, 'normalizeMocks drops invalid socket value')
assertEqual(normalizeMocks(null).http.length, 0, 'normalizeMocks handles null')

assertEqual(isStarred({ starred: true }), true, 'isStarred detects true')
assertEqual(isStarred({ starred: false }), false, 'isStarred ignores false')
assertEqual(isStarred(null), false, 'isStarred handles null')

const own = { http: [{ id: 'own-http' }], socket: [{ id: 'own-socket' }] }
assert(mergeMocks(own, EMPTY_MOCKS) === own, 'mergeMocks returns own when shared is empty')
const merged = mergeMocks(own, { http: [{ id: 'shared-http' }], socket: [] })
assertEqual((merged.http[0] as { id: string }).id, 'shared-http', 'mergeMocks pins shared HTTP first')
assertEqual((merged.http[1] as { id: string }).id, 'own-http', 'mergeMocks keeps own HTTP second')

const stripped = stripUiOnlyFields({
  http: [{ id: 'h1', starred: true, status: 200 }],
  socket: [{ id: 's1', starred: true, event: 'join' }],
})
assert(!('starred' in (stripped.http[0] as Record<string, unknown>)), 'stripUiOnlyFields removes HTTP starred marker')
assert(!('starred' in (stripped.socket[0] as Record<string, unknown>)), 'stripUiOnlyFields removes socket starred marker')

const queryMocks = {
  http: [
    { id: 'fallback' },
    { id: 'empty', queryParams: {} },
    { id: 'page', queryParams: { page: '2' }, starred: true },
    ...[null, [], 'page=2', { page: 2 }, { '': '2' }].map(queryParams => ({ id: 'invalid', queryParams })),
  ],
  socket: [{ id: 'socket' }],
}
const legacyWire = stripUiOnlyFields(queryMocks, ['http'])
assertEqual(legacyWire.http.length, 2, 'legacy clients only receive path-only rules')
const queryWire = stripUiOnlyFields(queryMocks, ['http', 'http-query-mocks'])
assertEqual(queryWire.http.length, 3, 'query clients receive valid query rules; malformed constraints are rejected')
assertEqual((queryWire.http[2] as { queryParams: { page: string } }).queryParams.page, '2', 'query survives device sync')
assert(!('starred' in (queryWire.http[2] as object)), 'shared query rules lose only the UI marker')
assertEqual(queryWire.socket.length, 1, 'capability filtering leaves socket rules intact')

const payloadMocks = { http: [], socket: [
  { id: 'fallback' }, { id: 'blank', payloadMatch: ' ' }, { id: 'empty', payloadMatch: '{}' },
  { id: 'page', payloadMatch: '{"page":2}', starred: true },
  ...[false, 1, [], {}, '[]', 'null', '{', '2'].map(payloadMatch => ({ id: 'invalid', payloadMatch })),
] }
assertEqual(stripUiOnlyFields(payloadMocks).socket.length, 3, 'old SDKs never receive payload conditions')
const payloadWire = stripUiOnlyFields(payloadMocks, ['socket-payload-mocks'])
assertEqual(payloadWire.socket.length, 4, 'new SDKs receive only valid payload rules')
assertEqual((payloadWire.socket[3] as { payloadMatch: string }).payloadMatch, '{"page":2}', 'payload survives sync')
const payloadStore = parseMockStoreJson(JSON.stringify({ devices: { d1: payloadMocks } }))
assertEqual((payloadStore.devices.d1.socket[3] as { payloadMatch: string }).payloadMatch, '{"page":2}', 'payload survives persistence')
assertEqual(payloadStore.devices.d1.socket.length, payloadMocks.socket.length, 'invalid drafts remain editable')

const migration = migrateStarredToSharedStore({
  devices: {
    d1: {
      http: [{ id: 'h1', starred: true }, { id: 'h2' }],
      socket: [{ id: 's1', starred: true }],
    },
  },
  shared: {
    app: { http: [{ id: 'h1', starred: true }], socket: [] },
  },
}, 'd1', 'app')
assertEqual(migration.changed, true, 'migrateStarredToSharedStore reports changed')
assertEqual(migration.store.devices.d1.http.length, 1, 'migration removes starred HTTP from device bucket')
assertEqual(migration.store.shared.app.http.length, 1, 'migration does not duplicate shared HTTP by id')
assertEqual(migration.store.shared.app.socket.length, 1, 'migration adds fresh shared socket')

const noMigration = migrateStarredToSharedStore({ devices: { d1: own }, shared: {} }, 'd1', 'app')
assertEqual(noMigration.changed, false, 'migration reports no-op without starred rules')
assert(noMigration.store.devices.d1 === own, 'migration returns original store on no-op')

const scoped = parseMockStoreJson(JSON.stringify({
  devices: {
    d1: { http: [{ id: 'h1' }], socket: [{ id: 's1' }] },
    d2: { http: 'bad' },
  },
  shared: {
    app: { socket: [{ id: 'shared' }] },
  },
}))
assertEqual(scoped.devices.d1.http.length, 1, 'parseMockStoreJson reads scoped HTTP mocks')
assertEqual(scoped.devices.d2.http.length, 0, 'parseMockStoreJson normalizes scoped mocks')
assertEqual(scoped.shared.app.socket.length, 1, 'parseMockStoreJson reads shared mocks')

const legacyHttp = parseMockStoreJson(JSON.stringify({ http: [{ id: 'legacy' }], socket: [] }))
assertEqual(legacyHttp.devices['legacy-global'].http.length, 1, 'legacy HTTP mocks move to legacy-global')
assertEqual(Object.keys(legacyHttp.shared).length, 0, 'legacy store has no shared mocks')

const legacyEmpty = parseMockStoreJson(JSON.stringify({ http: [], socket: [] }))
assertEqual(Object.keys(legacyEmpty.devices).length, 0, 'empty legacy store stays empty')

const dir = mkdtempSync(join(tmpdir(), 'waffle-mocks-'))
const file = join(dir, 'mocks.json')
writeFileSync(file, JSON.stringify({ devices: { d3: { socket: [{ id: 'from-file' }] } } }))
assertEqual(loadMockStore(file).devices.d3.socket.length, 1, 'loadMockStore reads existing file')
assertEqual(Object.keys(loadMockStore(join(dir, 'missing.json')).devices).length, 0, 'loadMockStore handles missing file')
writeFileSync(file, '{')
assertEqual(Object.keys(loadMockStore(file).devices).length, 0, 'loadMockStore handles malformed JSON')

console.log('mockStore.test: all assertions passed')

const bodyMocks = { http: [
  { id: 'fallback' }, { id: 'blank', bodyMatch: ' ' }, { id: 'empty', bodyMatch: '{}' },
  { id: 'body', bodyMatch: '{"limit":20}', starred: true },
  { id: 'both', queryParams: { page: '1' }, bodyMatch: '{"limit":20}' },
  ...[false, 1, [], {}, '[]', 'null', '{', '2'].map(bodyMatch => ({ id: 'invalid', bodyMatch })),
], socket: [] }
assertEqual(stripUiOnlyFields(bodyMocks, ['http-query-mocks']).http.length, 3, 'query-only SDKs cannot receive body conditions')
assertEqual(stripUiOnlyFields(bodyMocks, ['http-body-mocks']).http.length, 4, 'both conditions require both capabilities')
const bodyWire = stripUiOnlyFields(bodyMocks, ['http-query-mocks', 'http-body-mocks'])
assertEqual(bodyWire.http.length, 5, 'valid HTTP conditions survive sync')
assertEqual((bodyWire.http[3] as { bodyMatch: string }).bodyMatch, '{"limit":20}', 'HTTP body survives device sync')
assert(!('starred' in (bodyWire.http[3] as object)), 'HTTP body shared rule strips UI marker')
const bodyStore = parseMockStoreJson(JSON.stringify({ devices: { d1: bodyMocks }, shared: {} }))
assertEqual((bodyStore.devices.d1.http[3] as { bodyMatch: string }).bodyMatch, '{"limit":20}', 'HTTP body survives persistence')

const scenarioState = parseMockStoreJson(JSON.stringify({ devices: {}, shared: {}, scenarios: [{ id: 'scenario', name: 'Comments', appId: 'app', rules: [], parameters: [] }] }))
assertEqual(scenarioState.scenarios?.[0].id, 'scenario', 'scenarios survive persistence')
const withScenario = migrateStarredToSharedStore({ ...migration.store, scenarios: scenarioState.scenarios,
  devices: { d1: { http: [{ id: 'new-shared', starred: true }], socket: [] } } }, 'd1', 'app')
assertEqual(withScenario.store.scenarios?.[0].id, 'scenario', 'star migration preserves scenarios')

const runState = parseMockStoreJson(JSON.stringify({ devices: {}, shared: {}, runs: [{ id: 'run', deviceId: 'd1', appId: 'app', name: '', startedAt: 1, ruleIds: ['owned'] }] }))
assertEqual(runState.runs?.[0].ruleIds[0], 'owned', 'run ownership survives daemon restart')

const { createMockSync } = await import('./mockSync.js')
const sync = createMockSync()
const revision = sync.sent('d1', { http: [{ id: 'owned' }], socket: [] })
sync.receive('d1', { type: 'mock-rules-applied', revision: 'stale' })
assertEqual(sync.status('d1', ['owned'], false).ready, false, 'stale ACK cannot mark ready')
sync.receive('d1', { type: 'mock-rules-applied', revision })
assertEqual(sync.status('d1', ['owned'], false).ready, true, 'current ACK marks ready')
assertEqual(sync.status('d1', ['filtered-out'], false).ready, false, 'capability-filtered rule never ready')
sync.receive('d1', { type: 'mock-hit', revision, ruleId: 'owned' })
sync.receive('d1', { type: 'mock-hit', revision, ruleId: 'other' })
assertEqual(sync.status('d1', ['owned'], false).hits.length, 1, 'only valid current rule hit retained')
sync.receive('d1', { type: 'mock-hit', revision, ruleId: 'owned', entryId: 'x'.repeat(65) })
sync.receive('d1', { type: 'mock-hit', revision, ruleId: 'owned', entryId: 7 })
assertEqual(sync.status('d1', ['owned'], false).hits.filter(hit => 'entryId' in hit).length, 0, 'malformed entry IDs are dropped, hits kept')
assertEqual(sync.status('d1', ['owned'], false).hits.length, 3, 'hits without a usable entry ID still count')
sync.disconnect('d1')
assertEqual(sync.status('d1', ['owned'], false).ready, false, 'disconnect invalidates readiness')
const cleanupRevision = sync.sent('d1', { http: [], socket: [] })
sync.receive('d1', { type: 'mock-rules-applied', revision: cleanupRevision })
assertEqual(sync.status('d1', ['owned'], true).ready, true, 'cleanup ACK confirms removal')

// A plugin registering a capability makes the SDK repeat hello on the same connection.
const connection = {}
const rules = { http: [{ id: 'first' }], socket: [] }
const announced = sync.sent('d2', rules, connection)
sync.receive('d2', { type: 'mock-rules-applied', revision: announced })
assertEqual(sync.sent('d2', { http: [{ id: 'first' }], socket: [] }, connection), announced, 'repeated hello with identical rules keeps the revision')
assertEqual(sync.status('d2', ['first'], false).ready, true, 'readiness survives the repeated hello')
sync.receive('d2', { type: 'mock-hit', revision: announced, ruleId: 'first' })
assertEqual(sync.status('d2', ['first'], false).hits.length, 1, 'a hit in flight during the repeated hello is kept')
assertEqual(sync.sent('d2', { http: [{ id: 'first', status: 500 }], socket: [] }, connection) === announced, false, 'changed rules get a new revision')
const changed = sync.sent('d2', rules, connection)
assertEqual(sync.sent('d2', rules, {}) === changed, false, 'a new connection gets a new revision')
assertEqual(sync.sent('d2', rules) === sync.sent('d2', rules), false, 'sends without a connection always get a new revision')

// A registered capability can also unlock a rule, which changes the rule set and the revision.
const link = {}
const plain = { id: 'plain', status: 200 }
const before = sync.sent('d3', { http: [plain], socket: [] }, link)
sync.receive('d3', { type: 'mock-rules-applied', revision: before })
const unlocked = sync.sent('d3', { http: [plain, { id: 'sequence' }], socket: [] }, link)
assertEqual(unlocked === before, false, 'an unlocked rule changes the revision')
sync.receive('d3', { type: 'mock-rules-applied', revision: before })
assertEqual(sync.status('d3', ['plain', 'sequence'], false).ready, false, 'an earlier ACK does not confirm the new rules')
sync.receive('d3', { type: 'mock-hit', revision: before, ruleId: 'plain' })
assertEqual(sync.status('d3', ['plain'], false).hits.length, 1, 'a hit from the earlier revision counts while its rule is unchanged')
sync.receive('d3', { type: 'mock-hit', revision: before, ruleId: 'sequence' })
assertEqual(sync.status('d3', ['sequence'], false).hits.length, 0, 'the earlier revision cannot hit a rule it did not contain')
const edited = sync.sent('d3', { http: [{ id: 'plain', status: 500 }, { id: 'sequence' }], socket: [] }, link)
sync.receive('d3', { type: 'mock-hit', revision: unlocked, ruleId: 'plain' })
assertEqual(sync.status('d3', ['plain'], false).hits.length, 1, 'a hit on the old content of an edited rule is dropped')
sync.receive('d3', { type: 'mock-hit', revision: unlocked, ruleId: 'sequence' })
assertEqual(sync.status('d3', ['sequence'], false).hits.length, 1, 'an untouched rule keeps counting across the edit')
sync.sent('d3', { http: [{ id: 'plain', status: 500 }, { id: 'sequence' }], socket: [] }, {})
sync.receive('d3', { type: 'mock-hit', revision: edited, ruleId: 'sequence' })
assertEqual(sync.status('d3', ['sequence'], false).hits.length, 1, 'a new connection drops hits from earlier revisions')

const sequenceRules = { http: [{ id: 'sequence', sequence: { steps: [{ status: 503 }, { status: 200 }], onExhausted: 'last' } }], socket: [] }
assertEqual(stripUiOnlyFields(sequenceRules).http.length, 0, 'old SDK never receives sequence as a static mock')
assertEqual(stripUiOnlyFields(sequenceRules, ['http-sequences']).http.length, 1, 'capable SDK receives sequence')
assertEqual(stripUiOnlyFields({ http: [{ sequence: { steps: [] } }], socket: [] }, ['http-sequences']).http.length, 0, 'invalid imported sequence omitted')
assertEqual(JSON.stringify(parseMockStoreJson(JSON.stringify({ devices: { d: sequenceRules }, shared: {} })).devices.d), JSON.stringify(sequenceRules), 'sequence survives persistence')

const streamRules = { http: [{ id: 'stream', sse: { events: [{ data: 'first', delayMs: 100 }], ending: 'close' } }], socket: [] }
assertEqual(stripUiOnlyFields(streamRules).http.length, 0, 'old SDK never receives SSE as static response')
assertEqual(stripUiOnlyFields(streamRules, ['http-sse-mocks']).http.length, 1, 'SSE capable SDK receives stream')
assertEqual(stripUiOnlyFields({ http: [{ sse: { events: [{ id: 'bad\nid' }] } }], socket: [] }, ['http-sse-mocks']).http.length, 0, 'SSE field injection rejected')
assertEqual(JSON.stringify(parseMockStoreJson(JSON.stringify({ devices: { d: streamRules }, shared: {} })).devices.d), JSON.stringify(streamRules), 'SSE survives persistence')

const templated = { http: [{ id: 't', urlPattern: '/users/{id}', requestHeaders: { Accept: 'text/plain' } }], socket: [] }
for (const caps of [[], ['http-header-mocks'], ['http-path-templates']]) {
  assertEqual(stripUiOnlyFields(templated, caps).http.length, 0, 'all required capabilities gate the entire rule')
}
assertEqual(stripUiOnlyFields(templated, ['http-header-mocks', 'http-path-templates']).http.length, 1, 'capable device gets combined conditions')
for (const requestHeaders of [null, [], { 'Bad Name': 'x' }, { A: 'x', a: 'y' }, { A: 1 }]) {
  assertEqual(stripUiOnlyFields({ http: [{ requestHeaders }], socket: [] }, ['http-header-mocks']).http.length, 0, 'invalid header rule never synced')
}
