import './styles.css'
import { ArrowLeftRight, ChartPie, ChevronRight, CircleAlert, CircleCheck, Clock, CreditCard, Search, X } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CategoryChip } from '../../shared/components/CategoryChip'
import { QueryState } from '../../shared/components/QueryState'
import { StatTile } from '../../shared/components/StatTile'
import { categoryVisual } from '../../shared/lib/categoryVisual'
import { cleanLabel, installmentOf } from '../../shared/lib/labels'
import { formatBRL, formatPercent, shortDay } from '../../shared/lib/format'
import { useBillLines, useCardBills, type BillLine, type CardBill, type CardWithBills } from './api'
import {
  billCheck,
  billMonth,
  dayMonth,
  filterBillLines,
  ORIGIN_LABEL,
  pickBill,
  pickDefaultCard,
  STATE_LABEL,
  summarizeBillLines,
  type BillLineFilter,
} from './lib/bills'

/** A fatura de cada cartão, só ela: visual estilo cartão metálico, composição por categoria, filtros rápidos e conferência. */
export default function CardBills() {
  const cards = useCardBills()
  const [params, setParams] = useSearchParams()
  const set = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === null) next.delete(key)
        else next.set(key, value)
        if (key === 'cartao') next.delete('fatura')
        return next
      },
      { replace: true },
    )

  return (
    <>
      <h1 className="page-title">Faturas do cartão</h1>
      <QueryState query={cards}>
        {({ cards: list }) => {
          if (list.length === 0) return <p className="state">Nenhum cartão de crédito conectado.</p>
          const card = list.find((c) => c.id === params.get('cartao')) ?? pickDefaultCard(list) ?? list[0]
          return (
            <>
              {list.length > 1 && (
                <div className="filters cb-cards-bar" role="group" aria-label="Cartão">
                  {list.map((c) => (
                    <button key={c.id} type="button" className="btn" aria-pressed={c.id === card.id} onClick={() => set('cartao', c.id)}>
                      <CreditCard size={14} aria-hidden="true" />
                      {c.name}
                      {c.last4 && ` · ${c.last4}`}
                    </button>
                  ))}
                </div>
              )}
              <CardView key={card.id} card={card} wanted={params.get('fatura')} onPick={(due) => set('fatura', due)} />
            </>
          )
        }}
      </QueryState>
    </>
  )
}

function CardView({ card, wanted, onPick }: { card: CardWithBills; wanted: string | null; onPick: (due: string) => void }) {
  const i = pickBill(card.bills, wanted)
  if (i < 0) return <p className="state">Nenhuma compra com fatura neste cartão ainda.</p>
  const bill = card.bills[i]
  const prev = card.bills[i - 1]
  const next = card.bills[i + 1]
  return (
    <>
      <div className="filters cb-nav" role="group" aria-label="Fatura">
        <button type="button" className="btn" aria-label="Fatura anterior" disabled={!prev} onClick={() => prev && onPick(prev.due)}>
          ←
        </button>
        <select aria-label="Fatura" value={bill.due} onChange={(e) => onPick(e.target.value)}>
          {card.bills.map((b) => (
            <option key={b.due} value={b.due}>
              {billMonth(b.due)} · vence {dayMonth(b.due)} · {STATE_LABEL[b.state]}
            </option>
          ))}
        </select>
        <button type="button" className="btn" aria-label="Próxima fatura" disabled={!next} onClick={() => next && onPick(next.due)}>
          →
        </button>
      </div>
      <BillHero card={card} bill={bill} first={i === 0} />
      <BillLines key={`${card.id}:${bill.due}`} cardId={card.id} bill={bill} />
    </>
  )
}

