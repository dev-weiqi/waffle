import { diffArrays } from 'diff'

interface DiffLine {
  text: string
  number: number
}

export interface DiffRow {
  before?: DiffLine
  after?: DiffLine
  changed: boolean
}

// Both inputs have already been validated. Format the tokens directly to preserve large integers.
function formatLines(text: string): string[] {
  const tokens = text.match(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/g)!
  const lines: string[] = []
  let depth = 0
  let line = ''
  function flush() {
    if (line) lines.push('  '.repeat(depth) + line)
    line = ''
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === '{' || token === '[') {
      line += token
      if (tokens[i + 1] === (token === '{' ? '}' : ']')) {
        line += tokens[++i]
      } else {
        flush()
        depth++
      }
    } else if (token === '}' || token === ']') {
      flush()
      depth--
      line = token
    } else if (token === ',') {
      line += ','
      flush()
    } else {
      line += token === ':' ? ': ' : token
    }
  }
  flush()
  return lines
}

export function diffJsonLines(baseline: string, current: string): DiffRow[] {
  const left = formatLines(baseline)
  const right = formatLines(current)
  // Appending a field adds a comma to its neighbour without changing that neighbour's value.
  const keys = (lines: string[]) => lines.map(line => line.replace(/,$/, ''))
  const leftKeys = keys(left)
  const rightKeys = keys(right)
  const chunks = diffArrays(leftKeys, rightKeys, { timeout: 120 })
  const rows: DiffRow[] = []
  let l = 0
  let r = 0
  function append(leftCount: number, rightCount: number) {
    for (let i = 0; i < Math.max(leftCount, rightCount); i++) {
      const changed = i >= leftCount || i >= rightCount || leftKeys[l] !== rightKeys[r]
      const before = i < leftCount ? { text: left[l], number: ++l } : undefined
      const after = i < rightCount ? { text: right[r], number: ++r } : undefined
      rows.push({ before, after, changed })
    }
  }
  if (!chunks) {
    append(left.length, right.length)
    return rows
  }
  let removed = 0
  let added = 0
  for (const chunk of chunks) {
    if (chunk.removed) removed += chunk.count
    else if (chunk.added) added += chunk.count
    else {
      append(removed, added)
      removed = added = 0
      append(chunk.count, chunk.count)
    }
  }
  append(removed, added)
  return rows
}
