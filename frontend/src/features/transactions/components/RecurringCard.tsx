import './RecurringCard.css'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, CircleCheck, Clock, Lightbulb, Pencil, Plus, Trash2, X } from 'lucide-react'
import { formatBRL, formatMonthLong, formatMonthShort, shortDay } from '../../../shared/lib/format'
import { currentMonth } from '../../../shared/lib/months'
import { createFlow, deleteFlow, dismissFlowSuggestion, updateFlow, useFlowSuggestions, useRecurringFlows, type FlowInput, type RecurringFlow } from '../api'
import { useRecurringDraft } from '../lib/recurringDraft'
import { cleanPayee, emptyFlowForm, flowMonthChips, flowRule, flowToForm, suggestionToFlowForm, toFlowInput, type FlowForm } from '../lib/flows'
import { SettleFlowMonth } from './SettleFlowMonth'

/** Entradas e saídas que se repetem todo mês fora o salário (aluguel, seguro, financiamento, Pix da família). Alimentam o
 * "a receber" e o "a pagar" de Transações e a previsão do cheque especial. */
export function RecurringCard() {
  const query = useRecurringFlows()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<RecurringFlow | 'in' | 'out' | null>(null)
  const [startMonth, setStartMonth] = useState('')
  // Rascunho vindo do "tornar recorrente" de uma transação ou do "Criar" de uma sugestão: abre o formulário novo já
  // preenchido e rola até ele (o formulário fica no fim de Entradas ou Saídas, longe de onde se clicou).
  const recurring = useRecurringDraft()
  const draft = recurring?.draft ?? null
  const draftKey = recurring?.draftKey
  const clearDraft = () => recurring?.setDraft(null)
  const sectionRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!draft) return
    const frame = requestAnimationFrame(() => {
      const target = sectionRef.current?.querySelector('.rec-form') ?? sectionRef.current
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [draft, draftKey])
  const refresh = () =>
    Promise.all(['recurring-flows', 'debts', 'expected-income', 'expected-expenses', 'recurring-suggestions'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
  const save = useMutation({
    mutationFn: (input: FlowInput) => (!draft && editing && typeof editing === 'object' ? updateFlow(editing.id, input) : createFlow(input)),
    onSuccess: () => {
      setEditing(null)
      clearDraft()
      refresh()
    },
  })
  const remove = useMutation({ mutationFn: deleteFlow, onSuccess: refresh })
  const flows = query.data ?? []
  const open = (kind: 'in' | 'out') => {
    const now = new Date()
    setStartMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
    save.reset()
    clearDraft()
    setEditing(kind)
  }
  const fmt = formatBRL

  const group = (isIn: boolean) => {
    const list = flows.filter((f) => f.in === isIn && !f.ended)
    const total = list.filter((f) => f.active).reduce((s, f) => s + f.thisMonth, 0)
    return (
      <div className="rec-flow-group">
        <h3>
          {isIn ? 'Entradas' : 'Saídas'} <span className="tile-note">este mês: {fmt(total)}</span>
        </h3>
        {list.length === 0 && <p className="tile-note">Nenhuma cadastrada.</p>}
        <ul className="rec-flow-list">
          {list.map((f) =>
            !draft && typeof editing === 'object' && editing?.id === f.id ? (
              <li key={f.id}>
                <FlowFormView initial={flowToForm(f)} editing busy={save.isPending} serverError={save.error?.message ?? null}
                  onSubmit={(i) => save.mutate(i)} onCancel={() => setEditing(null)} />
              </li>
            ) : (
              <li key={f.id} className="rec-flow">
                {f.in ? <ArrowDownLeft size={16} aria-label="entrada" /> : <ArrowUpRight size={16} aria-label="saída" />}
                <div>
                  <strong>{f.name}</strong>
                  {f.party && <span className="tile-note"> · {f.party}</span>}
                  <p className="tile-note">
                    {f.card && 'No cartão · '}
                    {flowRule(f, fmt)}
                    {f.installments > 0 && ` · ${f.done} de ${f.installments} ${f.in ? 'recebidas' : 'pagas'}, falta ${fmt(f.remaining)}`}
                  </p>
                  <p className="tile-note">
                    {f.thisMonthDone ? (
                      <><CircleCheck size={14} aria-hidden /> {f.in ? 'Recebido' : f.card ? 'Na fatura' : 'Pago'} este mês</>
                    ) : f.nextDate ? (
                      <><Clock size={14} aria-hidden /> Próxima {shortDay(f.nextDate)}</>
                    ) : null}
                    {!f.payeeMatch && ' · sem nome no extrato, o app não reconhece quando acontece'}
                  </p>
                  <FlowMonths flow={f} />
                </div>
                <span className="rec-flow-amount">
                  {fmt(f.active ? f.thisMonth : f.nextAmount)}
                </span>
                <span className="rec-actions">
                  <button type="button" className="btn btn-icon" aria-label={`Editar ${f.name}`} onClick={() => { save.reset(); clearDraft(); setEditing(f) }}>
                    <Pencil size={16} />
                  </button>
                  <button type="button" className="btn btn-icon" aria-label={`Apagar ${f.name}`} disabled={remove.isPending}
                    onClick={() => window.confirm(`Apagar "${f.name}"?`) && remove.mutate(f.id)}>
                    <Trash2 size={16} />
                  </button>
                </span>
              </li>
            ),
          )}
        </ul>
        {(draft ? draft.in === isIn : editing === (isIn ? 'in' : 'out')) ? (
          <FlowFormView key={draft ? `draft-${recurring?.draftKey}` : 'new'} initial={draft ?? emptyFlowForm(isIn, startMonth)} editing={false}
            busy={save.isPending} serverError={save.error?.message ?? null}
            onSubmit={(i) => save.mutate(i)} onCancel={() => { setEditing(null); clearDraft() }} />
        ) : (
          <button type="button" className="btn" onClick={() => open(isIn ? 'in' : 'out')}>
            <Plus size={16} aria-hidden /> {isIn ? 'Nova entrada' : 'Nova saída'}
          </button>
        )}
      </div>
    )
  }

  return (
    <section ref={sectionRef} className="rec-card" aria-labelledby="rec-flows-title">
      <div className="rec-head">
        <h2 id="rec-flows-title">Recorrências</h2>
        <p className="tile-note">
          O que entra e sai todo mês fora o salário. O que ainda não caiu no banco entra em &quot;a receber&quot; e &quot;a pagar&quot;; as do cartão saem na fatura.
        </p>
      </div>
      {query.isError && <p className="state error">Não foi possível carregar as recorrências.</p>}
      {recurring && <Suggestions onCreate={(form) => { save.reset(); setEditing(null); recurring.setDraft(form) }} />}
      {query.data && (
        <div className="rec-flow-groups">
          {group(true)}
          {group(false)}
        </div>
      )}
    </section>
  )
}

/** Transações que se repetem todo mês e ainda não são recorrência: "Criar" abre o formulário preenchido, "Dispensar" some
 * com a sugestão para sempre. */
function Suggestions({ onCreate }: { onCreate: (form: FlowForm) => void }) {
  const query = useFlowSuggestions()
  const queryClient = useQueryClient()
  const dismiss = useMutation({
    mutationFn: dismissFlowSuggestion,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recurring-suggestions'] }),
  })
  const list = query.data ?? []
  if (list.length === 0) return null
  return (
    <section className="rec-suggestions" aria-labelledby="rec-suggestions-title">
      <h3 id="rec-suggestions-title">
        <Lightbulb size={16} aria-hidden /> Sugestões <span className="tile-note">apareceram em mais de um mês e ainda não são recorrência</span>
      </h3>
      <ul className="rec-flow-list">
        {list.map((s) => {
          const name = cleanPayee(s.label) || s.payeeMatch
          return (
            <li key={s.key} className="rec-flow">
              {s.in ? <ArrowDownLeft size={16} aria-label="entrada" /> : <ArrowUpRight size={16} aria-label="saída" />}
              <div>
                <strong>{name}</strong>
                <p className="tile-note">
                  {s.in ? 'Entrou' : s.card ? 'No cartão' : 'Saiu'} em {s.months} meses · por volta do dia {s.day}
                </p>
              </div>
              <span className="rec-flow-amount">{formatBRL(s.amount)}</span>
              <span className="rec-actions">
                <button type="button" className="btn btn-settle" aria-label={`Criar recorrência: ${name}`} onClick={() => onCreate(suggestionToFlowForm(s))}>
                  <Plus size={14} aria-hidden /> Criar
                </button>
                <button type="button" className="btn btn-settle" aria-label={`Dispensar sugestão: ${name}`} disabled={dismiss.isPending}
                  onClick={() => dismiss.mutate(s.key)}>
                  <X size={14} aria-hidden /> Dispensar
                </button>
              </span>
            </li>
          )
        })}
      </ul>
      {dismiss.isError && <p className="state error" role="alert">Não deu para dispensar, tente de novo.</p>}
    </section>
  )
}

/** Meses em aberto com "Já paguei" / "Já recebi" e os marcados à mão com "Desfazer", para quando o banco não mostra o
 * pagamento com o nome e o valor esperados. */
function FlowMonths({ flow: f }: { flow: RecurringFlow }) {
  // Mês do calendário (não o do ciclo do salário): é nele que a recorrência vence.
  const [today] = useState(() => currentMonth(new Date()))
  const { open, manual } = flowMonthChips(f, today)
  if (open.length === 0 && manual.length === 0) return null
  return (
    <div className="rec-months">
      {open.map((m) => (
        <SettleFlowMonth key={m.month} flowId={f.id} month={m.month} in={f.in} suffix={formatMonthShort(m.month)}
          what={`${f.name} de ${formatMonthLong(m.month)}`} />
      ))}
      {manual.map((m) => (
        <span key={m.month} className="rec-month-manual">
          <span className="tile-note">{formatMonthShort(m.month)} marcado à mão</span>
          <SettleFlowMonth flowId={f.id} month={m.month} in={f.in} undo what={`${f.name} de ${formatMonthLong(m.month)}`} />
        </span>
      ))}
    </div>
  )
}

interface FormProps {
  initial: FlowForm
  editing: boolean
  busy: boolean
  serverError: string | null
  onSubmit: (input: FlowInput) => void
  onCancel: () => void
}

function FlowFormView({ initial, editing, busy, serverError, onSubmit, onCancel }: FormProps) {
  const [f, setF] = useState<FlowForm>(initial)
  const [error, setError] = useState<string | null>(null)
  const set = (c: Partial<FlowForm>) => setF((p) => ({ ...p, ...c }))
  function submit(e: FormEvent) {
    e.preventDefault()
    const r = toFlowInput(f)
    if ('error' in r) setError(r.error)
    else {
      setError(null)
      onSubmit(r.input)
    }
  }
  return (
    <form className="rec-form" onSubmit={submit} aria-label={editing ? 'Editar recorrência' : 'Nova recorrência'}>
      <div className="view-toggle" role="group" aria-label="Sentido">
        <button type="button" className="btn" aria-pressed={f.in} onClick={() => set({ in: true })}>Entrada</button>
        <button type="button" className="btn" aria-pressed={!f.in} onClick={() => set({ in: false })}>Saída</button>
      </div>
      <div className="form-grid">
        <label>
          Nome
          <input type="text" maxLength={60} required placeholder={f.in ? 'Ex.: Desmame do aluguel' : 'Ex.: Aluguel'} value={f.name}
            onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label>
          Com quem
          <input type="text" maxLength={60} placeholder="Ex.: Mãe, irmão" value={f.party} onChange={(e) => set({ party: e.target.value })} />
        </label>
        <label>
          Valor (R$){f.step ? ' no 1º mês' : ''}
          <input type="text" inputMode="decimal" required value={f.amount} onChange={(e) => set({ amount: e.target.value })} />
        </label>
        <label>
          Dia
          <input type="number" min={1} max={31} required value={f.day} onChange={(e) => set({ day: e.target.value })} />
        </label>
        <label>
          Começa em
          <input type="month" required value={f.startMonth} onChange={(e) => set({ startMonth: e.target.value })} />
        </label>
        <label>
          Quantas vezes (vazio = sem fim)
          <input type="number" min={1} max={120} value={f.installments} onChange={(e) => set({ installments: e.target.value })} />
        </label>
        <label>
          Sobe por mês (R$, opcional)
          <input type="text" inputMode="decimal" value={f.step} onChange={(e) => set({ step: e.target.value })} />
        </label>
        <label>
          Até no máximo (R$, opcional)
          <input type="text" inputMode="decimal" value={f.maxAmount} onChange={(e) => set({ maxAmount: e.target.value })} />
        </label>
        <label>
          Nome no extrato
          <input type="text" maxLength={200} placeholder="Separe com ; (ex.: Maria Silva; Maria S Souza)" value={f.payeeMatch}
            onChange={(e) => set({ payeeMatch: e.target.value })} />
        </label>
      </div>
      {!f.in && (
        <label className="rec-card-check">
          <input type="checkbox" checked={f.card} onChange={(e) => set({ card: e.target.checked })} />
          Paga no cartão de crédito <span className="tile-note">(sai na fatura, fica fora do &quot;a pagar&quot;)</span>
        </label>
      )}
      {(error ?? serverError) && (
        <p className="state error" role="alert">
          {error ?? serverError}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {editing ? 'Salvar' : 'Adicionar'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
