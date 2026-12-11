import { Clock } from 'lucide-react'
import { formatMonthTitle } from '../lib/format'
import { monthChoices, shiftMonth } from '../lib/months'

interface Props {
  month: string
  now: string
  onChange: (month: string) => void
  /** Avisa, no mês atual, que os valores são parciais (telas que comparam com o mês anterior ou projetam). */
  warnPartial?: boolean
}

/** Filtro de período (o ciclo do salário, pelo mês em que começa): uma linha acima de tudo o que ele controla. */
export function MonthFilter({ month, now, onChange, warnPartial }: Props) {
  const choices = monthChoices(now, month)
  return (
    <>
      <div className="filters month-nav">
        <button
          type="button"
          className="btn"
          aria-label="Ciclo anterior"
          onClick={() => onChange(shiftMonth(month, -1))}
        >
          ←
        </button>
        <select
          className="month-select"
          aria-label="Ciclo (mês em que começa)"
          value={month}
          onChange={(e) => onChange(e.target.value)}
        >
          {choices.map((m) => (
            <option key={m} value={m}>
              {formatMonthTitle(m)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn"
          aria-label="Próximo ciclo"
          disabled={month >= now}
          onClick={() => onChange(shiftMonth(month, 1))}
        >
          →
        </button>
      </div>
      {warnPartial && month === now && (
        <details className="partial-pill" role="note">
          <summary>
            <Clock size={14} aria-hidden="true" />
            <span>Ciclo em andamento · parcial até hoje</span>
          </summary>
          <p>
            Os valores são parciais, só até hoje. Comparar com um ciclo completo exagera as quedas; os números só valem de verdade quando o
            ciclo fechar.
          </p>
        </details>
      )}
    </>
  )
}
