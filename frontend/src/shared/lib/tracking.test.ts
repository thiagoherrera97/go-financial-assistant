import { describe, expect, it } from 'vitest'
import { rateVital } from './tracking'

describe('rateVital', () => {
  it('classifica LCP, FCP, INP, CLS e TTFB pelos limiares oficiais do Core Web Vitals', () => {
    expect(rateVital('LCP', 900)).toBe('good')
    expect(rateVital('LCP', 3200)).toBe('needs-improvement')
    expect(rateVital('LCP', 4500)).toBe('poor')

    expect(rateVital('FCP', 800)).toBe('good')
    expect(rateVital('INP', 120)).toBe('good')
    expect(rateVital('INP', 600)).toBe('poor')

    expect(rateVital('CLS', 0.02)).toBe('good')
    expect(rateVital('CLS', 0.15)).toBe('needs-improvement')
    expect(rateVital('CLS', 0.3)).toBe('poor')

    expect(rateVital('TTFB', 200)).toBe('good')
    expect(rateVital('TTFB', 2000)).toBe('poor')
  })
})
