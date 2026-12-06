import { ScopedFilterMenu } from './FilterMenu'
import { AllTrafficView, type TrafficKind, type TrafficTarget } from './AllTrafficView'
import { Icon } from './Icon'
import { useEffect, useMemo, useReducer, useRef, useState, useDeferredValue } from 'react'
import {
  connectStream,
  initialState,
  reducer,
  api,
  emptyMocks,
  type BreakpointRule,
  type HttpMockRule,
  type HttpRow,
  type PausedHit,
  type SocketMockRule,
} from './state'
import { parsePortInput } from './desktopPort'
import { filterActive, loadFilter, passesFilter, saveFilter, setAllEnabled, type TrafficFilter } from './trafficFilter'
import { displayEventName } from './engineio'
import { useUnreadRows } from './hooks'
import { useConfirm } from './Confirm'
import { newRuleId } from './util'
import { ResponseDiff, responseSource, type DiffSource } from './ResponseDiff'
import { HttpView, MocksButton, canDiffResponse } from './HttpView'
import { SocketView } from './SocketView'
import { HttpIcon, MocksView, SocketIcon } from './MocksView'
import { FindBar } from './FindBar'
import { DevicePicker } from './DevicePicker'

type Tab = TrafficKind | 'all'
type PushPrefill = { connectionId: string; event: string; payload: string }

function trafficIds(http: readonly { id: string }[], socket: readonly { id: string }[]) {
  return [...http.map(row => ({ id: 'http:' + row.id })), ...socket.map(row => ({ id: 'socket:' + row.id }))]
}

declare const __APP_VERSION__: string
const APP_VERSION = __APP_VERSION__

// ?demo-update fakes the desktop bridge so the update UX (banner → veil → relaunch toast)
// can be previewed in a plain browser; inert whenever the real bridge exists
if (new URLSearchParams(window.location.search).has('demo-update') && !window.waffleDesktop) {
  let pushState: ((state: { phase: string; version?: string; error?: string }) => void) | null = null
  window.waffleDesktop = {
    getConfig: async () => ({}),
    setPort: async (port: number) => ({ port, restartRequired: false }),
    checkUpdate: async () => ({ supported: true, current: APP_VERSION, latest: '9.9.9', available: true }),
    applyUpdate: (version: string) => new Promise(() => {
      setTimeout(() => pushState?.({ phase: 'relaunching', version }), 2200)
      setTimeout(() => window.location.reload(), 4000)
    }),
    onUpdateState: callback => {
      pushState = callback
      return () => { pushState = null }
    },
  }
}

declare global {
  interface Window {
    waffleDesktop?: {
      restart?: () => Promise<void>
      macTitleBar?: boolean
      getConfig: () => Promise<{ port?: number }>
      setPort: (port: number) => Promise<{ port: number; restartRequired: boolean }>
      checkUpdate?: () => Promise<{ supported: boolean; current?: string | null; latest?: string | null; available?: boolean; error?: string }>
      applyUpdate?: (version: string) => Promise<{ ok: boolean; version?: string; error?: string }>
      onUpdateState?: (callback: (state: { phase: string; version?: string; error?: string }) => void) => () => void
      find?: (text: string, opts?: { first?: boolean; forward?: boolean }) => void
      stopFind?: () => void
      onFindResult?: (callback: (result: { active: number; matches: number }) => void) => () => void
    }
  }
}


function RelaunchOverlay() {
  return (
    <div className="update-veil" role="status">
      <img className="relaunch-waffle" src="/waffle.svg" width="40" height="40" alt="" />
      <span>Relaunching Waffle…</span>
    </div>
  )
}

