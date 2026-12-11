import { Link } from 'react-router'
import { formatBRL, formatMonthLong, formatPercent } from '../../../shared/lib/format'
import { daysLeftInCycle } from '../../../shared/lib/months'
import type { CurrentCycle } from '../api'
import { cyclePulse, effectiveCycleLeftover } from '../lib/pulse'
import { StaticMoney } from './Money'

/** Pulso do ciclo no Painel: barra de velocidade de gastos vs. linha de "Hoje" (estilo Copilot Money) + ritmo diário. */
export function CyclePaceCard({ cycle, hidden, now }: { cycle: CurrentCycle; hidden: boolean; now: Date }) {
  const days = daysLeftInCycle(now, cycle.endsOn)
  const leftover = effectiveCycleLeftover(cycle)
  const carry = cycle.carryover ?? 0
  const hasCarry = cycle.carryover != null && Math.abs(carry) >= 0.005
  const perDay = Math.max(0, leftover) / days
  const daysLabel = days === 1 ? 'último dia' : `${days}d restantes`
  const pulse = cyclePulse(cycle, now)

  return (
    <section className="bal-pace" aria-labelledby="bal-pace-title">
      <div className="bal-pace-head">
        <div>
          <h2 id="bal-pace-title">Pulso de {formatMonthLong(cycle.month)}</h2>
          <p className="bal-pace-value">
            <StaticMoney value={leftover} hidden={hidden} bad={leftover < -0.004} />
            <span className="bal-pace-sub">livre</span>
          </p>
          {hasCarry && !hidden && (
            <p className="bal-pace-sub">
              {carry > 0 ? `Inclui ${formatBRL(carry)} que sobrou do ciclo anterior` : `Desconta ${formatBRL(-carry)} do ciclo anterior`}
            </p>
          )}
        </div>
        {leftover >= -0.004 ? (
          <span className={`bal-pace-pill ${pulse.verdict === 'ahead' ? 'is-warn' : ''}`}>
            <strong>
              <StaticMoney value={perDay} hidden={hidden} />
            </strong>
            <span>/dia · {daysLabel}</span>
          </span>
        ) : (
          <span className="bal-pace-pill is-bad">Acima do previsto</span>
        )}
      </div>

      {pulse.totalIncome > 0 && (
        <div className="bal-pulse-box">
          <div
            className="bal-pulse-track"
            role="meter"
            aria-label="Comprometido das entradas do ciclo"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pulse.spentRatio * 100)}
            aria-valuetext={`${formatPercent(pulse.spentRatio)} comprometido · ${pulse.verdictLabel}`}
          >
            <div className={`bal-pulse-fill is-${pulse.verdict}`} style={{ width: `${pulse.spentFill * 100}%` }} />
            <span
              className="bal-pulse-today"
              style={{ left: `${pulse.elapsedRatio * 100}%` }}
              title={`Hoje (${Math.round(pulse.elapsedRatio * 100)}% do ciclo)`}
              aria-hidden="true"
            />
          </div>
          <div className="bal-pulse-meta">
            <span>
              Comprometido <strong>{formatPercent(pulse.spentRatio)}</strong> (
              <StaticMoney value={pulse.committed} hidden={hidden} />)
            </span>
            <span className={`bal-pulse-verdict is-${pulse.verdict}`}>{pulse.verdictLabel}</span>
          </div>
        </div>
      )}

      <div className="bal-pace-foot">
        <Link to="/mes" className="bal-pace-link">
          Abrir ciclo
        </Link>
        <Link to="/gastos" className="bal-pace-link">
          Ver gastos
        </Link>
        <Link to="/projecao" className="bal-pace-link is-primary">
          Simular →
        </Link>
      </div>
    </section>
  )
}
