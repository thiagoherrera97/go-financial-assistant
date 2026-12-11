import { lazy, Suspense, useId, useState, type ReactNode } from 'react'
import { type ChartRow, type Series } from '../lib/chart'
import { formatBRL } from '../lib/format'
import { trackEvent } from '../lib/tracking'

const LazyTrendChartCanvas = lazy(() => import('./TrendChartCanvas'))

interface Props {
  title: string
  series: Series[]
  /** Colunas comparam meses lado a lado; linhas e área mostram a tendência de períodos longos. */
  variant?: 'bars' | 'stack' | 'lines' | 'area'
  rows: ChartRow[]
  /** Dados antigos mantidos na tela enquanto os novos carregam. */
  stale: boolean
  /** Controles extras alinhados ao cabeçalho do gráfico (ex.: alternar 6m / 12m). */
  controls?: ReactNode
}

export function TrendChart({ title, series, variant = 'bars', rows, stale, controls }: Props) {
  const [asTable, setAsTable] = useState(false)
  const titleId = useId()

  function toggleTable() {
    setAsTable((prev) => {
      const next = !prev
      trackEvent('chart_table_toggle', undefined, next ? 1 : 0)
      return next
    })
  }

  return (
    <section className="card chart-card" aria-labelledby={titleId}>
      <div className="chart-head">
        <h2 className="chart-title" id={titleId}>
          {title}
        </h2>
        <div className="chart-head-actions">
          {controls}
          <button type="button" className="btn btn-small" aria-pressed={asTable} onClick={toggleTable}>
            {asTable ? 'Gráfico' : 'Tabela'}
          </button>
        </div>
      </div>
      {/* Uma série só não precisa de legenda: o título já diz o que está plotado. */}
      {series.length > 1 && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} aria-hidden="true" />
              {s.name}
            </span>
          ))}
        </div>
      )}

      <div className={`chart-body ${stale ? 'is-stale' : ''}`}>
        {asTable ? (
          <DataTable rows={rows} series={series} />
        ) : (
          <Suspense fallback={<div className="skel skel-chart" aria-busy="true" aria-label="Carregando gráfico" />}>
            <LazyTrendChartCanvas title={title} series={series} variant={variant} rows={rows} />
          </Suspense>
        )}
      </div>
    </section>
  )
}

function DataTable({ rows, series }: { rows: ChartRow[]; series: Series[] }) {
  return (
    <table className="data">
      <thead>
        <tr>
          <th scope="col">Mês</th>
          {series.map((s) => (
            <th scope="col" key={s.key}>
              {s.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.month}>
            <th scope="row">{r.label}</th>
            {series.map((s) => (
              <td key={s.key}>{r[s.key] === null ? '—' : formatBRL(Number(r[s.key]))}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
