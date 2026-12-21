import './styles.css'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Bot, Check, ShieldAlert, Sparkles } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { Capi } from '../../shared/components/Capi'
import { QueryState } from '../../shared/components/QueryState'
import { Pager } from '../../shared/components/Pager'
import { StatTile } from '../../shared/components/StatTile'
import { categoryVisual } from '../../shared/lib/categoryVisual'
import { cleanLabel } from '../../shared/lib/labels'
import { showToast } from '../../shared/lib/toast'
import { groupSummary, pageOf, pendingChoices, totalOf, withSuggestions } from './lib/categorize'
import { formatBRL } from '../../shared/lib/format'
import { setCategoryRule, suggestCategories, useCategorize } from './api'
import { ApiError } from '../../shared/api/request'
import type { Categorize as CategorizeData } from './api'
import SalaryReview from './SalaryReview'
import TransfersReview from './TransfersReview'

const PAGE_SIZE = 10

export default function Categorize() {
  const query = useCategorize()
  const queryClient = useQueryClient()
  // Escolhas ainda não aplicadas, por conta; e quais vieram da IA (só para sinalizar na tela).
  const [choice, setChoice] = useState<Record<string, string>>({})
  const [fromAI, setFromAI] = useState<Set<string>>(new Set())
  // O aceite vale para os dados exatos que a pessoa viu (o hash).
  const [agreedHash, setAgreedHash] = useState<string | null>(null)
  const [changed, setChanged] = useState<number | null>(null)
  const [page, setPage] = useState(1)

  const apply = useMutation({
    mutationFn: async (items: { key: string; category: string }[]) => {
      let total = 0
      for (const it of items) total += (await setCategoryRule(it.key, it.category)).changed
      return total
    },
    onSuccess: (total, items) => {
      setChanged(total)
      setChoice((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !items.some((i) => i.key === k))))
      showToast(
        `${total} ${total === 1 ? 'lançamento reclassificado' : 'lançamentos reclassificados'}`,
        'ok',
        2600,
      )
      // A categoria muda em todas as telas.
      return queryClient.invalidateQueries()
    },
    onError: () => showToast('Não foi possível aplicar agora', 'bad', 3200),
  })
  const suggest = useMutation({
    mutationFn: (hash: string) => suggestCategories(hash),
    onSuccess: ({ suggestions }) => {
      setChoice((prev) => withSuggestions(prev, suggestions))
      setFromAI((prev) => new Set([...prev, ...suggestions.map((s) => s.key)]))
      showToast(`${suggestions.length} sugestões prontas para revisar`, 'info', 2800)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['categorize'] }),
  })

  return (
    <>
      <h1 className="page-title">Classificar</h1>
      <SalaryReview />
      <h2 className="chart-title section-gap">Contas em &quot;Outros&quot;</h2>
      <QueryState query={query}>
        {(data) => {
          const pending = pendingChoices(choice, data.groups)
          const { items, page: current } = pageOf(data.groups, page, PAGE_SIZE)
          return (
            <>
              <div className="tiles">
                <StatTile
                  label="Contas em Outros"
                  value={String(data.groups.length)}
                  tone={data.groups.length === 0 ? 'good' : undefined}
                  note="Da maior para a menor; o nome aparece só para você."
                />
                <StatTile label="Valor coberto pela lista" value={formatBRL(totalOf(data.groups))} />
              </div>
              <p className="tile-note section-gap">
                Toque na categoria de cada conta e aplique: as despesas antigas dela mudam de categoria e as próximas sincronizações já
                chegam classificadas. &quot;Manter em Outros&quot; tira a conta da lista.
              </p>

              <AiCard data={data} agreedHash={agreedHash} setAgreedHash={setAgreedHash} suggest={suggest} />

              {(apply.isError || changed !== null) && (
                <p className={apply.isError ? 'state error' : 'state'} role={apply.isError ? 'alert' : 'status'}>
                  {apply.isError
                    ? 'Não foi possível aplicar. Tente de novo.'
                    : `${changed} ${changed === 1 ? 'lançamento reclassificado' : 'lançamentos reclassificados'}.`}
                </p>
              )}

              {data.groups.length === 0 ? (
                <section className="card classify-zero section-gap" aria-label="Tudo classificado">
                  <Capi mood="happy" size={84} />
                  <div className="classify-zero-copy">
                    <span className="classify-zero-eyebrow">
                      <Sparkles size={13} aria-hidden="true" /> Tudo em dia
                    </span>
                    <h2>Nenhuma conta pendente em &quot;Outros&quot;!</h2>
                    <p className="tile-note">
                      A Capi aprovou: seus gráficos por categoria e o diagnóstico mensal agora estão super precisos.
                    </p>
                    <div className="action-pills">
                      <Link to="/gastos" className="action-pill is-accent">
                        Ver gastos por categoria →
                      </Link>
                      <Link to="/coach" className="action-pill">
                        Abrir análise da Capi
                      </Link>
                    </div>
                  </div>
                </section>
              ) : (
                <ul className="classify-list section-gap">
                  {items.map((g) => {
                    const picked = choice[g.key] ?? ''
                    const pickedLabel = data.categories.find((c) => c.value === picked)?.label
                    return (
                      <li key={g.key} className={`classify-card ${picked ? 'is-picked' : ''}`}>
                        <div className="classify-head">
                          <span className="classify-name">
                            <strong>{cleanLabel(g.label)}</strong>
                            <span className="classify-badges">
                              {g.transfer && <span className="badge">Pix/transferência</span>}
                              {fromAI.has(g.key) && picked && (
                                <span className="badge">
                                  <Bot size={11} aria-hidden="true" /> sugestão da IA
                                </span>
                              )}
                            </span>
                            <span className="bill-meta">{groupSummary(g)}</span>
                          </span>
                          <button
                            type="button"
                            className={`btn btn-small ${picked ? 'btn-primary' : ''}`}
                            disabled={!picked || apply.isPending}
                            onClick={() => apply.mutate([{ key: g.key, category: picked }])}
                          >
                            <Check size={14} aria-hidden="true" />
                            {picked ? (picked === 'OTHER' ? 'Manter' : `Aplicar · ${pickedLabel ?? picked}`) : 'Aplicar'}
                          </button>
                        </div>

                        <div className="classify-pills" role="radiogroup" aria-label={`Categoria de ${cleanLabel(g.label)}`}>
                          {data.categories.map((c) => {
                            const vis = categoryVisual(c.value)
                            const Icon = vis.Icon
                            const active = picked === c.value
                            const label = c.value === 'OTHER' ? 'Manter em Outros' : c.label
                            return (
                              <button
                                key={c.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                className={`classify-pill ${active ? 'is-active' : ''}`}
                                style={{ '--cat-c': vis.color } as CSSProperties}
                                onClick={() =>
                                  setChoice((prev) => ({
                                    ...prev,
                                    [g.key]: prev[g.key] === c.value ? '' : c.value,
                                  }))
                                }
                              >
                                <span className="classify-pill-ico" aria-hidden="true">
                                  <Icon size={13} />
                                </span>
                                <span>{label}</span>
                              </button>
                            )
                          })}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              {data.groups.length > PAGE_SIZE && (
                <Pager page={current} limit={PAGE_SIZE} total={data.groups.length} onPage={setPage} noun={['conta', 'contas']} />
              )}
              {pending.length > 1 && (
                <button
                  type="button"
                  className="btn btn-primary section-gap classify-batch"
                  disabled={apply.isPending}
                  onClick={() => apply.mutate(pending)}
                >
                  <Check size={15} aria-hidden="true" /> Aplicar as {pending.length} escolhas
                  {data.groups.length > PAGE_SIZE ? ' (de todas as páginas)' : ''}
                </button>
              )}

              <TransfersReview />
            </>
          )
        }}
      </QueryState>
    </>
  )
}

function AiCard({
  data,
  agreedHash,
  setAgreedHash,
  suggest,
}: {
  data: CategorizeData
  agreedHash: string | null
  setAgreedHash: (h: string | null) => void
  suggest: { mutate: (hash: string) => void; isPending: boolean; isError: boolean; error: unknown; data?: { suggestions: unknown[] } }
}) {
  const { ai } = data
  if (ai.context.contas.length === 0) return null
  const agreed = agreedHash === ai.hash
  return (
    <section className="card section-gap" aria-labelledby="ai-title">
      <h2 className="chart-title" id="ai-title">
        Sugerir categorias com IA (comércio e serviços)
      </h2>
      <p className="chart-sub">
        Vão ao {ai.provider} só os nomes abaixo, com quantidade e total. Pix e transferências nunca vão. A IA só sugere: nada muda até você
        aplicar.
      </p>
      <details className="coach-json">
        <summary>Ver os {ai.context.contas.length} nomes que seriam enviados</summary>
        <ul className="coach-names">
          {ai.context.contas.map((c) => (
            <li key={c.id}>{c.nome}</li>
          ))}
        </ul>
      </details>
      <details className="coach-json">
        <summary>Ver o JSON exato ({ai.bytes} bytes)</summary>
        <pre>{JSON.stringify(ai.context, null, 2)}</pre>
      </details>
      {ai.enabled ? (
        <>
          <label className="check">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreedHash(e.target.checked ? ai.hash : null)} />
            Entendo que os nomes acima serão enviados ao {ai.provider}.
          </label>
          <div className="form-actions section-gap">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!agreed || suggest.isPending}
              onClick={() => suggest.mutate(ai.hash)}
            >
              <Bot size={14} aria-hidden="true" /> {suggest.isPending ? 'Pensando…' : 'Sugerir categorias'}
            </button>
            {suggest.data && <span className="tile-note">{suggest.data.suggestions.length} sugestões. Revise e aplique.</span>}
          </div>
          {suggest.isError && (
            <p className="state error" role="alert">
              {suggest.error instanceof ApiError ? suggest.error.message : 'Não foi possível sugerir. Tente de novo.'}
            </p>
          )}
        </>
      ) : (
        <p className="state error" role="alert">
          <ShieldAlert size={16} aria-hidden="true" /> {ai.blockedReason}
        </p>
      )}
    </section>
  )
}
