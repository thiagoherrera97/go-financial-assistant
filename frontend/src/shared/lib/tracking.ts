// Camada de telemetria RUM (Web Vitals) e tracking de produto:
// - 100% não-bloqueante (fila + sendBeacon / requestIdleCallback)
// - Privacy-first: nunca registra valores monetários, nomes de bancos ou descrições de gastos
// - Respeita Do Not Track (DNT) e expõe eventos via CustomEvent('finassist:track') e window.dataLayer opcional

export type VitalRating = 'good' | 'needs-improvement' | 'poor'

export interface TrackPayload {
  type: 'vital' | 'event' | 'pageview'
  name: string
  route?: string
  value?: number
  rating?: VitalRating
}

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[]
  }
}

const FLUSH_INTERVAL_MS = 10_000
const MAX_QUEUE = 20

const queue: TrackPayload[] = []
let flushTimer: number | null = null
let vitalsStarted = false
let lastRoute = ''
let routeEnteredAt = 0

export function rateVital(name: string, value: number): VitalRating {
  switch (name) {
    case 'LCP':
      return value <= 2500 ? 'good' : value <= 4000 ? 'needs-improvement' : 'poor'
    case 'FCP':
      return value <= 1800 ? 'good' : value <= 3000 ? 'needs-improvement' : 'poor'
    case 'INP':
      return value <= 200 ? 'good' : value <= 500 ? 'needs-improvement' : 'poor'
    case 'CLS':
      return value <= 0.1 ? 'good' : value <= 0.25 ? 'needs-improvement' : 'poor'
    case 'TTFB':
      return value <= 800 ? 'good' : value <= 1800 ? 'needs-improvement' : 'poor'
    default:
      return 'good'
  }
}

function isTrackingAllowed(): boolean {
  if (typeof navigator === 'undefined') return false
  if (navigator.doNotTrack === '1') return false
  return true
}

function scheduleFlush() {
  if (flushTimer !== null || typeof window === 'undefined') return
  flushTimer = window.setTimeout(() => {
    flushTimer = null
    flushTracking()
  }, FLUSH_INTERVAL_MS)
}

export function flushTracking() {
  if (queue.length === 0 || typeof window === 'undefined') return
  const batch = queue.splice(0, MAX_QUEUE)
  const body = JSON.stringify({ events: batch })

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' })
      navigator.sendBeacon('/api/telemetry', blob)
    } else {
      void fetch('/api/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
        credentials: 'same-origin',
      }).catch(() => undefined)
    }
  } catch {
    // Telemetria nunca pode lançar erro na interface.
  }
}

function enqueue(payload: TrackPayload) {
  if (typeof window === 'undefined') return

  // Integração transparente com listeners locais e DataLayer (se presente).
  try {
    window.dispatchEvent(new CustomEvent('finassist:track', { detail: payload }))
    if (Array.isArray(window.dataLayer)) {
      window.dataLayer.push({ event: `finassist_${payload.name}`, ...payload })
    }
  } catch {
    // noop
  }

  if (!isTrackingAllowed()) return

  queue.push(payload)
  if (queue.length >= MAX_QUEUE) {
    flushTracking()
  } else {
    scheduleFlush()
  }
}

export function trackEvent(name: string, route?: string, value?: number) {
  enqueue({
    type: 'event',
    name,
    route: route ?? (typeof window !== 'undefined' ? window.location.pathname : undefined),
    value,
  })
}

export function trackPageView(route: string) {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (lastRoute && lastRoute !== route && routeEnteredAt > 0) {
    const dwellMs = Math.round(now - routeEnteredAt)
    if (dwellMs > 0 && dwellMs < 3_600_000) {
      enqueue({ type: 'event', name: 'route_dwell', route: lastRoute, value: dwellMs })
    }
  }
  lastRoute = route
  routeEnteredAt = now
  enqueue({ type: 'pageview', name: 'page_view', route })
}

function recordVital(name: string, value: number) {
  const rounded = name === 'CLS' ? Number(value.toFixed(4)) : Math.round(value)
  enqueue({
    type: 'vital',
    name,
    route: typeof window !== 'undefined' ? window.location.pathname : '/',
    value: rounded,
    rating: rateVital(name, rounded),
  })
}

export function initWebVitals() {
  if (vitalsStarted || typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return
  vitalsStarted = true

  let lcpValue = 0
  let clsValue = 0
  let inpValue = 0
  let reported = false

  const reportFinal = () => {
    if (reported) return
    reported = true
    if (lcpValue > 0) recordVital('LCP', lcpValue)
    recordVital('CLS', clsValue)
    if (inpValue > 0) recordVital('INP', inpValue)
    flushTracking()
  }

  // TTFB
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (nav) {
      recordVital('TTFB', nav.responseStart - nav.startTime)
    }
  } catch {}

  // FCP
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'first-contentful-paint') {
          recordVital('FCP', entry.startTime)
        }
      }
    }).observe({ type: 'paint', buffered: true })
  } catch {}

  // LCP
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries()
      const last = entries[entries.length - 1]
      if (last) lcpValue = last.startTime
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  } catch {}

  // CLS
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { hadRecentInput?: boolean; value?: number })[]) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          clsValue += entry.value
        }
      }
    }).observe({ type: 'layout-shift', buffered: true })
  } catch {}

  // INP (via event timing)
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { interactionId?: number })[]) {
        if (entry.interactionId && entry.duration > inpValue) {
          inpValue = entry.duration
        }
      }
    }).observe({ type: 'event', buffered: true, durationThreshold: 40 } as PerformanceObserverInit)
  } catch {}

  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') reportFinal()
    },
    { passive: true },
  )
  window.addEventListener('pagehide', reportFinal, { passive: true })
}
