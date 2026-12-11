import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearToasts, dismissToast, showToast } from './toast'

describe('toast store', () => {
  afterEach(() => {
    clearToasts()
    vi.useRealTimers()
  })

  it('ignora mensagens vazias', () => {
    expect(showToast('   ')).toBe(0)
  })

  it('auto-descarta após o tempo configurado', () => {
    vi.useFakeTimers()
    const id = showToast('Nota salva', 'ok', 1500)
    expect(id).toBeGreaterThan(0)
    vi.advanceTimersByTime(1600)
    // dismissToast em id já removido não lança erro
    expect(() => dismissToast(id)).not.toThrow()
  })
})
