import { formatBRL } from '../../../shared/lib/format'
import { installmentOf } from '../../../shared/lib/labels'
import type { BillLine, BillOrigin, BillState, CardBill, CardWithBills } from '../api'

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** "dez/26" a partir de AAAA-MM-DD. */
export function billMonth(due: string): string {
  const [y, m] = due.split('-')
  return `${MONTHS[Number(m) - 1]}/${y.slice(2)}`
}

/** "10/12" a partir de AAAA-MM-DD. */
export function dayMonth(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

export const STATE_LABEL: Record<BillState, string> = { CLOSED: 'fechada', OPEN: 'em aberto', FUTURE: 'futura' }

export const ORIGIN_LABEL: Record<BillOrigin, string | null> = {
  BANK: null,
  MANUAL: 'lançada à mão',
  FORECAST: 'prevista',
  GAP: 'ajuste',
  REPLACED: 'trocada por lançamento manual',
}

/**
 * A fatura que a tela abre: a pedida (pelo vencimento, se existir); senão a aberta; senão a fechada mais recente; senão a
 * última da lista. As faturas vêm do vencimento mais antigo para o mais novo.
 */
export function pickBill(bills: CardBill[], wanted: string | null): number {
  if (bills.length === 0) return -1
  const asked = wanted === null ? -1 : bills.findIndex((b) => b.due === wanted)
  if (asked >= 0) return asked
  const open = bills.findIndex((b) => b.state === 'OPEN')
  if (open >= 0) return open
  for (let i = bills.length - 1; i >= 0; i--) if (bills[i].state === 'CLOSED') return i
  return bills.length - 1
}

/**
 * Cartão padrão ao abrir Faturas sem parâmetro na URL: prioriza quem tem fatura em aberto (desempatando pelo maior saldo
 * devedor / total aberto), depois o maior saldo devedor no banco, e por fim o primeiro da lista.
 */
export function pickDefaultCard(cards: CardWithBills[]): CardWithBills | undefined {
  if (cards.length <= 1) return cards[0]
  return [...cards].sort((a, b) => {
    const aOpen = a.bills.find((x) => x.state === 'OPEN')
    const bOpen = b.bills.find((x) => x.state === 'OPEN')
    if (Boolean(aOpen) !== Boolean(bOpen)) return aOpen ? -1 : 1
    if (b.bankBalance !== a.bankBalance) return b.bankBalance - a.bankBalance
    return (bOpen?.total ?? 0) - (aOpen?.total ?? 0)
  })[0]
}

export type Check = { tone: 'good' | 'bad' | 'neutral'; title: string; detail: string }

/**
 * A conferência da fatura com o banco, em palavras. first: é a primeira fatura do histórico do app, que costuma começar no
 * meio dela (as compras de antes do começo do histórico não vieram).
 */
export function billCheck(b: CardBill, first = false): Check {
  if (b.bankTotal === null) {
    const what = b.state === 'FUTURE' ? 'Fatura futura: por enquanto só parcelas.' : 'Fatura em aberto: ainda entram compras.'
    return {
      tone: 'neutral',
      title: 'Ainda não dá para conferir',
      detail: `${what} O banco informa o total quando ela fechar; até lá, o valor é a soma dos lançamentos.`,
    }
  }
  if (b.difference === 0) {
    return { tone: 'good', title: 'Bate com o banco', detail: `Os lançamentos do app somam ${formatBRL(b.known)}, o mesmo que o banco cobrou.` }
  }
  if (b.difference > 0 && first) {
    return {
      tone: 'neutral',
      title: `O banco cobrou ${formatBRL(b.difference)} a mais`,
      detail: `É a primeira fatura do histórico do app: as compras de antes do começo do histórico não vieram do banco, então a diferença é esperada.`,
    }
  }
  if (b.difference > 0) {
    return {
      tone: 'bad',
      title: `O banco cobrou ${formatBRL(b.difference)} a mais`,
      detail: `O banco cobrou ${formatBRL(b.bankTotal)}, mas os lançamentos do app somam ${formatBRL(b.known)}. A diferença entra como “não detalhado no Open Finance”: confira no app do banco se falta alguma compra (juros, IOF, anuidade).`,
    }
  }
  return {
    tone: 'bad',
    title: `Os lançamentos passam ${formatBRL(-b.difference)} do banco`,
    detail: `O banco cobrou ${formatBRL(b.bankTotal)}, mas os lançamentos do app somam ${formatBRL(b.known)}. Pode ser compra repetida, estorno que não chegou ou parcela prevista que o banco não cobrou.`,
  }
}

export type BillLineFilter = 'all' | 'installment' | 'single' | 'refund' | 'forecast'

export interface BillCategoryMix {
  key: string
  label: string
  total: number
  share: number
}

export interface BillLinesSummary {
  installmentTotal: number
  installmentCount: number
  singleTotal: number
  singleCount: number
  refundTotal: number
  refundCount: number
  forecastCount: number
  categories: BillCategoryMix[]
}

export function isInstallmentLine(line: BillLine): boolean {
  return line.installmentNumber != null || installmentOf(line.description) !== null
}

/** Resume a composição da fatura: parceladas vs. à vista, estornos, previstas e distribuição por categoria. */
export function summarizeBillLines(lines: BillLine[]): BillLinesSummary {
  let installmentTotal = 0
  let installmentCount = 0
  let singleTotal = 0
  let singleCount = 0
  let refundTotal = 0
  let refundCount = 0
  let forecastCount = 0
  const byCat = new Map<string, { label: string; total: number }>()

  for (const l of lines) {
    if (l.origin === 'FORECAST') forecastCount++
    if (l.amount < -0.004) {
      refundTotal += Math.abs(l.amount)
      refundCount++
      continue
    }
    if (l.origin === 'GAP') continue
    if (isInstallmentLine(l)) {
      installmentTotal += l.amount
      installmentCount++
    } else {
      singleTotal += l.amount
      singleCount++
    }
    const prev = byCat.get(l.category)
    if (prev) prev.total += l.amount
    else byCat.set(l.category, { label: l.categoryLabel || l.category, total: l.amount })
  }

  const positiveTotal = [...byCat.values()].reduce((s, c) => s + c.total, 0)
  const categories = [...byCat.entries()]
    .map(([key, v]) => ({ key, label: v.label, total: v.total, share: positiveTotal > 0 ? v.total / positiveTotal : 0 }))
    .sort((a, b) => b.total - a.total)

  return { installmentTotal, installmentCount, singleTotal, singleCount, refundTotal, refundCount, forecastCount, categories }
}

/** Filtra os lançamentos da fatura por tipo, categoria selecionada na barra de mix e busca textual. */
export function filterBillLines(
  lines: BillLine[],
  filter: BillLineFilter,
  query: string,
  category: string | null,
): BillLine[] {
  const q = query.trim().toLowerCase()
  return lines.filter((l) => {
    if (filter === 'installment' && (!isInstallmentLine(l) || l.amount < 0)) return false
    if (filter === 'single' && (isInstallmentLine(l) || l.amount < 0 || l.origin === 'GAP')) return false
    if (filter === 'refund' && l.amount >= 0) return false
    if (filter === 'forecast' && l.origin !== 'FORECAST') return false
    if (category && l.category !== category) return false
    if (q) {
      const hay = `${l.note} ${l.description} ${l.categoryLabel}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}
