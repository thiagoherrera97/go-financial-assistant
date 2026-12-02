import { useState, type ReactNode } from 'react'
import { RecurringDraftContext } from '../lib/recurringDraft'
import type { FlowForm } from '../lib/flows'

/** Leva o "tornar recorrente" de uma linha de transação até o card de Recorrências da mesma página. */
export function RecurringDraftProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ draft: FlowForm | null; draftKey: number }>({ draft: null, draftKey: 0 })
  const setDraft = (draft: FlowForm | null) => setState((s) => ({ draft, draftKey: s.draftKey + 1 }))
  return <RecurringDraftContext.Provider value={{ ...state, setDraft }}>{children}</RecurringDraftContext.Provider>
}
