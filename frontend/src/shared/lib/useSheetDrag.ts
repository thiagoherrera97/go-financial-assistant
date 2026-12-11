import { useRef, type TouchEvent } from 'react'

const DISMISS_PX = 85

/**
 * Permite arrastar o cabeçalho de um bottom-sheet para baixo com o polegar (1:1 com o dedo)
 * para fechar naturalmente no iPhone; soltando antes do limite, o sheet volta com mola.
 */
export function useSheetDrag(onClose: () => void, disabled = false) {
  const sheetRef = useRef<HTMLElement>(null)
  const startY = useRef<number | null>(null)
  const offset = useRef(0)

  function onTouchStart(e: TouchEvent) {
    if (disabled || e.touches.length !== 1) return
    startY.current = e.touches[0].clientY
    offset.current = 0
    if (sheetRef.current) sheetRef.current.style.transition = 'none'
  }

  function onTouchMove(e: TouchEvent) {
    if (startY.current === null || !sheetRef.current) return
    const dy = e.touches[0].clientY - startY.current
    if (dy <= 0) {
      offset.current = 0
      sheetRef.current.style.transform = ''
      return
    }
    offset.current = dy
    sheetRef.current.style.transform = `translateY(${dy}px)`
  }

  function onTouchEnd() {
    if (startY.current === null || !sheetRef.current) return
    const dy = offset.current
    startY.current = null
    offset.current = 0
    const el = sheetRef.current
    if (dy >= DISMISS_PX) {
      el.style.transition = 'transform 0.18s ease-out'
      el.style.transform = 'translateY(105%)'
      setTimeout(onClose, 160)
    } else {
      el.style.transition = 'transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1)'
      el.style.transform = ''
      setTimeout(() => {
        if (sheetRef.current) sheetRef.current.style.transition = ''
      }, 290)
    }
  }

  return {
    sheetRef,
    dragHandleProps: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd },
  }
}
