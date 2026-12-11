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
        <div className="bal-hero-top">
          <p className="bal-hero-label" id="bal-total-label">
            Total em conta
          </p>
          <p className="bal-hero-note">
            <span className={`bal-live-dot ${stale ? 'is-stale' : ''}`} aria-hidden="true" />
            {data.totalInAccount === null
              ? 'Sem conta sincronizada'
              : `${banks} ${banks === 1 ? 'banco' : 'bancos'}`}
            {data.asOf && ` · ${freshnessText(data.asOf, now)}`}
          </p>
        </div>

        <p className="bal-hero-value">{data.totalInAccount === null ? '—' : <Money value={data.totalInAccount} hidden={hidden} duration={700} />}</p>

        {data.openInvoices > 0 && (
          <div className="bal-hero-chips">
            <Link to="/faturas" className="bal-aside" onClick={() => trackEvent('quick_action_click', '/faturas')}>
              <span>Cartões</span>
              <strong>
                <StaticMoney value={data.openInvoices} hidden={hidden} bad />
              </strong>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}

        {/* A Capi reage ao saldo em destaque; tocar nela leva direto para a análise completa. */}
        <Link to="/coach" className={`bal-capi is-${capi.mood}`} key={capi.mood} aria-label={`Capi diz: ${capi.line}. Abrir análise da Capi.`}>
          <span className="bal-capi-line">
            {capi.line}
            <small className="bal-capi-cta">Ver análise →</small>
          </span>
          <Capi mood={capi.mood} size={96} />
        </Link>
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
