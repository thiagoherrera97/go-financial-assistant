import { Link } from 'react-router'
import { formatBRL, formatPercent } from '../../../shared/lib/format'
import type { MonthSheet } from '../api'
import { cycleFlowParts } from '../lib/month'

/** Barra visual de fluxo de caixa do ciclo: mostra para onde cada fatia da renda está indo com atalhos clicáveis. */
export function CycleFlowBar({ sheet }: { sheet: MonthSheet }) {
  const { segments, overBudget } = cycleFlowParts(sheet)
  if (segments.length === 0) return null

  return (
    <section className="card sheet-flow section-gap" aria-labelledby="sheet-flow-title">
      <div className="sheet-flow-head">
        <h2 id="sheet-flow-title">Destino das entradas</h2>
        {overBudget && <span className="sheet-flow-warn">Saídas acima das entradas</span>}
      </div>
      <div className="sheet-flow-bar" role="presentation">
        {segments.map((seg) => (
          <Link
            key={seg.key}
            to={seg.to}
            className="sheet-flow-seg"
            style={{ width: `${Math.max(seg.share * 100, 2)}%`, background: seg.color }}
            title={`${seg.label}: ${formatBRL(seg.amount)} (${formatPercent(seg.share)})`}
            aria-label={`${seg.label}: ${formatBRL(seg.amount)} (${formatPercent(seg.share)})`}
          />
        ))}
      </div>
      <ul className="sheet-flow-legend">
        {segments.map((seg) => (
          <li key={seg.key}>
            <Link to={seg.to} className="sheet-flow-chip">
              <i style={{ background: seg.color }} aria-hidden="true" />
              <span>{seg.label}</span>
              <strong className="sheet-amount">{formatBRL(seg.amount)}</strong>
              <small>{formatPercent(seg.share)}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