function BillHero({ card, bill, first }: { card: CardWithBills; bill: CardBill; first: boolean }) {
  const check = billCheck(bill, first)
  const Icon = check.tone === 'good' ? CircleCheck : check.tone === 'bad' ? CircleAlert : Clock
  const closed = bill.bankTotal !== null
  const heroTotal = closed ? bill.bankTotal! : bill.total

  return (
    <>
      <section className="cb-hero" aria-label={`Fatura de ${billMonth(bill.due)} do cartão ${card.name}`}>
        <div className="cb-hero-top">
          <div className="cb-hero-card-id">
            <CreditCard size={16} aria-hidden="true" />
            <strong>{card.name}</strong>
            {card.last4 && <span className="cb-hero-last4">•••• {card.last4}</span>}
          </div>
          <span className={`cb-state-pill is-${bill.state.toLowerCase()}`}>{STATE_LABEL[bill.state]}</span>
        </div>

        <p className="cb-hero-eyebrow">{closed ? 'Cobrado pelo banco' : 'Total até agora'}</p>
        <p className="cb-hero-total">{formatBRL(heroTotal)}</p>
        <p className="cb-hero-due">
          Vence em <strong>{shortDay(bill.due)}</strong> · {bill.count} {bill.count === 1 ? 'lançamento' : 'lançamentos'}
          {bill.forecast !== 0 && ` · ${formatBRL(bill.forecast)} previstos`}
        </p>

        <div className="cb-hero-actions">
          <Link to={`/transacoes?conta=${card.id}&vista=lista`} className="cb-hero-cta">
            <ArrowLeftRight size={14} aria-hidden="true" /> Ver transações do cartão →
          </Link>
          <Link to="/gastos" className="cb-hero-cta is-ghost">
            <ChartPie size={14} aria-hidden="true" /> Gastos por categoria
          </Link>
        </div>
      </section>

      <div className="tiles section-gap">
        <StatTile
          label="Lançamentos no app"
          value={formatBRL(bill.known)}
          to={`/transacoes?conta=${card.id}&vista=lista`}
          note={bill.forecast !== 0 ? `${formatBRL(bill.detailed)} no banco + ${formatBRL(bill.forecast)} previstos` : 'Todos já lançados'}
        />
        {closed ? (
          <StatTile
            label="Diferença"
            value={bill.difference === 0 ? 'Nenhuma' : formatBRL(bill.difference)}
            tone={bill.difference === 0 ? 'good' : first ? undefined : 'bad'}
            note={bill.difference === 0 ? 'bate com o banco' : 'banco menos lançamentos'}
          />
        ) : (
          <StatTile label="Saldo devedor total" value={formatBRL(card.bankBalance)} note="inclui parcelas futuras" />
        )}
      </div>

      <p className={`cb-check is-${check.tone}`} role="note">
        <Icon size={18} aria-hidden="true" />
        <span>
          <strong>{check.title}</strong> {check.detail}
        </span>
      </p>
    </>
  )
}

