import { Link } from 'react-router'
import { formatMonthLong } from '../../../shared/lib/format'
import { daysLeftInCycle } from '../../../shared/lib/months'
import type { CurrentCycle } from '../api'
import { StaticMoney } from './Money'

/** Resumo rápido no Painel de quanto ainda cabe gastar no ciclo atual, com ritmo diário e atalho para a Projeção. */
export function CyclePaceCard({ cycle, hidden, now }: { cycle: CurrentCycle; hidden: boolean; now: Date }) {
  const days = daysLeftInCycle(now, cycle.endsOn)
  const leftover = cycle.leftoverWithPending
  const perDay = Math.max(0, leftover) / days
  const daysLabel = days === 1 ? 'no último dia do ciclo' : `nos ${days} dias restantes`

  return (
    <section className="bal-pace" aria-labelledby="bal-pace-title">
      <div className="bal-pace-head">
        <div>
          <h2 id="bal-pace-title">Livre no ciclo de {formatMonthLong(cycle.month)}</h2>
          <p className="bal-pace-sub">
            {leftover >= 0 ? (
              <>
                Cerca de <strong><StaticMoney value={perDay} hidden={hidden} /></strong>/dia {daysLabel}
              </>
            ) : (
              <>Passou do previsto considerando o que ainda entra e sai no ciclo</>
            )}
          </p>
        </div>
        <p className="bal-pace-value">
          <StaticMoney value={leftover} hidden={hidden} bad={leftover < 0} />
        </p>
      </div>
      <div className="bal-pace-foot">
        <Link to="/mes" className="bal-pace-link">
          Ver ciclo
        </Link>
        <Link to="/projecao" className="bal-pace-link">
          Simular e abater dívida →
        </Link>
      </div>
    </section>
  )
}
