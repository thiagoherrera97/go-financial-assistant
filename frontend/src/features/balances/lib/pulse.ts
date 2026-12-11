import type { BalanceInstitution, CurrentCycle } from '../api'

export type PaceVerdict = 'ok' | 'ahead' | 'over'

export interface CyclePulseMetrics {
  totalIncome: number
  committed: number
  /** Fração do orçamento/entradas já comprometida (pode passar de 1). */
  spentRatio: number
  /** Fração visual para a barra (0..1). */
  spentFill: number
  /** Fração do tempo do ciclo decorrido (0..1), usada para o marcador "Hoje". */
  elapsedRatio: number
  verdict: PaceVerdict
  verdictLabel: string
}

export interface UpcomingEvent {
  id: string
  kind: 'card' | 'bill' | 'income'
  title: string
  subtitle: string
  date: string
  days: number
  amount: number
  to: string
  urgent: boolean
}

function parseISODate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function daysBetween(from: Date, to: Date): number {
  const ms = startOfDay(to).getTime() - startOfDay(from).getTime()
  return Math.round(ms / 86_400_000)
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** Sobra efetiva do ciclo, já considerando o saldo que veio do ciclo anterior quando informado. */
export function effectiveCycleLeftover(cycle: Pick<CurrentCycle, 'leftoverWithPending' | 'carryover' | 'leftoverWithCarryover'>): number {
  return cycle.carryover != null && cycle.leftoverWithCarryover != null ? cycle.leftoverWithCarryover : cycle.leftoverWithPending
}

/** Calcula o progresso financeiro vs. progresso do calendário no ciclo atual (estilo Copilot Money). */
export function cyclePulse(cycle: CurrentCycle, now: Date): CyclePulseMetrics {
  const carry = cycle.carryover ?? 0
  const leftover = effectiveCycleLeftover(cycle)
  const totalIncome = Math.max(0, cycle.incomeTotal + cycle.pendingTotal) + Math.max(0, carry)
  const committed = Math.max(0, cycle.expensesTotal + cycle.toPayTotal) + (carry < -0.004 ? -carry : 0)
  const spentRatio = totalIncome > 0 ? committed / totalIncome : committed > 0 ? 1 : 0
  const spentFill = clamp(spentRatio, 0, 1)

  const start = cycle.startsOn ? parseISODate(cycle.startsOn) : new Date(now.getFullYear(), now.getMonth(), 1)
  const end = cycle.endsOn ? parseISODate(cycle.endsOn) : new Date(now.getFullYear(), now.getMonth() + 1, 0)
  let elapsedRatio = 0.5
  if (start && end) {
    const totalDays = Math.max(1, daysBetween(start, end) + 1)
    const elapsedDays = daysBetween(start, now) + 1
    elapsedRatio = clamp(elapsedDays / totalDays, 0.03, 0.97)
  }

  let verdict: PaceVerdict = 'ok'
  let verdictLabel = 'No ritmo do ciclo'
  if (leftover < -0.004) {
    verdict = 'over'
    verdictLabel = 'Acima do previsto'
  } else if (spentRatio > elapsedRatio + 0.08) {
    verdict = 'ahead'
    verdictLabel = 'Ritmo acelerado'
  }

  return { totalIncome, committed, spentRatio, spentFill, elapsedRatio, verdict, verdictLabel }
}

/** Monta a linha do tempo dos próximos vencimentos (faturas abertas, contas a pagar e entradas previstas). */
export function buildUpcomingEvents(
  institutions: BalanceInstitution[],
  cycle: CurrentCycle | undefined,
  now: Date,
  limit = 5,
): UpcomingEvent[] {
  const events: UpcomingEvent[] = []
  const today = startOfDay(now)

  for (const inst of institutions) {
    for (const card of inst.cards) {
      if (card.invoice <= 0.004 || !card.dueDate) continue
      const due = parseISODate(card.dueDate)
      if (!due) continue
      const days = daysBetween(today, due)
      if (days < -7 || days > 40) continue
      const bankNote = card.name.toLowerCase().includes(inst.name.toLowerCase()) ? '' : `${inst.name} · `
      events.push({
        id: `card-${card.id}`,
        kind: 'card',
        title: `Fatura ${card.name}`,
        subtitle: `${bankNote}${card.last4 ? `final ${card.last4}` : 'Cartão de crédito'}`,
        date: card.dueDate,
        days,
        amount: card.invoice,
        to: `/faturas?cartao=${encodeURIComponent(card.id)}`,
        urgent: days <= 3,
      })
    }
  }

  for (const [i, item] of (cycle?.toPay ?? []).entries()) {
    if (item.amount <= 0.004 || !item.date) continue
    const due = parseISODate(item.date)
    if (!due) continue
    const days = daysBetween(today, due)
    if (days < -7 || days > 40) continue
    events.push({
      id: `bill-${i}-${item.label}`,
      kind: 'bill',
      title: item.label,
      subtitle: 'Conta prevista no ciclo',
      date: item.date,
      days,
      amount: item.amount,
      to: '/mes',
      urgent: days <= 2,
    })
  }

  for (const [i, item] of (cycle?.pending ?? []).entries()) {
    if (item.amount <= 0.004 || !item.date) continue
    const due = parseISODate(item.date)
    if (!due) continue
    const days = daysBetween(today, due)
    if (days < -2 || days > 35) continue
    events.push({
      id: `income-${i}-${item.label}`,
      kind: 'income',
      title: item.label,
      subtitle: 'Entrada prevista',
      date: item.date,
      days,
      amount: item.amount,
      to: '/mes',
      urgent: false,
    })
  }

  events.sort((a, b) => a.days - b.days || b.amount - a.amount)
  return events.slice(0, limit)
}

export function formatCountdown(days: number, dateISO: string): string {
  if (days < 0) return `há ${-days}d`
  if (days === 0) return 'Hoje'
  if (days === 1) return 'Amanhã'
  if (days <= 7) return `em ${days}d`
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateISO)
  return m ? `${m[3]}/${m[2]}` : dateISO
}
