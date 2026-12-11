import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App'
import './index.css'
import { applyStoredTheme } from './shared/lib/theme'
import { initTactileFeedback } from './shared/lib/tactile'
import { ApiError, request } from './shared/api/request'
import { initWebVitals } from './shared/lib/tracking'
import { prefetchRoute, routeLoaders } from './routes'

applyStoredTheme()
initTactileFeedback()

const queryClient: QueryClient = new QueryClient({
  // Sessão expirada no meio do uso: revalida /api/me, que leva ao login. O 401 do próprio
  // /api/me é o resultado esperado de "sem sessão" e não pode se reinvalidar (loop de requisições).
  queryCache: new QueryCache({
    onError: (error, query) => {
      // O mesmo vale para {"setup": "required"} (setup reaberto): /api/me leva à tela do setup.
      if (error instanceof ApiError && (error.status === 401 || error.setupRequired) && query.queryKey[0] !== 'me') {
        void queryClient.invalidateQueries({ queryKey: ['me'] })
      }
    },
  }),
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
      gcTime: 10 * 60_000,
    },
  },
})

// Elimina o waterfall na entrada: dispara /api/me e os dados + chunk da rota inicial em paralelo.
const initialPath = window.location.pathname
if (initialPath !== '/login' && initialPath !== '/setup') {
  void queryClient.prefetchQuery({ queryKey: ['me'], queryFn: () => request('/api/me'), staleTime: 60_000 })
  if (initialPath === '/' || initialPath === '/contas') {
    void routeLoaders['/']()
    void queryClient.prefetchQuery({ queryKey: ['balances'], queryFn: () => request('/api/balances') })
    void queryClient.prefetchQuery({ queryKey: ['salary'], queryFn: () => request('/api/salary') })
    void queryClient.prefetchQuery({ queryKey: ['debts'], queryFn: () => request('/api/debts') })
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)

// Telemetria RUM (Web Vitals) e registro do Service Worker fora do caminho crítico de renderização.
const runIdle = (fn: () => void) => {
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(fn, { timeout: 2500 })
  } else {
    setTimeout(fn, 1)
  }
}

// Se um chunk antigo falhar logo após uma atualização do container, recarrega uma vez em vez de ficar preso.
window.addEventListener('vite:preloadError', () => {
  const key = 'finassist-chunk-reload'
  try {
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1')
      window.location.reload()
    }
  } catch {
    window.location.reload()
  }
})

runIdle(() => {
  initWebVitals()
  // Pré-carrega os 4 destinos da barra inferior em segundo plano para troca instantânea no celular.
  if (initialPath !== '/login' && initialPath !== '/setup') {
    for (const path of ['/', '/mes', '/transacoes', '/faturas']) prefetchRoute(path)
  }
})

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener(
    'load',
    () => {
      runIdle(() => {
        void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
      })
    },
    { once: true },
  )
}
