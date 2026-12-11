import './styles.css'
import type { ReactNode } from 'react'
import { CreditCard } from 'lucide-react'
import { Link } from 'react-router'
import { MonthFilter } from '../../shared/components/MonthFilter'
import { QueryState } from '../../shared/components/QueryState'
import { StatTile } from '../../shared/components/StatTile'
import { CycleFlowBar } from './components/CycleFlowBar'
import { formatBRL, formatMonthTitle, shortDay } from '../../shared/lib/format'
import { daysLeftInCycle } from '../../shared/lib/months'
import { useMonth } from '../../shared/lib/useMonth'
import { cardNotes, formatCycle, leftoverLabel, sheetLeftover } from './lib/month'
import { useMonthSheet } from './api'
import { signTone, type SignTone } from '../../shared/lib/tone'
import type { SheetItem } from './api'

function Head({ it }: { it: SheetItem }) {
  return (
    <>
      <span className="sheet-label">
        {it.label}
        {it.count > 1 && <span className="sheet-meta"> · {it.count}×</span>}
        {it.pending && <span className="sheet-meta"> · pendente</span>}
      </span>
      <span className="sheet-amount">{formatBRL(it.amount)}</span>
    </>
  )
}

/** Linhas da planilha. Com mais de um lançamento (ou nota), a linha abre e mostra cada um, com a nota. */
function Rows({ items, empty }: { items: SheetItem[]; empty: string }) {
  if (items.length === 0) return <p className="sheet-empty">{empty}</p>
  return (
    <ul className="sheet-rows">
      {items.map((it) => {
        const single = it.lines.length === 1 ? it.lines[0] : null
        if (single || it.lines.length === 0) {
          return (
            <li key={it.label}>
              <div className="sheet-line">
                <Head it={it} />
              </div>
              {single?.note && <p className="sheet-note">{single.note}</p>}
            </li>
          )
        }
        const notes = it.lines.filter((l) => l.note).length
        return (
          <li key={it.label}>
            <details>
              <summary className="sheet-line">
                <Head it={it} />
              </summary>
              {notes > 0 && <span className="sheet-meta">{notes === 1 ? '1 nota' : `${notes} notas`}</span>}
              <ul className="sheet-detail">
                {it.lines.map((l, i) => (
                  <li key={`${l.date}-${l.label}-${i}`}>
                    <div className="sheet-line">
                      <span className="sheet-label">
                        <span className="sheet-meta">{l.date.slice(8, 10)}/{l.date.slice(5, 7)}</span> {l.label}
                      </span>
                      <span className="sheet-amount">{formatBRL(l.amount)}</span>
                    </div>
                    {l.note && <p className="sheet-note">{l.note}</p>}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        )
      })}
    </ul>
  )
}

/** Previstas do ciclo (a receber ou a pagar): ainda não caíram no banco. */
function PendingRows({ title, items }: { title: string; items: { label: string; date: string; amount: number }[] }) {
  return (
    <>
      <h3 className="sheet-sub">{title}</h3>
      <ul className="sheet-rows">
        {items.map((p) => (
          <li key={`${p.label}-${p.date}`} className="is-pending">
            <span className="sheet-label">
              {p.label}
              <span className="sheet-meta"> · {title === 'A pagar' ? 'sai' : 'cai'} {shortDay(p.date)}</span>
            </span>
            <span className="sheet-amount">{formatBRL(p.amount)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

function Block({ title, total, tone, children }: { title: string; total: number; tone: SignTone; children: ReactNode }) {
  return (
    <section className="card sheet-block">
      <div className="sheet-head">
        <h2>{title}</h2>
        <strong className={Math.abs(total) >= 0.005 ? `is-${tone}` : undefined}>{formatBRL(total)}</strong>
      </div>
      {children}
    </section>
  )
}

/** O ciclo do salário como na planilha: entradas de um lado, despesas (fixas, outras e a fatura de cada cartão por tipo) do outro. */
export default function MonthSheetPage() {
  const { month, setMonth, now } = useMonth()
  const sheet = useMonthSheet(month)

  return (
    <>
      <h1 className="page-title">Ciclo de {formatMonthTitle(month).toLowerCase()}</h1>
      {sheet.data?.startsOn && <p className="page-subtitle">{formatCycle(sheet.data.startsOn, sheet.data.endsOn)}</p>}
      <MonthFilter month={month} now={now} onChange={setMonth} warnPartial />

      <QueryState query={sheet}>
        {(s) => (
          <div className={sheet.isPlaceholderData ? 'is-stale' : undefined}>
            <div className="tiles">
              {s.carryover != null && (
                <StatTile
                  label="Saldo inicial"
                  tone={signTone(s.carryover)}
                  value={formatBRL(s.carryover)}
                  note={
                    Math.abs(s.carryover) < 0.005
                      ? 'Começou zerado'
                      : s.carryover > 0
                        ? 'Sobrou do ciclo anterior'
                        : 'Começou negativo (ciclo anterior)'
                  }
                />
              )}
              <StatTile
                label="Entradas"
                tone="good"
                to={`/transacoes?mes=${month}&tipo=INCOME`}
                value={formatBRL(s.incomeTotal + s.pendingTotal)}
                note={s.pendingTotal > 0 ? `${formatBRL(s.pendingTotal)} ainda a receber` : undefined}
              />
              <StatTile
                label="Despesas"
                tone="bad"
                to={`/transacoes?mes=${month}&tipo=EXPENSE`}
                value={formatBRL(s.expensesTotal + s.toPayTotal)}
                note={s.toPayTotal > 0 ? `${formatBRL(s.toPayTotal)} ainda a pagar · ${formatBRL(s.cardsTotal)} no cartão` : `${formatBRL(s.cardsTotal)} no cartão`}
              />
              {(() => {
                const left = sheetLeftover(s)
                const days = month === now ? daysLeftInCycle(new Date(), s.endsOn) : 0
                const pace =
                  days > 0 && left.value > 0
                    ? `~${formatBRL(left.value / days)}/dia ${days === 1 ? 'no último dia' : `nos ${days} dias restantes`}`
                    : undefined
                if (s.carryover != null) {
                  const forecast = s.pendingTotal > 0 || s.toPayTotal > 0 ? 'contando o que falta receber e pagar' : 'inicial + entradas − despesas'
                  return (
                    <StatTile
                      label="Saldo final"
                      tone={signTone(s.leftoverWithCarryover)}
                      to="/projecao"
                      value={formatBRL(s.leftoverWithCarryover)}
                      note={[pace, forecast].filter(Boolean).join(' · ')}
                    />
                  )
                }
                const note = [pace, left.note].filter(Boolean).join(' · ') || undefined
                return (
                  <StatTile
                    label={leftoverLabel(left.value)}
                    tone={signTone(left.value)}
                    to="/projecao"
                    value={formatBRL(Math.abs(left.value))}
                    note={note}
                  />
                )
              })()}
            </div>

            <CycleFlowBar sheet={s} />

            <div className="sheet-grid section-gap">
              <div className="sheet-col">
                <Block title="Entradas" tone="good" total={s.incomeTotal + s.pendingTotal}>
                  <Rows items={s.income} empty="Nenhuma entrada no ciclo." />
                  {s.pending.length > 0 && <PendingRows title="A receber" items={s.pending} />}
                  <div className="action-pills">
                    <Link to={`/transacoes?mes=${month}&tipo=INCOME&vista=lista`} className="action-pill">
                      Ver entradas →
                    </Link>
                  </div>
                </Block>
                {s.invested !== 0 && (
                  <p className="sheet-aside">
                    {s.invested > 0 ? 'Aplicado' : 'Resgatado'} no ciclo (fora da sobra): <strong>{formatBRL(Math.abs(s.invested))}</strong>
                  </p>
                )}
              </div>

              <div className="sheet-col">
                <Block title="Despesas fixas" tone="bad" total={s.fixedTotal + s.toPayTotal}>
                  {(s.fixed.length > 0 || s.toPay.length === 0) && <Rows items={s.fixed} empty="Nenhuma conta fixa fora do cartão." />}
                  {s.toPay.length > 0 && <PendingRows title="A pagar" items={s.toPay} />}
                  <div className="action-pills">
                    <Link to={`/orcamento?mes=${month}`} className="action-pill">
                      Ver orçamento →
                    </Link>
                  </div>
                </Block>
                {s.cards.map((c) => (
                  <Block key={c.name} title={`Fatura ${c.name}`} tone="bad" total={c.total}>
                    <Rows items={c.categories} empty="Nenhuma compra no cartão." />
                    {cardNotes(c).length > 0 && (
                      <ul className="sheet-rows sheet-notes">
                        {cardNotes(c).map((n) => (
                          <li key={n.label} title={n.hint}>
                            <span className="sheet-label">{n.label}</span>
                            <span className="sheet-amount">{formatBRL(n.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {c.refunds !== 0 && (
                      <p className="sheet-aside">
                        <CreditCard size={13} aria-hidden="true" /> Estornos já descontados: {formatBRL(c.refunds)}
                      </p>
                    )}
                    <div className="action-pills">
                      <Link to="/faturas" className="action-pill is-accent">
                        Abrir faturas →
                      </Link>
                      <Link to={`/transacoes?mes=${month}&forma=CREDIT_CARD&vista=lista`} className="action-pill">
                        Transações no cartão
                      </Link>
                    </div>
                  </Block>
                ))}
                <Block title="Outras despesas" tone="bad" total={s.otherTotal}>
                  <Rows items={s.other} empty="Nada além das fixas e do cartão." />
                  <div className="action-pills">
                    <Link to={`/transacoes?mes=${month}&tipo=EXPENSE&vista=lista`} className="action-pill">
                      Ver despesas →
                    </Link>
                    <Link to={`/gastos?mes=${month}`} className="action-pill">
                      Analisar gastos
                    </Link>
                  </div>
                </Block>
              </div>
            </div>
          </div>
        )}
      </QueryState>
    </>
  )
}
