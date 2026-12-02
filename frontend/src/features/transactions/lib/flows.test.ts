import { describe, expect, it } from 'vitest'
import { cleanPayee, emptyFlowForm, flowRule, toFlowInput, transactionToFlowForm } from './flows'

describe('toFlowInput', () => {
  it('monta a ajuda que cresce até um teto', () => {
    const f = { ...emptyFlowForm(true, '2026-11'), name: 'Desmame do aluguel', party: 'Mãe', amount: '400', step: '100', maxAmount: '1.300,00' }
    expect(toFlowInput(f)).toEqual({
      input: {
        in: true, name: 'Desmame do aluguel', party: 'Mãe', amount: 400, step: 100, maxAmount: 1300, day: 10, startMonth: '2026-11',
        installments: 0, payeeMatch: '',
      },
    })
  })
  it('recusa teto menor que o valor', () => {
    expect(toFlowInput({ ...emptyFlowForm(true, '2026-11'), name: 'x', amount: '500', maxAmount: '100' })).toEqual({
      error: 'O teto não pode ser menor que o valor',
    })
  })
})

describe('flowRule', () => {
  it('descreve o combinado', () => {
    const money = (v: number) => `R$ ${v}`
    expect(flowRule({ day: 10, step: 100, maxAmount: 1300, installments: 0 }, money)).toBe('todo dia 10 · sobe R$ 100 por mês até R$ 1300')
    expect(flowRule({ day: 10, step: 0, maxAmount: 0, installments: 10 }, money)).toBe('todo dia 10 · 10x')
  })
})

describe('transactionToFlowForm', () => {
  const pix = { date: '2026-11-04', description: 'Pix enviado Fulano de Tal', note: 'Roupa 1/4', amount: -95, kind: 'EXPENSE' as const }
  it('Pix com nota 1/4 vira saída de 4 vezes começando no mês dele', () => {
    expect(transactionToFlowForm(pix)).toMatchObject({
      in: false, name: 'Roupa', amount: '95', day: '4', startMonth: '2026-11', installments: '4', payeeMatch: 'Fulano de Tal',
    })
  })
  it('3/4 em janeiro começa em novembro do ano anterior', () => {
    expect(transactionToFlowForm({ ...pix, date: '2027-01-31', note: 'Curso 3/4' })).toMatchObject({ startMonth: '2026-11', day: '31', name: 'Curso' })
  })
  it('sem N/T: vezes vazio, nome é o pagador', () => {
    expect(transactionToFlowForm({ ...pix, note: '' })).toMatchObject({ installments: '', startMonth: '2026-11', name: 'Fulano de Tal' })
  })
  it('N maior que T não conta como parcela', () => {
    expect(transactionToFlowForm({ ...pix, note: 'Algo 5/4' })).toMatchObject({ installments: '', startMonth: '2026-11' })
  })
  it('receita vira entrada', () => {
    expect(transactionToFlowForm({ ...pix, kind: 'INCOME', amount: 180, description: 'PIX RECEBIDO   12345678 FULANO DE TAL' }).in).toBe(true)
  })
  it('transferência de saída vira saída e de entrada vira entrada', () => {
    expect(transactionToFlowForm({ ...pix, kind: 'TRANSFER', transferDirection: 'OUT' }).in).toBe(false)
    expect(transactionToFlowForm({ ...pix, kind: 'TRANSFER', transferDirection: 'IN' }).in).toBe(true)
  })
})

describe('cleanPayee', () => {
  it('tira o prefixo do banco e o documento', () => {
    expect(cleanPayee('PIX RECEBIDO   12345678 FULANO DE TAL')).toBe('FULANO DE TAL')
    expect(cleanPayee('Transferência enviada Ciclano')).toBe('Ciclano')
    expect(cleanPayee('Mercado Bom Preço')).toBe('Mercado Bom Preço')
  })
})
