import type { CapiMood } from '../../../shared/components/Capi'
import { formatBRL, formatMonthLong, formatPercent } from '../../../shared/lib/format'
import type { CoachContext } from '../api'

export interface CapiInsight {
  id: string
  tone: 'good' | 'bad' | 'neutral'
  badge: string
  title: string
  detail: string
  linkTo?: string
  linkLabel?: string
}

export interface CapiDiagnosis {
  mood: CapiMood
  headline: string
  speech: string
  balance: number
  savingsRate: number | null
  potentialMonthlySaving: number
  insights: CapiInsight[]
  topCuts: CoachContext['sugestoes']
}

interface CategoryTrend {
  name: string
  current: number
  average: number
  diff: number
  ratio: number
}

function categoryTrends(c: CoachContext): CategoryTrend[] {
  const out: CategoryTrend[] = []
  for (const cat of c.categorias) {
    if (cat.gasto_por_mes.length === 0) continue
    const current = cat.gasto_por_mes[cat.gasto_por_mes.length - 1] ?? 0
    const prev = cat.gasto_por_mes.slice(0, -1).filter((v) => v > 0)
    const average = prev.length > 0 ? prev.reduce((a, b) => a + b, 0) / prev.length : 0
    const diff = current - average
    const ratio = average > 0 ? diff / average : 0
    out.push({ name: cat.nome, current, average, diff, ratio })
  }
  return out
}

/** Diagnóstico instantâneo e gratuito da Capi sobre o mês atual, usando os números já calculados no servidor. */
export function diagnoseMonth(c: CoachContext): CapiDiagnosis {
  const balance = c.receita_do_mes - c.despesa_do_mes
  const savingsRate = c.receita_do_mes > 0 ? balance / c.receita_do_mes : null
  const topCuts = [...c.sugestoes]
    .filter((s) => s.economia_possivel > 0)
    .sort((a, b) => b.economia_possivel - a.economia_possivel)
    .slice(0, 3)
  const potentialMonthlySaving = c.sugestoes.reduce((sum, s) => sum + Math.max(0, s.economia_possivel), 0)

  const trends = categoryTrends(c)
  const topCategory = [...trends].sort((a, b) => b.current - a.current)[0]
  const spikes = trends
    .filter((t) => t.current >= 100 && t.average > 0 && t.ratio >= 0.2)
    .sort((a, b) => b.diff - a.diff)
  const drops = trends
    .filter((t) => t.average >= 100 && t.ratio <= -0.2)
    .sort((a, b) => a.diff - b.diff)

  const bigSpike = spikes[0] && spikes[0].ratio >= 0.5 && spikes[0].diff >= 300
  let mood: CapiMood = 'neutral'
  if (balance < 0 || (savingsRate !== null && savingsRate < 0.08) || bigSpike) {
    mood = 'worried'
  } else if (savingsRate !== null && savingsRate >= 0.15 && !bigSpike) {
    mood = 'happy'
  }

  let headline = `Resumo de ${formatMonthLong(c.mes)}`
  let speech = 'Dei uma olhada nos seus números e separei onde vale focar primeiro.'
  if (balance < 0) {
    headline = 'As despesas passaram da receita'
    speech = `Faltam ${formatBRL(-balance)} para empatar este ciclo. Vale atacar logo os maiores desvios abaixo.`
  } else if (mood === 'happy' && savingsRate !== null) {
    headline = `Sobrou ${formatPercent(savingsRate)} da receita`
    speech =
      potentialMonthlySaving > 0
        ? `Ritmo muito bom! Ainda dá para liberar até ${formatBRL(potentialMonthlySaving)}/mês com ajustes rápidos.`
        : 'Ritmo muito saudável neste ciclo — tudo bem equilibrado por aqui.'
  } else if (bigSpike && spikes[0]) {
    headline = `${spikes[0].name} fugiu da sua média`
    speech = `Mesmo com saldo positivo, ${spikes[0].name} subiu ${formatPercent(spikes[0].ratio)} acima do normal.`
  } else if (savingsRate !== null && savingsRate < 0.08) {
    headline = 'Margem apertada neste ciclo'
    speech = `Você está fechando com só ${formatPercent(savingsRate)} de folga. Pequenos cortes já fazem diferença.`
  }

  const insights: CapiInsight[] = []

  if (spikes.length > 0) {
    const s = spikes[0]
    insights.push({
      id: 'spike',
      tone: 'bad',
      badge: `+${formatPercent(s.ratio)} vs média`,
      title: `${s.name} disparou neste ciclo`,
      detail: `Você gastou ${formatBRL(s.current)} contra uma média de ${formatBRL(s.average)} (${formatBRL(s.diff)} acima do habitual).`,
      linkTo: `/gastos?mes=${c.mes}`,
      linkLabel: 'Ver em Gastos →',
    })
  }

  if (potentialMonthlySaving > 0 && topCuts.length > 0) {
    const first = topCuts[0]
    insights.push({
      id: 'cuts',
      tone: 'neutral',
      badge: `Até ${formatBRL(potentialMonthlySaving * 12)}/ano`,
      title: `${c.sugestoes.length} oportunidades de corte encontradas`,
      detail: `Começando por ${first.nome} (${formatBRL(first.economia_possivel)}/mês). Ao todo, dá para economizar até ${formatBRL(potentialMonthlySaving)} por mês.`,
      linkTo: `/revisao?mes=${c.mes}`,
      linkLabel: 'Abrir Revisão →',
    })
  }

  if (topCategory && topCategory.current > 0 && c.despesa_do_mes > 0) {
    const share = topCategory.current / c.despesa_do_mes
    insights.push({
      id: 'top-cat',
      tone: 'neutral',
      badge: `${formatPercent(share)} dos gastos`,
      title: `${topCategory.name} é o maior peso do mês`,
      detail: `Somou ${formatBRL(topCategory.current)} até aqui no ciclo de ${formatMonthLong(c.mes)}.`,
      linkTo: `/transacoes?mes=${c.mes}`,
      linkLabel: 'Ver lançamentos →',
    })
  }

  if (drops.length > 0) {
    const d = drops[0]
    insights.push({
      id: 'drop',
      tone: 'good',
      badge: `${formatPercent(d.ratio)} vs média`,
      title: `${d.name} veio abaixo da média`,
      detail: `Foram ${formatBRL(d.current)} contra ${formatBRL(d.average)} normalmente (${formatBRL(-d.diff)} a menos).`,
    })
  }

  const pendingGoal = c.metas.find((m) => !m.atingida && m.alvo > 0)
  if (pendingGoal) {
    const pct = Math.min(1, Math.max(0, pendingGoal.atual / pendingGoal.alvo))
    insights.push({
      id: 'goal',
      tone: pct >= 0.75 ? 'good' : 'neutral',
      badge: `${formatPercent(pct)} concluída`,
      title: `Meta: ${pendingGoal.nome}`,
      detail: `Você já tem ${formatBRL(pendingGoal.atual)} de ${formatBRL(pendingGoal.alvo)}.`,
      linkTo: '/metas',
      linkLabel: 'Ver Metas →',
    })
  }

  return {
    mood,
    headline,
    speech,
    balance,
    savingsRate,
    potentialMonthlySaving,
    insights,
    topCuts,
  }
}

