import { useEffect, useMemo, useRef, useState } from 'react'
import { diffJsonLines } from './jsonDiff'
import { fmtTime } from './util'
import type { HttpRow } from './state'

export type DiffSource = { text: string; label: string }
export function responseSource(row: HttpRow): DiffSource {
  return { text: row.respBody!, label: `${fmtTime(row.ts)}　${row.method} ${row.url}` }
}

export function ResponseDiff({ current, baseline, hint, onCompare, onPick, onClose }: {
  hint: string; current: DiffSource; baseline: DiffSource | null; onCompare: (source: DiffSource) => void
  onPick: () => void; onClose: () => void
}) {
  const [pasting, setPasting] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const rows = useMemo(() => baseline ? diffJsonLines(baseline.text, current.text) : [], [baseline, current])
  useEffect(() => {
    if (baseline || pasting) dialog.current?.showModal()
    else dialog.current?.close()
  }, [baseline, pasting])
  function comparePaste() {
    try { JSON.parse(draft) } catch { setError('Enter valid JSON to compare.'); return }
    onCompare({ text: draft, label: 'Pasted JSON' })
    setPasting(false)
  }
  return <>
    {!baseline && !pasting && <div className="diff-pick" role="region" aria-label="Choose a baseline">
      <span><strong>JSON Diff</strong><small>{current.label}</small><span role="status">{hint || 'Choose another JSON response from the traffic list.'}</span></span>
      <button onClick={() => setPasting(true)}>Paste JSON</button><button onClick={onClose}>Cancel</button>
    </div>}
    <dialog className="modal response-diff" ref={dialog} aria-label="JSON Diff" aria-modal={baseline || pasting ? true : undefined}
      onCancel={event => { event.preventDefault(); onClose() }}>
      <header><h2>JSON Diff</h2><button className="ghost" aria-label="Close comparison" onClick={onClose}>✕</button></header>
      {pasting ? <div className="diff-paste"><p className="dim">Current: {current.label}</p><label>Baseline JSON<textarea autoFocus value={draft} onChange={e => { setDraft(e.target.value); setError('') }} /></label>
        {error && <p role="alert">{error}</p>}</div> : baseline && <>
        {!rows.some(row => row.changed) && <p className="diff-match">These responses contain identical JSON.</p>}
        <div className="diff-scroll" role="region" aria-label="JSON comparison" tabIndex={0}>
          <table className="diff-code"><thead><tr>
            <th scope="col">Baseline<small>{baseline.label}</small></th>
            <th scope="col">Current<small>{current.label}</small></th>
          </tr></thead><tbody>
            {rows.map((row, i) => <tr key={i}>
              {(['before', 'after'] as const).map(side => {
                const line = row[side]
                const changed = row.changed && !!line
                return <td key={side} className={!line ? 'diff-gap' : changed ? 'diff-' + side : undefined}>
                  {line && <div><span className="diff-number" aria-hidden="true">{line.number}</span>
                    <span className="diff-sign" aria-label={changed ? (side === 'before' ? 'Removed' : 'Added') : undefined}>
                      {changed ? (side === 'before' ? '−' : '+') : ''}</span><code>{line.text}</code></div>}
                </td>
              })}
            </tr>)}
          </tbody></table>
        </div>
      </>}
      <footer><button onClick={() => { setPasting(false); setError(''); onPick() }}>Choose another baseline</button>
        {pasting ? <button className="modal-primary" onClick={comparePaste}>Compare</button>
          : <button onClick={onClose}>Back to response</button>}</footer>
    </dialog>
  </>
}
