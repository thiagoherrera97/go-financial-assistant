import { useSyncExternalStore } from 'react'

export type ToastTone = 'ok' | 'info' | 'bad'

export interface ToastItem {
  id: number
  message: string
  tone: ToastTone
}

const listeners = new Set<() => void>()
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let nextId = 1
let items: ToastItem[] = []

function emit() {
  for (const fn of listeners) fn()
}

export function dismissToast(id: number) {
  const timer = timers.get(id)
  if (timer) {
    clearTimeout(timer)
    timers.delete(id)
  }
  const next = items.filter((t) => t.id !== id)
  if (next.length === items.length) return
  items = next
  emit()
}

/** Mostra uma notificação flutuante discreta no estilo iOS; some sozinha após durationMs. */
export function showToast(message: string, tone: ToastTone = 'info', durationMs = 3000): number {
  const text = message.trim()
  if (!text) return 0
  const id = nextId++
  // Evita empilhar várias notificações: mantém no máximo 2 visíveis.
  const kept = items.slice(-1)
  for (const dropped of items.slice(0, -1)) {
    const timer = timers.get(dropped.id)
    if (timer) {
      clearTimeout(timer)
      timers.delete(dropped.id)
    }
  }
  items = [...kept, { id, message: text, tone }]
  emit()

  if (durationMs > 0) {
    const timer = setTimeout(() => dismissToast(id), durationMs)
    timers.set(id, timer)
  }
  return id
}

export function clearToasts() {
  for (const timer of timers.values()) clearTimeout(timer)
  timers.clear()
  if (items.length === 0) return
  items = []
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot(): ToastItem[] {
  return items
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => [])
}
