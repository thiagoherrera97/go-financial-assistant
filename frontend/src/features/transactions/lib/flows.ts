import type { FlowInput, FlowMonth, FlowSuggestion, RecurringFlow, Transaction } from '../api'
import { shiftMonth } from '../../../shared/lib/months'

/** O formulário guarda tudo como texto; toFlowInput valida e converte (a API valida de novo). */
export interface FlowForm {
  in: boolean
  name: string
  party: string
  amount: string
  step: string
  maxAmount: string
  day: string
  startMonth: string
  installments: string
  payeeMatch: string
  /** Paga no cartão de crédito (só saída). */
  card: boolean
}

export const emptyFlowForm = (isIn: boolean, startMonth: string): FlowForm => ({
  in: isIn, name: '', party: '', amount: '', step: '', maxAmount: '', day: '10', startMonth, installments: '', payeeMatch: '', card: false,
})

export const flowToForm = (f: RecurringFlow): FlowForm => ({
  in: f.in, name: f.name, party: f.party, amount: String(f.amount), step: f.step ? String(f.step) : '',
  maxAmount: f.maxAmount ? String(f.maxAmount) : '', day: String(f.day), startMonth: f.startMonth,
  installments: f.installments ? String(f.installments) : '', payeeMatch: f.payeeMatch, card: f.card,
})

const decimal = (s: string) => (s.trim() === '' ? 0 : s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s))

export function toFlowInput(f: FlowForm): { input: FlowInput } | { error: string } {
  const name = f.name.trim()
  if (!name) return { error: 'Dê um nome' }
  const amount = decimal(f.amount)
  if (!(amount > 0)) return { error: 'Informe o valor' }
  const step = decimal(f.step)
  const maxAmount = decimal(f.maxAmount)
  if (!(step >= 0) || !(maxAmount >= 0)) return { error: 'Aumento e teto não podem ser negativos' }
  if (maxAmount > 0 && maxAmount < amount) return { error: 'O teto não pode ser menor que o valor' }
  const day = Number(f.day)
  if (!Number.isInteger(day) || day < 1 || day > 31) return { error: 'O dia vai de 1 a 31' }
  if (!/^\d{4}-\d{2}$/.test(f.startMonth)) return { error: 'Informe o mês de início' }
  const installments = f.installments.trim() === '' ? 0 : Number(f.installments)
  if (!Number.isInteger(installments) || installments < 0 || installments > 120) return { error: 'Vezes: de 1 a 120, ou vazio se não tem fim' }
  return {
    input: { in: f.in, name, party: f.party.trim(), amount, step, maxAmount, day, startMonth: f.startMonth, installments, payeeMatch: f.payeeMatch.trim(),
      card: f.card && !f.in },
  }
}

/** Uma linha que descreve o combinado: "R$ 113 todo dia 10 · 10x" ou "sobe R$ 100 por mês até R$ 1.300". */
export function flowRule(f: Pick<RecurringFlow, 'step' | 'maxAmount' | 'installments' | 'day'>, money: (v: number) => string): string {
  const parts = [`todo dia ${f.day}`]
  if (f.step > 0) parts.push(`sobe ${money(f.step)} por mês${f.maxAmount > 0 ? ` até ${money(f.maxAmount)}` : ''}`)
  if (f.installments > 0) parts.push(`${f.installments}x`)
  return parts.join(' · ')
}

/** O nome de quem paga ou recebe, sem o que o banco escreve antes dele ("PIX RECEBIDO   12345678 FULANO" → "FULANO"): é o
 * que se repete de um mês para o outro, então é o que serve de "nome no extrato". */
