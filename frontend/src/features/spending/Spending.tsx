import './styles.css'
import { MonthFilter } from '../../shared/components/MonthFilter'
import { QueryState } from '../../shared/components/QueryState'
import { RankedBars } from '../../shared/components/RankedBars'
import { formatMonthTitle } from '../../shared/lib/format'
import { useMonth } from '../../shared/lib/useMonth'
import { useBreakdown } from '../../shared/api/totals'
import type { BreakdownBy } from '../../shared/api/totals'
import { CategoryDonut } from './components/CategoryDonut'
import { EssentialSplit } from './components/EssentialSplit'

const SECTIONS: { by: BreakdownBy; title: string }[] = [
  { by: 'category', title: 'Por categoria' },
  { by: 'payment_method', title: 'Por forma de pagamento' },
  { by: 'account', title: 'Por conta ou cartão' },
]

export default function Spending() {
  const { month, setMonth, now } = useMonth()
  return (
    <>
      <h1 className="page-title">Gastos de {formatMonthTitle(month)}</h1>
      <MonthFilter month={month} now={now} onChange={setMonth} />
      <EssentialSplit month={month} />
      <div className="grid-2">
        {SECTIONS.map((s) => (
          <Section key={s.by} month={month} {...s} />
        ))}
      </div>
    </>
  )
}

const FILTER_PARAM: Record<BreakdownBy, string> = {
  category: 'categoria',
  payment_method: 'forma',
  account: 'conta',
}

function Section({ month, by, title }: { month: string; by: BreakdownBy; title: string }) {
  const query = useBreakdown(month, by)
  const param = FILTER_PARAM[by]
  return (
    <section className="card" aria-labelledby={`h-${by}`}>
      <h2 className="chart-title" id={`h-${by}`}>
        {title}
      </h2>
      <QueryState query={query}>
        {(items) => (
          <>
            {by === 'category' && <CategoryDonut items={items} month={month} stale={query.isPlaceholderData} />}
            <RankedBars
              items={items}
              stale={query.isPlaceholderData}
              categories={by === 'category'}
              linkFor={(item) => `/transacoes?mes=${month}&tipo=EXPENSE&${param}=${encodeURIComponent(item.key)}&vista=lista`}
            />
          </>
        )}
      </QueryState>
    </section>
  )
}
