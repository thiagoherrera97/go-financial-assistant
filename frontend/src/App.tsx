import { Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { RequireAuth } from './features/auth/RequireAuth'
import {
  LazyBudget,
  LazyCardBills,
  LazyCategorize,
  LazyCoach,
  LazyCompare,
  LazyGoals,
  LazyInvestments,
  LazyLogin,
  LazyMonthSheet,
  LazyOverview,
  LazyPanel,
  LazyProjection,
  LazyReview,
  LazySettings,
  LazySetup,
  LazySpending,
  LazyTransactions,
  LazyVendors,
} from './routes'

function RouteFallback() {
  return (
    <div className="route-fallback" aria-busy="true" aria-label="Carregando tela">
      <div className="skel skel-title" />
      <div className="skel skel-hero" />
      <div className="skel-grid">
        <div className="skel skel-card" />
        <div className="skel skel-card" />
      </div>
    </div>
  )
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <Suspense fallback={<RouteFallback />}>
            <LazyLogin />
          </Suspense>
        }
      />
      <Route
        path="/setup"
        element={
          <Suspense fallback={<RouteFallback />}>
            <LazySetup />
          </Suspense>
        }
      />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<LazyPanel />} />
        <Route path="/mes" element={<LazyMonthSheet />} />
        <Route path="/visao-geral" element={<LazyOverview />} />
        <Route path="/investimentos" element={<LazyInvestments />} />
        <Route path="/comparacoes" element={<LazyCompare />} />
        <Route path="/transacoes" element={<LazyTransactions />} />
        <Route path="/faturas" element={<LazyCardBills />} />
        <Route path="/contas" element={<Navigate to="/" replace />} />
        <Route path="/projecao" element={<LazyProjection />} />
        <Route path="/orcamento" element={<LazyBudget />} />
        <Route path="/revisao" element={<LazyReview />} />
        <Route path="/metas" element={<LazyGoals />} />
        <Route path="/fornecedores" element={<LazyVendors />} />
        <Route path="/coach" element={<LazyCoach />} />
        <Route path="/gastos" element={<LazySpending />} />
        <Route path="/configuracoes" element={<LazySettings />} />
        <Route path="/classificar" element={<LazyCategorize />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
