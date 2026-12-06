import { useMemo, useRef, useState } from 'react'
import { AckLabel } from './SocketView'
import { displayEventName } from './engineio'
import { Highlight, HttpStatus, SortIcon, TrafficColumns, TrafficTime, TrafficVerb } from './HttpView'
import { useListKeys, useFollowLatestRow } from './hooks'
import { TrafficEmpty, type TrafficEmptyProps } from './TrafficEmpty'
import type { HttpRow, SocketRow } from './state'
import { fmtDuration, fmtSize, urlParts } from './util'

export type TrafficKind = 'http' | 'socket'
export interface TrafficTarget {
  kind: TrafficKind
  id: string
  menu?: { x: number; y: number }
}

export function AllTrafficView({ http, socket, connections, workspace, toolbar, onClose, onOpen, selectedId,
  scope, followLatest, pickingDiff, allIds, query, urlFilter, emptyState }: {
  emptyState: TrafficEmptyProps
  query: string
  urlFilter: React.ReactNode
  http: HttpRow[]
  socket: SocketRow[]
  connections: Record<string, string>
  workspace: TrafficKind
  toolbar: React.ReactNode
  onClose: () => void
  onOpen: (target: TrafficTarget) => void
  selectedId: string | null
  pickingDiff: boolean
  scope: string
  followLatest: boolean
  allIds: { id: string }[]
}) {
  const [descending, setDescending] = useState(true)
  const list = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => {
    const requests = http.map(r => {
      const { path } = urlParts(r.url)
      return { kind: 'http' as const, id: 'http:' + r.id, rowId: r.id, ts: r.ts,
        tag: r.method, source: r.url, endpoint: path, status: r.status, error: r.error,
        size: r.respSize, duration: fmtDuration(r.durationMs), mocked: r.mocked }
    })
    const events = socket.map(r => {
      const source = connections[r.connectionId] || r.connectionId
      return { kind: 'socket' as const, id: 'socket:' + r.id, rowId: r.id, ts: r.ts,
        endpoint: displayEventName(r.transport, r.event, r.payload, r.label), tag: r.direction === 'in' ? 'IN' : 'OUT',
        source, size: r.payloadSize, hasAck: r.ackPayload !== undefined, ackMocked: r.ackMocked,
        duration: '', mocked: r.mocked }
    })
    const ordered = [...requests, ...events].sort((a, b) => a.ts - b.ts)
    return descending ? ordered.reverse() : ordered
  }, [http, socket, connections, descending])
  useFollowLatestRow(allIds, rows, followLatest, scope, id => {
    const row = rows.find(r => r.id === id)
    if (row) onOpen({ kind: row.kind, id: row.rowId })
  }, list, descending)
  const latestId = (descending ? rows[0] : rows[rows.length - 1])?.id
  const keys = useMemo(() => rows.map(row => row.id), [rows])
  useListKeys(keys, selectedId ? workspace + ':' + selectedId : null, id => {
    const row = rows.find(r => r.id === id)
    if (row) onOpen({ kind: row.kind, id: row.rowId })
    else onClose()
  }, !pickingDiff)
  return <div className="list-pane" aria-label="All traffic">
    <div className="panel-toolbar all-tools">{toolbar}</div>
    <div className="list-scroll" ref={list}>
      <table className="grid all-grid" aria-label="All traffic"><TrafficColumns /><thead><tr>
        <th className="traffic-time-heading"><button className="ghost table-header-control" onClick={() => setDescending(!descending)}>
          Time <SortIcon descending={descending} /></button></th>
        <th>Activity</th><th>{urlFilter}</th><th>Status</th><th className="num">Duration</th><th className="num">Size</th>
      </tr></thead><tbody>
        {rows.map(row => <tr key={row.id} tabIndex={pickingDiff && row.kind === 'http' ? 0 : undefined}
          onKeyDown={e => { if (pickingDiff && e.key === 'Enter') onOpen({ kind: row.kind, id: row.rowId }) }}
          data-latest={row.id === latestId || undefined} data-selected={workspace === row.kind && selectedId === row.rowId || undefined}
          onClick={() => workspace === row.kind && selectedId === row.rowId ? onClose() : onOpen({ kind: row.kind, id: row.rowId })}
          onContextMenu={e => {
            e.preventDefault()
            onOpen({ kind: row.kind, id: row.rowId, menu: { x: e.clientX, y: e.clientY } })
          }}>
          <TrafficTime timestamp={row.ts} latest={row.id === latestId} />
          <td className="method-cell"><TrafficVerb value={row.tag} socket={row.kind === 'socket'} query={query} /></td>
          <td title={row.source}>
            <div className="traffic-activity">
              <span className={row.kind === 'socket' ? 'traffic-name mono' : 'traffic-name'}><Highlight text={row.endpoint || '-'} query={query} /></span>
              {row.kind === 'socket' && row.hasAck && <AckLabel mocked={row.ackMocked} />}
              {row.mocked && <span className="badge mock">MOCK</span>}
            </div>
          </td>
          <td className="mono dim">{row.kind === 'http' ? <HttpStatus status={row.status} error={row.error} /> : '-'}</td>
          <td className="mono num dim">{row.duration || '-'}</td>
          <td className="mono num dim">{fmtSize(row.size) || '-'}</td>
        </tr>)}
      </tbody></table>
      {!rows.length && <TrafficEmpty kind="all" {...emptyState} />}
    </div>
  </div>
}
