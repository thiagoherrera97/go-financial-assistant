import './styles.css'
import { ArrowLeftRight, Landmark, TrendingUp } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { MonthFilter } from '../../shared/components/MonthFilter'
import { QueryState } from '../../shared/components/QueryState'
import { RankedBars } from '../../shared/components/RankedBars'
import { StatTile } from '../../shared/components/StatTile'
import { TrendChart } from '../../shared/components/TrendChart'
import { knownMonths } from '../../shared/lib/chart'
import { APPLIED_REDEEMED, CUMULATIVE, PORTFOLIO, toInvestmentRows, toPortfolioRows } from './lib/chart'
import { formatBRL, formatMonthLong, formatMonthTitle, formatPercent } from '../../shared/lib/format'
import { summarizeInvestments } from './lib/investments'
import { groupPositions } from './lib/portfolio'
import { shiftMonth } from '../../shared/lib/months'
import { useMonth } from '../../shared/lib/useMonth'
import { useInvestments, usePortfolio, usePortfolioHistory } from './api'

const RANGES = [6, 12, 24]
const ALLOC_COLORS = ['#34d399', '#60a5fa', '#a78bfa', '#fbbf24', '#f472b6', '#94a3b8']

export default function Investments() {
  const { month, setMonth, now } = useMonth()
  const [params, setParams] = useSearchParams()
  const requested = Number(params.get('meses'))
  const defaultMonths = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches ? 6 : 12
  const months = RANGES.includes(requested) ? requested : defaultMonths
  const from = shiftMonth(month, -(months - 1))
  const query = useInvestments(from, month)
  const portfolio = usePortfolio()
  const history = usePortfolioHistory(from, month)

  return (
    <>
      <h1 className="page-title">Investimentos até {formatMonthTitle(month)}</h1>
      <MonthFilter month={month} now={now} onChange={setMonth} />
      <div className="filters" role="group" aria-label="Período">
        {RANGES.map((n) => (
          <button
            key={n}
            type="button"
            className="btn"
            aria-pressed={months === n}
            onClick={() =>
              setParams((prev) => {
                const next = new URLSearchParams(prev)
                next.set('meses', String(n))
                return next
              })
            }
          >
            {n} meses
          </button>
        ))}
      </div>

      <h2 className="section-title">Patrimônio investido</h2>
      <QueryState query={portfolio}>
        {(p) => {
          const groups = groupPositions(p.positions)
          return groups.length === 0 ? (
            <p className="state">
              Nenhuma posição de investimento sincronizada. Conecte uma instituição com investimentos no Open Finance (veja o
              README).
            </p>
          ) : (
            <>
              <section className="inv-hero" aria-label="Resumo do patrimônio investido">
                <div className="inv-hero-top">
                  <span className="inv-hero-eyebrow">Saldo líquido investido</span>
                  <span className="inv-hero-pill">
                    <TrendingUp size={13} aria-hidden="true" /> {groups.length} {groups.length === 1 ? 'produto' : 'produtos'}
                  </span>
                </div>
                <p className="inv-hero-value">{formatBRL(p.total)}</p>
                <p className="inv-hero-sub">Valores líquidos de impostos informados pelas instituições conectadas.</p>

                {p.total > 0 && p.byType.length > 0 && (
                  <>
                    <div className="inv-alloc-bar" role="presentation">
                      {p.byType.map((t, i) => (
                        <span
                          key={t.key}
                          style={{
                            width: `${Math.max((t.total / p.total) * 100, 2)}%`,
                            background: ALLOC_COLORS[i % ALLOC_COLORS.length],
                          }}
                          title={`${t.label}: ${formatBRL(t.total)} (${formatPercent(t.total / p.total)})`}
                        />
                      ))}
                    </div>
                    <ul className="inv-alloc-legend">
                      {p.byType.map((t, i) => (
                        <li key={t.key}>
                          <i style={{ background: ALLOC_COLORS[i % ALLOC_COLORS.length] }} aria-hidden="true" />
                          <span>{t.label}</span>
                          <small>{formatPercent(t.total / p.total)}</small>
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                <div className="inv-hero-actions">
                  <Link to={`/transacoes?mes=${month}&categoria=INVESTMENT&vista=lista`} className="inv-hero-cta">
                    <ArrowLeftRight size={14} aria-hidden="true" /> Ver aportes no extrato →
                  </Link>
                  <Link to="/" className="inv-hero-cta is-ghost">
                    <Landmark size={14} aria-hidden="true" /> Voltar ao Painel
                  </Link>
                </div>
              </section>

              <div className="grid-2 section-gap">
                <section className="card" aria-labelledby="h-type">
                  <h2 className="chart-title" id="h-type">
                    Por tipo
                  </h2>
                  <RankedBars items={p.byType} stale={false} empty="Sem posições." />
                </section>
                <section className="card" aria-labelledby="h-pos">
                  <h2 className="chart-title" id="h-pos">
                    Posições
                  </h2>
                  <div className="table-scroll">
                    <table className="data tx">
                      <thead>
                        <tr>
                          <th scope="col">Produto</th>
                          <th scope="col">Saldo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groups.map((g) => (
                          <tr key={g.key}>
                            <td className="left">
                              {g.name}
                              {p.total > 0 && <span className="inv-share-badge">{formatPercent(g.balance / p.total)}</span>}
                              <span className="tx-meta always">
                                {[g.typeLabel, g.subtype, g.count > 1 ? `${g.count} aplicações` : ''].filter(Boolean).join(' · ')}
                              </span>
                            </td>
                            <td className="amount">{formatBRL(g.balance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
              <QueryState query={history}>
                {(h) => {
                  const rows = toPortfolioRows(h)
                  if (knownMonths(rows, 'balance') + knownMonths(rows, 'estimated') === 0) return null
                  const firstExact = rows.find((r) => r.balance !== null)
                  const hasEstimate = knownMonths(rows, 'estimated') > 0
                  return (
                    <>
                      <TrendChart title="Saldo ao longo do tempo" series={hasEstimate ? PORTFOLIO : PORTFOLIO.slice(0, 1)} variant="area" rows={rows} stale={history.isPlaceholderData} />
                      <p className="notice" role="note">
                        <span aria-hidden="true">ⓘ</span>{' '}
                        {hasEstimate && firstExact ? (
                          <>
                            Os meses anteriores a {formatMonthLong(firstExact.month)} são uma <strong>estimativa</strong>: foram reconstruídos
                            a partir das aplicações e resgates de cada produto e não descontam os rendimentos do período, então tendem a ficar
                            um pouco acima do real. De {formatMonthLong(firstExact.month)} em diante, o valor é o saldo exato informado pelo
                            banco (a partir da conexão com o Pluggy).
                          </>
                        ) : (
                          <>O saldo exato começa na primeira sincronização com o banco: o Pluggy não informa saldos passados.</>
                        )}
                      </p>
                    </>
                  )
                }}
              </QueryState>
            </>
          )
        }}
      </QueryState>

      <h2 className="section-title">Aplicações e resgates</h2>
      <QueryState query={query}>
        {(data) => {
          const stale = query.isPlaceholderData
          // A API só devolve meses a partir do primeiro lançamento de investimento.
          if (data.length === 0) {
            return (
              <p className="state">
                Nenhuma aplicação ou resgate registrado até este mês. Aplicações e resgates do Open Finance (ou registrados no chat)
                aparecem aqui.
              </p>
            )
          }
          const s = summarizeInvestments(data)
          const rows = toInvestmentRows(data)
          return (
            <>
              <div className={`tiles chart-body ${stale ? 'is-stale' : ''}`}>
                <StatTile
                  label="Aplicado no período"
                  to={`/transacoes?mes=${month}&categoria=INVESTMENT&vista=lista`}
                  value={formatBRL(s.applied)}
                />
                <StatTile
                  label="Resgatado no período"
                  to={`/transacoes?mes=${month}&categoria=INVESTMENT&vista=lista`}
                  value={formatBRL(s.redeemed)}
                />
                <StatTile label="Líquido no período" value={formatBRL(s.net)} note="Aplicado − resgatado" />
                <StatTile label="Líquido acumulado" value={formatBRL(s.cumulative)} note="Desde o primeiro lançamento" />
              </div>
              <TrendChart title="Aplicado e resgatado por mês" series={APPLIED_REDEEMED} rows={rows} stale={stale} />
              <TrendChart title="Líquido acumulado" series={CUMULATIVE} variant="area" rows={rows} stale={stale} />
            </>
          )
        }}
      </QueryState>
    </>
  )
}
