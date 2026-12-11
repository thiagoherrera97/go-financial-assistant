import { Suspense } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { Layout } from '../../shell/Layout'
import { RouteErrorBoundary } from '../../shared/components/RouteErrorBoundary'
import { isSetupRequired } from '../../shared/api/request'
import { setCurrentCycle } from '../../shared/lib/months'
import { useMe } from './api'
import { needsLogin } from './lib/login'

function PageFallback() {
  return (
    <div className="route-fallback" aria-busy="true" aria-label="Carregando tela">
      <div className="skel skel-title" />
      <div className="skel skel-hero" />
    </div>
  )
}

export function RequireAuth() {
  const me = useMe()
  const { pathname } = useLocation()
  if (me.isPending) {
    // Mantém a mesma geometria do shell para evitar layout shift (CLS = 0) durante a checagem de sessão.
    return (
      <div className="boot-shell" aria-busy="true" aria-label="Carregando FinAssist">
        <div className="boot-bar" />
        <div className="boot-main">
          <div className="boot-hero" />
          <div className="boot-grid">
            <div className="boot-card" />
            <div className="boot-card" />
          </div>
        </div>
      </div>
    )
  }
  // App ainda não configurado: a API só atende o setup.
  if (isSetupRequired(me.error)) return <Navigate to="/setup" replace />
  if (needsLogin(me.error)) return <Navigate to="/login" replace />
  // Qualquer outra falha (rede, app reiniciando) não é falta de senha: avisa e deixa tentar de novo.
  if (me.isError)
    return (
      <div className="state" role="alert">
        Não foi possível falar com o FinAssist agora.
        <button type="button" className="btn" onClick={() => void me.refetch()}>
          Tentar de novo
        </button>
      </div>
    )
  setCurrentCycle(me.data.cycle?.month ?? null)
  return (
    <Layout>
      <RouteErrorBoundary resetKey={pathname}>
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </RouteErrorBoundary>
    </Layout>
  )
}
