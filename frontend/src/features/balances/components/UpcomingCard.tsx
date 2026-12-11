import { ArrowDownLeft, CalendarClock, ChevronRight, CreditCard } from 'lucide-react'
import { Link } from 'react-router'
import type { BalanceInstitution, CurrentCycle } from '../api'
import { buildUpcomingEvents, formatCountdown } from '../lib/pulse'
import { StaticMoney } from './Money'

/** Linha do tempo compacta no Painel com as próximas faturas, contas previstas e entradas do ciclo. */
export function UpcomingCard({
  institutions,
  cycle,
  hidden,
  now,
}: {
  institutions: BalanceInstitution[]
  cycle: CurrentCycle | undefined
  hidden: boolean
  now: Date
}) {
  const events = buildUpcomingEvents(institutions, cycle, now, 5)
  if (events.length === 0) return null

  return (
    <section className="bal-upcoming" aria-labelledby="bal-upcoming-title">
      <div className="bal-upcoming-head">
        <h2 id="bal-upcoming-title">Próximos movimentos</h2>
        <Link to="/mes" className="bal-upcoming-all">
          Ver ciclo <ChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <ul className="bal-upcoming-list">
        {events.map((ev) => {
          const Icon = ev.kind === 'card' ? CreditCard : ev.kind === 'income' ? ArrowDownLeft : CalendarClock
          const countdown = formatCountdown(ev.days, ev.date)
          const badgeTone = ev.kind === 'income' ? 'is-good' : ev.urgent ? 'is-urgent' : 'is-neutral'
          return (
            <li key={ev.id}>
              <Link to={ev.to} className="bal-upcoming-row">
                <span className={`bal-upcoming-ico is-${ev.kind}`} aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className="bal-upcoming-copy">
                  <strong>{ev.title}</strong>
                  <small>{ev.subtitle}</small>
                </span>
                <span className="bal-upcoming-right">
                  <span className={`bal-upcoming-amount ${ev.kind === 'income' ? 'is-good' : ''}`}>
                    {ev.kind === 'income' ? '+ ' : ''}
                    <StaticMoney value={ev.amount} hidden={hidden} bad={false} />
                  </span>
                  <span className={`bal-upcoming-when ${badgeTone}`}>{countdown}</span>
                </span>
                <ChevronRight size={15} className="bal-upcoming-chev" aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
