import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { inkOn, safeHex } from '../lib/balances'
import { BankMark } from './BankMark'
import { CreditCardTile } from './CreditCardTile'
import { Freshness } from './Freshness'
import { Money, StaticMoney } from './Money'
import type { BalanceInstitution } from '../api'

/** O banco como cartão principal: logo, nome e atualização; dentro dele, as contas e os cartões daquele banco. */
export function InstitutionCard({ institution: i, hidden, now }: { institution: BalanceInstitution; hidden: boolean; now: Date }) {
  const brand = safeHex(i.color)
  const style = { '--brand': brand, '--on-brand': inkOn(brand) } as CSSProperties

  const displayName = i.name === i.name.toLowerCase() && i.name.length > 0 ? i.name.charAt(0).toUpperCase() + i.name.slice(1) : i.name

  return (
    <article id={`bank-${i.id}`} className="bal-bank" style={style} aria-label={displayName}>
      <header className="bal-bank-head">
        <BankMark name={displayName} color={i.color} logo={i.logo} />
        <div className="bal-bank-id">
          <h2 className="bal-bank-name">{displayName}</h2>
          <Freshness updatedAt={i.updatedAt} stale={i.stale} now={now} />
        </div>
      </header>

      {i.accounts.map((a) => (
        <div key={a.id}>
          <div className="bal-acc-row">
            <div>
              <p className="bal-acc-label">
                {a.name}
                {a.last4 && ` · final ${a.last4}`}
              </p>
              <p className="bal-balance">
                <Money value={a.balance + a.reservedTotal} hidden={hidden} />
              </p>
            </div>
            <Link to={`/transacoes?conta=${a.id}&vista=lista`} className="action-pill">
              Extrato →
            </Link>
          </div>
          {a.overdraft > 0 && (
            <p className="tile-note bal-overdraft">
              <StaticMoney value={a.overdraft} hidden={hidden} /> do limite cobrindo a dívida “{a.overdraftDebt}” (veja em Dívidas)
            </p>
          )}
          {a.reservedTotal > 0 && (
            <ul className="bal-reserved">
              <li>
                <span>Na conta</span> <StaticMoney value={a.balance} hidden={hidden} />
              </li>
              {a.reserved
                .filter((r) => r.amount > 0)
                .map((r) => (
                  <li key={r.name}>
                    <span>Caixinha {r.name}</span> <StaticMoney value={r.amount} hidden={hidden} />
                  </li>
                ))}
            </ul>
          )}
          {a.autoInvested !== null && a.autoInvested > 0 && (
            <p className="tile-note">
              Aplicado automaticamente <StaticMoney value={a.autoInvested} hidden={hidden} /> (fora do total, já está no Patrimônio)
            </p>
          )}
        </div>
      ))}

      {i.cards.length > 0 && (
        <div className="bal-cards">
          {i.cards.map((c) => (
            <CreditCardTile key={c.id} card={c} color={i.color} hidden={hidden} />
          ))}
        </div>
      )}
      {i.cards.length === 0 && i.accounts.length > 0 && <p className="tile-note bal-nocard">Sem cartão de crédito neste banco</p>}
    </article>
  )
}
