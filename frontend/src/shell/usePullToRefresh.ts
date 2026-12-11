import { useEffect, useRef, useState } from 'react'

const THRESHOLD = 66
const MAX_PULL = 94

/**
 * Gesto nativo de "puxar para baixo no topo" no celular para disparar a sincronização com elástico (rubber-band).
 * Só ativa quando a página está no topo (scrollY === 0) e fora de modais, gavetas ou inputs.
 */
export function usePullToRefresh({
  enabled,
  busy,
  onTrigger,
}: {
  enabled: boolean
  busy: boolean
  onTrigger: () => void
}) {
  const [pull, setPull] = useState(0)
  const active = useRef(false)
  const startX = useRef(0)
  const startY = useRef(0)
  const latestPull = useRef(0)
  const onTriggerRef = useRef(onTrigger)
  onTriggerRef.current = onTrigger

  useEffect(() => {
    if (!enabled) {
      setPull(0)
      return
    }

    const onStart = (e: TouchEvent) => {
      if (busy || e.touches.length !== 1 || window.scrollY > 2) return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest('[role="dialog"], .sidebar, input, textarea, select, .table-scroll')) return
      active.current = true
      startX.current = e.touches[0].clientX
      startY.current = e.touches[0].clientY
      latestPull.current = 0
    }

    const onMove = (e: TouchEvent) => {
      if (!active.current || e.touches.length !== 1) return
      if (window.scrollY > 2) {
        active.current = false
        latestPull.current = 0
        setPull(0)
        return
      }
      const dx = e.touches[0].clientX - startX.current
      const dy = e.touches[0].clientY - startY.current
      if (dy <= 6) {
        if (latestPull.current !== 0) {
          latestPull.current = 0
          setPull(0)
        }
        return
      }
      if (Math.abs(dx) > dy * 0.75) {
        active.current = false
        latestPull.current = 0
        setPull(0)
        return
      }
      // Curva elástica amortecida (rubber-band estilo iOS).
      const damped = Math.min(MAX_PULL, Math.round(dy * 0.42))
      latestPull.current = damped
      setPull(damped)
    }

    const onEnd = () => {
      if (!active.current) return
      active.current = false
      const reached = latestPull.current >= THRESHOLD
      latestPull.current = 0
      setPull(0)
      if (reached && !busy) onTriggerRef.current()
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd, { passive: true })
    document.addEventListener('touchcancel', onEnd, { passive: true })
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
    }
  }, [enabled, busy])

  return { pull, ready: pull >= THRESHOLD, progress: Math.min(1, pull / THRESHOLD) }
}
