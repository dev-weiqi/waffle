import type { TrafficTarget } from './AllTrafficView'
import { Icon } from './Icon'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { SocketConn, SocketMockRule, SocketRow } from './state'
import { FilterMenu } from './FilterMenu'
import { TrafficEmpty, type TrafficEmptyProps } from './TrafficEmpty'
import { addOrEnableValue, type TrafficFilter } from './trafficFilter'
import { fmtSize, urlParts, jsonObjectCondition, newRuleId, socketAckMockFromEvent } from './util'
import { MockAction } from './MockAction'
import { useDetailWidth, useFollowLatestRow, useListKeys, useUnreadRows } from './hooks'
import { JsonView } from './JsonView'
import { CopyButton, Highlight, KV, RowMenu, ScrollToBottomButton, Section, MocksButton, SortIcon, TrafficColumns, TrafficTime, TrafficVerb } from './HttpView'
import { decodeEngineIoFrame, displayEventName, frameLabel } from './engineio'

/** socket.io lifecycle events (io.socket Socket/Manager EVENT_* constants), tinted red in the list */
const SYS_EVENTS = new Set([
  'connect', 'connecting', 'disconnect', 'error', 'connect_error', 'connect_timeout',
  'reconnect', 'reconnect_error', 'reconnect_failed', 'reconnect_attempt', 'reconnecting',
  'ping', 'pong',
])

export function AckLabel({ mocked }: { mocked?: boolean }) {
  return <span className="ack-label" title={mocked ? 'Mock acknowledgment received' : 'Acknowledgment received'}>Ack</span>
}

