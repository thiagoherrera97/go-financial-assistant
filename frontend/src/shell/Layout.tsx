import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  Calculator,
  ChartPie,
  CreditCard,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Gem,
  GitCompareArrows,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  ScanSearch,
  Scale,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tags,
  Target,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { useTheme } from '../shared/lib/theme'
import { logout, useMe } from '../features/auth/api'
import { Capi } from '../shared/components/Capi'
import { SyncControl } from '../shared/components/SyncControl'
import { ToastHost } from '../shared/components/ToastHost'
import { ComposeFab } from '../shared/components/ComposeFab'
import { ComposeProvider } from '../shared/lib/compose'
import { useCompose } from '../shared/lib/composeContext'
import { useHideValues } from '../shared/lib/hideValues'
import { showToast } from '../shared/lib/toast'
import { useSync } from '../shared/lib/useSync'
import { prefetchRoute } from '../routes'
import { applyRouteSEO } from '../shared/lib/seo'
import { trackEvent, trackPageView } from '../shared/lib/tracking'
import { useDrawerSwipe } from './useDrawerSwipe'
import { usePullToRefresh } from './usePullToRefresh'

const LazyComposePanel = lazy(() => import('../shared/components/ComposePanel').then((m) => ({ default: m.ComposePanel })))
const LazyCommandPalette = lazy(() => import('./CommandPalette'))

interface Item {
  to: string
  label: string
  Icon: LucideIcon
}

// O menu é agrupado por assunto; a ordem dentro de cada grupo vai do mais usado ao menos usado.
// tone: a cor do quadradinho atrás dos ícones da seção (ajuda a achar o grupo de olho; ver .side-ico).
const SECTIONS: { title?: string; tone: string; items: Item[] }[] = [
  {
    tone: 'home',
    items: [
      { to: '/', label: 'Painel', Icon: Landmark },
      { to: '/mes', label: 'Ciclo', Icon: FileSpreadsheet },
      { to: '/visao-geral', label: 'Visão geral', Icon: LayoutDashboard },
    ],
  },
  {
    title: 'Dia a dia',
    tone: 'daily',
    items: [
      { to: '/transacoes', label: 'Transações', Icon: ArrowLeftRight },
      { to: '/faturas', label: 'Faturas', Icon: CreditCard },
      { to: '/gastos', label: 'Gastos', Icon: ChartPie },
      { to: '/classificar', label: 'Classificar', Icon: Tags },
      { to: '/orcamento', label: 'Orçamento', Icon: Scale },
    ],
  },
  {
    title: 'Planejamento',
    tone: 'plan',
    items: [
      { to: '/revisao', label: 'Revisão', Icon: ScanSearch },
      { to: '/metas', label: 'Metas', Icon: Target },
      { to: '/fornecedores', label: 'Fornecedores', Icon: Gem },
      { to: '/coach', label: 'Capi (Análise)', Icon: Sparkles },
      { to: '/projecao', label: 'Projeção', Icon: Calculator },
      { to: '/comparacoes', label: 'Comparações', Icon: GitCompareArrows },
    ],
  },
  { title: 'Patrimônio', tone: 'wealth', items: [{ to: '/investimentos', label: 'Investimentos', Icon: TrendingUp }] },
]

// Atalhos de polegar no celular: os 4 destinos mais usados no dia a dia + botão "Mais" que abre a gaveta.
const MOBILE_DOCK: Item[] = [
  { to: '/', label: 'Painel', Icon: Landmark },
  { to: '/mes', label: 'Ciclo', Icon: FileSpreadsheet },
  { to: '/transacoes', label: 'Transações', Icon: ArrowLeftRight },
  { to: '/faturas', label: 'Faturas', Icon: CreditCard },
]

function isDockRoute(pathname: string): boolean {
  return MOBILE_DOCK.some(({ to }) => (to === '/' ? pathname === '/' : pathname.startsWith(to)))
}

function useIsNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 899px)').matches : false))
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 899px)')
    const onChange = () => setNarrow(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return narrow
}

function MobileBarActions() {
  const { setOpen: setComposeOpen } = useCompose()
  const { hidden, toggle } = useHideValues()
  const EyeIcon = hidden ? EyeOff : Eye

  return (
    <span className="mobilebar-end">
      <button
        type="button"
        className="mobilebar-capi"
        aria-label="Lançar uma transação com a Capi"
        onClick={() => {
          trackEvent('compose_open')
          setComposeOpen(true)
        }}
      >
        <Capi mood="neutral" size={34} />
        <span className="mobilebar-capi-plus" aria-hidden="true">
          <Plus size={10} strokeWidth={3} />
        </span>
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'}
        aria-pressed={hidden}
        onClick={() => {
          trackEvent('hide_values_toggle', undefined, hidden ? 0 : 1)
          toggle()
        }}
      >
        <EyeIcon size={20} aria-hidden="true" />
      </button>
      <SyncControl compact />
    </span>
  )
}