/**
 * Monta um prompt pronto, claro e anonimizado (sem CPF nem nomes de Pix) para colar direto no Google AI Pro
 * (gemini.google.com) e aproveitar a assinatura que a pessoa já tem.
 */
export function buildGeminiProPrompt(c: CoachContext): string {
  const balance = c.receita_do_mes - c.despesa_do_mes
  const rate = c.receita_do_mes > 0 ? formatPercent(balance / c.receita_do_mes) : '—'
  const trends = categoryTrends(c)
    .filter((t) => t.current > 0 || t.average > 0)
    .sort((a, b) => b.current - a.current)

  const lines: string[] = [
    `Atue como a Capi, minha analista pessoal de finanças. Seja direta, prática e empática, em português do Brasil.`,
    ``,
    `## Resumo do ciclo (${formatMonthLong(c.mes)})`,
    `- Receitas: ${formatBRL(c.receita_do_mes)}`,
    `- Despesas: ${formatBRL(c.despesa_do_mes)}`,
    `- Saldo: ${formatBRL(balance)} (${rate} da receita)`,
  ]

  if (trends.length > 0) {
    lines.push(``, `## Gastos por categoria (mês atual vs média dos meses anteriores)`)
    for (const t of trends) {
      const avg = t.average > 0 ? ` · média ${formatBRL(t.average)} (${t.ratio >= 0 ? '+' : ''}${formatPercent(t.ratio)})` : ''
      lines.push(`- ${t.name}: ${formatBRL(t.current)}${avg}`)
    }
  }

  if (c.sugestoes.length > 0) {
    lines.push(``, `## Itens levantados na Revisão (possíveis cortes/ajustes)`)
    for (const s of [...c.sugestoes].sort((a, b) => b.economia_possivel - a.economia_possivel).slice(0, 10)) {
      lines.push(
        `- ${s.nome} (${s.categoria} · ${s.tipo}): ${formatBRL(s.valor_no_mes)}/mês · economia possível ${formatBRL(s.economia_possivel)}/mês`,
      )
    }
  }

  if (c.metas.length > 0) {
    lines.push(``, `## Metas`)
    for (const m of c.metas) {
      lines.push(`- ${m.nome} (${m.tipo}): ${formatBRL(m.atual)} de ${formatBRL(m.alvo)}${m.atingida ? ' [atingida]' : ''}`)
    }
  }

  if (c.memoria.length > 0) {
    const answers = c.memoria.flatMap((m) => m.respostas)
    if (answers.length > 0) {
      lines.push(``, `## Contexto que já te contei antes`)
      for (const r of answers.slice(0, 6)) {
        lines.push(`- ${r.sobre ? `${r.sobre}: ` : ''}${r.pergunta} → ${r.resposta}`)
      }
    }
  }

  lines.push(
    ``,
    `## O que eu quero que você faça`,
    `1. Dê um diagnóstico direto do meu mês em 3 pontos objetivos (o que está ótimo e o que merece atenção).`,
    `2. Liste os 3 cortes ou ajustes de maior impacto para o próximo ciclo, estimando quanto economizo em 12 meses.`,
    `3. Faça 2 perguntas rápidas para me ajudar a decidir o que manter ou cortar.`,
  )

  return lines.join('\n')
}
