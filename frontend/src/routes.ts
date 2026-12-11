import { lazy, type ComponentType } from 'react'

type Loader = () => Promise<{ default: ComponentType }>

// Cada rota tem seu próprio chunk sob demanda (code splitting) e pode ser pré-carregada no hover/toque do menu.
export const routeLoaders = {
  '/login': () => import('./features/auth/Login'),
  '/setup': () => import('./features/setup/Setup'),
  '/': () => import('./features/balances/Panel'),
  '/mes': () => import('./features/month/MonthSheet'),
  '/visao-geral': () => import('./features/overview/Overview'),
  '/investimentos': () => import('./features/investments/Investments'),
  '/comparacoes': () => import('./features/compare/Compare'),
  '/transacoes': () => import('./features/transactions/Transactions'),
  '/faturas': () => import('./features/cards/CardBills'),
  '/projecao': () => import('./features/projection/Projection'),
  '/orcamento': () => import('./features/budget/Budget'),
  '/revisao': () => import('./features/review/Review'),
  '/metas': () => import('./features/goals/Goals'),
  '/fornecedores': () => import('./features/vendors/Vendors'),
  '/coach': () => import('./features/coach/Coach'),
  '/gastos': () => import('./features/spending/Spending'),
  '/configuracoes': () => import('./features/settings/Settings'),
  '/classificar': () => import('./features/categorize/Categorize'),
} satisfies Record<string, Loader>

export type RoutePath = keyof typeof routeLoaders

const prefetched = new Set<string>()

/** Pré-carrega o chunk JS/CSS de uma rota no hover/focus/toque para navegação instantânea (0 ms). */
export function prefetchRoute(path: string) {
  if (prefetched.has(path)) return
  const loader = routeLoaders[path as RoutePath]
  if (!loader) return
  prefetched.add(path)
  void loader().catch(() => {
    prefetched.delete(path)
  })
}

export const LazyLogin = lazy(routeLoaders['/login'])
export const LazySetup = lazy(routeLoaders['/setup'])
export const LazyPanel = lazy(routeLoaders['/'])
export const LazyMonthSheet = lazy(routeLoaders['/mes'])
export const LazyOverview = lazy(routeLoaders['/visao-geral'])
export const LazyInvestments = lazy(routeLoaders['/investimentos'])
export const LazyCompare = lazy(routeLoaders['/comparacoes'])
export const LazyTransactions = lazy(routeLoaders['/transacoes'])
export const LazyCardBills = lazy(routeLoaders['/faturas'])
export const LazyProjection = lazy(routeLoaders['/projecao'])
export const LazyBudget = lazy(routeLoaders['/orcamento'])
export const LazyReview = lazy(routeLoaders['/revisao'])
export const LazyGoals = lazy(routeLoaders['/metas'])
export const LazyVendors = lazy(routeLoaders['/fornecedores'])
export const LazyCoach = lazy(routeLoaders['/coach'])
export const LazySpending = lazy(routeLoaders['/gastos'])
export const LazySettings = lazy(routeLoaders['/configuracoes'])
export const LazyCategorize = lazy(routeLoaders['/classificar'])
