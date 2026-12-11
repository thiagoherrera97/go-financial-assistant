import { useEffect, useState, type RefObject } from 'react'

const DRAWER_WIDTH = 256
const LOCK_PX = 14
const OPEN_THRESHOLD = 64
const VELOCITY_THRESHOLD = 0.35

/** Ignora elementos que já usam gesto horizontal próprio (tabelas roláveis, gráficos, modais, inputs). */
function hasOwnHorizontalGesture(target: EventTarget | null): boolean {
  let el = target instanceof HTMLElement ? target : null
  while (el) {
    const tag = el.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
    if (el.classList.contains('recharts-wrapper') || el.classList.contains('compose') || el.classList.contains('cmd-dialog')) {
      return true
    }
    if (el.scrollWidth > el.clientWidth + 4) {
      const ox = getComputedStyle(el).overflowX
      if (ox === 'auto' || ox === 'scroll') return true
    }
    el = el.parentElement
  }
  return false
}

/**
 * Permite puxar a gaveta lateral da esquerda para a direita no celular (e empurrar de volta para fechar),
 * acompanhando o dedo em tempo real sem interferir na rolagem vertical nem no gesto de voltar do Safari.
 */
export function useDrawerSwipe({
  enabled,
  open,
  setOpen,
  sidebarRef,
}: {
  enabled: boolean
  open: boolean
  setOpen: (next: boolean) => void
  sidebarRef: RefObject<HTMLElement | null>
}) {
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!enabled) return
    let startX = 0
    let startY = 0
    let startTime = 0
    let mode: 'idle' | 'pending' | 'dragging' | 'blocked' = 'idle'
    let lastDx = 0

    const resetStyle = () => {
      const el = sidebarRef.current
      if (el) el.style.transform = ''
    }

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const t = e.touches[0]
      // Os primeiros 22px da borda esquerda ficam livres para o gesto nativo de "voltar" do Safari iOS.
      if (!open && t.clientX < 22) {
        mode = 'blocked'
        return
      }
      if (!open && hasOwnHorizontalGesture(e.target)) {
        mode = 'blocked'
        return
      }
      startX = t.clientX
      startY = t.clientY
      startTime = e.timeStamp
      lastDx = 0
      mode = 'pending'
    }

    const onMove = (e: TouchEvent) => {
      if (mode === 'idle' || mode === 'blocked' || e.touches.length !== 1) return
      const t = e.touches[0]
      const dx = t.clientX - startX
      const dy = t.clientY - startY

      if (mode === 'pending') {
        if (Math.hypot(dx, dy) < LOCK_PX) return
        // Se for rolagem vertical ou na direção errada, solta o gesto imediatamente.
        const horizontal = Math.abs(dx) > Math.abs(dy) * 1.35
        const rightDirection = open ? dx < 0 : dx > 0
        if (!horizontal || !rightDirection) {
          mode = 'blocked'
          return
        }
        mode = 'dragging'
        setDragging(true)
      }

      lastDx = dx
      const el = sidebarRef.current
      if (!el) return
      const offset = open ? Math.max(-DRAWER_WIDTH, Math.min(0, dx)) : Math.max(-DRAWER_WIDTH, Math.min(0, -DRAWER_WIDTH + dx))
      el.style.transform = `translateX(${offset}px)`
    }

    const onEnd = (e: TouchEvent) => {
      if (mode !== 'dragging') {
        mode = 'idle'
        return
      }
      mode = 'idle'
      setDragging(false)
      resetStyle()
      const elapsed = Math.max(1, e.timeStamp - startTime)
      const velocity = Math.abs(lastDx) / elapsed
      const triggered = Math.abs(lastDx) >= OPEN_THRESHOLD || (Math.abs(lastDx) >= 28 && velocity >= VELOCITY_THRESHOLD)
      if (triggered) setOpen(!open)
    }

    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    window.addEventListener('touchcancel', onEnd, { passive: true })
    return () => {
      resetStyle()
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [enabled, open, setOpen, sidebarRef])

  return dragging
}
