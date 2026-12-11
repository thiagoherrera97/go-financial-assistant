import './TransactionSheet.css'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Calendar, Check, CreditCard, Landmark, PencilLine, Repeat, Tag, X } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { setTransactionNote } from '../../../shared/api/notes'
import { essentialLabel, setClassification, useSubcategoryCatalog } from '../../../shared/api/subcategories'
import { CategoryChip } from '../../../shared/components/CategoryChip'
import { categoryVisual } from '../../../shared/lib/categoryVisual'
import { showToast } from '../../../shared/lib/toast'
import { useSheetDrag } from '../../../shared/lib/useSheetDrag'
import type { RecurringFlow, Transaction } from '../api'
import { canMakeRecurring, recurringFlowOf, transactionToFlowForm } from '../lib/flows'
import { useRecurringDraft } from '../lib/recurringDraft'
import { describeAmount, formatBankTime, formatDay } from '../lib/transactions'
import { DeleteManual } from './DeleteManual'
import { EssentialBadge } from './EssentialBadge'
import { FixedBillToggle } from './FixedBillToggle'

type EssentialChoice = 'auto' | 'yes' | 'no'

function initialEssential(v: boolean | null): EssentialChoice {
  if (v === true) return 'yes'
  if (v === false) return 'no'
  return 'auto'
}

/**
 * Sheet de detalhe e edição rápida da transação (estilo Apple Wallet / Nubank):
 * mostra resumo, nota rápida, seletor visual de categorias com ícones e ações contextuais.
 */