export function SocketView({ active, combined, target, selectedId, setSelectedId, followLatest, emptyState, mockCount, mockTotal, onOpenMocks, events, allRows, unreadScope, onUnreadChange, query, conns, connUrls, deviceId, eventFilter, onEventFilterChange, onMockAck, onPushPrefill, onClear }: {
  active: boolean
  combined: boolean
  target: TrafficTarget | null
  selectedId: string | null
  setSelectedId: (id: string | null) => void
  followLatest: boolean
  emptyState: TrafficEmptyProps
  events: SocketRow[]
  allRows: SocketRow[]
  unreadScope: string
  onUnreadChange: (count: number) => void
  query: string
  eventFilter: TrafficFilter
  onEventFilterChange: (filter: TrafficFilter) => void
  conns: SocketConn[]
  connUrls: Record<string, string>
  deviceId: string
  mockCount: number
  mockTotal: number
  onOpenMocks?: () => void
  onMockAck: (rule: SocketMockRule, deviceId: string) => void
  onPushPrefill: (prefill: { connectionId: string; event: string; payload: string }) => void
  onClear: () => void
}) {
  const [menu, setMenu] = useState<{ x: number; y: number; row: SocketRow } | null>(null)
  const menuEvent = menu ? displayEventName(menu.row.transport, menu.row.event, menu.row.payload, menu.row.label) : ''
  const [sortDesc, setSortDesc] = useState(() => localStorage.getItem('waffle-sort-socket') === 'desc')
  const [connFilter, setConnFilter] = useState<string | null>(null)
  const [showScrollToBottom, setShowScrollToBottom] = useState(false)
  const selected = events.find(e => e.id === selectedId) ?? null
  // ktor-ws frames are raw Engine.IO/Socket.IO text (e.g. `42/chat,[...]`); decode for display
  const selectedFrame = selected && selected.transport === 'ktor-ws' ? decodeEngineIoFrame(selected.payload) : null
  const displayedPayload = selectedFrame ? selectedFrame.data : selected?.payload
  const liveConns = conns.filter(c => c.deviceId === deviceId && c.status === 'connected')
  const connectionCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const event of events) counts.set(event.connectionId, (counts.get(event.connectionId) ?? 0) + 1)
    return counts
  }, [events])
  const filtered = useMemo(() => connFilter ? events.filter(e => e.connectionId === connFilter) : events, [events, connFilter])
  useEffect(() => {
    if (!target) return
    setConnFilter(null)
    const row = events.find(r => r.id === target.id)
    setMenu(target.menu && row ? { ...target.menu, row } : null)
    // A combined-list click opens the menu once, even while new traffic arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])
  useUnreadRows(allRows, filtered, active || combined, unreadScope, onUnreadChange)
  const sorted = sortDesc ? [...filtered].reverse() : filtered

  // the filtered connection can die (or the device can change) — don't stay stuck on an invisible filter
  useEffect(() => {
    if (connFilter && !liveConns.some(c => c.connectionId === connFilter)) setConnFilter(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conns, deviceId, connFilter])
  const ids = useMemo(() => sorted.map(e => e.id), [sorted])
  useListKeys(ids, selectedId, setSelectedId, active && !combined)
  const [detailWidth, startDetailDrag] = useDetailWidth()
  const listRef = useRef<HTMLDivElement>(null)
  const stickBottom = useRef(true)

  useEffect(() => { localStorage.setItem('waffle-sort-socket', sortDesc ? 'desc' : 'asc') }, [sortDesc])

  useEffect(() => {
    if (!active) return
    const el = listRef.current
    if (el && !sortDesc && stickBottom.current && !selectedId) el.scrollTop = el.scrollHeight
    if (el) setShowScrollToBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 1)
  }, [events.length, filtered.length, selectedId, sortDesc, active])

  useFollowLatestRow(allRows, filtered, active && !combined && followLatest && !menu, unreadScope, setSelectedId, listRef)

  return (
    <div className="split" hidden={!active} style={{ ['--detail-w' as string]: `${detailWidth}px` }}>
      {!combined && <div className="list-pane">
        <div className="panel-toolbar">
          <span className="dim">Socket events</span>
          <span className="spacer" />
          <MocksButton label="Socket Mocks" enabled={mockCount} total={mockTotal} onOpen={onOpenMocks} shortcut />
          <button className="clear-btn" disabled={events.length === 0} onClick={onClear}>Clear events</button>
        </div>
        {liveConns.length > 0 && (
          <div className="conn-bar" role="group" aria-label="Socket connections">
            <button className="conn-chip all" data-active={connFilter === null || undefined}
              aria-pressed={connFilter === null}
              title="Show events from all connections" onClick={() => setConnFilter(null)}>
              All <span className="conn-count">{events.length}</span>
            </button>
            {liveConns.map(c => {
              const { domain, path } = urlParts(c.url || '')
              return <button key={c.connectionId} className="conn-chip"
                data-active={c.connectionId === connFilter || undefined}
                aria-pressed={c.connectionId === connFilter}
                title={`Connected / ${c.transport} / ${c.connectionId}\n${c.url || '(unknown url)'}`}
                onClick={() => setConnFilter(c.connectionId)}>
                <span className="conn-dot" aria-hidden="true" />
                <span className="conn-endpoint">{domain + path || '(unknown url)'}</span>
                <span className="conn-transport">{c.transport}</span>
                <span className="conn-count">{connectionCounts.get(c.connectionId) ?? 0}</span>
              </button>
            })}
          </div>
        )}
        <div
          className="list-scroll"
          ref={listRef}
          onScroll={e => {
            if (!active) return
            const el = e.currentTarget
            const distance = el.scrollHeight - el.scrollTop - el.clientHeight
            stickBottom.current = distance < 40
            setShowScrollToBottom(distance > 1)
          }}
        >
        <table className="grid socket-grid">
          <TrafficColumns />
          <thead>
            <tr>
              <th className="sortable traffic-time-heading" onClick={() => setSortDesc(d => !d)}>
                <span className="table-header-control"><span>Time</span><SortIcon descending={sortDesc} /></span>
              </th>
              <th className="method-cell">Direction</th>
              <th colSpan={3}><FilterMenu title="Event" pinnedValues={['ping', 'pong']} filter={eventFilter} onChange={onEventFilterChange} placeholder="Event name…"
                selectionValue={selected ? displayEventName(selected.transport, selected.event, selected.payload, selected.label) : null} /></th>
              <th className="num" title="Captured payload size in UTF-8 bytes">Size</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map(e => {
              const eventName = displayEventName(e.transport, e.event, e.payload, e.label)
              const latest = e.id === filtered[filtered.length - 1]?.id
              return (
              <tr key={e.id} data-selected={e.id === selectedId || undefined}
                data-latest={latest || undefined}
                onClick={() => setSelectedId(e.id === selectedId ? null : e.id)}
                onContextMenu={event => {
                  event.preventDefault()
                  setSelectedId(e.id)
                  setMenu({ x: event.clientX, y: event.clientY, row: e })
                }}>
                <TrafficTime timestamp={e.ts} latest={latest} />
                <td className="method-cell"><TrafficVerb value={e.direction === 'in' ? 'IN' : 'OUT'} socket /></td>
                <td colSpan={3} className={e.transport === 'socketio' && SYS_EVENTS.has(e.event) ? 'mono sys-event' : 'mono'}>
                  <div className="traffic-activity">
                    <span className="traffic-name" title={eventName}><Highlight text={eventName} query={query} /></span>
                    {e.ackPayload !== undefined && <AckLabel mocked={e.ackMocked} />}
                    {e.mocked && <span className="badge mock">MOCK</span>}
                  </div>
                </td>
                <td className="mono num dim">{fmtSize(e.payloadSize)}</td>
              </tr>
              )
            })}
          </tbody>
        </table>
        {sorted.length === 0 && (
          <TrafficEmpty kind="socket" {...emptyState} onResetFilters={() => {
            setConnFilter(null)
            emptyState.onResetFilters()
          }} />
        )}
        </div>
        {sorted.length > 0 && showScrollToBottom && (
          <ScrollToBottomButton onClick={() => {
            const el = listRef.current
            if (el) el.scrollTo({ top: el.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
          }} />
        )}
      </div>}

      {active && menu && <RowMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
        { label: 'Copy event name', text: (menu.row.transport === 'ktor-ws' ? decodeEngineIoFrame(menu.row.payload)?.eventName : null) ?? menu.row.event, icon: 'event' },
        { label: 'Copy connection URL', text: connUrls[menu.row.connectionId] ?? '', icon: 'url', disabled: !connUrls[menu.row.connectionId] },
        { label: `${eventFilter.mode === 'exclude' ? 'Hide' : 'Include'} ${menuEvent}`, icon: 'filter', disabled: !menuEvent.trim(),
          onSelect: () => onEventFilterChange(addOrEnableValue(eventFilter, menuEvent)) },
      ]} />}

      {selected && <div className="pane-resizer" onMouseDown={startDetailDrag} />}
      {selected && (
      <aside className="detail-pane">
            <div className="detail-toolbar">
              {selected.direction === 'out' && selected.transport === 'socketio' && (
                <MockAction key={`${selected.deviceId}:${selected.id}`} label="Mock this ack" scope="Event only"
                  onDefault={() => onMockAck(socketAckMockFromEvent(selected), selected.deviceId)} options={[
                    { label: 'Event only', description: 'Any payload for this event',
                      onSelect: () => onMockAck(socketAckMockFromEvent(selected), selected.deviceId) },
                    { label: 'With payload', description: jsonObjectCondition(selected.payload, true)
                        ? 'Include fields from the first argument' : 'No nonempty JSON object in the first argument',
                      disabled: !jsonObjectCondition(selected.payload, true),
                      onSelect: () => onMockAck(socketAckMockFromEvent(selected, true), selected.deviceId) },
                  ]} />
              )}
              {selected.direction === 'out' && selected.transport === 'ktor-ws' && (
                <button onClick={() => onMockAck(
                  {
                    id: newRuleId(), enabled: true, transport: 'ktor-ws', event: selected.payload,
                    ackPayload: '{"mock":"reply"}', delayMs: 0,
                  },
                  selected.deviceId,
                )}>Mock reply for this send</button>
              )}
              {selected.direction === 'in' && (
                <button onClick={() => onPushPrefill({
                  connectionId: selected.connectionId,
                  event: selected.event,
                  payload: selected.payload,
                })}>
                  Prefill push form
                </button>
              )}
              {selected.direction === 'in' && selected.transport === 'socketio' && (
                // this event is someone's answer; seed an event-reply rule with it and let the
                // user correct the trigger, which the recorded reply alone cannot tell us
                <button onClick={() => onMockAck(
                  {
                    id: newRuleId(), enabled: true, transport: 'socketio', event: selected.event,
                    ackPayload: '[]', delayMs: 0,
                    pushEvent: selected.event, pushPayload: selected.payload,
                  },
                  selected.deviceId,
                )}>Mock this event</button>
              )}
              <span className="spacer" />
              <button className="ghost" aria-label="Close socket details" onClick={() => setSelectedId(null)}><Icon name="close" /></button>
            </div>
            <Section title="Event">
              <KV k="Event" v={selectedFrame ? (selectedFrame.eventName ?? frameLabel(selectedFrame)) : selected.event} query={query} />
              {selected.label && <KV k="Label" v={selected.label} query={query} />}
              {selectedFrame && <KV k="Frame" v={frameLabel(selectedFrame)} />}
              <KV k="Direction" v={selected.direction === 'out' ? 'client → server' : 'server → client'} />
              <KV k="Transport" v={selected.transport} />
              <KV k="Connection" v={connUrls[selected.connectionId] || selected.connectionId.slice(0, 8)} />
              {selected.mocked && <KV k="Mocked" v="yes" />}
            </Section>
            <Section title="Payload" action={displayedPayload ? <CopyButton text={displayedPayload} /> : undefined}>
              {selectedFrame
                ? (selectedFrame.data ? <JsonView text={selectedFrame.data} query={query} /> : <div className="dim pad">(no payload)</div>)
                : <JsonView text={selected.payload} query={query} />}
            </Section>
            {selected.ackPayload !== undefined && (
              <Section title={selected.ackMocked ? 'Ack (mock)' : 'Ack'}
                action={selected.ackPayload ? <CopyButton text={selected.ackPayload} /> : undefined}>
                <JsonView text={selected.ackPayload} query={query} />
              </Section>
            )}
      </aside>
      )}
    </div>
  )
}
