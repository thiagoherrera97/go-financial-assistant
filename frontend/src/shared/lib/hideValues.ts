import { useSyncExternalStore } from 'react'
import { showToast } from './toast'

const KEY = 'hide-values'
const listeners = new Set<() => void>()

// O armazenamento pode estar bloqueado (navegação privada): nunca deve quebrar a página.
function readStored(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

function applyPrivacyAttribute(hidden: boolean) {
  if (typeof document === 'undefined') return
  if (hidden) document.documentElement.dataset.privacy = '1'
  else delete document.documentElement.dataset.privacy
}

let current = readStored()
applyPrivacyAttribute(current)

function notify() {
  applyPrivacyAttribute(current)
  for (const fn of listeners) fn()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return
    current = readStored()
    notify()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function getSnapshot(): boolean {
  return current
}

/** "Ocultar valores": modo privacidade global (mascara saldos e valores em todas as telas), persistido no navegador. */
export function useHideValues() {
  const hidden = useSyncExternalStore(subscribe, getSnapshot, () => false)

  function toggle() {
    const next = !current
    current = next
    try {
      localStorage.setItem(KEY, next ? '1' : '0')
    } catch {
      // sem persistência, vale só nesta sessão
    }
    notify()
    showToast(next ? 'Modo privacidade ativado' : 'Valores visíveis novamente', 'info', 1800)
  }

  return { hidden, toggle }
}
