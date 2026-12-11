import { ArrowRight } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import type { BreakdownItem } from '../../../shared/api/totals'
import { categoryVisual } from '../../../shared/lib/categoryVisual'
import { formatBRL, formatMonthShort, formatPercent } from '../../../shared/lib/format'
import { buildDonut } from '../lib/donut'

const RADIUS = 74
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** Rosca interativa (estilo Copilot Money / Revolut): toque em qualquer fatia ou chip para focar e abrir os lançamentos. */
export function CategoryDonut({ items, month, stale }: { items: BreakdownItem[]; month: string; stale: boolean }) {
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const donut = buildDonut(items, 6)
  if (donut.slices.length === 0) return null

  const active = donut.slices.find((s) => s.key === activeKey) ?? null
  const gap = donut.slices.length > 1 ? 4 : 0
  let cursor = 0
  const arcs = donut.slices.map((s) => {
    const rawLen = s.share * CIRCUMFERENCE
    const len = Math.max(2, rawLen - gap)
    const offset = -cursor
    cursor += rawLen
    const color = s.aggregated ? 'var(--cat-other)' : categoryVisual(s.key).color
    return { ...s, len, offset, color }
  })

  return (
    <div className={`donut-wrap chart-body ${stale ? 'is-stale' : ''}`}>
      <div className="donut-stage">
        <svg viewBox="0 0 200 200" className="donut-svg" role="img" aria-label={`Distribuição dos gastos de ${formatMonthShort(month)}`}>
          <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--surface-2)" strokeWidth="18" />
          <g transform="rotate(-90 100 100)">
            {arcs.map((a) => {
              const isSelected = active?.key === a.key
              const isDimmed = active !== null && !isSelected
              return (
                <circle
                  key={a.key}
                  cx="100"
                  cy="100"
                  r={RADIUS}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={isSelected ? 22 : 18}
                  strokeDasharray={`${a.len} ${CIRCUMFERENCE}`}
                  strokeDashoffset={a.offset}
                  className={`donut-arc ${isSelected ? 'is-selected' : ''} ${isDimmed ? 'is-dimmed' : ''}`}
                  onClick={() => setActiveKey((prev) => (prev === a.key ? null : a.key))}
                />
              )
            })}
          </g>
        </svg>

        <div className="donut-center">
          <span className="donut-center-label">{active ? active.label : `Total · ${formatMonthShort(month)}`}</span>
          <strong className="donut-center-value">{formatBRL(active ? active.total : donut.total)}</strong>
          <span className="donut-center-sub">
            {active ? formatPercent(active.share) : `${donut.count} ${donut.count === 1 ? 'categoria' : 'categorias'}`}
          </span>
        </div>
      </div>

      <div className="donut-side">
        <div className="donut-chips" role="group" aria-label="Destacar categoria no gráfico">
          {arcs.map((a) => {
            const selected = active?.key === a.key
            return (
              <button
                key={a.key}
                type="button"
                aria-pressed={selected}
                className={`donut-chip ${selected ? 'is-active' : ''}`}
                style={{ '--slice-c': a.color } as CSSProperties}
                onClick={() => setActiveKey((prev) => (prev === a.key ? null : a.key))}
              >
                <span className="donut-dot" aria-hidden="true" />
                <span className="donut-chip-name">{a.label}</span>
                <span className="donut-chip-pct">{formatPercent(a.share)}</span>
              </button>
            )
          })}
        </div>

        {active && !active.aggregated && (
          <Link
            to={`/transacoes?mes=${month}&tipo=EXPENSE&categoria=${encodeURIComponent(active.key)}&vista=lista`}
            className="donut-cta"
          >
            Ver lançamentos de {active.label} <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  )
}
