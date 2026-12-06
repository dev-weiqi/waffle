import { Icon } from './Icon'
import { useEffect, useId, useRef, useState } from 'react'
import { addFilterValue, addOrEnableValue, filterActive, setAllEnabled, type TrafficFilter } from './trafficFilter'

interface FilterOptions {
  filter: TrafficFilter
  onChange: (filter: TrafficFilter) => void
  pinnedValues?: string[]
  placeholder: string
  selectionValue?: string | null
}

type Scope = 'http' | 'socket'

export function ScopedFilterMenu({ title, preferred, http, socket }: {
  title: string
  preferred: Scope
  http: FilterOptions & { label: string }
  socket: FilterOptions & { label: string }
}) {
  const [scope, setScope] = useState<Scope>(preferred)
  return <FilterMenu {...(scope === 'http' ? http : socket)} title={title}
    active={filterActive(http.filter) || filterActive(socket.filter)}
    onOpening={() => setScope(preferred)}
    scopes={(['http', 'socket'] as const).map(kind => <button type="button" key={kind}
      aria-pressed={scope === kind} data-active={scope === kind || undefined} onClick={() => setScope(kind)}>
      <Icon name={kind === 'http' ? 'globe' : 'websocket'} size={14} />
      {kind === 'http' ? http.label : socket.label}
    </button>)} />
}

export function FilterMenu({ title, filter, onChange, placeholder, selectionValue, pinnedValues = [], active, onOpening, scopes }: FilterOptions & {
  title: string
  active?: boolean
  onOpening?: () => void
  scopes?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  useEffect(() => setDraft(''), [placeholder])
  const hintId = useId()
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const rootRef = useRef<HTMLSpanElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const pinned = pinnedValues.map(value => filter.items.find(item => item.value.toLowerCase() === value)
    ?? { value, enabled: false })
  const items = [...pinned, ...filter.items.filter(item => !pinnedValues.includes(item.value.toLowerCase()))]

  const updatePosition = () => {
    if (!rootRef.current) return
    const rect = rootRef.current.getBoundingClientRect()
    setPos({ top: rect.bottom + 6, left: Math.max(8, Math.min(rect.left, window.innerWidth - 436)) })
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!rootRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false)
    }
    // Filtering can scroll the list as it shrinks; keep the popover anchored and open.
    const onScroll = (e: Event) => {
      if (!popRef.current?.contains(e.target as Node)) updatePosition()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  const toggleOpen = () => {
    if (!open) { onOpening?.(); updatePosition() }
    setOpen(v => !v)
  }

  const add = () => {
    onChange(addFilterValue(filter, draft))
    setDraft('')
    inputRef.current?.focus({ preventScroll: true })
  }

  return (
    <span className="filter-anchor" ref={rootRef}>
      <button className="ghost table-header-control filter-btn" data-on={(active ?? filterActive(filter)) || undefined}
        title={`Filter by ${title}`} aria-expanded={open} onClick={toggleOpen}>
        {title}
        <Icon name="filter" size={13} />
      </button>
      {open && pos && (
        <div className="filter-pop" ref={popRef} style={{ top: pos.top, left: pos.left }}>
          {scopes && <div className="tabs filter-scopes" role="group" aria-label="Filter scope">{scopes}</div>}
          <div className="filter-add">
            <input ref={inputRef} className="mono" placeholder={placeholder} value={draft} autoFocus aria-describedby={hintId}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') add() }} />
            <button className="filter-round" title="Add filter value" disabled={!draft.trim()} onClick={add}>
              <Icon name="plus-circle" size={16} />
            </button>
            <p className="filter-hint" id={hintId}>
              <code>*</code> is a wildcard for zero or more characters.
            </p>
          </div>
          {items.length === 0 && <div className="hint">No filter values yet</div>}
          {items.map((item, index) => (
            <div key={item.value} className="filter-item">
              <label className="toggle">
                <input type="checkbox" checked={item.enabled}
                  onChange={e => onChange({
                    ...filter,
                    items: items.map((it, i) => i === index ? { ...it, enabled: e.target.checked } : it),
                  })} />
                <span className="mono filter-value">{item.value}</span>
              </label>
              {index >= pinned.length && <button className="filter-round filter-remove" title="Remove"
                onClick={() => onChange({ ...filter, items: filter.items.filter(it => it.value !== item.value) })}>
                <Icon name="minus-circle" size={16} />
              </button>}
            </div>
          ))}
          <div className="filter-mode" role="group" aria-label="Filter mode">
            <label>
              <input type="radio" name={`${hintId}-mode`} checked={filter.mode === 'exclude'}
                onChange={() => onChange({ ...filter, mode: 'exclude' })} />
              Hide matches
            </label>
            <label>
              <input type="radio" name={`${hintId}-mode`} checked={filter.mode === 'include'}
                onChange={() => onChange({ ...filter, mode: 'include' })} />
              Show only matches
            </label>
          </div>
          <div className="filter-footer">
            <button className="filter-link" disabled={!selectionValue}
              title={selectionValue ? `Add "${selectionValue}"` : 'Select a row first'}
              onClick={() => selectionValue && onChange(addOrEnableValue(filter, selectionValue))}>
              From selection
            </button>
            <span className="spacer" />
            <button className="filter-link" disabled={items.length === 0}
              title="Enable every value" onClick={() => onChange(setAllEnabled({ ...filter, items }, true))}>All</button>
            <button className="filter-link" disabled={items.length === 0}
              title="Disable every value" onClick={() => onChange(setAllEnabled({ ...filter, items }, false))}>None</button>
          </div>
        </div>
      )}
    </span>
  )
}
