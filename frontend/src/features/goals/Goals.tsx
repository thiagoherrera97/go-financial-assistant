import './styles.css'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, CircleAlert, Plus, Sparkles, Trash2, TriangleAlert } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { GoalForm } from './components/GoalForm'
import { Capi } from '../../shared/components/Capi'
import { QueryState } from '../../shared/components/QueryState'
import { StatTile } from '../../shared/components/StatTile'
import { formatBRL, formatMonthShort, formatPercent } from '../../shared/lib/format'
import { showToast } from '../../shared/lib/toast'
import { GOAL_KINDS, goalStatus, progressRatio } from './lib/goals'
import type { Tone } from '../../shared/lib/tone'
import { createGoal, deleteGoal, useGoals } from './api'
import { ApiError } from '../../shared/api/request'
import type { Goal } from './api'

const TONE_ICON = { ok: Check, warning: TriangleAlert, critical: CircleAlert }
const RING_R = 25
const RING_C = 2 * Math.PI * RING_R

export default function Goals() {
  const goals = useGoals()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['goals'] })

  const create = useMutation({
    mutationFn: createGoal,
    onSuccess: () => {
      setAdding(false)
      showToast('Nova meta criada!', 'ok', 2400)
      return refresh()
    },
  })
  const remove = useMutation({
    mutationFn: deleteGoal,
    onSuccess: () => {
      showToast('Meta apagada', 'info', 2200)
      return refresh()
    },
  })

  return (
    <>
      <h1 className="page-title">Metas</h1>
      <QueryState query={goals}>
        {(data) => {
          const achieved = data.goals.filter((g) => g.kind !== 'CUT' && progressRatio(g.current, g.target) >= 1)
          return (
            <>
              <div className="tiles">
                <StatTile
                  label="Patrimônio hoje"
                  to="/investimentos"
                  value={formatBRL(data.wealth)}
                  note="Contas correntes + investimentos. É o que mede as metas de juntar e de reserva."
                />
                {data.goals.length > 0 && (
                  <StatTile
                    label="Metas ativas"
                    value={String(data.goals.length)}
                    tone={achieved.length > 0 ? 'good' : undefined}
                    note={
                      achieved.length > 0
                        ? `${achieved.length} ${achieved.length === 1 ? 'alcançada' : 'alcançadas'}!`
                        : 'Acompanhamento em tempo real'
                    }
                  />
                )}
              </div>

              {achieved.length > 0 && (
                <section className="goal-capi-banner section-gap" aria-label="Parabéns da Capi">
                  <Capi mood="happy" size={64} />
                  <div>
                    <strong>
                      <Sparkles size={14} aria-hidden="true" />{' '}
                      {achieved.length === 1 ? `Meta "${achieved[0].name}" alcançada!` : `${achieved.length} metas alcançadas!`}
                    </strong>
                    <p>A Capi está comemorando com você. Continue mantendo o ritmo!</p>
                  </div>
                </section>
              )}

              {remove.isError && (
                <p className="state error" role="alert">
                  Não foi possível apagar a meta. Tente de novo.
                </p>
              )}
              {data.goals.length === 0 && !adding && (
                <section className="card goal-empty section-gap">
                  <Capi mood="neutral" size={72} />
                  <div>
                    <h2>Nenhuma meta criada ainda</h2>
                    <p className="tile-note">Crie uma meta de reserva, juntar para um objetivo ou reduzir uma categoria — a Capi acompanha o progresso automaticamente.</p>
                  </div>
                </section>
              )}
              <div className="bill-grid section-gap">
                {data.goals.map((g) => (
                  <GoalCard
                    key={g.id}
                    g={g}
                    busy={remove.isPending}
                    onDelete={() => window.confirm(`Apagar a meta "${g.name}"?`) && remove.mutate(g.id)}
                  />
                ))}
              </div>

              {adding ? (
                <div className="section-gap">
                  <GoalForm
                    busy={create.isPending}
                    serverError={
                      create.error instanceof ApiError ? create.error.message : create.isError ? 'Não foi possível criar a meta.' : null
                    }
                    onSubmit={(input) => create.mutate(input)}
                    onCancel={() => {
                      setAdding(false)
                      create.reset()
                    }}
                  />
                </div>
              ) : (
                <button type="button" className="btn btn-primary section-gap" onClick={() => setAdding(true)}>
                  <Plus size={14} aria-hidden="true" /> Nova meta
                </button>
              )}

              <p className="tile-note section-gap">
                O andamento é calculado na hora, nada é gravado. &quot;Cabe no orçamento&quot; compara o que falta guardar por mês com a sobra
                média da projeção (renda − fixas − variáveis − parcelas), que é uma estimativa. A meta de reduzir usa a média dos meses
                anteriores à criação como base fixa.
              </p>
            </>
          )
        }}
      </QueryState>
    </>
  )
}

