import { describe, expect, it } from 'vitest'
import type { BalanceInstitution, CurrentCycle } from '../api'
import { buildUpcomingEvents, cyclePulse, effectiveCycleLeftover, formatCountdown } from './pulse'

const baseCycle: CurrentCycle = {
  month: '2026-11',
  startsOn: '2026-11-01',
  endsOn: '2026-11-30',
  incomeTotal: 6000,
  pendingTotal: 4000,
  expensesTotal: 4500,
  toPayTotal: 500,
  leftoverWithPending: 5000,
}

describe('cyclePulse', () => {
  it('calcula ritmo saudável quando gasto acompanha o calendário', () => {
    const p = cyclePulse(baseCycle, new Date(2026, 10, 15))
    expect(p.totalIncome).toBe(10000)
    expect(p.committed).toBe(5000)
    expect(p.spentRatio).toBeCloseTo(0.5, 2)
    expect(p.elapsedRatio).toBeCloseTo(0.5, 2)
    expect(p.verdict).toBe('ok')
  })

  it('sinaliza ritmo acelerado quando comprometido passa muito do tempo decorrido', () => {
    const p = cyclePulse({ ...baseCycle, expensesTotal: 7500, leftoverWithPending: 2000 }, new Date(2026, 10, 5))
    expect(p.verdict).toBe('ahead')
  })

  it('sinaliza acima do previsto quando sobra é negativa', () => {
    const p = cyclePulse({ ...baseCycle, expensesTotal: 11000, leftoverWithPending: -1500 }, new Date(2026, 10, 20))
    expect(p.verdict).toBe('over')
    expect(p.spentFill).toBe(1)
  })

  it('usa a sobra com o saldo do ciclo anterior quando vem da API', () => {
    const cycle = { ...baseCycle, incomeTotal: 6135.11, pendingTotal: 0, expensesTotal: 6035.21, toPayTotal: 0, leftoverWithPending: 99.9, carryover: -99.9, leftoverWithCarryover: 0 }
    expect(effectiveCycleLeftover(cycle)).toBe(0)
    const p = cyclePulse(cycle, new Date(2026, 10, 28))
    expect(p.committed).toBeCloseTo(6135.11, 2)
    expect(p.verdict).not.toBe('over')
    expect(effectiveCycleLeftover(baseCycle)).toBe(5000)
  })
})

describe('buildUpcomingEvents', () => {
  it('combina faturas, contas a pagar e entradas ordenadas pela data', () => {
    const insts: BalanceInstitution[] = [
      {
        id: 'nu',
        name: 'Nubank',
        color: '#820ad1',
        logo: null,
        updatedAt: '2026-11-10T10:00:00Z',
        stale: false,
        total: 1000,
        shareOfTotal: 1,
        accounts: [],
        cards: [
          {
            id: 'c1',
            name: 'Ultravioleta',
            brand: 'Mastercard',
            last4: '1234',
            invoice: 2300,
            limit: 10000,
            available: 7700,
            used: 2300,
            usedRatio: 0.23,
            usageLevel: 'ok',
            closeDate: '2026-11-08',
            dueDate: '2026-11-12',
            daysToDue: 2,
            dueLevel: 'warning',
            minimumPayment: null,
            nextBillDue: null,
            nextClose: null,
            closeEstimated: false,
          },
        ],
      },
    ]
    const cycle: CurrentCycle = {
      ...baseCycle,
      toPay: [{ label: 'Aluguel', date: '2026-11-11', amount: 2500 }],
      pending: [{ label: 'Salário dia 15', date: '2026-11-15', amount: 4000 }],
    }
    const events = buildUpcomingEvents(insts, cycle, new Date(2026, 10, 10))
    expect(events.map((e) => e.kind)).toEqual(['bill', 'card', 'income'])
    expect(events[0].days).toBe(1)
    expect(events[1].to).toBe('/faturas?cartao=c1')
    expect(events[1].urgent).toBe(true)
  })

  it('formata contagem regressiva legível', () => {
    expect(formatCountdown(-2, '2026-11-08')).toBe('há 2d')
    expect(formatCountdown(0, '2026-11-10')).toBe('Hoje')
    expect(formatCountdown(1, '2026-11-11')).toBe('Amanhã')
    expect(formatCountdown(5, '2026-11-15')).toBe('em 5d')
    expect(formatCountdown(12, '2026-11-22')).toBe('22/11')
  })
})
