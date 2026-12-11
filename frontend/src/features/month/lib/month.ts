import { formatBRL } from '../../../shared/lib/format'
import type { MonthSheet, SheetCard } from '../api'

/** Linhas extras da fatura além das categorias: previstas, ajuste do banco e estornos (só as que existem). */
export function cardNotes(c: SheetCard): { label: string; amount: number; hint: string }[] {
  const out: { label: string; amount: number; hint: string }[] = []
  if (c.forecast !== 0) out.push({ label: 'Previstas', amount: c.forecast, hint: 'Parcelas e contas fixas que o banco ainda não mandou; somem quando a cobrança real chega.' })
  if (c.adjustment !== 0)
    out.push({
      label: c.adjustment > 0 ? 'Não detalhado pelo banco' : 'Créditos não detalhados',
      amount: c.adjustment,
      hint: 'Diferença para o total da fatura informado pelo banco.',
    })
  return out
}

/** "Sobrou" ou "Faltou", como na planilha. */
export const leftoverLabel = (v: number) => (v >= 0 ? 'Sobra' : 'Faltou')

const shortDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  const month = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '')
  return `${d}/${month}`
}

/** Período do ciclo do salário, ex.: "13/nov – 14/dez". */
export const formatCycle = (startsOn: string, endsOn: string) => `${shortDay(startsOn)} – ${shortDay(endsOn)}`

/** A sobra do ciclo: soma o que falta receber (salário e entradas recorrentes), desconta o que falta pagar (saídas
 * recorrentes) e soma o saldo que veio do ciclo anterior, quando diferente de zero. */
export function sheetLeftover(
  s: Pick<MonthSheet, 'leftover' | 'leftoverWithPending' | 'pendingTotal' | 'carryover' | 'leftoverWithCarryover'> & { toPayTotal?: number },
): { value: number; note: string } {
  const toPay = (s.toPayTotal ?? 0) > 0
  const forecast = s.pendingTotal > 0 && toPay ? 'o que falta receber e pagar' : toPay ? 'o que falta pagar' : 'o que falta receber'
  const pending = s.pendingTotal > 0 || toPay
  if (s.carryover != null && Math.abs(s.carryover) >= 0.005) {
    const what = `contando ${formatBRL(s.carryover)} do ciclo anterior`
    return { value: s.leftoverWithCarryover, note: pending ? `${what} e ${forecast}` : what }
  }
  if (pending) return { value: s.leftoverWithPending, note: `Com o que já caiu: ${formatBRL(s.leftover)}` }
  return { value: s.leftover, note: 'entradas − despesas' }
}

export interface FlowSegment {
  key: 'carryover' | 'fixed' | 'cards' | 'other' | 'leftover'
  label: string
  amount: number
  share: number
  color: string
  to: string
}

/** Quebra as entradas do ciclo (somando eventual sobra do ciclo anterior) em barras proporcionais. */
export function cycleFlowParts(
  s: Pick<MonthSheet, 'month' | 'incomeTotal' | 'pendingTotal' | 'fixedTotal' | 'toPayTotal' | 'cardsTotal' | 'otherTotal' | 'leftoverWithPending'> & {
    carryover?: number | null
    leftoverWithCarryover?: number
  },
): { segments: FlowSegment[]; overBudget: boolean } {
  const carry = s.carryover ?? 0
  const effectiveLeftover = s.carryover != null && s.leftoverWithCarryover != null ? s.leftoverWithCarryover : s.leftoverWithPending
  const income = Math.max(0, s.incomeTotal + s.pendingTotal) + Math.max(0, carry)
  const negCarry = carry < -0.004 ? -carry : 0
  const fixed = Math.max(0, s.fixedTotal + s.toPayTotal)
  const cards = Math.max(0, s.cardsTotal)
  const other = Math.max(0, s.otherTotal)
  const leftover = Math.max(0, effectiveLeftover)
  const spent = negCarry + fixed + cards + other
  const denom = Math.max(income, spent)
  if (denom <= 0.004) return { segments: [], overBudget: false }

  const raw: Omit<FlowSegment, 'share'>[] = [
    { key: 'carryover', label: 'Ciclo anterior', amount: negCarry, color: 'var(--bad)', to: `/mes?mes=${s.month}` },
    { key: 'fixed', label: 'Fixas', amount: fixed, color: 'var(--series-1)', to: `/orcamento?mes=${s.month}` },
    { key: 'cards', label: 'Cartões', amount: cards, color: 'var(--accent)', to: '/faturas' },
    { key: 'other', label: 'Outras', amount: other, color: 'var(--series-2)', to: `/gastos?mes=${s.month}` },
    { key: 'leftover', label: 'Sobra', amount: leftover, color: 'var(--good)', to: '/projecao' },
  ]
  const segments = raw
    .filter((p) => p.amount > 0.004)
    .map((p) => ({ ...p, share: p.amount / denom }))

  return { segments, overBudget: income > 0 && spent > income + 0.004 }
}
