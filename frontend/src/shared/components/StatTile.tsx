import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { deltaPercent, formatMonthShort, formatPercent } from '../lib/format'
import type { SignTone } from '../lib/tone'

interface Props {
  label: string
  value: string
  note?: string
  /** Comparação com o mês anterior; omitida quando o cartão não tem série (ex.: saldo em conta). */
  /** Torna o cartão um link (ex.: "Em conta" leva ao Painel). */
  to?: string
  compare?: { current: number; previous: number; previousMonth: string; upIsGood: boolean }
  /** Cor do valor: verde (entrou, sobrou) ou vermelho (saiu, faltou); sem tom, a cor normal do texto. */
  tone?: SignTone
}

export function StatTile({ label, value, note, to, compare, tone }: Props) {
  const body = (
    <>
      <p className="tile-label">
        <span>{label}</span>
        {to && <ChevronRight size={14} className="tile-chevron" aria-hidden="true" />}
      </p>
      <p className={tone ? `tile-value is-${tone}` : 'tile-value'}>{value}</p>
      {note && <p className="tile-note">{note}</p>}
      {compare && <Delta {...compare} />}
    </>
  )
  return to ? (
    <Link to={to} className="card tile-link">
      {body}
    </Link>
  ) : (
    <div className="card">{body}</div>
  )
}

// A cor reforça, mas a seta e o texto carregam o sentido: nunca só a cor.
function Delta({ current, previous, previousMonth, upIsGood }: NonNullable<Props['compare']>) {
  const pct = deltaPercent(current, previous)
  const vs = `vs. ${formatMonthShort(previousMonth)}`
  if (pct === null) return <p className="delta">Sem base em {formatMonthShort(previousMonth)}</p>
  if (pct === 0) return <p className="delta">Sem variação {vs}</p>

  const up = pct > 0
  const good = up === upIsGood
  return (
    <p className={`delta ${good ? 'delta-good' : 'delta-bad'}`}>
      <span aria-hidden="true">{up ? '▲' : '▼'}</span> {formatPercent(Math.abs(pct))} {up ? 'a mais' : 'a menos'} {vs}
    </p>
  )
}
