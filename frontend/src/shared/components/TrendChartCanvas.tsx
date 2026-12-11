import { useId } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { TooltipContentProps } from 'recharts'
import { knownMonths, type ChartRow, type Series } from '../lib/chart'
import { formatBRL, formatBRLCompact, formatMonthLong } from '../lib/format'

const MARGIN = { top: 10, right: 8, bottom: 0, left: -6 }

export interface TrendChartCanvasProps {
  title: string
  series: Series[]
  variant: 'bars' | 'stack' | 'lines' | 'area'
  rows: ChartRow[]
}

export default function TrendChartCanvas({ title, series, variant, rows }: TrendChartCanvasProps) {
  const uid = useId().replace(/:/g, '')
  const gradId = (key: string) => `g-${uid}-${key}`

  const defs = (
    <defs key="defs">
      {series.map((s) => (
        <linearGradient key={s.key} id={gradId(s.key)} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={s.color} stopOpacity={variant === 'area' ? 0.34 : 1} />
          <stop offset="100%" stopColor={s.color} stopOpacity={variant === 'area' ? 0.02 : 0.68} />
        </linearGradient>
      ))}
    </defs>
  )

  const axes = [
    <CartesianGrid key="grid" vertical={false} stroke="var(--grid)" strokeDasharray="3 4" />,
    <XAxis key="x" dataKey="label" tickLine={false} axisLine={false} dy={6} tick={{ fill: 'var(--text-muted)', fontSize: 11.5 }} />,
    <YAxis key="y" tickFormatter={formatBRLCompact} tickLine={false} axisLine={false} width={66} tick={{ fill: 'var(--text-muted)', fontSize: 11.5 }} />,
    <Tooltip
      key="tip"
      content={(props) => <ChartTooltip {...props} series={series} />}
      cursor={variant === 'bars' || variant === 'stack' ? { fill: 'var(--accent-soft)', radius: 8 } : { stroke: 'var(--axis)', strokeDasharray: '3 3' }}
    />,
  ]
  const activeDot = { r: 5, stroke: 'var(--surface)', strokeWidth: 2.5 }
  // Com um único ponto não há linha para ver: mostra o ponto.
  const dotFor = (key: string) => (knownMonths(rows, key) === 1 ? { r: 4, stroke: 'var(--surface)', strokeWidth: 2 } : false)

  return (
    <div role="img" aria-label={`${title}; use 'Tabela' para os valores`}>
      <ResponsiveContainer width="100%" height={280}>
        {variant === 'bars' ? (
          <BarChart data={rows} margin={MARGIN} barGap={3} barCategoryGap="22%">
            {defs}
            {axes}
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} fill={`url(#${gradId(s.key)})`} maxBarSize={22} radius={[7, 7, 2, 2]} />
            ))}
          </BarChart>
        ) : variant === 'stack' ? (
          <BarChart data={rows} margin={MARGIN} barCategoryGap="22%">
            {axes}
            {/* O vão de 2px na cor da superfície separa os segmentos empilhados. */}
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} stackId="stack" fill={s.color} stroke="var(--surface)" strokeWidth={2} maxBarSize={26} radius={[4, 4, 4, 4]} />
            ))}
          </BarChart>
        ) : variant === 'lines' ? (
          <LineChart data={rows} margin={MARGIN}>
            {axes}
            {series.map((s) => (
              <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" dot={dotFor(s.key)} activeDot={activeDot} />
            ))}
          </LineChart>
        ) : (
          <AreaChart data={rows} margin={MARGIN}>
            {defs}
            {axes}
            {series.map((s) => (
              <Area key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.5} fill={`url(#${gradId(s.key)})`} dot={dotFor(s.key)} activeDot={activeDot} />
            ))}
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}

// React escapa o texto: nomes e valores vindos da API nunca entram como HTML.
function ChartTooltip({ active, payload, series }: TooltipContentProps & { series: Series[] }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload as ChartRow
  const secondary = new Set(series.filter((s) => s.secondary).map((s) => s.key))
  const hasPrimary = series.some((s) => !s.secondary && row[s.key] !== null && row[s.key] !== undefined)
  return (
    <div className="tooltip">
      <p className="tooltip-title">{formatMonthLong(row.month)}</p>
      {payload
        .filter((p) => p.value !== null && p.value !== undefined && !(hasPrimary && secondary.has(String(p.dataKey))))
        .map((p) => (
          <div className="tooltip-row" key={String(p.dataKey)}>
            <i style={{ borderColor: p.color }} aria-hidden="true" />
            <strong>{formatBRL(Number(p.value))}</strong>
            <span>{p.name}</span>
          </div>
        ))}
    </div>
  )
}
