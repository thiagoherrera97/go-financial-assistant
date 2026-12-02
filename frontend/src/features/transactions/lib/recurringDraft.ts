import { createContext, useContext } from 'react'
import type { FlowForm } from './flows'

export interface DraftState {
  draft: FlowForm | null
  /** Muda a cada setDraft: reinicia o formulário quando outra transação vira rascunho. */
  draftKey: number
  setDraft: (f: FlowForm | null) => void
}

export const RecurringDraftContext = createContext<DraftState | null>(null)

/** null fora do RecurringDraftProvider: aí não há card de Recorrências para abrir, e o botão não aparece. */
export function useRecurringDraft(): DraftState | null {
  return useContext(RecurringDraftContext)
}
