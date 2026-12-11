import { describe, expect, it } from 'vitest'
import { computeCardTilt } from './tactile'

describe('computeCardTilt', () => {
  const rect = { left: 100, top: 200, width: 200, height: 100 }

  it('retorna inclinação zero no centro do cartão', () => {
    expect(computeCardTilt(200, 250, rect, 4)).toEqual({
      spotX: 50,
      spotY: 50,
      tiltX: 0,
      tiltY: 0,
    })
  })

  it('inclina nas bordas dentro do limite configurado', () => {
    const topLeft = computeCardTilt(100, 200, rect, 4)
    expect(topLeft).toEqual({ spotX: 0, spotY: 0, tiltX: 4, tiltY: -4 })

    const bottomRight = computeCardTilt(300, 300, rect, 4)
    expect(bottomRight).toEqual({ spotX: 100, spotY: 100, tiltX: -4, tiltY: 4 })
  })
})
