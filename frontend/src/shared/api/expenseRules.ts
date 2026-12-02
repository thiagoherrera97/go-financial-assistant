import { request } from './request'

/** Corrige à mão se uma conta é fixa ou variável; "AUTO" volta à detecção automática. Usado no Orçamento e no
 * "desligar" das contas fixas do cartão em Transações. */
export const setExpenseRule = (key: string, cls: 'FIXED' | 'VARIABLE' | 'AUTO') =>
  request('/api/expense-rules', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, class: cls }),
  })
