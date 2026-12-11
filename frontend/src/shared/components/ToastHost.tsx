import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react'
import { dismissToast, useToasts, type ToastTone } from '../lib/toast'

const ICONS: Record<ToastTone, typeof CheckCircle2> = {
  ok: CheckCircle2,
  info: Sparkles,
  bad: AlertCircle,
}

/** Pílula flutuante em vidro fosco para feedback instantâneo (sincronização, salvamentos, privacidade). */
export function ToastHost() {
  const toasts = useToasts()
  if (toasts.length === 0) return null

  return (
    <div className="toast-host" aria-live="polite" aria-atomic="true">
      {toasts.map((t) => {
        const Icon = ICONS[t.tone]
        return (
          <button
            key={t.id}
            type="button"
            className={`toast toast-${t.tone}`}
            role="status"
            onClick={() => dismissToast(t.id)}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{t.message}</span>
          </button>
        )
      })}
    </div>
  )
}
