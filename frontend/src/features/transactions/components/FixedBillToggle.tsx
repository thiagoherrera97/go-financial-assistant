import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Repeat } from 'lucide-react'
import { setExpenseRule } from '../../../shared/api/expenseRules'

/** Conta fixa do cartão: o app a prevê nas próximas faturas. Desligar marca a conta como variável (a
 * mesma regra do Orçamento); religar volta à detecção automática. */
export function FixedBillToggle({ fixedKey, state }: { fixedKey: string; state: 'AUTO' | 'ON' | 'OFF' }) {
  const queryClient = useQueryClient()
  const on = state !== 'OFF'
  const toggle = useMutation({
    mutationFn: () => setExpenseRule(fixedKey, on ? 'VARIABLE' : 'AUTO'),
    onSuccess: () => queryClient.invalidateQueries(),
  })
  return (
    <>
      <button type="button" className="tx-note-btn" disabled={toggle.isPending} onClick={() => toggle.mutate()}
        title={on ? 'Deixa de ser conta fixa no app todo: fatura prevista, Orçamento e Projeção' : 'Volta a ser conta fixa e a ser prevista'}>
        <Repeat size={13} aria-hidden="true" />{' '}
        {toggle.isPending ? (on ? 'desligando…' : 'religando…') : on ? 'conta fixa · desligar' : 'conta fixa desligada · religar'}
      </button>
      {toggle.isError && (
        <span className="tx-note-error" role="alert">
          Não salvou. Tente de novo.
        </span>
      )}
    </>
  )
}
