import './styles.css'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, ExternalLink, Settings, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Capi } from '../../shared/components/Capi'
import { CoachAnalysisCard } from './components/CoachAnalysisCard'
import { MonthFilter } from '../../shared/components/MonthFilter'
import { QueryState } from '../../shared/components/QueryState'
import { buildGeminiProPrompt, diagnoseMonth, type CapiInsight } from './lib/capiInsights'
import { describeContext, sentNames } from './lib/coach'
import { formatBRL, formatMonthTitle } from '../../shared/lib/format'
import { showToast } from '../../shared/lib/toast'
import { useMonth } from '../../shared/lib/useMonth'
import { analyzeCoach, useCoachAnalyses, useCoachPreview } from './api'
import { ApiError } from '../../shared/api/request'
import type { CoachPreview } from './api'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

export default function Coach() {
  const { month, setMonth, now } = useMonth()
  const preview = useCoachPreview(month)
  const analyses = useCoachAnalyses(month)
  const queryClient = useQueryClient()
  // O consentimento vale para os dados exatos que a pessoa viu (o hash); mudou o mês ou os dados, vale de novo conferir.
  const [agreedHash, setAgreedHash] = useState<string | null>(null)
  const [copied, setCopied] = useState<'none' | 'copied' | 'opened'>('none')

  const analyze = useMutation({
    mutationFn: ({ hash }: { hash: string }) => analyzeCoach(month, hash),
    // Depois de cada tentativa relê a prévia: se os dados mudaram (409), a pessoa confere o novo envio antes de tentar de novo.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['coach-preview'] })
      queryClient.invalidateQueries({ queryKey: ['coach-analyses'] })
    },
  })

  async function handleGeminiPro(prompt: string, openTab: boolean) {
    const ok = await copyText(prompt)
    if (ok) {
      setCopied(openTab ? 'opened' : 'copied')
      showToast(openTab ? 'Prompt copiado · cole no Gemini Pro!' : 'Prompt copiado!', 'ok', 3000)
      setTimeout(() => setCopied('none'), 3500)
    } else {
      showToast('Não consegui copiar automaticamente', 'bad', 3000)
    }
    if (openTab) window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer')
  }

  return (
    <>
      <h1 className="page-title">Capi · {formatMonthTitle(month)}</h1>
      <MonthFilter month={month} now={now} onChange={setMonth} warnPartial />

      <QueryState query={preview}>
        {(p) => {
          const diag = diagnoseMonth(p.context)
          const prompt = buildGeminiProPrompt(p.context)
          const agreed = agreedHash === p.hash

          return (
            <>
              <section className="capi-coach-hero" aria-labelledby="capi-hero-title">
                <div className="capi-coach-character">
                  <Capi mood={diag.mood} size={86} />
                </div>
                <div className="capi-coach-copy">
                  <p className="capi-coach-eyebrow">Análise instantânea da Capi</p>
                  <h2 id="capi-hero-title">{diag.headline}</h2>
                  <p className="capi-coach-speech">{diag.speech}</p>
                  <div className="capi-coach-pills">
                    <span className={`capi-pill ${diag.balance < 0 ? 'is-bad' : 'is-good'}`}>
                      Saldo: <strong>{formatBRL(diag.balance)}</strong>
                    </span>
                    {diag.potentialMonthlySaving > 0 && (
                      <span className="capi-pill">
                        Cortes possíveis: <strong>{formatBRL(diag.potentialMonthlySaving)}/mês</strong>
                      </span>
                    )}
                  </div>
                </div>
              </section>

              {diag.insights.length > 0 && (
                <section className="section-gap" aria-labelledby="capi-insights-title">
                  <h2 className="section-title capi-section-title" id="capi-insights-title">
                    Onde a Capi achou oportunidade
                  </h2>
                  <div className="capi-insights-grid">
                    {diag.insights.map((ins) => (
                      <InsightCard key={ins.id} insight={ins} />
                    ))}
                  </div>
                </section>
              )}

              <section className="card section-gap capi-ai-box" aria-labelledby="gemini-pro-title">
                <div className="capi-ai-head">
                  <div>
                    <h2 className="chart-title" id="gemini-pro-title">
                      Conversar com a Capi no seu Gemini Pro
                    </h2>
                    <p className="chart-sub">
                      Usa a assinatura Google AI Pro que você já tem, sem pagar API. O resumo já vai sem CPF e sem nomes de Pix.
                    </p>
                  </div>
                </div>
                <div className="form-actions section-gap">
                  <button type="button" className="btn btn-primary" onClick={() => void handleGeminiPro(prompt, true)}>
                    <ExternalLink size={15} aria-hidden="true" />
                    {copied === 'opened' ? 'Copiado! Cole no Gemini' : 'Copiar e abrir no Gemini Pro'}
                  </button>
                  <button type="button" className="btn" onClick={() => void handleGeminiPro(prompt, false)}>
                    {copied === 'copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                    {copied === 'copied' ? 'Prompt copiado!' : 'Só copiar prompt'}
                  </button>
                </div>
                <details className="coach-json">
                  <summary>Ver texto que será copiado</summary>
                  <pre>{prompt}</pre>
                </details>
              </section>

              {p.enabled ? (
                <section className="card section-gap" aria-labelledby="send-title">
                  <h2 className="chart-title" id="send-title">
                    Análise automática no app ({p.provider})
                  </h2>
                  <p className="chart-sub">Salva o plano de ação e lembra das suas respostas nos próximos meses.</p>
                  <label className="check section-gap">
                    <input type="checkbox" checked={agreed} onChange={(e) => setAgreedHash(e.target.checked ? p.hash : null)} />
                    Entendo que os dados resumidos abaixo serão enviados ao {p.provider}.
                  </label>
                  <div className="form-actions section-gap">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!agreed || analyze.isPending}
                      onClick={() => analyze.mutate({ hash: p.hash })}
                    >
                      <Sparkles size={15} aria-hidden="true" /> {analyze.isPending ? 'Capi analisando…' : 'Analisar aqui com IA'}
                    </button>
                  </div>
                  {analyze.isError && (
                    <p className="state error" role="alert">
                      {analyze.error instanceof ApiError ? analyze.error.message : 'Não foi possível analisar. Tente de novo.'}
                    </p>
                  )}
                  <SendPreview p={p} />
                </section>
              ) : (
                <section className="card section-gap" aria-labelledby="api-tip-title">
                  <h2 className="chart-title" id="api-tip-title">
                    Análise automática dentro do app (opcional)
                  </h2>
                  <p className="chart-sub">
                    {p.blockedReason} Você pode continuar usando o diagnóstico instantâneo da Capi acima e o botão do seu Gemini Pro, ou
                    adicionar uma chave gratuita do Google AI Studio nas configurações.
                  </p>
                  <div className="form-actions section-gap">
                    <Link to="/configuracoes" className="btn">
                      <Settings size={15} aria-hidden="true" /> Abrir Configurações
                    </Link>
                  </div>
                </section>
              )}

              {analyses.data && analyses.data.length > 0 && (
                <section className="section-gap" aria-labelledby="history-title">
                  <h2 className="chart-title" id="history-title">
                    Análises guardadas ({analyses.data.length})
                  </h2>
                  {analyses.data.map((an, i) =>
                    i === 0 ? (
                      <CoachAnalysisCard key={an.id} analysis={an} month={month} />
                    ) : (
                      <details key={an.id} className="coach-older">
                        <summary>
                          Análise anterior de {new Date(an.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                        </summary>
                        <CoachAnalysisCard analysis={an} month={month} />
                      </details>
                    ),
                  )}
                </section>
              )}

              <p className="tile-note section-gap">
                A Capi só analisa e sugere: nada muda sozinho. Os números vêm dos cálculos do app; isto não é aconselhamento financeiro.
              </p>
            </>
          )
        }}
      </QueryState>
    </>
  )
}

function InsightCard({ insight }: { insight: CapiInsight }) {
  return (
    <article className="card capi-insight-card">
      <span className={`capi-insight-badge is-${insight.tone}`}>{insight.badge}</span>
      <h3>{insight.title}</h3>
      <p>{insight.detail}</p>
      {insight.linkTo && insight.linkLabel && (
        <Link to={insight.linkTo} className="capi-insight-link">
          {insight.linkLabel}
        </Link>
      )}
    </article>
  )
}

function SendPreview({ p }: { p: CoachPreview }) {
  return (
    <details className="coach-preview section-gap">
      <summary className="coach-preview-summary">
        <span className="coach-preview-label">Ver exatamente o que será enviado ao {p.provider}</span>
        <span className="coach-preview-hint">Expandir</span>
      </summary>
      <p className="chart-sub section-gap">
        Nada é enviado até você tocar em &quot;Analisar aqui com IA&quot;, e nunca em segundo plano. Para tirar um item do envio, dispense-o na
        Revisão.
      </p>
      <ul className="coach-list">
        {describeContext(p.context).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {sentNames(p.context).length > 0 && (
        <>
          <h3 className="coach-sub">Nomes que vão no envio</h3>
          <ul className="coach-names">
            {sentNames(p.context).map((n, i) => (
              <li key={n + i}>{n}</li>
            ))}
          </ul>
        </>
      )}
      <details className="coach-json">
        <summary>Ver o JSON exato ({p.bytes} bytes)</summary>
        <pre>{JSON.stringify(p.context, null, 2)}</pre>
      </details>
    </details>
  )
}