function BillLines({ cardId, bill }: { cardId: string; bill: CardBill }) {
  const lines = useBillLines(cardId, bill.due)
  const [filter, setFilter] = useState<BillLineFilter>('all')
  const [pickedCat, setPickedCat] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  return (
    <section className="bill-section" aria-labelledby="cb-lines-title">
      <QueryState query={lines}>
        {({ lines: items }) => {
          if (items.length === 0) return <p className="state">Nenhuma compra nesta fatura.</p>
          const summary = summarizeBillLines(items)
          const visible = filterBillLines(items, filter, search, pickedCat)

          return (
            <>
              {summary.categories.length > 0 && (
                <div className="card cb-mix" aria-label="Composição da fatura por categoria">
                  <div className="cb-mix-head">
                    <span>Composição desta fatura</span>
                    {pickedCat && (
                      <button type="button" className="cb-mix-clear" onClick={() => setPickedCat(null)}>
                        <X size={12} aria-hidden="true" /> Mostrar todas
                      </button>
                    )}
                  </div>
                  <div className="cb-mix-bar" role="presentation">
                    {summary.categories.map((c) => {
                      const active = pickedCat === c.key
                      const dimmed = pickedCat !== null && !active
                      return (
                        <button
                          key={c.key}
                          type="button"
                          className={`cb-mix-seg ${active ? 'is-active' : ''} ${dimmed ? 'is-dimmed' : ''}`}
                          style={{ width: `${Math.max(c.share * 100, 2)}%`, background: categoryVisual(c.key).color }}
                          title={`${c.label}: ${formatBRL(c.total)} (${formatPercent(c.share)})`}
                          aria-label={`Filtrar por ${c.label} (${formatPercent(c.share)})`}
                          onClick={() => setPickedCat((prev) => (prev === c.key ? null : c.key))}
                        />
                      )
                    })}
                  </div>
                  <div className="cb-mix-chips">
                    {summary.categories.slice(0, 6).map((c) => {
                      const active = pickedCat === c.key
                      return (
                        <button
                          key={c.key}
                          type="button"
                          aria-pressed={active}
                          className={`cb-mix-chip ${active ? 'is-active' : ''}`}
                          style={{ '--mix-c': categoryVisual(c.key).color } as CSSProperties}
                          onClick={() => setPickedCat((prev) => (prev === c.key ? null : c.key))}
                        >
                          <i aria-hidden="true" />
                          <span>{c.label}</span>
                          <strong>{formatPercent(c.share)}</strong>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="cb-list-head">
                <h2 className="bill-head" id="cb-lines-title">
                  Compras de {billMonth(bill.due)} <span className="count">{visible.length}</span>
                </h2>
                <label className="cb-search">
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    value={search}
                    placeholder="Buscar na fatura…"
                    aria-label="Buscar compra na fatura"
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
              </div>

              <div className="quick-chips cb-quick" role="group" aria-label="Filtrar compras da fatura">
                <button
                  type="button"
                  className={`quick-chip ${filter === 'all' ? 'is-active' : ''}`}
                  aria-pressed={filter === 'all'}
                  onClick={() => setFilter('all')}
                >
                  Todas ({items.length})
                </button>
                {summary.installmentCount > 0 && (
                  <button
                    type="button"
                    className={`quick-chip ${filter === 'installment' ? 'is-active' : ''}`}
                    aria-pressed={filter === 'installment'}
                    onClick={() => setFilter(filter === 'installment' ? 'all' : 'installment')}
                  >
                    Parceladas ({summary.installmentCount}) · {formatBRL(summary.installmentTotal)}
                  </button>
                )}
                {summary.singleCount > 0 && (
                  <button
                    type="button"
                    className={`quick-chip ${filter === 'single' ? 'is-active' : ''}`}
                    aria-pressed={filter === 'single'}
                    onClick={() => setFilter(filter === 'single' ? 'all' : 'single')}
                  >
                    À vista ({summary.singleCount}) · {formatBRL(summary.singleTotal)}
                  </button>
                )}
                {summary.refundCount > 0 && (
                  <button
                    type="button"
                    className={`quick-chip ${filter === 'refund' ? 'is-active' : ''}`}
                    aria-pressed={filter === 'refund'}
                    onClick={() => setFilter(filter === 'refund' ? 'all' : 'refund')}
                  >
                    Estornos ({summary.refundCount})
                  </button>
                )}
                {summary.forecastCount > 0 && (
                  <button
                    type="button"
                    className={`quick-chip ${filter === 'forecast' ? 'is-active' : ''}`}
                    aria-pressed={filter === 'forecast'}
                    onClick={() => setFilter(filter === 'forecast' ? 'all' : 'forecast')}
                  >
                    Previstas ({summary.forecastCount})
                  </button>
                )}
              </div>

              {visible.length === 0 ? (
                <p className="state">Nenhuma compra com esse filtro nesta fatura.</p>
              ) : (
                <ul className="cb-list">
                  {visible.map((l) => (
                    <BillLineRow key={l.id} l={l} cardId={cardId} />
                  ))}
                </ul>
              )}
            </>
          )
        }}
      </QueryState>
    </section>
  )
}

function BillLineRow({ l, cardId }: { l: BillLine; cardId: string }) {
  const tag = ORIGIN_LABEL[l.origin]
  const parcel = installmentOf(l.description)
  const label = cleanLabel(l.description)
  const href =
    l.origin !== 'GAP' && label
      ? `/transacoes?mes=todos&conta=${cardId}&q=${encodeURIComponent(label)}&vista=lista`
      : null
  const rowContent = (
    <>
      <CategoryChip category={l.category} size={16} />
      <span className="cb-name">
        <strong>{l.note || label || '—'}</strong>
        <span className="bill-meta">
          {l.origin !== 'GAP' && shortDay(l.purchaseDate ?? l.date)}
          {parcel && ` · parcela ${parcel}`}
          {l.origin !== 'GAP' && ` · ${l.categoryLabel}`}
          {l.pending && ' · pendente'}
          {l.note && ` · no extrato: ${label || '—'}`}
        </span>
      </span>
      {tag && <span className="cb-tag">{tag}</span>}
      <span className={`bill-amount ${l.amount < 0 ? 'is-refund' : ''}`}>
        {formatBRL(l.amount)}
        {href && <ChevronRight size={14} className="cb-chevron" aria-hidden="true" />}
      </span>
    </>
  )
  return (
    <li className={`cb-row is-${l.origin.toLowerCase()} ${href ? 'is-clickable' : ''}`}>
      {href ? (
        <Link to={href} className="cb-row-link">
          {rowContent}
        </Link>
      ) : (
        rowContent
      )}
    </li>
  )
}
