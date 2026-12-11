import { describe, expect, it } from 'vitest'
import { buildGeminiProPrompt, diagnoseMonth } from './capiInsights'
import type { CoachContext } from '../api'

const base: CoachContext = {
  mes: '2026-11',
  meses: ['2026-08', '2026-09', '2026-10', '2026-11'],
  receita_do_mes: 10000,
  despesa_do_mes: 7000,
  categorias: [
    { nome: 'Alimentação', gasto_por_mes: [1000, 1000, 1000, 1800] },
    { nome: 'Transporte', gasto_por_mes: [600, 600, 600, 300] },
  ],
  sugestoes: [
    { id: 's1', tipo: 'assinatura', nome: 'STREAMING', categoria: 'Lazer', valor_no_mes: 80, economia_possivel: 80 },
    { id: 's2', tipo: 'delivery', nome: 'IFOOD', categoria: 'Alimentação', valor_no_mes: 600, economia_possivel: 300 },
  ],
  metas: [{ id: 'm1', tipo: 'reserva', nome: 'Reserva', atual: 8000, alvo: 10000, atingida: false }],
  memoria: [],
}

describe('diagnoseMonth', () => {
  it('detecta disparo acima da média, economia potencial e humor preocupado', () => {
    const d = diagnoseMonth(base)
    expect(d.mood).toBe('worried') // Alimentação subiu +80% (+800)
    expect(d.potentialMonthlySaving).toBe(380)
    expect(d.topCuts[0].nome).toBe('IFOOD')
    expect(d.insights.some((i) => i.id === 'spike' && i.title.includes('Alimentação'))).toBe(true)
    expect(d.insights.some((i) => i.id === 'drop' && i.title.includes('Transporte'))).toBe(true)
    expect(d.insights.some((i) => i.id === 'cuts')).toBe(true)
  })

  it('fica feliz quando sobra >= 15% e não há disparo grande', () => {
    const calm: CoachContext = {
      ...base,
      categorias: [{ nome: 'Alimentação', gasto_por_mes: [1000, 1000, 1000, 1050] }],
    }
    const d = diagnoseMonth(calm)
    expect(d.mood).toBe('happy')
    expect(d.balance).toBe(3000)
  })

  it('fica preocupada quando despesa passa da receita', () => {
    const red = diagnoseMonth({ ...base, despesa_do_mes: 11200 })
    expect(red.mood).toBe('worried')
    expect(red.headline).toContain('passaram')
  })
})

describe('buildGeminiProPrompt', () => {
  it('monta prompt estruturado em português com categorias, cortes e metas', () => {
    const prompt = buildGeminiProPrompt(base)
    expect(prompt).toContain('Atue como a Capi')
    expect(prompt).toContain('Alimentação')
    expect(prompt).toContain('IFOOD')
    expect(prompt).toContain('Reserva')
    expect(prompt).toContain('12 meses')
  })
})
