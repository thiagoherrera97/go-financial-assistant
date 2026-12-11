/**
 * Física tátil para iOS Safari e desktop:
 * 1) Destrava o `:active` no iOS Safari e aplica `data-pressed="1"` no frame 0 (sem o atraso de 100ms do toque).
 * 2) Calcula brilho especular (`--spot-x`, `--spot-y`) e inclinação 3D sutil (`--tilt-x`, `--tilt-y`) em cartões e heróis
 *    enquanto o dedo toca ou arrasta sobre eles, voltando com mola ao soltar.
 */

const PRESSABLE_SELECTOR = [
  'button:not(:disabled)',
  'a[href]',
  'summary',
  '.tile-link',
  '.bal-rail-item',
  '.bal-upcoming-row',
  '.cb-row.is-clickable',
  'table.data.tx tbody tr',
  '.donut-arc',
].join(', ')

const GLINT_SELECTOR = [
  '.bal-card',
  '.cb-hero',
  '.inv-hero',
  '.bal-hero-band',
  '.capi-coach-hero',
  '.card.tile-link',
].join(', ')

const SCROLL_CANCEL_PX = 12

export function computeCardTilt(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  maxDeg = 4.5,
): { spotX: number; spotY: number; tiltX: number; tiltY: number } {
  const w = Math.max(1, rect.width)
  const h = Math.max(1, rect.height)
  const rx = Math.min(1, Math.max(0, (clientX - rect.left) / w))
  const ry = Math.min(1, Math.max(0, (clientY - rect.top) / h))
  const nx = rx * 2 - 1 // -1..1
  const ny = ry * 2 - 1 // -1..1
  return {
    spotX: Math.round(rx * 1000) / 10,
    spotY: Math.round(ry * 1000) / 10,
    tiltX: Math.round(-ny * maxDeg * 100) / 100 || 0,
    tiltY: Math.round(nx * maxDeg * 100) / 100 || 0,
  }
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function initTactileFeedback(): () => void {
  if (typeof document === 'undefined') return () => undefined

  // Necessário para o iOS Safari disparar :active em toques.
  const noop = () => undefined
  document.addEventListener('touchstart', noop, { passive: true })

  let pressedEl: HTMLElement | null = null
  let glintEl: HTMLElement | null = null
  let startX = 0
  let startY = 0
  let activePointerId: number | null = null
  let rafId = 0

  const clearPressed = () => {
    if (!pressedEl) return
    delete pressedEl.dataset.pressed
    pressedEl = null
  }

  const clearGlint = () => {
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (!glintEl) return
    delete glintEl.dataset.glint
    glintEl.style.setProperty('--tilt-x', '0deg')
    glintEl.style.setProperty('--tilt-y', '0deg')
    glintEl = null
  }

  const applyGlint = (el: HTMLElement, clientX: number, clientY: number) => {
    if (reducedMotion()) return
    const rect = el.getBoundingClientRect()
    // Heróis grandes inclinam mais suave que cartões compactos.
    const maxDeg = rect.width > 420 ? 2.4 : 4.5
    const { spotX, spotY, tiltX, tiltY } = computeCardTilt(clientX, clientY, rect, maxDeg)
    el.style.setProperty('--spot-x', `${spotX}%`)
    el.style.setProperty('--spot-y', `${spotY}%`)
    el.style.setProperty('--tilt-x', `${tiltX}deg`)
    el.style.setProperty('--tilt-y', `${tiltY}deg`)
    el.dataset.glint = '1'
  }

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const target = e.target instanceof Element ? e.target : null
    if (!target) return

    activePointerId = e.pointerId
    startX = e.clientX
    startY = e.clientY

    const pressTarget = target.closest<HTMLElement>(PRESSABLE_SELECTOR)
    clearPressed()
    if (pressTarget) {
      pressedEl = pressTarget
      pressTarget.dataset.pressed = '1'
      const rect = pressTarget.getBoundingClientRect()
      const rx = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100)
      const ry = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 100)
      pressTarget.style.setProperty('--tap-x', `${Math.min(100, Math.max(0, rx))}%`)
      pressTarget.style.setProperty('--tap-y', `${Math.min(100, Math.max(0, ry))}%`)
    }

    const cardTarget = target.closest<HTMLElement>(GLINT_SELECTOR)
    clearGlint()
    if (cardTarget) {
      glintEl = cardTarget
      applyGlint(cardTarget, e.clientX, e.clientY)
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    // Em desktop com mouse, o brilho segue o cursor suavemente sobre os cartões.
    if (e.pointerType === 'mouse' && activePointerId === null) {
      const target = e.target instanceof Element ? e.target.closest<HTMLElement>(GLINT_SELECTOR) : null
      if (target !== glintEl) clearGlint()
      if (target) {
        glintEl = target
        const x = e.clientX
        const y = e.clientY
        if (!rafId) {
          rafId = requestAnimationFrame(() => {
            rafId = 0
            if (glintEl) applyGlint(glintEl, x, y)
          })
        }
      }
      return
    }

    if (activePointerId !== e.pointerId) return
    const dx = Math.abs(e.clientX - startX)
    const dy = Math.abs(e.clientY - startY)
    if (dx > SCROLL_CANCEL_PX || dy > SCROLL_CANCEL_PX) {
      clearPressed()
    }
    if (glintEl) {
      const x = e.clientX
      const y = e.clientY
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0
          if (glintEl) applyGlint(glintEl, x, y)
        })
      }
    }
  }

  const onPointerEnd = (e: PointerEvent) => {
    if (activePointerId !== null && e.pointerId !== activePointerId) return
    activePointerId = null
    // Mantém o estado comprimido por 85ms em toques rápidos para o olho perceber o bounce elástico.
    const el = pressedEl
    pressedEl = null
    if (el) {
      setTimeout(() => {
        if (pressedEl !== el) delete el.dataset.pressed
      }, 85)
    }
    clearGlint()
  }

  const onScroll = () => {
    clearPressed()
    clearGlint()
  }

  document.addEventListener('pointerdown', onPointerDown, { passive: true })
  document.addEventListener('pointermove', onPointerMove, { passive: true })
  document.addEventListener('pointerup', onPointerEnd, { passive: true })
  document.addEventListener('pointercancel', onPointerEnd, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true })

  return () => {
    document.removeEventListener('touchstart', noop)
    document.removeEventListener('pointerdown', onPointerDown)
    document.removeEventListener('pointermove', onPointerMove)
    document.removeEventListener('pointerup', onPointerEnd)
    document.removeEventListener('pointercancel', onPointerEnd)
    window.removeEventListener('scroll', onScroll)
    clearPressed()
    clearGlint()
  }
}
