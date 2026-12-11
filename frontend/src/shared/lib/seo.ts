export interface RouteSEO {
  title: string
  description: string
  path: string
}

const DEFAULT_DESCRIPTION =
  'Painel pessoal de finanças com Open Finance: acompanhe saldos, faturas de cartão, gastos por categoria, orçamento, metas, projeção e investimentos.'

const ROUTE_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'Painel',
    description: 'Visão instantânea dos seus saldos bancários, cartões, faturas abertas, salário e dívidas.',
  },
  '/mes': {
    title: 'Ciclo',
    description: 'Acompanhe o ciclo do mês: entradas, gastos fixos, recorrências, cartão e saldo previsto.',
  },
  '/visao-geral': {
    title: 'Visão geral',
    description: 'Resumo consolidado de receitas, despesas e evolução mensal das suas finanças.',
  },
  '/transacoes': {
    title: 'Transações',
    description: 'Extrato completo de compras, pagamentos e transferências sincronizadas via Open Finance.',
  },
  '/faturas': {
    title: 'Faturas',
    description: 'Acompanhe faturas abertas, fechadas e futuras de todos os seus cartões de crédito.',
  },
  '/gastos': {
    title: 'Gastos',
    description: 'Distribuição de gastos por categoria e subcategoria com comparativos mensais.',
  },
  '/classificar': {
    title: 'Classificar',
    description: 'Organize categorias, subcategorias e regras automáticas de classificação de transações.',
  },
  '/orcamento': {
    title: 'Orçamento',
    description: 'Defina tetos de gasto por categoria e acompanhe o consumo em tempo real no ciclo.',
  },
  '/revisao': {
    title: 'Revisão',
    description: 'Revisão inteligente de gastos, assinaturas e sugestões práticas de economia.',
  },
  '/metas': {
    title: 'Metas',
    description: 'Planeje e acompanhe o progresso das suas metas financeiras e reservas.',
  },
  '/fornecedores': {
    title: 'Fornecedores',
    description: 'Controle pagamentos recorrentes e planos de fornecedores e prestadores.',
  },
  '/coach': {
    title: 'Coach',
    description: 'Análises financeiras personalizadas com inteligência artificial sobre seus gastos.',
  },
  '/projecao': {
    title: 'Projeção',
    description: 'Simule e projete seu saldo futuro considerando parcelas, contas fixas e receitas.',
  },
  '/comparacoes': {
    title: 'Comparações',
    description: 'Compare períodos, categorias e tendências de gastos mês a mês.',
  },
  '/investimentos': {
    title: 'Investimentos',
    description: 'Acompanhe posições, rentabilidade e movimentações da sua carteira de investimentos.',
  },
  '/configuracoes': {
    title: 'Configurações',
    description: 'Gerencie conexões Open Finance, segurança, ciclos de salário e preferências do FinAssist.',
  },
  '/login': {
    title: 'Entrar',
    description: 'Acesse seu painel financeiro pessoal FinAssist com segurança.',
  },
  '/setup': {
    title: 'Configuração inicial',
    description: 'Configure sua instalação pessoal do FinAssist em poucos passos.',
  },
}

export function resolveRouteSEO(pathname: string, owner?: string): RouteSEO {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '')
  const match =
    ROUTE_META[normalized] ??
    Object.entries(ROUTE_META).find(([prefix]) => prefix !== '/' && normalized.startsWith(prefix))?.[1]

  const brand = owner?.trim() ? `FinAssist de ${owner.trim()}` : 'FinAssist'
  const title = match ? `${match.title} · ${brand}` : `${brand} — Painel Pessoal de Finanças`
  const description = match?.description ?? DEFAULT_DESCRIPTION

  return { title, description, path: normalized || '/' }
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  if (el.getAttribute('content') !== content) {
    el.setAttribute('content', content)
  }
}

function upsertCanonical(path: string) {
  let link = document.head.querySelector('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.setAttribute('rel', 'canonical')
    document.head.appendChild(link)
  }
  const href = typeof window !== 'undefined' ? `${window.location.origin}${path}` : path
  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href)
  }
}

export function applyRouteSEO(pathname: string, owner?: string): RouteSEO {
  const seo = resolveRouteSEO(pathname, owner)
  if (typeof document === 'undefined') return seo

  document.title = seo.title
  upsertMeta('name', 'description', seo.description)
  upsertMeta('property', 'og:title', seo.title)
  upsertMeta('property', 'og:description', seo.description)
  upsertMeta('name', 'twitter:title', seo.title)
  upsertMeta('name', 'twitter:description', seo.description)
  upsertCanonical(seo.path)

  return seo
}