function useDeviceFilter(name: string, deviceId: string) {
  const key = 'waffle-filter-' + name + ':' + deviceId
  const [saved, setSaved] = useState(() => ({ key, value: loadFilter(key, localStorage) }))
  const value = saved.key === key ? saved.value : loadFilter(key, localStorage)
  return [value, (next: TrafficFilter) => {
    saveFilter(key, next, localStorage)
    setSaved({ key, value: next })
  }] as const
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, initialState)
  const confirm = useConfirm()
  const daemonStatus = state.wsConnected ? 'Connected to Waffle daemon' : 'Disconnected from Waffle daemon'
  const [tab, setTab] = useState<Tab>(() => {
    const saved = localStorage.getItem('waffle-tab')
    return saved === 'all' || saved === 'socket' ? saved : 'http'
  })
  const tabsRef = useRef<HTMLElement>(null)
  const [workspace, setWorkspace] = useState<TrafficKind>('http')
  const activeKind = tab === 'all' ? workspace : tab
  const [target, setTarget] = useState<TrafficTarget | null>(null)
  const [httpId, setHttpId] = useState<string | null>(null)
  const [socketId, setSocketId] = useState<string | null>(null)
  const combinedIds = useMemo(() => trafficIds(state.http, state.socketEvents), [state.http, state.socketEvents])
  const [diff, setDiff] = useState<{ row: HttpRow; current: DiffSource; baseline: DiffSource | null } | null>(null)
  const [diffHint, setDiffHint] = useState('')
  const diffTrigger = useRef<HTMLElement | null>(null)
  function closeDiff() {
    setDiff(null)
    setDiffHint('')
    requestAnimationFrame(() => diffTrigger.current?.focus({ preventScroll: true }))
  }
  function selectBaseline(row?: HttpRow) {
    if (!diff || diff.baseline) return
    if (!row || row.id === diff.row.id || row.deviceId !== diff.row.deviceId || !canDiffResponse(row)) {
      setDiffHint('Select a different request with a complete JSON response.')
      return
    }
    setDiffHint('')
    setDiff({ ...diff, baseline: responseSource(row) })
  }
  function openTraffic(next: TrafficTarget) {
    if (diff) { selectBaseline(next.kind === 'http' ? state.http.find(row => row.id === next.id) : undefined); return }
    setWorkspace(next.kind)
    setTarget(next)
    if (next.kind === 'http') setHttpId(next.id)
    else setSocketId(next.id)
  }
  const [mocksOpen, setMocksOpen] = useState<null | 'http' | 'socket'>(null)
  const [deviceId, setDeviceId] = useState<string>(() => localStorage.getItem('waffle-device') ?? '')
  useEffect(() => { setDiff(null); setDiffHint('') }, [deviceId, tab])
  useEffect(() => {
    if (!diff) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      closeDiff()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [diff])
  const [httpUnread, setHttpUnread] = useState(0)
  const [timelineUnread, setTimelineUnread] = useState(0)
  const [socketUnread, setSocketUnread] = useState(0)
  const [streamVersion, setStreamVersion] = useState(0)
  const unreadScope = `${deviceId}:${streamVersion}`
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const [pendingRule, setPendingRule] = useState<HttpMockRule | null>(null)
  const [pendingSocketRule, setPendingSocketRule] = useState<SocketMockRule | null>(null)
  const [pendingPush, setPendingPush] = useState<PushPrefill | null>(null)
  const [theme, setTheme] = useState(() => localStorage.getItem('waffle-theme') ?? 'light')
  const [deletingDevices, setDeletingDevices] = useState(false)
  const [deviceNotice, setDeviceNotice] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [followLatest, setFollowLatest] = useState(() => localStorage.getItem('waffle-follow-latest') === 'true')
  useEffect(() => { localStorage.setItem('waffle-follow-latest', String(followLatest)) }, [followLatest])
  const settingsRef = useRef<HTMLDivElement>(null)
  const [adbStatus, setAdbStatus] = useState<'ok' | 'warn' | 'loading' | 'unknown'>('unknown')
  const [adbSummary, setAdbSummary] = useState('Not checked')
  const initialPort = Number(location.port || 9091)
  const [desktopPort, setDesktopPort] = useState(Number.isFinite(initialPort) ? initialPort : 9091)
  const [portDraft, setPortDraft] = useState(String(Number.isFinite(initialPort) ? initialPort : 9091))
  const [portSaving, setPortSaving] = useState(false)
  const [restartingPort, setRestartingPort] = useState(false)
  const restartPending = !!window.waffleDesktop?.restart && desktopPort !== initialPort && portDraft === String(desktopPort)
  const [portNotice, setPortNotice] = useState<string | null>(null)
  // desktop-only in-app update: offered → downloading → relaunching (window reloads) | failed
  const [update, setUpdate] = useState<{ version: string; phase: 'offer' | 'downloading' | 'relaunching' | 'failed'; error?: string } | null>(null)
  const [updateCheck, setUpdateCheck] = useState<'idle' | 'checking' | 'current' | 'failed' | 'unsupported'>('idle')
  // set by the post-update reload (?updated=<v>): greet once, then clean the URL
  const [updatedTo, setUpdatedTo] = useState<string | null>(null)

  useEffect(() => {
    // applyUpdateNow stashes the version; finding it after a reload means the update landed
    const version = localStorage.getItem('waffle-updated-to')
    if (!version) return
    localStorage.removeItem('waffle-updated-to')
    setUpdatedTo(version)
    const timer = setTimeout(() => setUpdatedTo(null), 6000)
    return () => clearTimeout(timer)
  }, [])

  // per-column noise filters (URL / socket event) — per device like mocks, remembered across
  // sessions. Saved through the setters (not an effect) so a device switch can never write one
  // device's filter under another's key.
  const [httpFilter, setHttpFilter] = useDeviceFilter('http', deviceId)
  const [socketFilter, setSocketFilter] = useDeviceFilter('socket', deviceId)

  useEffect(() => connectStream(action => {
    // Initial history and reconnect snapshots establish a fresh baseline.
    if (action.type === 'server' && action.msg.type === 'init') setStreamVersion(version => version + 1)
    dispatch(action)
  }), [])

  const checkForUpdate = async (manual = false, isActive: () => boolean = () => true) => {
    const check = window.waffleDesktop?.checkUpdate
    if (!check) {
      if (manual) setUpdateCheck('unsupported')
      return
    }
    if (manual) setUpdateCheck('checking')
    try {
      const result = await check()
      if (!isActive()) return
      if (result.supported && result.available && result.latest) {
        setUpdate({ version: result.latest, phase: 'offer' })
        if (manual) {
          setUpdateCheck('idle')
          setShowSettings(false)
        }
      } else if (manual) {
        setUpdateCheck(!result.supported ? 'unsupported' : result.error ? 'failed' : 'current')
      }
    } catch {
      if (manual && isActive()) setUpdateCheck('failed')
    }
  }

  useEffect(() => {
    const desktop = window.waffleDesktop
    if (!desktop) return
    let cancelled = false
    void checkForUpdate(false, () => !cancelled)
    const unsubscribe = desktop.onUpdateState?.(state => {
      if (cancelled) return
      if (state.phase === 'downloading' || state.phase === 'relaunching') {
        setUpdate({ version: state.version ?? '', phase: state.phase })
      } else if (state.phase === 'failed') {
        setUpdate({ version: state.version ?? '', phase: 'failed', error: state.error })
      }
    })
    return () => { cancelled = true; unsubscribe?.() }
  }, [])

  const applyUpdateNow = (version: string) => {
    setUpdate({ version, phase: 'downloading' })
    // stash the version so the post-relaunch reload can greet with a toast; a failure clears it
    localStorage.setItem('waffle-updated-to', version)
    // on success the main process restarts the daemon and reloads this window
    window.waffleDesktop?.applyUpdate?.(version)
      .then(result => {
        if (result && !result.ok) {
          localStorage.removeItem('waffle-updated-to')
          setUpdate({ version, phase: 'failed', error: result.error })
        }
      })
      .catch(e => {
        localStorage.removeItem('waffle-updated-to')
        setUpdate({ version, phase: 'failed', error: e instanceof Error ? e.message : String(e) })
      })
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('waffle-theme', theme)
  }, [theme])

  useEffect(() => { localStorage.setItem('waffle-tab', tab) }, [tab])

  // reflect the dev build in the browser tab title too
  useEffect(() => { document.title = state.dev ? 'Waffle Dev' : 'Waffle' }, [state.dev])

  useEffect(() => {
    let cancelled = false
    window.waffleDesktop?.getConfig()
      .then(config => {
        if (cancelled || !config.port) return
        setDesktopPort(config.port)
        setPortDraft(String(config.port))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  const refreshAdbStatus = async (isActive: () => boolean = () => true) => {
    setAdbStatus('loading')
    setAdbSummary('Checking ADB...')
    try {
      const report = await api.doctor()
      if (!isActive()) return
      const adb = report.checks.find(check => check.id === 'adb')
      setAdbStatus(adb?.status === 'ok' ? 'ok' : 'warn')
      setAdbSummary(adb?.summary ?? 'ADB status unavailable')
    } catch (e) {
      if (!isActive()) return
      setAdbStatus('warn')
      setAdbSummary(e instanceof Error ? e.message : String(e))
    }
  }

  useEffect(() => {
    if (!showSettings) {
      setPortDraft(String(desktopPort))
      setPortNotice(null)
      return
    }
    let cancelled = false
    void refreshAdbStatus(() => !cancelled)
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!settingsRef.current?.contains(event.target as Node)) setShowSettings(false)
    }
    document.addEventListener('mousedown', closeOnOutsideClick, true)
    return () => {
      cancelled = true
      document.removeEventListener('mousedown', closeOnOutsideClick, true)
    }
  }, [showSettings, desktopPort])

  // ←/→ cycle the tabs (↑/↓ walk list rows inside a view); form fields keep their arrows
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return
      const buttons = Array.from(tabsRef.current?.querySelectorAll('button') ?? [])
      const current = buttons.findIndex(button => button.hasAttribute('data-active'))
      if (current < 0) return
      const step = e.key === 'ArrowRight' ? 1 : -1
      const next = buttons[(current + step + buttons.length) % buttons.length]
      e.preventDefault()
      next.focus({ preventScroll: true })
      next.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (deviceId) localStorage.setItem('waffle-device', deviceId)
    else localStorage.removeItem('waffle-device')
  }, [deviceId])

  const devices = useMemo(
    () => [...state.devices].sort((a, b) => Number(b.connected) - Number(a.connected)),
    [state.devices],
  )
  const selectedDevice = devices.find(d => d.deviceId === deviceId) ?? null
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) return
      const key = e.key.toLowerCase()
      if (key !== 'm' && key !== ',' && key !== 'f') return
      const dialogOpen = !!document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]')
      if (key === 'f' && dialogOpen) return
      e.preventDefault()
      if (e.repeat || dialogOpen) return
      if (key === ',') setShowSettings(v => !v)
      else if (key === 'f') {
        setShowSettings(false)
        searchRef.current?.focus()
        searchRef.current?.select()
      }
      else if (selectedDevice) {
        setShowSettings(false)
        setMocksOpen(activeKind)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [activeKind, selectedDevice])
  const trafficContext = {
    device: selectedDevice,
    serverConnected: state.wsConnected,
    onOpenSettings: () => setShowSettings(true),
  }
  // a stale localStorage deviceId must not surface mocks when its device is gone
  const selectedMocks = selectedDevice ? state.mocksByDevice[deviceId] ?? emptyMocks : emptyMocks
  const deviceBreakpoints = selectedDevice ? state.breakpointsByDevice[deviceId] ?? [] : []
  const devicePausedHits = useMemo(
    () => state.pausedHits.filter(h => h.deviceId === deviceId),
    [state.pausedHits, deviceId],
  )
  const activeMockCount =
    selectedMocks.http.filter(r => r.enabled).length + selectedMocks.socket.filter(r => r.enabled).length
  // deferred so typing stays snappy even when the query scans large stored bodies
  const deferredSearch = useDeferredValue(search)
  const filteredHttp = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase()
    // bodies join the search from 2+ chars — a single char would match nearly everything
    const searchBodies = q.length >= 2
    return state.http.filter(r =>
      r.deviceId === deviceId &&
      passesFilter(httpFilter, r.url, 'url') &&
      (!q || r.url.toLowerCase().includes(q) || r.method.toLowerCase().includes(q) ||
        String(r.status ?? '').includes(q) ||
        (searchBodies && (
          (r.reqBody?.toLowerCase().includes(q) ?? false) ||
          (!r.respBase64 && (r.respBody?.toLowerCase().includes(q) ?? false))
        ))))
  }, [state.http, deviceId, deferredSearch, httpFilter])

  const filteredSocketEvents = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase()
    // match what the row displays: ktor-ws rows show the decoded frame label, not r.event
    const filterOn = filterActive(socketFilter)
    return state.socketEvents.filter(r =>
      r.deviceId === deviceId &&
      (!filterOn || passesFilter(socketFilter, displayEventName(r.transport, r.event, r.payload, r.label))) &&
      (!q || displayEventName(r.transport, r.event, r.payload, r.label).toLowerCase().includes(q) || r.event.toLowerCase().includes(q) ||
        (r.label?.toLowerCase().includes(q) ?? false) ||
        (state.connUrls[r.connectionId]?.toLowerCase().includes(q) ?? false) ||
        r.payload.toLowerCase().includes(q)))
  }, [state.socketEvents, state.connUrls, deviceId, deferredSearch, socketFilter])

  const mockSource = useRef<{ ruleId: string; rowId: string } | null>(null)
  const mockFromRequest = (rule: HttpMockRule, targetDeviceId: string, sourceId: string) => {
    mockSource.current = { ruleId: rule.id, rowId: sourceId }
    setDeviceId(targetDeviceId)
    setPendingRule(rule)
    if (tab !== 'all') setTab('http')
    setMocksOpen('http')
  }

  const mockFromSocketEvent = (rule: SocketMockRule, targetDeviceId: string) => {
    setDeviceId(targetDeviceId)
    setPendingSocketRule(rule)
    if (tab !== 'all') setTab('socket')
    setMocksOpen('socket')
  }

  const pushFromEvent = (prefill: PushPrefill) => {
    setPendingPush(prefill)
    if (tab !== 'all') setTab('socket')
    setMocksOpen('socket')
  }

  const setPathBreakpoint = (row: HttpRow, path: string, enable: boolean) => {
    const rules = state.breakpointsByDevice[row.deviceId] ?? []
    const matches = (rule: BreakpointRule) => rule.method === row.method && rule.urlPattern === path
    const existing = rules.find(matches)
    if (!enable) {
      api.armBreakpoints(row.deviceId, rules.filter(rule => !(rule.enabled && matches(rule))))
    } else if (existing) {
      api.armBreakpoints(row.deviceId, rules.map(rule => rule === existing ? { ...rule, enabled: true } : rule))
    } else {
      api.armBreakpoints(row.deviceId, [...rules, { id: newRuleId(), enabled: true, method: row.method, urlPattern: path, phase: 'response' }])
    }
  }

  const resolvePausedHit = (hit: PausedHit, action: 'resume' | 'abort', edits?: { status?: number; headers?: Record<string, string>; body?: string }) => {
    api.resolveBreakpoint(hit.deviceId, hit.id, action, edits)
  }

  const disarmAllBreakpoints = () => {
    if (deviceId) api.armBreakpoints(deviceId, [])
  }

  // no "all devices" view — always keep a single concrete device selected
  useEffect(() => {
    if (devices.length === 0) return
    if (!devices.some(d => d.deviceId === deviceId)) {
      setDeviceId((devices.find(d => d.connected) ?? devices[0]).deviceId)
    }
  }, [deviceId, devices])

  // everything was offline and a device just came online → follow it. Only on that
  // transition: a deliberately selected offline device is never yanked away otherwise.
  const prevConnectedCount = useRef<number | null>(null)
  useEffect(() => {
    const connected = devices.filter(d => d.connected)
    const wasAllOffline = prevConnectedCount.current === 0
    prevConnectedCount.current = connected.length
    if (!wasAllOffline || connected.length === 0) return
    const selected = devices.find(d => d.deviceId === deviceId)
    if (!selected?.connected) setDeviceId(connected[0].deviceId)
  }, [deviceId, devices])

  const deleteDevices = async (scope: 'selected' | 'offline') => {
    let remove: () => Promise<Response>
    if (scope === 'offline') {
      if (!await confirm('Clear all offline devices, including their traffic and device-specific mocks?', 'Clear all')) return
      remove = api.deleteOfflineDevices
    } else {
      if (!selectedDevice) return
      const kind = selectedDevice.connected ? 'connected device' : 'offline device'
      if (!await confirm(`Delete ${kind} "${selectedDevice.deviceName}" with all its traffic and mocks?`, 'Delete')) return
      remove = () => api.deleteDevice(selectedDevice.deviceId)
    }

    setDeletingDevices(true)
    setDeviceNotice(null)
    try {
      const res = await remove()
      if (!res.ok) {
        setDeviceNotice(`Delete failed: ${await readApiError(res)}`)
        return
      }
    } catch (e) {
      setDeviceNotice(`Delete failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setDeletingDevices(false)
    }
  }

  const savePort = async () => {
    const port = parsePortInput(portDraft)
    if (!port) {
      setPortNotice('Use 1024-65535')
      return
    }
    setPortSaving(true)
    setPortNotice(null)
    try {
      if (!window.waffleDesktop) {
        setDesktopPort(port)
        setPortNotice('Desktop app only')
        return
      }
      const result = await window.waffleDesktop.setPort(port)
      setDesktopPort(result.port)
      setPortDraft(String(result.port))
      setPortNotice(result.restartRequired ? null : 'Port unchanged')
    } catch (e) {
      setPortNotice(e instanceof Error ? e.message : String(e))
    } finally {
      setPortSaving(false)
    }
  }

  const visibleIds = useMemo(() => trafficIds(filteredHttp, filteredSocketEvents), [filteredHttp, filteredSocketEvents])
  useUnreadRows(combinedIds, visibleIds, tab === 'all', unreadScope, setTimelineUnread)
  const selectedHttp = workspace === 'http' ? filteredHttp.find(row => row.id === httpId) : undefined
  const selectedSocket = workspace === 'socket' ? filteredSocketEvents.find(row => row.id === socketId) : undefined
  const mixedList = tab === 'all' ? <AllTrafficView http={filteredHttp} socket={filteredSocketEvents} connections={state.connUrls}
    workspace={workspace} onOpen={openTraffic} onClose={() => diff ? selectBaseline() : workspace === 'http' ? setHttpId(null) : setSocketId(null)}
    selectedId={workspace === 'http' ? httpId : socketId} scope={unreadScope} pickingDiff={!!diff} followLatest={followLatest && !mocksOpen && !diff} allIds={combinedIds}
    query={deferredSearch}
    emptyState={{ ...trafficContext, hasTraffic: state.http.some(r => r.deviceId === deviceId) || state.socketEvents.some(r => r.deviceId === deviceId),
      onResetFilters: () => {
        setSearch(''); setHttpFilter(setAllEnabled(httpFilter, false)); setSocketFilter(setAllEnabled(socketFilter, false))
      } }}
    urlFilter={<ScopedFilterMenu title="Endpoint" preferred={workspace}
      http={{ label: 'API URL', filter: httpFilter, onChange: setHttpFilter, placeholder: 'Request URL…', selectionValue: selectedHttp?.url }}
      socket={{ label: 'Socket event', filter: socketFilter, onChange: setSocketFilter, pinnedValues: ['ping', 'pong'], placeholder: 'Event name…',
        selectionValue: selectedSocket && displayEventName(selectedSocket.transport, selectedSocket.event, selectedSocket.payload, selectedSocket.label) }} />}
    toolbar={<>
      <span className="dim">All</span><span className="spacer" />
      <MocksButton label="HTTP Mocks" enabled={selectedMocks.http.filter(r => r.enabled).length} total={selectedMocks.http.length} onOpen={selectedDevice ? () => setMocksOpen('http') : undefined} shortcut={workspace === 'http'} />
      <MocksButton label="Socket Mocks" enabled={selectedMocks.socket.filter(r => r.enabled).length} total={selectedMocks.socket.length} onOpen={selectedDevice ? () => setMocksOpen('socket') : undefined} shortcut={workspace === 'socket'} />
      <button className="clear-btn" disabled={!combinedIds.length && !state.pausedHits.length} onClick={() => void api.clearEntries()}>Clear All</button>
    </>} /> : null

  return (
    <div className="app">
      {window.waffleDesktop?.macTitleBar && <div className="mac-titlebar">Waffle</div>}
      <FindBar />
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" role="img" aria-label={daemonStatus} title={daemonStatus}>
            <img src="/waffle.svg" alt="" />
            <span className="brand-status" data-on={state.wsConnected || undefined} />
          </span>
          <span className="brand-name">Waffle</span>
          {state.dev && <span className="brand-dev">Dev</span>}
        </div>

        <DevicePicker
          devices={devices}
          value={deviceId}
          deleting={deletingDevices}
          onChange={setDeviceId}
          onDelete={deleteDevices}
        />
        {deviceNotice && <span className="topbar-notice">{deviceNotice}</span>}

        <input
          ref={searchRef}
          className="search"
          title="Search (⌘F)"
          aria-keyshortcuts="Meta+F"
          placeholder="Search URL, method, status, event…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <nav className="tabs" ref={tabsRef}>
          <button data-active={tab === 'http' || undefined} onClick={() => setTab('http')}
            aria-label={`API, ${filteredHttp.length} entries${tab !== 'http' && httpUnread ? `, ${httpUnread} new` : ''}`}
            title={tab !== 'http' && httpUnread ? `${httpUnread} new requests since last viewed` : undefined}>
            <HttpIcon /> API <span className="count">{filteredHttp.length}</span>
            {tab !== 'http' && httpUnread > 0 && <span className="tab-unread" aria-hidden="true">{httpUnread > 99 ? '99+' : httpUnread}</span>}
          </button>
          <button data-active={tab === 'socket' || undefined} onClick={() => setTab('socket')}
            aria-label={`Socket, ${filteredSocketEvents.length} entries${tab !== 'socket' && socketUnread ? `, ${socketUnread} new` : ''}`}
            title={tab !== 'socket' && socketUnread ? `${socketUnread} new events since last viewed` : undefined}>
            <SocketIcon /> Socket <span className="count">{filteredSocketEvents.length}</span>
            {tab !== 'socket' && socketUnread > 0 && <span className="tab-unread" aria-hidden="true">{socketUnread > 99 ? '99+' : socketUnread}</span>}
          </button>
          <button data-active={tab === 'all' || undefined} onClick={() => setTab('all')}
            aria-label={`All, ${visibleIds.length} entries${timelineUnread ? `, ${timelineUnread} new` : ''}`}
            title={timelineUnread ? `${timelineUnread} new entries since last viewed` : undefined}>
            <Icon name="timeline" className="section-icon" /> All <span className="count">{visibleIds.length}</span>
            {timelineUnread > 0 && <span className="tab-unread" aria-hidden="true">{timelineUnread > 99 ? '99+' : timelineUnread}</span>}
          </button>
        </nav>

        <span className="spacer" />

        <button className="ghost icon-btn theme-toggle" title="Toggle light/dark theme" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')}>
          {theme === 'light' ? <Icon name="moon" /> : <Icon name="sun" />}
        </button>

        <div className="settings" ref={settingsRef}>
          <button className="ghost" title="Settings (⌘,)" aria-keyshortcuts="Meta+," aria-expanded={showSettings} onClick={() => setShowSettings(v => !v)}>
            <Icon name="settings" size={17} />
          </button>
          {showSettings && (
            <>
              <div className="settings-popover">
                <div className="settings-version-row">
                  <div>
                    <strong>Version</strong>
                    <span>Waffle Desktop</span>
                  </div>
                  <div className="settings-version-actions">
                    <span className="mono">{APP_VERSION}</span>
                    <div className="settings-version-status">
                      <span className="settings-version-note" role="status"
                        data-status={updateCheck === 'current' ? 'ok' : updateCheck === 'failed' ? 'error' : undefined}>
                        {updateCheck === 'checking' ? 'Checking…' : updateCheck === 'current' ? 'Up to date'
                          : updateCheck === 'failed' ? 'Couldn’t check for updates' : updateCheck === 'unsupported' ? 'Desktop app only' : 'Not checked yet'}
                      </span>
                      <button className="settings-version-check" title="Check for updates" aria-label="Check for updates"
                        onClick={() => void checkForUpdate(true)} disabled={updateCheck === 'checking'}>
                        <Icon name="refresh" size={16} />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="settings-port">
                  <label>
                    <span>Port</span>
                    <input
                      value={portDraft}
                      inputMode="numeric"
                      onChange={e => { setPortDraft(e.target.value); setPortNotice(null) }}
                    />
                  </label>
                  {restartPending ? <button disabled={portSaving} onClick={async () => {
                    setPortSaving(true)
                    try {
                      setRestartingPort(true)
                      await window.waffleDesktop?.restart?.()
                    } catch (e) {
                      setPortNotice(e instanceof Error ? e.message : String(e))
                    } finally {
                      setPortSaving(false)
                      setRestartingPort(false)
                    }
                  }}>Restart</button> : <button onClick={savePort} disabled={portSaving || !parsePortInput(portDraft) || parsePortInput(portDraft) === desktopPort}>
                    {portSaving ? 'Saving...' : 'Save'}
                  </button>}
                  {(portNotice || restartPending) && <div className="settings-port-note">{portNotice || 'Restart Waffle to use this port'}</div>}
                </div>
                <div className="settings-adb" data-status={adbStatus}>
                  <div className="settings-adb-head">
                    <strong>
                      ADB
                      <span className="settings-adb-dot"
                        title={adbStatus === 'ok' ? 'OK' : adbStatus === 'loading' ? 'Checking' : 'Action needed'} />
                    </strong>
                    <button className="ghost icon-btn" title="Refresh"
                      onClick={() => void refreshAdbStatus()} disabled={adbStatus === 'loading'}>
                      <Icon name="refresh" size={14} />
                    </button>
                  </div>
                  <div className="settings-adb-summary">{adbSummary}</div>
                  {adbStatus === 'warn' && (
                    <div className="settings-adb-help">
                      Install Android platform-tools, or make sure adb is available from Homebrew or Android SDK platform-tools.
                    </div>
                  )}
                </div>
                <label className="filter-switch settings-toggle">
                  <span className="settings-toggle-copy">
                    <strong>Follow new traffic</strong>
                    <span id="follow-latest-help">Automatically select new requests and events.</span>
                  </span>
                  <input type="checkbox" role="switch" aria-label="Follow new traffic" aria-describedby="follow-latest-help"
                    checked={followLatest} onChange={e => setFollowLatest(e.target.checked)} />
                  <Icon name={followLatest ? 'toggle-on' : 'toggle-off'} size={28} className="track" />
                </label>
              </div>
            </>
          )}
        </div>
      </header>

      {update && (
        <div className="update-banner" role="status">
          {update.phase === 'offer' && (
            <>
              <span>Waffle <b>{update.version}</b> is currently the newest version available.</span>
              <span className="spacer" />
              <button className="ghost" onClick={() => setUpdate(null)}>Later</button>
              <button className="update-go" onClick={() => applyUpdateNow(update.version)}>Update and relaunch</button>
            </>
          )}
          {update.phase === 'downloading' && (
            <>
              <span>Downloading {update.version}…</span>
              <span className="spacer" />
              <span className="update-track" aria-hidden><i /></span>
            </>
          )}
          {update.phase === 'relaunching' && (
            <>
              <span>Relaunching…</span>
              <RelaunchOverlay />
            </>
          )}
          {update.phase === 'failed' && (
            <>
              <span>Update to {update.version} failed: {update.error}</span>
              <span className="spacer" />
              <button className="ghost" onClick={() => setUpdate(null)}>Dismiss</button>
              <button className="update-go" onClick={() => applyUpdateNow(update.version)}>Retry</button>
            </>
          )}
        </div>
      )}

      {restartingPort && <RelaunchOverlay />}

      {updatedTo && (
        <div className="update-toast" role="status"><Icon name="check" /> Updated to {updatedTo}</div>
      )}

      <main className={tab === 'all' ? 'content all-content' : 'content'}>
          {mixedList}
          <HttpView active={activeKind === 'http'} combined={tab === 'all'} target={target?.kind === 'http' ? target : null}
            pinned={diff?.row} onDiff={row => {
              diffTrigger.current = document.activeElement as HTMLElement
              setDiffHint('')
              setDiff({ row, current: responseSource(row), baseline: null })
            }}
            selectedId={httpId} setSelectedId={diff ? id => selectBaseline(filteredHttp.find(r => r.id === id)) : setHttpId} rows={filteredHttp} query={deferredSearch} pausedHits={devicePausedHits}
            followLatest={followLatest}
            allRows={state.http} unreadScope={unreadScope} onUnreadChange={setHttpUnread}
            emptyState={{ ...trafficContext, hasTraffic: state.http.some(r => r.deviceId === deviceId),
              onResetFilters: () => { setSearch(''); setHttpFilter(setAllEnabled(httpFilter, false)) } }}
            mockCount={selectedMocks.http.filter(r => r.enabled).length} mockTotal={selectedMocks.http.length}
            onOpenMocks={selectedDevice ? () => setMocksOpen('http') : undefined}
            urlFilter={httpFilter} onUrlFilterChange={setHttpFilter}
            armedBreakpoints={deviceBreakpoints.filter(r => r.enabled)}
            onMock={mockFromRequest} onSetBreakpoint={setPathBreakpoint} onResolve={resolvePausedHit}
            onDisarmAll={disarmAllBreakpoints}
            onClear={() => void api.clearHttpEntries()} />
          <SocketView active={activeKind === 'socket'} combined={tab === 'all'} target={target?.kind === 'socket' ? target : null}
            selectedId={socketId} setSelectedId={setSocketId} events={filteredSocketEvents} query={deferredSearch} conns={state.socketConns} connUrls={state.connUrls} deviceId={deviceId}
            followLatest={followLatest}
            allRows={state.socketEvents} unreadScope={unreadScope} onUnreadChange={setSocketUnread}
            emptyState={{ ...trafficContext, hasTraffic: state.socketEvents.some(r => r.deviceId === deviceId),
              onResetFilters: () => { setSearch(''); setSocketFilter(setAllEnabled(socketFilter, false)) } }}
            mockCount={selectedMocks.socket.filter(r => r.enabled).length} mockTotal={selectedMocks.socket.length}
            onOpenMocks={selectedDevice ? () => setMocksOpen('socket') : undefined}
            eventFilter={socketFilter} onEventFilterChange={setSocketFilter}
            onMockAck={mockFromSocketEvent} onPushPrefill={pushFromEvent}
            onClear={() => void api.clearSocketEntries()} />
      </main>

      {diff && <ResponseDiff current={diff.current} baseline={diff.baseline} hint={diffHint}
        onCompare={baseline => { setDiffHint(''); setDiff({ ...diff, baseline }) }}
        onPick={() => { setDiffHint(''); setDiff({ ...diff, baseline: null }) }} onClose={closeDiff} />}

      {mocksOpen && selectedDevice && (
        <MocksView scope={mocksOpen}
          deviceId={deviceId}
          appId={selectedDevice.appId ?? null}
          httpRows={state.http} mockSource={mockSource.current} capabilities={selectedDevice.capabilities}
          supportsQueryMocks={selectedDevice.capabilities.includes('http-query-mocks')}
          supportsSseMocks={selectedDevice.capabilities.includes('http-sse-mocks')}
          supportsBodyMocks={selectedDevice.capabilities.includes('http-body-mocks')}
          supportsSocketPayloadMocks={selectedDevice.capabilities.includes('socket-payload-mocks')}
          mocks={selectedMocks}
          conns={state.socketConns}
          pendingRule={pendingRule}
          pendingSocketRule={pendingSocketRule}
          pushPrefill={pendingPush}
          onPendingConsumed={() => { setPendingRule(null); setPendingSocketRule(null); setPendingPush(null) }}
          onClose={() => setMocksOpen(null)} />
      )}

    </div>
  )
}

async function readApiError(res: Response): Promise<string> {
  try {
    const contentType = res.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      const body = await res.json() as { error?: unknown }
      if (typeof body.error === 'string') return `${res.status} ${body.error}`
    }
    const text = await res.text()
    return text ? `${res.status} ${text}` : `${res.status} ${res.statusText}`
  } catch {
    return `${res.status} ${res.statusText}`
  }
}
