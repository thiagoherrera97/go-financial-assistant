import { describe, expect, it } from 'vitest'
import { buildDonut } from './donut'

describe('buildDonut', () => {
  it('retorna vazio quando não há despesas positivas', () => {
    expect(buildDonut([])).toEqual({ total: 0, count: 0, slices: [] })
  })

  it('agrupa categorias excedentes em Outras quando passa do limite', () => {
    const items = [
      { key: 'FOOD', label: 'Alimentação', total: 400 },
      { key: 'MARKET', label: 'Mercado', total: 300 },
      { key: 'HOUSING', label: 'Moradia', total: 200 },
      { key: 'TRANSPORT', label: 'Transporte', total: 50 },
      { key: 'HEALTH', label: 'Saúde', total: 50 },
    ]
    const d = buildDonut(items, 2)
    expect(d.total).toBe(1000)
    expect(d.count).toBe(5)
    expect(d.slices).toHaveLength(3)
    expect(d.slices[0].share).toBeCloseTo(0.4, 3)
    expect(d.slices[2]).toMatchObject({ key: '__OTHER__', total: 300, aggregated: true })
  })

  it('não cria Outras quando sobra apenas 1 categoria', () => {
    const items = [
      { key: 'FOOD', label: 'Alimentação', total: 600 },
      { key: 'MARKET', label: 'Mercado', total: 300 },
      { key: 'HEALTH', label: 'Saúde', total: 100 },
    ]
    const d = buildDonut(items, 2)
    expect(d.slices).toHaveLength(3)
    expect(d.slices[2].aggregated).toBe(false)
    expect(d.slices[2].key).toBe('HEALTH')
  })
})
