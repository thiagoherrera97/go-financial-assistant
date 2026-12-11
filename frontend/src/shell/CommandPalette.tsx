import { Eye, EyeOff, RefreshCw, Search, Sparkles, Sun, Moon, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { prefetchRoute } from '../routes'
import { trackEvent } from '../shared/lib/tracking'

export interface PaletteNavItem {
  to: string
  label: string
  section: string
  Icon: LucideIcon
}

interface Props {
  open: boolean
  onClose: () => void
  items: PaletteNavItem[]
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  privacyHidden: boolean
  onTogglePrivacy: () => void
  onTriggerSync: () => void
  onOpenCompose: () => void
}

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export default function CommandPalette({
  open,
  onClose,
  items,
  theme,
  onToggleTheme,
  privacyHidden,
  onTogglePrivacy,
  onTriggerSync,
  onOpenCompose,
}: Props) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const actions = useMemo(() => {
    const q = normalize(query.trim())
    const navEntries = items.map((item) => ({
      id: `nav:${item.to}`,
      label: item.label,
      hint: item.section,
      Icon: item.Icon,
      onSelect: () => {
        trackEvent('command_palette_nav', item.to)
        navigate(item.to)
        onClose()
      },
      onHover: () => prefetchRoute(item.to),
    }))

    const quickEntries = [
      {
        id: 'act:compose',
        label: 'Lançar gasto ou nota',
        hint: 'Ação rápida',
        Icon: Sparkles,
        onSelect: () => {
          trackEvent('command_palette_action', '/compose')
          onClose()
          onOpenCompose()
        },
        onHover: undefined,
      },
      {
        id: 'act:sync',
        label: 'Sincronizar bancos agora',
        hint: 'Ação rápida',
        Icon: RefreshCw,
        onSelect: () => {
          onClose()
          onTriggerSync()
        },
        onHover: undefined,
      },
      {
        id: 'act:privacy',
        label: privacyHidden ? 'Mostrar valores (sair do modo privacidade)' : 'Ocultar valores (modo privacidade)',
        hint: 'Privacidade',
        Icon: privacyHidden ? Eye : EyeOff,
        onSelect: () => {
          onTogglePrivacy()
          onClose()
        },
        onHover: undefined,
      },
      {
        id: 'act:theme',
        label: theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro',
        hint: 'Aparência',
        Icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => {
          trackEvent('theme_toggle')
          onToggleTheme()
          onClose()
        },
        onHover: undefined,
      },
    ]

    const all = [...navEntries, ...quickEntries]
    if (!q) return all
    return all.filter((e) => normalize(`${e.label} ${e.hint}`).includes(q))
  }, [items, navigate, onClose, onOpenCompose, onTogglePrivacy, onToggleTheme, onTriggerSync, privacyHidden, query, theme])

  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIndex((i) => (actions.length ? (i + 1) % actions.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIndex((i) => (actions.length ? (i - 1 + actions.length) % actions.length : 0))
      } else if (e.key === 'Enter' && actions[activeIndex]) {
        e.preventDefault()
        actions[activeIndex].onSelect()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, actions, activeIndex, onClose])

  if (!open) return null

  return (
    <>
      <div className="cmd-scrim" onClick={onClose} aria-hidden="true" />
      <div className="cmd-dialog" role="dialog" aria-modal="true" aria-label="Navegação rápida">
        <div className="cmd-input-row">
          <Search size={18} aria-hidden="true" className="cmd-search-ico" />
          <input
            ref={inputRef}
            type="search"
            className="cmd-input"
            placeholder="Ir para tela ou ação…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
            aria-label="Buscar tela ou ação"
          />
          <button type="button" className="icon-btn" aria-label="Fechar busca rápida" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <ul className="cmd-list" role="listbox">
          {actions.length === 0 ? (
            <li className="cmd-empty">Nenhum resultado para “{query}”.</li>
          ) : (
            actions.map((item, idx) => {
              const Icon = item.Icon
              return (
                <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                  <button
                    type="button"
                    className={`cmd-item ${idx === activeIndex ? 'is-active' : ''}`}
                    onMouseEnter={() => {
                      setActiveIndex(idx)
                      item.onHover?.()
                    }}
                    onClick={item.onSelect}
                  >
                    <span className="cmd-item-ico" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span className="cmd-item-label">{item.label}</span>
                    <span className="cmd-item-hint">{item.hint}</span>
                  </button>
                </li>
              )
            })
          )}
        </ul>
      </div>
    </>
  )
}
