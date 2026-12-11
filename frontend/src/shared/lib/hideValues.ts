import { useSyncExternalStore } from 'react'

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

let current = readStored()

function notify() {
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

/** "Ocultar valores": compartilhado entre a barra do celular e o Painel, com persistência no navegador. */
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
  }

  return { hidden, toggle }
}