export function TransactionSheet({
  tx,
  flows,
  onClose,
}: {
  tx: Transaction
  flows: RecurringFlow[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const catalog = useSubcategoryCatalog()
  const recurring = useRecurringDraft()
  const { sheetRef, dragHandleProps } = useSheetDrag(onClose)

  const [note, setNote] = useState(tx.note)
  const [category, setCategory] = useState(tx.category)
  const [subcategory, setSubcategory] = useState(tx.subcategory ?? '')
  const [essential, setEssential] = useState<EssentialChoice>(() => initialEssential(tx.essential))
  const [applyToAll, setApplyToAll] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const saveNote = useMutation({
    mutationFn: (text: string) => setTransactionNote(tx.id, text),
    onSuccess: (_data, text) => {
      showToast(text.trim() ? 'Nota salva' : 'Nota removida', 'ok', 2200)
      for (const key of ['transactions', 'transaction-groups', 'month-sheet', 'review']) {
        queryClient.invalidateQueries({ queryKey: [key] })
      }
    },
    onError: () => showToast('Não consegui salvar a nota', 'bad', 3000),
  })

  const saveClass = useMutation({
    mutationFn: () =>
      setClassification(tx.id, {
        category,
        subcategory,
        essential: essential === 'auto' ? null : essential === 'yes',
        applyToAll,
      }),
    onSuccess: ({ others }) => {
      const suffix = others > 0 ? ` (+${others} ${others === 1 ? 'outra' : 'outras'})` : ''
      showToast(`Categoria atualizada${suffix}`, 'ok', 2400)
      for (const key of ['transactions', 'transaction-groups', 'subcategory-spend', 'breakdown', 'month-sheet', 'summary', 'categorize']) {
        queryClient.invalidateQueries({ queryKey: [key] })
      }
      onClose()
    },
    onError: () => showToast('Não consegui atualizar a categoria', 'bad', 3000),
  })

  const a = describeAmount(tx)
  const time = formatBankTime(tx.bankTime)
  const flow = recurringFlowOf(tx, flows)
  const categories = catalog.data?.categories ?? [{ value: tx.category, label: tx.categoryLabel }]
  const subs = (catalog.data?.subcategories ?? []).filter((s) => s.category === category)
  const noteDirty = note.trim() !== tx.note.trim()
  const classDirty =
    category !== tx.category ||
    subcategory !== (tx.subcategory ?? '') ||
    essential !== initialEssential(tx.essential) ||
    applyToAll

  return createPortal(
    <>
      <div className="tx-sheet-scrim" onClick={onClose} aria-hidden="true" />
      <section ref={sheetRef} className="tx-sheet" role="dialog" aria-modal="true" aria-labelledby="tx-sheet-title">
        <header className="tx-sheet-head" {...dragHandleProps}>
          <div className="tx-sheet-identity">
            <CategoryChip category={category} size={22} />
            <div className="tx-sheet-titles">
              <h2 id="tx-sheet-title">{tx.note || tx.description || '—'}</h2>
              {tx.note && <p className="tx-sheet-raw">No extrato: {tx.description || '—'}</p>}
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Fechar detalhes" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="tx-sheet-body">
          <div className="tx-sheet-hero">
            <p className={`tx-sheet-amount amount-${a.tone}`}>{a.text}</p>
            <div className="tx-sheet-pills">
              <span className="tx-sheet-pill">
                <Calendar size={12} aria-hidden="true" />
                {tx.purchaseDate ? `Compra ${formatDay(tx.purchaseDate)}` : formatDay(tx.date)}
                {time ? ` · ${time}` : ''}
              </span>
              {tx.accountName && (
                <span className="tx-sheet-pill">
                  <Landmark size={12} aria-hidden="true" />
                  {tx.accountName}
                </span>
              )}
              {tx.paymentMethodLabel && (
                <span className="tx-sheet-pill">
                  <CreditCard size={12} aria-hidden="true" />
                  {tx.paymentMethodLabel}
                </span>
              )}
              {a.caption && <span className="tx-sheet-pill">{a.caption}</span>}
              {tx.status === 'PENDING' && <span className="badge">Pendente</span>}
              {tx.source === 'MANUAL' && <span className="badge">Manual</span>}
              {tx.kind === 'EXPENSE' && <EssentialBadge essential={tx.essential} />}
            </div>
          </div>

          <form
            className="tx-sheet-section"
            onSubmit={(e) => {
              e.preventDefault()
              saveNote.mutate(note)
            }}
          >
            <label className="tx-sheet-label" htmlFor="tx-sheet-note">
              <PencilLine size={13} aria-hidden="true" /> Nota (o que foi)
            </label>
            <div className="tx-sheet-note-row">
              <input
                id="tx-sheet-note"
                type="text"
                maxLength={300}
                value={note}
                placeholder="Ex.: jantar, farmácia, presente…"
                onChange={(e) => setNote(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-small" disabled={saveNote.isPending || !noteDirty}>
                <Check size={14} aria-hidden="true" /> {saveNote.isPending ? '…' : 'Salvar'}
              </button>
            </div>
          </form>

          {tx.kind === 'EXPENSE' && (
            <form
              className="tx-sheet-section"
              onSubmit={(e) => {
                e.preventDefault()
                saveClass.mutate()
              }}
            >
              <span className="tx-sheet-label">
                <Tag size={13} aria-hidden="true" /> Categoria e tipo
              </span>

              <div className="segmented tx-sheet-seg" role="radiogroup" aria-label="Essencial ou supérfluo">
                {(
                  [
                    ['auto', 'Padrão'],
                    ['yes', 'Essencial'],
                    ['no', 'Supérfluo'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={essential === value}
                    className="btn btn-small"
                    onClick={() => setEssential(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="tx-sheet-catgrid" role="radiogroup" aria-label="Escolher categoria">
                {categories.map((c) => {
                  const vis = categoryVisual(c.value)
                  const Icon = vis.Icon
                  const active = category === c.value
                  return (
                    <button
                      key={c.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`tx-sheet-catbtn ${active ? 'is-active' : ''}`}
                      style={{ '--cat-c': vis.color } as CSSProperties}
                      onClick={() => {
                        setCategory(c.value)
                        setSubcategory('')
                      }}
                    >
                      <span className="tx-sheet-catico" aria-hidden="true">
                        <Icon size={14} />
                      </span>
                      <span>{c.label}</span>
                    </button>
                  )
                })}
              </div>

              {subs.length > 0 && (
                <div className="tx-sheet-subs" role="radiogroup" aria-label="Subcategoria">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={subcategory === ''}
                    className={`tx-sheet-subbtn ${subcategory === '' ? 'is-active' : ''}`}
                    onClick={() => setSubcategory('')}
                  >
                    Automática
                  </button>
                  {subs.map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      role="radio"
                      aria-checked={subcategory === s.code}
                      className={`tx-sheet-subbtn ${subcategory === s.code ? 'is-active' : ''}`}
                      title={essentialLabel(s.essential)}
                      onClick={() => setSubcategory(s.code)}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}

              <label className="check tx-sheet-check">
                <input type="checkbox" checked={applyToAll} onChange={(e) => setApplyToAll(e.target.checked)} />
                Aplicar às outras com esta descrição e às próximas
              </label>

              <button type="submit" className="btn btn-primary tx-sheet-save" disabled={saveClass.isPending || !classDirty}>
                <Check size={16} aria-hidden="true" />
                {saveClass.isPending ? 'Salvando…' : 'Salvar classificação'}
              </button>
            </form>
          )}

          {(tx.fixedKey || (tx.source === 'MANUAL' && tx.type === 'SINGLE') || (recurring && canMakeRecurring(tx))) && (
            <div className="tx-sheet-extras">
              {tx.fixedKey && tx.fixedBill && <FixedBillToggle fixedKey={tx.fixedKey} state={tx.fixedBill} />}
              {recurring &&
                canMakeRecurring(tx) &&
                (flow ? (
                  <span className="tx-sheet-pill">
                    <Repeat size={13} aria-hidden="true" /> Recorrente: {flow.name}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => {
                      recurring.setDraft(transactionToFlowForm(tx))
                      onClose()
                    }}
                  >
                    <Repeat size={14} aria-hidden="true" /> Tornar recorrente
                  </button>
                ))}
              {tx.source === 'MANUAL' && tx.type === 'SINGLE' && <DeleteManual id={tx.id} />}
            </div>
          )}
        </div>
      </section>
    </>,
    document.body,
  )
}