export function cleanPayee(description: string): string {
  return description
    .replace(/^\s*(pix|ted|doc|transfer[êe]ncia)(\s+(enviad|recebid)[oa])?\s+/i, '')
    .replace(/^\d+\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// Na nota, "N/T" escrito pela pessoa ("Roupa 1/4"), mas não uma data completa ("10/12/2026").
const NOTE_INSTALLMENT = /\b(\d{1,3})\s*\/\s*(\d{1,3})\b(?!\s*\/\s*\d)/
// Na descrição, só o formato que o banco usa para parcela e que o backend reconhece: "(N/T)" ou "parc N/T". Uma data
// solta ("DEBITO 04/11 MERCADO") não conta.
const DESCRIPTION_INSTALLMENT = /\(\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*\)|parc[a-z.]*\s*(\d{1,3})\s*\/\s*(\d{1,3})/i

/** "N/T" (1 ≤ N ≤ T ≤ 120) em text: a parcela N de T e o trecho que a escreve. */
function installmentIn(text: string, pattern: RegExp): { n: number; t: number; match: string } | null {
  const m = pattern.exec(text)
  if (!m) return null
  const n = Number(m[1] ?? m[3])
  const t = Number(m[2] ?? m[4])
  return n >= 1 && n <= t && t <= 120 ? { n, t, match: m[0] } : null
}

/** Se a transação pode virar recorrência. Cartão de crédito não: as parcelas o banco já manda (e o app prevê), e o
 * reconhecimento dos meses pagos só olha as contas correntes, então a recorrência nunca contaria como paga. */
export function canMakeRecurring(t: Pick<Transaction, 'paymentMethod' | 'installmentNumber'>): boolean {
  return t.paymentMethod !== 'CREDIT_CARD' && t.installmentNumber == null
}

/** O formulário de recorrência montado a partir de uma transação que já aconteceu. Com "N/T" na nota (ou na descrição),
 * a recorrência começa N−1 meses antes, então a transação conta como a parcela N já feita. */
export function transactionToFlowForm(
  t: Pick<Transaction, 'date' | 'description' | 'note' | 'amount' | 'kind' | 'transferDirection'>,
): FlowForm {
  const isIn = isIncoming(t)
  const month = t.date.slice(0, 7)
  const fromNote = installmentIn(t.note, NOTE_INSTALLMENT)
  const fromDescription = fromNote ? null : installmentIn(t.description, DESCRIPTION_INSTALLMENT)
  const part = fromNote ?? fromDescription
  // O "N/T" da descrição muda todo mês ("PARC 02/05", "PARC 03/05"): fora do nome no extrato, senão só o 1º mês casa.
  const payee = cleanPayee(fromDescription ? t.description.replace(fromDescription.match, ' ') : t.description)
  const note = fromNote ? t.note.replace(fromNote.match, '') : t.note
  const name = (note.replace(/\s+/g, ' ').trim() || payee).slice(0, 60)
  return {
    ...emptyFlowForm(isIn, part ? shiftMonth(month, -(part.n - 1)) : month),
    name,
    amount: String(Math.abs(t.amount)),
    day: String(Number(t.date.slice(8, 10))),
    installments: part ? String(part.t) : '',
    payeeMatch: payee.slice(0, 200),
  }
}

const isIncoming = (t: Pick<Transaction, 'kind' | 'transferDirection'>) =>
  t.kind === 'INCOME' || (t.kind === 'TRANSFER' && t.transferDirection === 'IN')

/** A recorrência que já contou esta transação como feita (a lista matches vem do backend, com a mesma regra que marca
 * "Pago este mês"): aí não faz sentido oferecer "tornar recorrente" de novo. */
export function recurringFlowOf<F extends Pick<RecurringFlow, 'matches'>>(
  t: Pick<Transaction, 'date' | 'description' | 'amount' | 'kind' | 'transferDirection'>,
  flows: F[],
): F | undefined {
  const isIn = isIncoming(t)
  const amount = Math.abs(t.amount)
  return flows.find((f) =>
    f.matches.some((m) => m.in === isIn && m.date === t.date && m.label === t.description && Math.abs(m.amount - amount) < 0.005),
  )
}

/** Meses que o card oferece para marcar à mão: só o mês atual (today, AAAA-MM), se ainda está em aberto, e os já marcados
 * à mão, para desfazer. Meses antigos em aberto não aparecem: o que não veio, não veio. A do cartão não tem "Já paguei":
 * ela sai na fatura e não entra no "a pagar". */
export function flowMonthChips(f: RecurringFlow, today: string): { open: FlowMonth[]; manual: FlowMonth[] } {
  const months = f.months ?? []
  return { open: f.card ? [] : months.filter((m) => !m.done && m.month === today), manual: months.filter((m) => m.manual) }
}

/** O formulário de recorrência montado a partir de uma sugestão: começa no 1º mês em que ela apareceu, para os meses que
 * já aconteceram contarem como feitos. */
export function suggestionToFlowForm(s: FlowSuggestion): FlowForm {
  return {
    ...emptyFlowForm(s.in, s.firstMonth),
    name: (cleanPayee(s.label) || s.payeeMatch).slice(0, 60),
    amount: String(s.amount),
    day: String(s.day),
    payeeMatch: s.payeeMatch.slice(0, 200),
    card: s.card && !s.in,
  }
}
