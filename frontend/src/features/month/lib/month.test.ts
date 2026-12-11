import { describe, expect, it } from 'vitest'
import { formatBRL } from '../../../shared/lib/format'
import { cardNotes, cycleFlowParts, formatCycle, leftoverLabel, sheetLeftover } from './month'

describe('tela do mês', () => {
  const card = { name: 'SANTANDER', total: 100, categories: [], forecast: 0, adjustment: 0, refunds: 0 }

  it('mostra só as linhas extras que existem', () => {
    expect(cardNotes(card)).toEqual([])
    const notes = cardNotes({ ...card, forecast: 669, adjustment: -69 })
    expect(notes.map((n) => [n.label, n.amount])).toEqual([
      ['Previstas', 669],
      ['Créditos não detalhados', -69],
    ])
    expect(cardNotes({ ...card, adjustment: 279.89 })[0].label).toBe('Não detalhado pelo banco')
  })

  it('sobra ou faltou', () => {
    expect(leftoverLabel(10)).toBe('Sobra')
    expect(leftoverLabel(-1)).toBe('Faltou')
  })
})

describe('ciclo do salário', () => {
  it('mostra o período do ciclo', () => {
    expect(formatCycle('2026-11-13', '2026-12-14')).toBe('13/nov – 14/dez')
  })

  const base = { leftover: 100, leftoverWithPending: 400, pendingTotal: 300, carryover: null, leftoverWithCarryover: 400 }
  it('a sobra soma o que veio do ciclo anterior', () => {
    expect(sheetLeftover({ ...base, carryover: 731.27, leftoverWithCarryover: 1131.27 })).toEqual({
      value: 1131.27,
      note: `contando ${formatBRL(731.27)} do ciclo anterior e o que falta receber`,
    })
  })
  it('diz quando a sobra já desconta o que falta pagar', () => {
    expect(sheetLeftover({ ...base, toPayTotal: 3827.72, carryover: -1093.89, leftoverWithCarryover: 1 }).note).toBe(
      `contando ${formatBRL(-1093.89)} do ciclo anterior e o que falta receber e pagar`,
    )
    expect(sheetLeftover({ ...base, pendingTotal: 0, toPayTotal: 500, leftoverWithPending: -400 })).toEqual({ value: -400, note: `Com o que já caiu: ${formatBRL(100)}` })
  })
  it('saldo anterior zero não aparece na nota', () => {
    expect(sheetLeftover({ ...base, pendingTotal: 0, carryover: 0, leftoverWithPending: 100, leftoverWithCarryover: 100 })).toEqual({ value: 100, note: 'entradas − despesas' })
  })
  it('saldo negativo do ciclo anterior zera a sobra', () => {
    expect(sheetLeftover({ leftover: 99.9, leftoverWithPending: 99.9, pendingTotal: 0, carryover: -99.9, leftoverWithCarryover: 0 }).value).toBe(0)
  })
  it('sem ciclo anterior, fica como antes', () => {
    expect(sheetLeftover(base).value).toBe(400)
    expect(sheetLeftover({ ...base, pendingTotal: 0, leftoverWithPending: 100, leftoverWithCarryover: 100 })).toEqual({ value: 100, note: 'entradas − despesas' })
  })

  it('divide o ciclo em Fixas, Cartões, Outras e Sobra', () => {
    const flow = cycleFlowParts({
      month: '2026-11',
      incomeTotal: 8000,
      pendingTotal: 2000,
      fixedTotal: 3000,
      toPayTotal: 0,
      cardsTotal: 4000,
      otherTotal: 1000,
      leftoverWithPending: 2000,
    })
    expect(flow.overBudget).toBe(false)
    expect(flow.segments.map((x) => x.key)).toEqual(['fixed', 'cards', 'other', 'leftover'])
    expect(flow.segments[1].share).toBeCloseTo(0.4, 3)
  })

  it('saldo negativo do ciclo anterior come a sobra na barra', () => {
    const flow = cycleFlowParts({
      month: '2026-11',
      incomeTotal: 6135.11,
      pendingTotal: 0,
      fixedTotal: 0,
      toPayTotal: 0,
      cardsTotal: 3336.29,
      otherTotal: 2698.92,
      leftoverWithPending: 99.9,
      carryover: -99.9,
      leftoverWithCarryover: 0,
    })
    expect(flow.segments.map((x) => x.key)).toEqual(['carryover', 'cards', 'other'])
    expect(flow.overBudget).toBe(false)
  })

  it('sobra positiva do ciclo anterior entra nas entradas', () => {
    const flow = cycleFlowParts({
      month: '2026-12',
      incomeTotal: 0,
      pendingTotal: 1000,
      fixedTotal: 0,
      toPayTotal: 0,
      cardsTotal: 500,
      otherTotal: 0,
      leftoverWithPending: 500,
      carryover: 300,
      leftoverWithCarryover: 800,
    })
    const left = flow.segments.find((x) => x.key === 'leftover')
    expect(left?.amount).toBe(800)
    expect(left?.share).toBeCloseTo(800 / 1300, 3)
  })
})
