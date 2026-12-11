import { ArrowLeftRight, CreditCard, FileSpreadsheet, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { freshnessText } from '../../../shared/lib/format'
import { Money, StaticMoney } from './Money'
import { ShareBar } from './ShareBar'
import { Capi } from '../../../shared/components/Capi'
import { useCompose } from '../../../shared/lib/composeContext'
import { trackEvent } from '../../../shared/lib/tracking'
import { capiMood } from '../lib/capiMood'
import type { Balances } from '../api'

export function BalanceHero({ data, hidden, now }: { data: Balances; hidden: boolean; now: Date }) {
  const { setOpen: setComposeOpen } = useCompose()
  const banks = data.institutions.filter((i) => i.total !== null).length
  const stale = data.institutions.some((i) => i.stale)
  const capi = capiMood(data, hidden)

  return (
    <section className="bal-hero" aria-labelledby="bal-total-label">
      <div className="bal-hero-band">
        {/* A Capi reage ao saldo; a fala é texto de verdade, então quem usa leitor de tela também ouve. */}
        <div className={`bal-capi is-${capi.mood}`} key={capi.mood}>
          <p className="bal-capi-line">{capi.line}</p>
          <Capi mood={capi.mood} size={104} />
        </div>
        <p className="bal-hero-label" id="bal-total-label">
          Total em conta
        </p>
        <p className="bal-hero-value">{data.totalInAccount === null ? '—' : <Money value={data.totalInAccount} hidden={hidden} duration={900} />}</p>
        <p className="bal-hero-note">
          {data.totalInAccount === null
            ? 'Nenhuma conta corrente sincronizada'
            : `${banks} ${banks === 1 ? 'banco' : 'bancos'}`}
          {data.asOf && ` · dados do banco de ${freshnessText(data.asOf, now)}`}
          {stale && ' · há bancos desatualizados'}
        </p>
        {data.openInvoices > 0 && (
          <Link to="/faturas" className="bal-aside" onClick={() => trackEvent('quick_action_click', '/faturas')}>
            <span>Cartões (à parte):</span>
            <strong>
              <StaticMoney value={data.openInvoices} hidden={hidden} bad />
            </strong>
            <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
      <div className="bal-hero-body">
        <ShareBar institutions={data.institutions} hidden={hidden} />
        <div className="bal-quick-actions" role="group" aria-label="Ações rápidas">
          <button
            type="button"
            className="btn btn-primary bal-quick-btn"
            onClick={() => {
              trackEvent('quick_action_click', '/compose')
              setComposeOpen(true)
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Lançar
          </button>
          <Link to="/mes" className="btn bal-quick-btn" onClick={() => trackEvent('quick_action_click', '/mes')}>
            <FileSpreadsheet size={16} aria-hidden="true" />
            Ciclo
          </Link>
          <Link to="/faturas" className="btn bal-quick-btn" onClick={() => trackEvent('quick_action_click', '/faturas')}>
            <CreditCard size={16} aria-hidden="true" />
            Faturas
          </Link>
          <Link to="/transacoes" className="btn bal-quick-btn" onClick={() => trackEvent('quick_action_click', '/transacoes')}>
            <ArrowLeftRight size={16} aria-hidden="true" />
            Transações
          </Link>
        </div>
      </div>
    </section>
  )
}
