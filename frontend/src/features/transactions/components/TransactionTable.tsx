import { useState, type MouseEvent } from 'react'
import { describeAmount, formatBankTime, formatDay } from '../lib/transactions'
import { CategoryChip } from '../../../shared/components/CategoryChip'
import { DeleteManual } from './DeleteManual'
import { FixedBillToggle } from './FixedBillToggle'
import { NoteEditor } from '../../../shared/components/NoteEditor'
import { ClassificationEditor } from './ClassificationEditor'
import { EssentialBadge } from './EssentialBadge'
import { TransactionSheet } from './TransactionSheet'
import { Repeat } from 'lucide-react'
import { useRecurringDraft } from '../lib/recurringDraft'
import { canMakeRecurring, recurringFlowOf, transactionToFlowForm } from '../lib/flows'
import { useRecurringFlows } from '../api'
import type { Transaction } from '../api'

const categoryText = (t: Transaction) => (t.subcategoryLabel ? `${t.categoryLabel} › ${t.subcategoryLabel}` : t.categoryLabel)

/** Tabela de lançamentos: data, descrição e valor primeiro. Em cards estreitas categoria e conta descem para baixo da descrição. */
export function TransactionTable({ items, hideCategory = false }: { items: Transaction[]; hideCategory?: boolean }) {
  const recurring = useRecurringDraft()
  // Mesma consulta do card de Recorrências (já em cache): diz quais transações já contam para uma recorrência.
  const flows = useRecurringFlows().data ?? []
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedTx = selectedId ? items.find((t) => t.id === selectedId) ?? null : null

  function openRow(id: string, e: MouseEvent<HTMLTableRowElement>) {
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return
    setSelectedId(id)
  }
  return (
    <div className="table-scroll">
      <table className="data tx">
        <thead>
          <tr>
            <th scope="col">Data</th>
            <th scope="col">Descrição</th>
            <th scope="col" className="amount-col">
              Valor
            </th>
            {!hideCategory && (
              <th scope="col" className="col-wide">
                Categoria
              </th>
            )}
            <th scope="col" className="col-wide">
              Pagamento
            </th>
            <th scope="col" className="col-wide">
              Conta
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((t) => {
            const a = describeAmount(t)
            const time = formatBankTime(t.bankTime)
            return (
              <tr key={t.id} onClick={(e) => openRow(t.id, e)}>
                <td>
                  {t.purchaseDate ? (
                    <span title={`Compra parcelada em ${formatDay(t.purchaseDate)}; a parcela cai na fatura de ${formatDay(t.date)}`}>
                      {formatDay(t.purchaseDate)}
                    </span>
                  ) : (
                    formatDay(t.date)
                  )}
                  {time && (
                    <span className="amount-caption" title="Hora informada pelo banco">
                      {time}
                    </span>
                  )}
                </td>
                <td className="left">
                  {/* Com nota, ela é o título ("o que foi"); a descrição do banco desce como referência. */}
                  <span className={t.note ? 'tx-title tx-title-note' : 'tx-title'}>{t.note || t.description || '—'}</span>
                  {t.status === 'PENDING' && <span className="badge">Pendente</span>}
                  {t.source === 'MANUAL' && <span className="badge">Manual</span>}
                  {t.note && <span className="tx-bank-desc">No extrato: {t.description || '—'}</span>}
                  {hideCategory && t.kind === 'EXPENSE' && (
                    <span className="tx-meta always">
                      {t.subcategoryLabel}
                      <EssentialBadge essential={t.essential} />
                    </span>
                  )}
                  <span className="tx-meta">
                    {[hideCategory ? '' : categoryText(t), t.accountName].filter(Boolean).join(' · ')}
                    {!hideCategory && t.kind === 'EXPENSE' && <EssentialBadge essential={t.essential} />}
                  </span>
                  <span className="tx-actions">
                    <NoteEditor key={`${t.id}:${t.note}`} id={t.id} note={t.note} />
                    <ClassificationEditor key={`${t.id}:${t.category}:${t.subcategory}`} tx={t} />
                    {t.source === 'MANUAL' && t.type === 'SINGLE' && <DeleteManual id={t.id} />}
                    {t.fixedKey && t.fixedBill && <FixedBillToggle fixedKey={t.fixedKey} state={t.fixedBill} />}
                    {/* Cartão de crédito fica de fora: o banco já manda as parcelas e o app só reconhece contas correntes. */}
                    {recurring && canMakeRecurring(t) && (() => {
                      const flow = recurringFlowOf(t, flows)
                      return flow ? (
                        <span className="tx-note-btn" title="Esta transação já conta para uma recorrência">
                          <Repeat size={13} aria-hidden="true" /> recorrente: {flow.name}
                        </span>
                      ) : (
                        <button type="button" className="tx-note-btn" onClick={() => recurring.setDraft(transactionToFlowForm(t))}>
                          <Repeat size={13} aria-hidden="true" /> tornar recorrente
                        </button>
                      )
                    })()}
                  </span>
                </td>
                <td className={`amount amount-${a.tone}`}>
                  {a.text}
                  <span className="amount-caption">{a.caption}</span>
                </td>
                {!hideCategory && (
                  <td className="left col-wide">
                    <span className="cat-cell">
                      <CategoryChip category={t.category} size={14} />
                      {categoryText(t)}
                    </span>
                    {t.kind === 'EXPENSE' && <EssentialBadge essential={t.essential} />}
                  </td>
                )}
                <td className="left col-wide">{t.paymentMethodLabel}</td>
                <td className="left col-wide">{t.accountName || '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {selectedTx && (
        <TransactionSheet
          key={selectedTx.id}
          tx={selectedTx}
          flows={flows}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  )
}
