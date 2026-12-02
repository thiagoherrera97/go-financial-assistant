# Transação vira recorrência — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um botão "Tornar recorrente" em cada transação abre o formulário de recorrência já preenchido a partir dela.

**Architecture:** só frontend. Uma função pura em `lib/flows.ts` converte a transação num `FlowForm`; um contexto React
leva o rascunho da linha da tabela (`TransactionTable`) até o `RecurringCard`, que abre o formulário "nova" com ele e rola
até lá. O salvar é o `createFlow` que já existe.

**Tech Stack:** React 19 + TypeScript, TanStack Query, Vitest, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-01-transacao-vira-recorrencia-design.md`

## Global Constraints

- Nada muda no backend nem no banco.
- O repositório é público: testes e exemplos usam nomes inventados (ex.: "Fulano de Tal"), nunca dados reais do extrato.
- Textos em português; o botão se chama "tornar recorrente", no estilo dos botões `tx-note-btn` da linha ("apagar").
- Commits em português, Conventional Commits, `git push` depois de cada um (CLAUDE.md).

## Review Focus

1. Descrição com prefixo do banco em maiúsculas e espaços duplos ("PIX RECEBIDO   12345678 FULANO") → payeeMatch "FULANO" (sem prefixo nem o número do documento).
2. "N/T" inválido (N > T, T > 120, N = 0, ou datas tipo "10/12" sem sentido de parcela) → T > 120 ou N > T ignora; mantém vezes vazio.
3. Transação de "N/T" com N > 1 em janeiro → o mês de início volta para o ano anterior ("2027-01", 3/4 → "2026-11").
4. Dia 31 da transação → dia 31 no formulário (o backend já trata meses curtos).
5. Parcela de cartão (`installmentNumber` presente) → sem botão (fora do escopo).

---

### Task 1: `transactionToFlowForm`

**Files:**
- Modify: `frontend/src/features/transactions/lib/flows.ts`
- Test: `frontend/src/features/transactions/lib/flows.test.ts`

**Interfaces:**
- Produces: `transactionToFlowForm(t: Pick<Transaction, 'date' | 'description' | 'note' | 'amount' | 'kind' | 'transferDirection'>): FlowForm`
  e `cleanPayee(description: string): string` (exportada para teste).

Regras (da spec):
- `in` = `kind === 'INCOME' || (kind === 'TRANSFER' && transferDirection === 'IN')`.
- `amount` = `String(Math.abs(t.amount))`; `day` = dia de `t.date` (AAAA-MM-DD), sem zero à esquerda.
- `cleanPayee`: tira, no começo e sem diferenciar maiúsculas, `pix|ted|doc|transferência|transferencia` seguido de
  `enviad[oa]|recebid[oa]` (opcional), depois um número solto (documento) e junta espaços repetidos.
- Parcela: primeira ocorrência de `/\b(\d{1,3})\s*\/\s*(\d{1,3})\b/` na nota, senão na descrição, com `1 ≤ N ≤ T ≤ 120`.
  Achou: `installments = String(T)` e `startMonth = shiftMonth(mêsDaData, -(N-1))` (de `shared/lib/months`). Não achou:
  `installments = ''`, `startMonth` = mês da data.
- `name` = nota sem o trecho "N/T" e aparada; sem nota, `cleanPayee(description)`; corta em 60. Os demais campos como em
  `emptyFlowForm`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
describe('transactionToFlowForm', () => {
  const pix = { date: '2026-11-04', description: 'Pix enviado Fulano de Tal', note: 'Roupa 1/4', amount: -95, kind: 'EXPENSE' as const }
  it('Pix com nota 1/4 vira saída de 4 vezes começando no mês dele', () => {
    expect(transactionToFlowForm(pix)).toMatchObject({
      in: false, name: 'Roupa', amount: '95', day: '4', startMonth: '2026-11', installments: '4', payeeMatch: 'Fulano de Tal',
    })
  })
  it('3/4 em janeiro começa em novembro do ano anterior', () => {
    expect(transactionToFlowForm({ ...pix, date: '2027-01-31', note: 'Curso 3/4' })).toMatchObject({ startMonth: '2026-11', day: '31', name: 'Curso' })
  })
  it('sem N/T: vezes vazio, nome é o pagador', () => {
    expect(transactionToFlowForm({ ...pix, note: '' })).toMatchObject({ installments: '', startMonth: '2026-11', name: 'Fulano de Tal' })
  })
  it('N maior que T não conta como parcela', () => {
    expect(transactionToFlowForm({ ...pix, note: 'Algo 5/4' })).toMatchObject({ installments: '', startMonth: '2026-11' })
  })
  it('receita vira entrada', () => {
    expect(transactionToFlowForm({ ...pix, kind: 'INCOME', amount: 180, description: 'PIX RECEBIDO   12345678 FULANO DE TAL' }).in).toBe(true)
  })
})
describe('cleanPayee', () => {
  it('tira o prefixo do banco e o documento', () => {
    expect(cleanPayee('PIX RECEBIDO   12345678 FULANO DE TAL')).toBe('FULANO DE TAL')
    expect(cleanPayee('Transferência enviada Ciclano')).toBe('Ciclano')
    expect(cleanPayee('Mercado Bom Preço')).toBe('Mercado Bom Preço')
  })
})
```

