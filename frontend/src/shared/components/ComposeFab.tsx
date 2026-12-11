import { Plus } from 'lucide-react'
import { Capi } from './Capi'
import { useCompose } from '../lib/composeContext'
import { trackEvent } from '../lib/tracking'

/** Botão fixo no canto: a Capi abre o painel de qualquer tela (no desktop, com o texto "Lançar" ao lado). */
export function ComposeFab() {
  const { open, setOpen } = useCompose()
  if (open) return null
  return (
    <button
      type="button"
      className="compose-fab"
      aria-label="Lançar uma transação"
      onClick={() => {
        trackEvent('compose_open')
        setOpen(true)
      }}
    >
      <span className="compose-fab-capi">
        <Capi mood="neutral" size={58} />
        <span className="compose-fab-plus" aria-hidden="true">
          <Plus size={14} strokeWidth={3} />
        </span>
      </span>
      <span className="compose-fab-label" aria-hidden="true">
        Lançar
      </span>
    </button>
  )
}
