import { randomUUID } from 'node:crypto'
import type { Mocks } from './mockStore.js'

/** Earlier revisions kept per connection, enough for every plugin to register in turn. */
const EARLIER_REVISIONS = 8

/** Session-bound acknowledgements: a reconnect or newer send invalidates earlier ACKs. */
export function createMockSync() {
  const evidenceStartedAt = Date.now()
  let historyTruncated = false
  type RuleContents = Map<string, string>
  const states = new Map<string, {
    revision: string; acknowledged: boolean; ruleIds: string[]; connection?: object; sent: string
    rules: RuleContents
    /** Rule contents of the revisions this connection had before the current one. */
    earlier: Map<string, RuleContents>
  }>()
  const hits: Array<{ deviceId: string; ruleId: string; revision: string; timestamp: number; stepIndex?: number; entryId?: string }> = []
  return {
    sent(deviceId: string, mocks: Mocks, connection?: object) {
      const sent = JSON.stringify(mocks)
      const previous = states.get(deviceId)
      const sameConnection = !!connection && previous?.connection === connection
      // The SDK repeats hello on the same connection when a plugin registers a capability.
      // Identical rules keep their revision, or hits already in flight would be dropped as stale.
      if (sameConnection && previous!.sent === sent) return previous!.revision
      const revision = randomUUID()
      const rules: RuleContents = new Map([...mocks.http, ...mocks.socket].map(rule => [(rule as { id: string }).id, JSON.stringify(rule)]))
      const earlier = new Map(sameConnection ? [...previous!.earlier, [previous!.revision, previous!.rules] as const].slice(-EARLIER_REVISIONS) : [])
      states.set(deviceId, { revision, acknowledged: false, connection, sent, rules, earlier, ruleIds: [...rules.keys()] })
      return revision
    },
    disconnect(deviceId: string) { states.delete(deviceId) },
    receive(deviceId: string, msg: Record<string, unknown>) {
      const state = states.get(deviceId)
      if (!state) return
      const current = msg.revision === state.revision
      if (msg.type === 'mock-rules-applied' && current) state.acknowledged = true
      if (msg.type !== 'mock-hit' || typeof msg.ruleId !== 'string' || !state.rules.has(msg.ruleId)) return
      // A capability registered mid-request can unlock another rule and change the revision while
      // this hit is in flight. It still counts when the rule it selected is unchanged since then.
      if (!current && state.earlier.get(String(msg.revision))?.get(msg.ruleId) !== state.rules.get(msg.ruleId)) return
      hits.push({ deviceId, ruleId: msg.ruleId, revision: state.revision, timestamp: Date.now(),
        ...(Number.isInteger(msg.stepIndex) && Number(msg.stepIndex) >= 0 && Number(msg.stepIndex) < 100 ? { stepIndex: Number(msg.stepIndex) } : {}),
        // The entry ID is optional; a malformed one is dropped without discarding the hit.
        ...(typeof msg.entryId === 'string' && msg.entryId && msg.entryId.length <= 64 ? { entryId: msg.entryId } : {}) })
      if (hits.length > 1000) { hits.shift(); historyTruncated = true }
    },
    status(deviceId: string, ruleIds: string[], ended: boolean) {
      const state = states.get(deviceId)
      const omitted = ruleIds.filter(id => !state?.ruleIds.includes(id))
      return { revision: state?.revision ?? null, acknowledged: state?.acknowledged ?? false,
        ready: !!state?.acknowledged && (ended ? omitted.length === ruleIds.length : omitted.length === 0),
        omittedRuleIds: omitted, hits: hits.filter(h => h.deviceId === deviceId && ruleIds.includes(h.ruleId)),
        evidenceLimit: 1000, evidenceStartedAt, historyTruncated }
    },
  }
}