- [ ] **Step 2: Rodar e ver falhar** — `cd frontend && npx vitest run src/features/transactions/lib/flows.test.ts` → FAIL (`transactionToFlowForm` não existe).
- [ ] **Step 3: Implementar** `transactionToFlowForm` e `cleanPayee` em `flows.ts` com as regras acima.
- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS.
- [ ] **Step 5: Commit** — `git add frontend/src/features/transactions/lib/flows.ts frontend/src/features/transactions/lib/flows.test.ts && git commit -m "feat: monta uma recorrência a partir de uma transação"` e `git push`.

### Task 2: Botão "tornar recorrente" ligado ao card de Recorrências

**Files:**
- Create: `frontend/src/features/transactions/components/RecurringDraft.tsx`
- Modify: `frontend/src/features/transactions/Transactions.tsx` (envolver o retorno no provider)
- Modify: `frontend/src/features/transactions/components/TransactionTable.tsx:72-76` (botão em `tx-actions`)
- Modify: `frontend/src/features/transactions/components/RecurringCard.tsx` (abrir o formulário com o rascunho)

**Interfaces:**
- Consumes: `transactionToFlowForm` (Task 1).
- Produces: `RecurringDraftProvider({ children })` e `useRecurringDraft(): { draft: FlowForm | null; setDraft: (f: FlowForm | null) => void }`.
  Fora do provider, `setDraft` é um no-op e o botão não aparece (`TransactionTable` checa se o provider existe).

- [ ] **Step 1: Criar `RecurringDraft.tsx`** com o contexto acima e envolver o JSX de `Transactions` em `<RecurringDraftProvider>`.
- [ ] **Step 2: Botão na linha** — em `tx-actions`, quando `t.installmentNumber == null`: `<button className="tx-note-btn">` com ícone
  `Repeat` (13px) e texto "tornar recorrente"; o clique chama `setDraft(transactionToFlowForm(t))`.
- [ ] **Step 3: `RecurringCard` usa o rascunho** — quando `draft` muda para não-nulo: `save.reset()`, abre o formulário
  "nova" do grupo de `draft.in` com `initial={draft}` (o `FlowFormView` recebe `key` novo para reiniciar o estado) e rola o
  `<section>` para a vista (`scrollIntoView({ behavior: 'smooth', block: 'start' })`). Salvar ou cancelar limpa o rascunho
  (`setDraft(null)`). O "Nova entrada/saída" de sempre continua abrindo vazio.
- [ ] **Step 4: Verificar** — `cd frontend && npm test && npm run build && npm run lint` → tudo passa. No navegador
  (`docker compose` da instalação da Bella, ou `npm run dev`), em Transações › Lista, clicar "tornar recorrente" num Pix:
  o card de Recorrências abre com os campos preenchidos e rola até ele; Cancelar fecha; o botão não aparece em parcelas de cartão.
- [ ] **Step 5: Commit** — `git add` dos quatro arquivos e `git commit -m "feat: botão tornar recorrente nas transações"` e `git push`.
