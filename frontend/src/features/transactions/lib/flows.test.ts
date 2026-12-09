import { describe, expect, it } from 'vitest'
import { canMakeRecurring, recurringFlowOf, cleanPayee, emptyFlowForm, flowMonthChips, flowRule, suggestionToFlowForm, toFlowInput, transactionToFlowForm } from './flows'
import type { RecurringFlow } from '../api'

describe('toFlowInput', () => {
  it('monta a ajuda que cresce até um teto', () => {
    const f = { ...emptyFlowForm(true, '2026-11'), name: 'Desmame do aluguel', party: 'Mãe', amount: '400', step: '100', maxAmount: '1.300,00' }
    expect(toFlowInput(f)).toEqual({
      input: {
        in: true, name: 'Desmame do aluguel', party: 'Mãe', amount: 400, step: 100, maxAmount: 1300, day: 10, startMonth: '2026-11',
        installments: 0, payeeMatch: '', card: false,
      },
    })
  })
  it('só saída pode ser do cartão', () => {
    const f = { ...emptyFlowForm(false, '2026-11'), name: 'Academia', amount: '100', card: true }
    expect(toFlowInput(f)).toMatchObject({ input: { in: false, card: true } })
    expect(toFlowInput({ ...f, in: true })).toMatchObject({ input: { in: true, card: false } })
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

describe('canMakeRecurring', () => {
  const base = { paymentMethod: 'PIX', installmentNumber: undefined }
  it('Pix e débito em conta podem', () => {
    expect(canMakeRecurring(base)).toBe(true)
    expect(canMakeRecurring({ ...base, paymentMethod: 'DEBIT_CARD' })).toBe(true)
  })
  it('cartão de crédito não pode: o banco manda as parcelas e o app só reconhece contas correntes', () => {
    expect(canMakeRecurring({ ...base, paymentMethod: 'CREDIT_CARD' })).toBe(false)
  })
  it('parcela lançada pelo app não pode', () => {
    expect(canMakeRecurring({ ...base, installmentNumber: 2 })).toBe(false)
  })
})

describe('transactionToFlowForm: datas e parcela na descrição', () => {
  const t = { date: '2026-11-04', description: 'Pix enviado Fulano', note: '', amount: -50, kind: 'EXPENSE' as const }
  it('data completa na nota não é parcela', () => {
    expect(transactionToFlowForm({ ...t, note: 'Pago 10/12/2026' })).toMatchObject({ installments: '', startMonth: '2026-11' })
  })
  it('data na descrição não é parcela; só "(N/T)" ou "parc N/T"', () => {
    expect(transactionToFlowForm({ ...t, description: 'DEBITO 04/11 MERCADO' })).toMatchObject({ installments: '', startMonth: '2026-11' })
  })
  it('parc N/T na descrição sai do nome no extrato e do nome', () => {
    expect(transactionToFlowForm({ ...t, description: 'FINANCIAMENTO PARC 02/05' })).toMatchObject({
      installments: '5', startMonth: '2026-10', payeeMatch: 'FINANCIAMENTO', name: 'FINANCIAMENTO',
    })
    expect(transactionToFlowForm({ ...t, description: 'CURSO X (3/6)' })).toMatchObject({ installments: '6', payeeMatch: 'CURSO X' })
  })
})

describe('recurringFlowOf', () => {
  const flow = (name: string, matches: { date: string; amount: number; label: string; in: boolean }[]) => ({ name, matches })
  const flows = [
    flow('Ajuda', [{ date: '2026-11-10', amount: 400, label: 'Pix recebido Fulana', in: true }]),
    flow('Financiamento', [{ date: '2026-11-30', amount: 1500, label: 'BANCO X FINANC', in: false }]),
  ]
  const t = { date: '2026-11-30', description: 'BANCO X FINANC', amount: -1500, kind: 'EXPENSE' as const }
  it('acha a recorrência que já contou a transação', () => {
    expect(recurringFlowOf(t, flows)?.name).toBe('Financiamento')
    expect(recurringFlowOf({ date: '2026-11-10', description: 'Pix recebido Fulana', amount: 400, kind: 'INCOME' }, flows)?.name).toBe('Ajuda')
  })
  it('mesmo pagador com outro valor, outro dia ou outro sentido não é dela', () => {
    expect(recurringFlowOf({ ...t, amount: -100 }, flows)).toBeUndefined()
    expect(recurringFlowOf({ ...t, date: '2026-10-30' }, flows)).toBeUndefined()
    expect(recurringFlowOf({ ...t, kind: 'INCOME', amount: 1500 }, flows)).toBeUndefined()
  })
})

describe('flowMonthChips', () => {
  const base = { id: 'f', in: false, name: 'Seguro', months: [] } as unknown as RecurringFlow
  const m = (month: string, done = false, manual = false) => ({ month, amount: 16.45, done, manual })
  it('oferece só o mês atual em aberto e os marcados à mão para desfazer', () => {
    const f = { ...base, months: [m('2026-09'), m('2026-10', true, true), m('2026-11', true), m('2026-12')] }
    expect(flowMonthChips(f, '2026-12')).toEqual({ open: [m('2026-12')], manual: [m('2026-10', true, true)] })
  })
  it('meses antigos em aberto não aparecem', () => {
    const months = ['01', '02', '03', '04', '05'].map((n) => m(`2026-${n}`))
    expect(flowMonthChips({ ...base, months: [...months, m('2026-06', true)] }, '2026-06')).toEqual({ open: [], manual: [] })
  })
  it('recorrência que acabou antes deste mês: nada a oferecer', () => {
    expect(flowMonthChips({ ...base, months: [m('2026-03')] }, '2026-06')).toEqual({ open: [], manual: [] })
  })
  it('do cartão: sem "Já paguei" (sai na fatura), mas o marcado à mão ainda pode ser desfeito', () => {
    const f = { ...base, card: true, months: [m('2026-11', true, true), m('2026-12')] }
    expect(flowMonthChips(f, '2026-12')).toEqual({ open: [], manual: [m('2026-11', true, true)] })
  })
})

describe('suggestionToFlowForm', () => {
  it('preenche o formulário a partir da sugestão, começando no 1º mês visto', () => {
    const s = {
      key: 'IN:pix recebido telma', in: true, card: false, label: 'Pix recebido TELMA SOUZA', payeeMatch: 'pix recebido telma souza', amount: 500, day: 10,
      months: 3, firstMonth: '2026-10', lastDate: '2026-12-10',
    }
    expect(suggestionToFlowForm(s)).toEqual({
      in: true, name: 'TELMA SOUZA', party: '', amount: '500', step: '', maxAmount: '', day: '10', startMonth: '2026-10', installments: '',
      payeeMatch: 'pix recebido telma souza', card: false,
    })
  })
  it('sugestão do cartão vira recorrência do cartão', () => {
    const s = { key: 'CARD:wellhub', in: false, card: true, label: 'Wellhub', payeeMatch: 'wellhub', amount: 100, day: 5, months: 6, firstMonth: '2026-07', lastDate: '2026-12-05' }
    expect(suggestionToFlowForm(s)).toMatchObject({ in: false, card: true, name: 'Wellhub', startMonth: '2026-07' })
  })
  it('sem nome que sobre depois de limpar, usa o trecho do extrato', () => {
    const s = { key: 'OUT:pix', in: false, card: false, label: 'Pix enviado ', payeeMatch: 'pix enviado', amount: 10, day: 1, months: 2, firstMonth: '2026-11', lastDate: '2026-12-01' }
    expect(suggestionToFlowForm(s).name).toBe('pix enviado')
  })
})
