import './SettleFlowMonth.css'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Undo2 } from 'lucide-react'
import { setFlowMonthSettled } from '../api'

/** Chaves que mudam quando um mês de recorrência é marcado: o card, a previsão e o "a pagar" / "a receber". */
const FLOW_QUERY_KEYS = ['recurring-flows', 'debts', 'expected-income', 'expected-expenses']

interface Props {
  flowId: string
  /** AAAA-MM */
  month: string
  in: boolean
  /** true = desfazer uma marca à mão. */
  undo?: boolean
  /** Texto depois de "Já paguei" / "Já recebi" / "Desfazer" (ex.: o mês). */
  suffix?: string
  /** Nome para leitores de tela (ex.: "Seguro de outubro de 2026"). */
  what: string
}

/** "Já paguei" / "Já recebi" de um mês de recorrência que o banco não mostrou (outro nome, dinheiro, cartão, mês trocado),
 * ou "Desfazer" de uma marca à mão. Não lança dinheiro: só tira o mês do "a pagar" / "a receber". */
export function SettleFlowMonth({ flowId, month, in: isIn, undo = false, suffix, what }: Props) {
  const queryClient = useQueryClient()
  const mark = useMutation({
    mutationFn: () => setFlowMonthSettled(flowId, month, !undo),
    onSuccess: () => Promise.all(FLOW_QUERY_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  })
  const verb = undo ? 'Desfazer' : isIn ? 'Já recebi' : 'Já paguei'
  return (
    <button type="button" className="btn btn-settle" disabled={mark.isPending} aria-label={`${verb}: ${what}`}
      title={mark.isError ? 'Não deu para salvar, tente de novo' : undefined} onClick={() => mark.mutate()}>
      {undo ? <Undo2 size={14} aria-hidden /> : <Check size={14} aria-hidden />} {verb}{suffix ? ` ${suffix}` : ''}
      {mark.isError && ' · erro'}
    </button>
  )
}
