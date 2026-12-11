import type { BreakdownItem } from '../../../shared/api/totals'

export interface CompareRow {
  key: string
  label: string
  current: number
  previous: number
}

export interface CompareSummary {
  currentTotal: number
  previousTotal: number
  biggestRise: (CompareRow & { diff: number }) | null
  biggestDrop: (CompareRow & { diff: number }) | null
}

/** Junta dois meses pela chave do grupo (um grupo pode existir só em um deles), do maior para o menor. */
export function mergeBreakdowns(current: BreakdownItem[], previous: BreakdownItem[]): CompareRow[] {
  const rows = new Map<string, CompareRow>()
  for (const i of previous) rows.set(i.key, { key: i.key, label: i.label, current: 0, previous: i.total })
  for (const i of current) {
    const row = rows.get(i.key)
    if (row) row.current = i.total
    else rows.set(i.key, { key: i.key, label: i.label, current: i.total, previous: 0 })
  }
  return [...rows.values()].sort((a, b) => Math.max(b.current, b.previous) - Math.max(a.current, a.previous))
}

/** Extrai totais e maiores variações (alta e queda) para os cartões de resumo da tela Comparações. */
export function summarizeComparison(rows: CompareRow[]): CompareSummary {
  let currentTotal = 0
  let previousTotal = 0
  let biggestRise: (CompareRow & { diff: number }) | null = null
  let biggestDrop: (CompareRow & { diff: number }) | null = null

  for (const r of rows) {
    currentTotal += r.current
    previousTotal += r.previous
    const diff = r.current - r.previous
    if (diff > 0.004 && (!biggestRise || diff > biggestRise.diff)) biggestRise = { ...r, diff }
    if (diff < -0.004 && (!biggestDrop || diff < biggestDrop.diff)) biggestDrop = { ...r, diff }
  }

  return { currentTotal, previousTotal, biggestRise, biggestDrop }
}
