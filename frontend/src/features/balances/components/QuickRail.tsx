import { Calculator, ChartPie, Scale, ScanSearch, Sparkles, Tags, Target, TrendingUp } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { trackEvent } from '../../../shared/lib/tracking'

const ITEMS = [
  { to: '/coach', label: 'Capi', Icon: Sparkles, color: 'var(--accent)' },
  { to: '/gastos', label: 'Gastos', Icon: ChartPie, color: 'var(--cat-food)' },
  { to: '/revisao', label: 'Revisão', Icon: ScanSearch, color: 'var(--good)' },
  { to: '/orcamento', label: 'Orçamento', Icon: Scale, color: 'var(--series-1)' },
  { to: '/projecao', label: 'Projeção', Icon: Calculator, color: 'var(--cat-entertainment)' },
  { to: '/classificar', label: 'Classificar', Icon: Tags, color: 'var(--series-4)' },
  { to: '/metas', label: 'Metas', Icon: Target, color: 'var(--cat-shopping)' },
  { to: '/investimentos', label: 'Investir', Icon: TrendingUp, color: 'var(--cat-investment)' },
] as const

/** Faixa horizontal de atalhos circulares estilo banco digital (um toque leva direto para análises e planejamento). */
export function QuickRail() {
  return (
    <nav className="bal-rail" aria-label="Atalhos rápidos">
      {ITEMS.map(({ to, label, Icon, color }) => (
        <Link
          key={to}
          to={to}
          className="bal-rail-item"
          style={{ '--rail-c': color } as CSSProperties}
          onClick={() => trackEvent('quick_action_click', to)}
        >
          <span className="bal-rail-ico" aria-hidden="true">
            <Icon size={20} />
          </span>
          <span className="bal-rail-label">{label}</span>
        </Link>
      ))}
    </nav>
  )
}