function ComposePanelSlot() {
  const { open } = useCompose()
  if (!open) return null
  return (
    <Suspense fallback={null}>
      <LazyComposePanel />
    </Suspense>
  )
}

function CommandPaletteTrigger({
  paletteOpen,
  setPaletteOpen,
  theme,
  onToggleTheme,
  privacyHidden,
  onTogglePrivacy,
  onTriggerSync,
}: {
  paletteOpen: boolean
  setPaletteOpen: (open: boolean) => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  privacyHidden: boolean
  onTogglePrivacy: () => void
  onTriggerSync: () => void
}) {
  const { setOpen: setComposeOpen } = useCompose()

  const paletteItems = useMemo(
    () => [
      ...SECTIONS.flatMap((s) =>
        s.items.map((item) => ({
          ...item,
          section: s.title ?? 'Início',
        })),
      ),
      { to: '/configuracoes', label: 'Configurações', section: 'Sistema', Icon: Settings },
    ],
    [],
  )

  if (!paletteOpen) return null
  return (
    <Suspense fallback={null}>
      <LazyCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={paletteItems}
        theme={theme}
        onToggleTheme={onToggleTheme}
        privacyHidden={privacyHidden}
        onTogglePrivacy={onTogglePrivacy}
        onTriggerSync={onTriggerSync}
        onOpenCompose={() => setComposeOpen(true)}
      />
    </Suspense>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { theme, toggle } = useTheme()
  const { hidden: privacyHidden, toggle: togglePrivacy } = useHideValues()
  const me = useMe().data
  const noAuth = me?.noAuth ?? false
  const owner = me?.name?.trim() ?? ''
  const screen = screenLabel(pathname)

  // Atualiza título, meta description, Open Graph, canonical, registra pageview e volta ao topo a cada navegação.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    applyRouteSEO(pathname, owner)
    trackPageView(pathname)
  }, [pathname, owner])

  const [open, setOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const isNarrow = useIsNarrow()
  const sidebarRef = useRef<HTMLElement>(null)
  const sync = useSync()
  const dragging = useDrawerSwipe({ enabled: isNarrow && !paletteOpen, open, setOpen, sidebarRef })
  const moreActive = !isDockRoute(pathname)

  function triggerGlobalSync() {
    if (sync.pending) return
    trackEvent('sync_trigger')
    sync.mutate(undefined, {
      onSuccess: (r) => {
        const news = r.inserted === 0 ? 'Tudo em dia · nada novo' : `${r.inserted} ${r.inserted === 1 ? 'lançamento novo' : 'lançamentos novos'}`
        const msg = r.reconciled > 0 ? `${news}, ${r.reconciled} conciliado(s)` : news
        showToast(r.partial ? `${msg} (alguns bancos falharam)` : msg, r.partial ? 'info' : 'ok', 3500)
      },
      onError: () => showToast('Não foi possível sincronizar agora.', 'bad', 3600),
    })
  }

  const ptr = usePullToRefresh({
    enabled: isNarrow && !open && !paletteOpen,
    busy: sync.pending,
    onTrigger: triggerGlobalSync,
  })

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Em telas estreitas o menu é uma gaveta: Esc fecha.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  // Atalho global ⌘K / Ctrl+K para navegação rápida.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((prev) => {
          if (!prev) trackEvent('command_palette_open')
          return !prev
        })
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  function handleThemeToggle() {
    trackEvent('theme_toggle')
    toggle()
  }

  async function handleLogout() {
    // Se o logout falhar, o cookie expira sozinho; mesmo assim saímos da tela.
    await logout().catch(() => undefined)
    queryClient.clear()
    navigate('/login', { replace: true })
  }

  return (
    <ComposeProvider>
      <a className="skip-link" href="#main-content">
        Pular para o conteúdo
      </a>
      <div className="app">
        <header className={`mobilebar ${scrolled ? 'is-scrolled' : ''}`}>
          {/* No celular tocar na marca/título no canto superior esquerdo abre ou fecha a gaveta lateral. */}
          <button
            type="button"
            className="mobilebar-title"
            aria-label={open ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={open}
            aria-controls="sidebar"
            onClick={() => setOpen((v) => !v)}
          >
            <span className="brand-mark" aria-hidden="true">{owner ? owner.charAt(0).toUpperCase() : 'F'}</span>
            <span className="mobilebar-text">
              <strong>{screen || 'FinAssist'}</strong>
              <small>{owner ? `FinAssist de ${owner}` : 'FinAssist'}</small>
            </span>
          </button>
          <MobileBarActions />
        </header>

        {(open || dragging) && <button type="button" className="scrim" aria-label="Fechar menu" onClick={() => setOpen(false)} />}

        <aside
          ref={sidebarRef}
          id="sidebar"
          className={`sidebar ${open ? 'is-open' : ''} ${dragging ? 'is-dragging' : ''}`}
          inert={isNarrow && !open && !dragging ? true : undefined}
        >
          <div className="side-brand">
            <span className="brand">
              <span className="brand-mark" aria-hidden="true">{owner ? owner.charAt(0).toUpperCase() : 'F'}</span>
              <span className="brand-text">
                FinAssist
                {owner && <small className="brand-owner">de {owner}</small>}
              </span>
            </span>
            <button type="button" className="icon-btn side-close" aria-label="Fechar menu" onClick={() => setOpen(false)}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="side-search"
            onClick={() => {
              trackEvent('command_palette_open')
              setOpen(false)
              setPaletteOpen(true)
            }}
          >
            <Search size={15} aria-hidden="true" />
            <span>Ir para…</span>
            <kbd aria-hidden="true">⌘K</kbd>
          </button>

          <SyncControl />

          <nav aria-label="Principal" className="side-nav">
            {SECTIONS.map((section, i) => (
              <div className={`side-section tone-${section.tone}`} key={section.title ?? i}>
                {section.title && <p className="side-title">{section.title}</p>}
                {section.items.map(({ to, label, Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    className="side-link"
                    onMouseEnter={() => prefetchRoute(to)}
                    onFocus={() => prefetchRoute(to)}
                    onTouchStart={() => prefetchRoute(to)}
                    onClick={() => setOpen(false)}
                  >
                    <span className="side-ico" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    {label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          <div className="side-foot">
            <NavLink
              to="/configuracoes"
              className="side-link"
              onMouseEnter={() => prefetchRoute('/configuracoes')}
              onFocus={() => prefetchRoute('/configuracoes')}
              onClick={() => setOpen(false)}
            >
              <Settings size={18} aria-hidden="true" />
              Configurações
            </NavLink>
            <button
              type="button"
              className="side-link"
              aria-pressed={privacyHidden}
              onClick={() => {
                trackEvent('hide_values_toggle', undefined, privacyHidden ? 0 : 1)
                togglePrivacy()
              }}
            >
              {privacyHidden ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              {privacyHidden ? 'Mostrar valores' : 'Ocultar valores'}
            </button>
            <button type="button" className="side-link" onClick={handleThemeToggle}>
              {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
              {theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
            </button>
            {!noAuth && (
              <button type="button" className="side-link" onClick={handleLogout}>
                <LogOut size={18} aria-hidden="true" />
                Sair
              </button>
            )}
          </div>
        </aside>

        <main id="main-content" className="content">
          {ptr.pull > 10 && (
            <div
              className={`ptr-pill ${ptr.ready ? 'is-ready' : ''}`}
              style={{ transform: `translate(-50%, ${ptr.pull - 26}px) scale(${0.86 + ptr.progress * 0.14})`, opacity: Math.min(1, ptr.progress * 1.25) }}
              aria-hidden="true"
            >
              <Capi mood={ptr.ready ? 'happy' : 'neutral'} size={26} />
              <RefreshCw size={14} style={{ transform: `rotate(${ptr.progress * 210}deg)` }} />
              <span>{ptr.ready ? 'Solte para sincronizar' : 'Puxe para sincronizar'}</span>
            </div>
          )}
          {/* A chave remonta o miolo a cada tela: a entrada (.route) só anima na troca de página. */}
          <div
            className="container route"
            key={pathname}
            style={ptr.pull > 0 ? { transform: `translateY(${Math.round(ptr.pull * 0.45)}px)`, transition: 'none' } : undefined}
          >
            {children}
          </div>
        </main>

        {/* Barra inferior fixa no celular (thumb-zone) para navegação em 1 toque sem abrir a gaveta. */}
        <nav className="bottom-nav" aria-label="Acesso rápido">
          {MOBILE_DOCK.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className="bottom-nav-link"
              onTouchStart={() => prefetchRoute(to)}
              onMouseEnter={() => prefetchRoute(to)}
              onClick={() => {
                setOpen(false)
                if (to === '/' ? pathname === '/' : pathname.startsWith(to)) {
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }
              }}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            className={`bottom-nav-link ${moreActive || open ? 'active' : ''}`}
            aria-label={open ? 'Fechar menu' : 'Mais telas'}
            aria-expanded={open}
            aria-controls="sidebar"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            <span>{open ? 'Fechar' : 'Mais'}</span>
          </button>
        </nav>

        <ComposeFab />
        <ComposePanelSlot />
        <ToastHost />
        <CommandPaletteTrigger
          paletteOpen={paletteOpen}
          setPaletteOpen={setPaletteOpen}
          theme={theme}
          onToggleTheme={handleThemeToggle}
          privacyHidden={privacyHidden}
          onTogglePrivacy={() => {
            trackEvent('hide_values_toggle', undefined, privacyHidden ? 0 : 1)
            togglePrivacy()
          }}
          onTriggerSync={triggerGlobalSync}
        />
      </div>
    </ComposeProvider>
  )
}

/** O nome da tela atual, pelo menu (Configurações fica fora dele). */
function screenLabel(pathname: string): string {
  if (pathname.startsWith('/configuracoes')) return 'Configurações'
  for (const section of SECTIONS) {
    const item = section.items.find(({ to }) => (to === '/' ? pathname === '/' : pathname.startsWith(to)))
    if (item) return item.label
  }
  return ''
}
