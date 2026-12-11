import type { BreakdownItem } from '../../../shared/api/totals'

export interface DonutSlice {
  key: string
  label: string
  total: number
  share: number
  /** True quando agrega categorias menores fora do top N. */
  aggregated: boolean
}

export interface DonutData {
  total: number
  count: number
  slices: DonutSlice[]
}

/** Agrupa despesas em até maxSlices fatias principais + "Outras" para manter o gráfico de rosca legível no celular. */
export function buildDonut(items: BreakdownItem[], maxSlices = 6): DonutData {
  const positive = items.filter((i) => i.total > 0.004).sort((a, b) => b.total - a.total)
  const total = positive.reduce((s, i) => s + i.total, 0)
  if (total <= 0.004) return { total: 0, count: 0, slices: [] }

  const top = positive.slice(0, maxSlices)
  const rest = positive.slice(maxSlices)
  const slices: DonutSlice[] = top.map((i) => ({
    key: i.key,
    label: i.label,
    total: i.total,
    share: i.total / total,
    aggregated: false,
  }))

  if (rest.length === 1) {
    const only = rest[0]
    slices.push({
      key: only.key,
      label: only.label,
      total: only.total,
      share: only.total / total,
      aggregated: false,
    })
  } else if (rest.length > 1) {
    const restTotal = rest.reduce((s, i) => s + i.total, 0)
    slices.push({
      key: '__OTHER__',
      label: `Outras (${rest.length})`,
      total: restTotal,
      share: restTotal / total,
      aggregated: true,
    })
  }

  return { total, count: positive.length, slices }
}