function GoalRing({ ratio, level, achieved }: { ratio: number; level: Tone; achieved: boolean }) {
  const clamped = Math.min(1, Math.max(0, ratio))
  const dash = clamped * RING_C
  const color = level === 'critical' ? 'var(--bad)' : level === 'warning' ? 'var(--warning)' : achieved ? 'var(--good)' : 'var(--accent)'

  return (
    <div className={`goal-ring ${achieved ? 'is-achieved' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 64 64" width="60" height="60">
        <circle cx="32" cy="32" r={RING_R} fill="none" stroke="var(--surface-2)" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={RING_R}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${RING_C}`}
          transform="rotate(-90 32 32)"
          className="goal-ring-fill"
        />
      </svg>
      <span className="goal-ring-pct">{Math.round(ratio * 100)}%</span>
    </div>
  )
}

function GoalCard({ g, busy, onDelete }: { g: Goal; busy: boolean; onDelete: () => void }) {
  const { label, Icon } = GOAL_KINDS[g.kind]
  const status = goalStatus(g)
  const ToneIcon = TONE_ICON[status.tone]
  // Na redução o medidor mostra o gasto do mês contra o teto (cheio = estourou); nas demais, o quanto já foi juntado.
  const ratio = progressRatio(g.current, g.target)
  const achieved = g.kind !== 'CUT' && ratio >= 1
  const level: Tone = g.kind === 'CUT' ? (ratio >= 1 ? 'critical' : ratio >= 0.85 ? 'warning' : 'ok') : 'ok'
  const caption =
    g.kind === 'CUT'
      ? `${formatBRL(g.current)} de ${formatBRL(g.target)} no mês (${g.categoryLabel}, ${g.cutPercent}% abaixo de ${formatBRL(g.baseline)})`
      : `${formatBRL(g.current)} de ${formatBRL(g.target)} (${formatPercent(ratio)})`

  return (
    <article
      className={`bill goal-card ${achieved ? 'is-achieved' : ''}`}
      style={{ '--c': achieved ? 'var(--good)' : level === 'critical' ? 'var(--bad)' : 'var(--accent)' } as CSSProperties}
    >
      <div className="goal-head">
        <GoalRing ratio={ratio} level={level} achieved={achieved} />
        <div className="goal-head-copy">
          <span className="goal-kind">
            <Icon size={13} aria-hidden="true" /> {label}
          </span>
          <strong>{g.name}</strong>
          <p className="goal-numbers">
            <span className="bill-amount">{formatBRL(g.current)}</span>
            <span>de {formatBRL(g.target)}</span>
          </p>
        </div>
      </div>

      <div
        className="sr-only"
        role="meter"
        aria-label={g.kind === 'CUT' ? 'Gasto do mês contra o teto' : 'Progresso da meta'}
        aria-valuemin={0}
        aria-valuemax={g.target}
        aria-valuenow={Math.min(g.current, g.target)}
        aria-valuetext={caption}
      />

      {g.kind === 'CUT' && <p className="tile-note">{caption}</p>}

      <p className={`goal-status goal-${status.tone}`}>
        <ToneIcon size={14} aria-hidden="true" /> {status.text}
      </p>
      {g.kind === 'CUT' && g.history.length > 0 && (
        <ul className="goal-history" aria-label="Gasto por mês desde a criação da meta">
          {g.history.map((h, i) => (
            <li key={h.month}>
              {formatMonthShort(h.month)}: {formatBRL(h.total)}{' '}
              {i === g.history.length - 1 ? (
                '(em andamento)'
              ) : h.hit ? (
                <Check size={12} aria-label="dentro do teto" />
              ) : (
                <CircleAlert size={12} aria-label="acima do teto" />
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="bill-foot">
        {g.kind === 'CUT' && g.category && (
          <Link to={`/transacoes?tipo=EXPENSE&categoria=${encodeURIComponent(g.category)}&vista=lista`} className="action-pill">
            Ver gastos de {g.categoryLabel} →
          </Link>
        )}
        <button type="button" className="btn btn-small" disabled={busy} onClick={onDelete}>
          <Trash2 size={13} aria-hidden="true" /> Apagar
        </button>
      </div>
    </article>
  )
}
