import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { ApiError } from '../api/request'
import { decideSalary, undoSalary, useSalaryReview } from '../api/salaryReview'
import type { SalaryDecision, SalaryReviewItem } from '../api/salaryReview'
import { formatBRL, shortDay } from '../lib/format'
import { cleanLabel } from '../lib/labels'
import { decidedNote, decisionOf, initialChoice, salaryOptions } from '../lib/salaryReview'
import { showToast } from '../lib/toast'
import { QueryState } from './QueryState'

interface Props {
  /** 'page': topo da tela Classificar. 'card': compacto, embutido dentro do card de Salário no Painel. */
  variant?: 'page' | 'card'
  /** Oculta valores monetários (usado no Painel quando o modo privacidade está ativo). */
  hidden?: boolean
}

const fmtMoney = (v: number, hidden: boolean) => (hidden ? 'R$ ••••' : formatBRL(v))

/**
 * Créditos de salário que o app não reconheceu com certeza: o salário cheio que veio de uma vez, uma parte adiantada ou
 * com valor diferente do combinado, ou um extra (hora extra, PLR, 13º). Só aparece com o salário configurado em Configurações → Renda.
 */
export function SalaryReview({ variant = 'page', hidden = false }: Props) {
  const query = useSalaryReview()
  const queryClient = useQueryClient()
  // A resposta escolhida em cada crédito, antes de confirmar.
  const [choice, setChoice] = useState<Record<string, string>>({})
  const [activeId, setActiveId] = useState<string | null>(null)
  // O "a receber", os totais e o início do mês mudam com a decisão: atualiza tudo.
  const refresh = () => queryClient.invalidateQueries()
  const dropChoice = (id: string) =>
    setChoice((prev) => {
      if (!(id in prev)) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
  const decide = useMutation({
    mutationFn: (v: { id: string; decision: SalaryDecision }) => {
      setActiveId(v.id)
      return decideSalary(v.id, v.decision)
    },
    onSuccess: (_data, v) => {
      dropChoice(v.id)
      showToast('Salário conferido', 'ok', 2400)
      return refresh()
    },
    onError: () => showToast('Não foi possível salvar a conferência', 'bad', 3200),
    onSettled: () => setActiveId(null),
  })
  const undo = useMutation({
    mutationFn: (id: string) => {
      setActiveId(id)
      return undoSalary(id)
    },
    onSuccess: (_data, id) => {
      dropChoice(id)
      showToast('Decisão desfeita', 'info', 2400)
      return refresh()
    },
    onError: () => showToast('Não foi possível desfazer agora', 'bad', 3200),
    onSettled: () => setActiveId(null),
  })
  const busy = decide.isPending || undo.isPending
  const error = decide.error ?? undo.error

  if (variant === 'card') {
    const data = query.data
    if (!data || (data.pending.length === 0 && data.decided.length === 0)) return null
    return (
      <div className="bal-salary-review" aria-label="Conferir créditos de salário">
        {data.pending.length > 0 && (
          <>
            <div className="bal-salary-review-head">
              <h3>Conferir créditos</h3>
              <span className="badge is-accent">
                {data.pending.length} {data.pending.length === 1 ? 'pendente' : 'pendentes'}
              </span>
            </div>
            {error && (
              <p className="state error" role="alert">
                {error instanceof ApiError ? error.message : 'Não foi possível salvar. Tente de novo.'}
              </p>
            )}
            <ul className="bal-salary-review-list">
              {data.pending.map((item) => (
                <PendingRow
                  key={item.id}
                  item={item}
                  parts={data.parts}
                  value={choice[item.id] ?? initialChoice(item)}
                  onChange={(value) => setChoice((prev) => ({ ...prev, [item.id]: value }))}
                  busy={busy}
                  saving={decide.isPending && activeId === item.id}
                  hidden={hidden}
                  compact
                  onConfirm={(value) => decide.mutate({ id: item.id, decision: decisionOf(value, item.month) })}
                />
              ))}
            </ul>
          </>
        )}
        {data.decided.length > 0 && (
          <details className="bal-salary-decided">
            <summary>Conferidos ({data.decided.length})</summary>
            {data.pending.length === 0 && error && (
              <p className="state error" role="alert">
                {error instanceof ApiError ? error.message : 'Não foi possível desfazer. Tente de novo.'}
              </p>
            )}
            <ul className="bal-salary-review-list">
              {data.decided.map((d) => (
                <li key={d.id} className="bal-salary-review-row is-decided">
                  <span className="classify-name">
                    <span className="salary-row-top">
                      <strong>{cleanLabel(d.label) || 'Salário'}</strong>
                      <span className="badge">{decidedNote(d)}</span>
                    </span>
                    <span className="bill-meta">
                      {shortDay(d.date)} · {fmtMoney(d.amount, hidden)}
                    </span>
                  </span>
                  <button type="button" className="btn btn-small" disabled={busy} onClick={() => undo.mutate(d.id)}>
                    <Undo2 size={13} aria-hidden="true" /> {undo.isPending && activeId === d.id ? 'Desfazendo…' : 'Desfazer'}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    )
  }

  if (query.data && query.data.pending.length === 0 && query.data.decided.length === 0) return null
  return (
    <section
      id="conferir-salario"
      className={query.data && query.data.pending.length > 0 ? 'card salary-review-card section-gap' : 'salary-review-wrap section-gap'}
      aria-labelledby="salary-review-title"
    >
      <QueryState query={query}>
        {(data) => {
          if (data.pending.length === 0 && data.decided.length === 0) return null
          if (data.pending.length === 0) {
            return (
              <details className="salary-review-details">
                <summary id="salary-review-title">
                  Conferir salário · tudo em dia ({data.decided.length} {data.decided.length === 1 ? 'conferido' : 'conferidos'})
                </summary>
                {error && (
                  <p className="state error" role="alert">
                    {error instanceof ApiError ? error.message : 'Não foi possível desfazer. Tente de novo.'}
                  </p>
                )}
                <ul className="classify-list salary-review-decided-list">
                  {data.decided.map((d) => (
                    <li key={d.id} className="classify-row transfer-row">
                      <span className="classify-name">
                        <strong>{cleanLabel(d.label) || 'Salário'}</strong>
                        <span className="badge">{decidedNote(d)}</span>
                        <span className="bill-meta">
                          {shortDay(d.date)} · {formatBRL(d.amount)}
                        </span>
                      </span>
                      <button type="button" className="btn btn-small" disabled={busy} onClick={() => undo.mutate(d.id)}>
                        <Undo2 size={13} aria-hidden="true" /> {undo.isPending && activeId === d.id ? 'Desfazendo…' : 'Desfazer'}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )
          }
          return (
            <>
              <div className="salary-review-head">
                <h2 className="chart-title" id="salary-review-title">
                  Conferir salário
                </h2>
                <span className="badge is-accent">
                  {data.pending.length} {data.pending.length === 1 ? 'pendente' : 'pendentes'}
                </span>
              </div>
              <p className="tile-note">
                Créditos com cara de salário que precisam de confirmação: parte adiantada, valor diferente do combinado ou extra (13º,
                PLR, férias). Isso atualiza o &quot;a receber&quot;, a sobra e o ciclo do mês, e dá para desfazer.
              </p>
              {error && (
                <p className="state error" role="alert">
                  {error instanceof ApiError ? error.message : 'Não foi possível salvar. Tente de novo.'}
                </p>
              )}
              <ul className="classify-list">
                {data.pending.map((item) => (
                  <PendingRow
                    key={item.id}
                    item={item}
                    parts={data.parts}
                    value={choice[item.id] ?? initialChoice(item)}
                    onChange={(value) => setChoice((prev) => ({ ...prev, [item.id]: value }))}
                    busy={busy}
                    saving={decide.isPending && activeId === item.id}
                    hidden={false}
                    onConfirm={(value) => decide.mutate({ id: item.id, decision: decisionOf(value, item.month) })}
                  />
                ))}
              </ul>
              {data.decided.length > 0 && (
                <details className="salary-review-details">
                  <summary>Conferidos ({data.decided.length})</summary>
                  <ul className="classify-list salary-review-decided-list">
                    {data.decided.map((d) => (
                      <li key={d.id} className="classify-row transfer-row">
                        <span className="classify-name">
                          <strong>{cleanLabel(d.label) || 'Salário'}</strong>
                          <span className="badge">{decidedNote(d)}</span>
                          <span className="bill-meta">
                            {shortDay(d.date)} · {formatBRL(d.amount)}
                          </span>
                        </span>
                        <button type="button" className="btn btn-small" disabled={busy} onClick={() => undo.mutate(d.id)}>
                          <Undo2 size={13} aria-hidden="true" /> {undo.isPending && activeId === d.id ? 'Desfazendo…' : 'Desfazer'}
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )
        }}
      </QueryState>
    </section>
  )
}

function PendingRow({
  item,
  parts,
  value,
  onChange,
  busy,
  saving,
  hidden,
  compact = false,
  onConfirm,
}: {
  item: SalaryReviewItem
  parts: { day: number; amount: number }[]
  value: string
  onChange: (value: string) => void
  busy: boolean
  saving: boolean
  hidden: boolean
  compact?: boolean
  onConfirm: (value: string) => void
}) {
  const name = cleanLabel(item.label) || 'Salário'
  const options = salaryOptions(item, parts, hidden)
  const suggestedLabel = item.suggest === '' ? undefined : options.find((o) => o.value === initialChoice(item))?.label
  const guess = suggestedLabel ? `o app supôs: ${suggestedLabel}` : 'parece um extra'
  const amountText = fmtMoney(item.amount, hidden)
  return (
    <li className={compact ? 'bal-salary-review-row' : 'classify-row transfer-row'}>
      <span className="classify-name">
        <span className="salary-row-top">
          <strong>{name}</strong>
          <strong className="salary-row-amount">{amountText}</strong>
        </span>
        <span className="bill-meta">
          {shortDay(item.date)} · {guess}
        </span>
      </span>
      <span className="transfer-actions">
        <label>
          <span className="sr-only">O que é o crédito de {amountText} de {shortDay(item.date)}</span>
          <select value={value} disabled={busy} onChange={(e) => onChange(e.target.value)}>
            <option value="">O que é?</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={`btn btn-small ${value ? 'btn-primary' : ''}`}
          disabled={busy || !value}
          onClick={() => onConfirm(value)}
        >
          <Check size={13} aria-hidden="true" /> {saving ? 'Salvando…' : 'Confirmar'}
        </button>
      </span>
    </li>
  )
}
