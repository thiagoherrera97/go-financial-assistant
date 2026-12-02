# Contas fixas do cartão — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cobranças de cartão que são conta fixa entram sozinhas na fatura prevista e em "a pagar"/Essenciais, com
"desligar"/"religar" na linha da transação.

**Architecture:** uma regra só decide o que é fixo (`planning`, a mesma do Orçamento + `expense_rules`). Funções puras
em `planning`/`domain` escolhem as contas fixas do cartão e calculam as previsões; o sync as grava como lançamentos
sintéticos (`finassist:fixed:`), "a pagar" as lê, e o JSON de transações ganha o estado por linha.

**Tech Stack:** Go 1.2x + pgx (Postgres), React 19 + TS, TanStack Query, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-contas-fixas-do-cartao-design.md`

## Global Constraints

- Repositório público: testes e docs só com dados inventados.
- Prefixo dos sintéticos novos: `finassist:fixed:` (começa com `syntheticPrefix`, então o rebuild já os apaga).
- Previsão até `domain.CardForecastHorizon(today, dueDay)` do cartão; cartão parado (sem previsão em `cardHorizons`) não ganha.
- Tolerância de reconhecimento: cobrança real da chave a até **10 dias** da data prevista.
- Só mensais: cobrança de cartão da chave em **cada um dos 2 últimos meses fechados**.
- Valor previsto = o da cobrança de cartão mais recente da chave; dia = o dela; cartão = o dela.
- Testes de `internal/infra/db` precisam de `TEST_DATABASE_URL` (senão pulam): rodar contra um banco de teste
  descartável, nunca o de uso.
- Commits em português, Conventional Commits, `git push` depois de cada um (CLAUDE.md).

## Review Focus

1. Assinatura cancelada: última cobrança há 2 meses → não pode mais prever (regra dos 2 últimos meses fechados).
2. Cobrança real caiu na fatura vizinha (dia perto do fechamento) → nenhuma das duas faturas fica com previsão duplicada.
3. Desligar e logo abrir Faturas → a previsão já sumiu, sem esperar o sync.
4. Chave fixa que também tem cobranças na conta corrente → nada de previsão no cartão se a mais recente não foi no cartão.
5. `insertBillGaps` numa fatura fechada → a previsão de uma fatura já fechada não pode existir (só faturas futuras/aberta), senão vira ajuste negativo.

---

### Task 1: Quem é conta fixa e quais vão para o cartão (puro)

**Files:**
- Modify: `backend/internal/usecase/planning/budget.go` (+ teste em `budget_test.go`)
- Modify: `backend/internal/domain/budget.go` (tipos)

**Interfaces:**
- Produces:
  - `domain.FixedState string` com `FixedAuto = "AUTO"`, `FixedOn = "ON"`, `FixedOff = "OFF"`, e `""`.
  - `planning.FixedStates(rows []domain.ExpenseKeyMonth, rules map[string]domain.ExpenseClass, from, to time.Time) map[string]domain.FixedState`
    — detecção = `BuildBudget(rows, nil, from, to).Classes[key] == ClassFixed`. Regra FIXED → ON; regra VARIABLE e
    detectada → OFF; sem regra e detectada → AUTO; resto → ausente do mapa.
  - `domain.CardCharge{Key, Label, Category string; AccountID uuid.UUID; Amount float64; Date time.Time}` (cobrança real
    de cartão, não parcela, não sintética).
  - `domain.FixedCardBill{Key, Label, Category string; AccountID uuid.UUID; Amount float64; Day int}`.
  - `planning.CardFixedBills(states map[string]domain.FixedState, charges []domain.CardCharge, lastCharge map[string]time.Time, today time.Time) []domain.FixedCardBill`
    — `lastCharge[key]` = data da cobrança mais recente da chave em qualquer conta (banco ou cartão). Entra a chave com
    estado AUTO ou ON, cuja cobrança mais recente é de cartão (`lastCharge[key]` igual à data da última `CardCharge`),
    e com cobrança de cartão nos 2 meses fechados anteriores ao mês de `today`.

- [ ] **Step 1: Testes que falham** em `budget_test.go`:
  - `TestFixedStates`: chave detectada sem regra → AUTO; detectada com VARIABLE → OFF; não detectada com FIXED → ON;
    não detectada com VARIABLE → ausente; não detectada sem regra → ausente.
  - `TestCardFixedBills`: (a) cobranças em out e nov, hoje = 2026-12-05 → entra, com valor e dia da de nov; (b) só em
    out → fora; (c) estado OFF → fora; (d) última cobrança da chave foi na conta corrente → fora.
- [ ] **Step 2:** `cd backend && go test ./internal/usecase/planning/ -run 'TestFixedStates|TestCardFixedBills'` → FAIL (não compila).
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** mesmo comando → PASS; `go test ./internal/usecase/planning/` → PASS.
- [ ] **Step 5:** commit `feat: decide quais contas fixas do cartão prever` + push.

### Task 2: Previsões nas faturas futuras (puro)

**Files:**
- Modify: `backend/internal/domain/card_forecast.go` (+ `card_forecast_test.go`)

**Interfaces:**
- Consumes: `domain.FixedCardBill`, `domain.CardCharge` (Task 1).
- Produces: `domain.FixedForecast{Key, Label, Category string; AccountID uuid.UUID; Amount float64; Date, BillDue time.Time}`
  e `domain.ForecastFixedBills(bills []FixedCardBill, real []CardCharge, dueDay, closeDays map[uuid.UUID]int, horizon map[uuid.UUID]time.Time, today time.Time) []FixedForecast`
  e `(FixedForecast) ExternalID() string` = `"finassist:fixed:" + accountID + ":" + key + ":" + "AAAA-MM"` (mês de Date).
- Regra: para cada mês m a partir do mês de `today`, data = `DebtDueIn(m, bill.Day)`; pula se data < today; fatura =
  `CardBillDue(data, dueDay, closeDays)`; para quando fatura > horizon; pula se existe `real` da mesma chave a ≤ 10 dias
  da data; cartão fora de `dueDay` → nada.

- [ ] **Step 1: Testes que falham** `TestForecastFixedBills`: (a) conta dia 10, hoje 05/12, horizonte 3 meses → 4 previsões
  (dez, jan, fev, mar) se cabem no horizonte, cada uma na fatura certa; (b) real da chave em 08/12 → sem a de dez;
  (c) real em 01/12 (fatura anterior) para data 10/12 → sem a de dez (tolerância); (d) dia 31 em fevereiro → último dia;
  (e) cartão sem vencimento → nada; (f) `ExternalID` estável.
- [ ] **Step 2:** `go test ./internal/domain/ -run TestForecastFixedBills` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** → PASS; `go test ./internal/domain/` → PASS.
- [ ] **Step 5:** commit `feat: prevê as contas fixas nas faturas futuras do cartão` + push.

### Task 3: Gravar as previsões no sync e ao mudar a regra

**Files:**
- Modify: `backend/internal/infra/db/card_forecast_repository.go` (+ `card_forecast_repository_test.go`)
- Modify: `backend/internal/usecase/openfinance/sync.go`, interface do repo (`domain/ports`), `backend/internal/infra/http/budget_api.go`
- Create (se fizer sentido): `backend/internal/infra/db/card_charges_queries.go`

**Interfaces:**
- Consumes: Tasks 1-2.
- Produces:
  - `(*LedgerRepo) CardCharges(ctx, from time.Time) ([]domain.CardCharge, map[string]time.Time, error)` — cobranças
    reais de cartão (`a.type='CREDIT'`, EXPENSE, não `isInstallment`, `notSynthetic`, não CANCELLED) desde `from`, com
    `expenseKey`, e a última data de cada chave em qualquer conta.
  - `RebuildCardForecasts(ctx, closeDaysBefore int, today time.Time, fixed []domain.FixedCardBill)` — novo parâmetro;
    depois das parcelas, insere `ForecastFixedBills` com `insertSynthetic` (status PENDING, raw
    `"[previsto pelo FinAssist: conta fixa que ainda não chegou do banco]"`). `cardHorizons` passa a devolver também
    `closeDays`.
  - No sync, antes do rebuild: `ExpenseKeyMonths` (mesma janela do Orçamento: `budgetMonths` até o mês atual) +
    `ExpenseRules` → `planning.FixedStates` → `CardCharges` (desde 3 meses atrás) → `planning.CardFixedBills`.
    Extraia isso numa função do usecase reaproveitável (`FixedCardBills(ctx, today)`), usada também pela Task 4.
  - `setExpenseRule`, depois de gravar, refaz as previsões na hora (mesmo caminho do sync, sem buscar o banco).

- [ ] **Step 1: Teste que falha** em `card_forecast_repository_test.go` (com `TEST_DATABASE_URL`): cartão de teste com
  "fc-teste CELULAR" em out e nov → rebuild com `fixed` daquela chave → previsões `finassist:fixed:` nas faturas
  seguintes, nenhuma na fatura que já tem a real, e nenhum ajuste de fatura (`insertBillGaps`) gerado por elas.
- [ ] **Step 2:** `TEST_DATABASE_URL=<banco descartável> go test ./internal/infra/db/ -run TestRebuildCardForecasts` → FAIL.
- [ ] **Step 3:** implementar repo, usecase e `setExpenseRule`.
- [ ] **Step 4:** → PASS; `go test ./...` → PASS; `go vet ./...` limpo.
- [ ] **Step 5:** commit `feat: grava as contas fixas previstas nas faturas do cartão` + push.

### Task 4: "A pagar" e Essenciais

**Files:**
- Modify: `backend/internal/usecase/insights/expected_income.go` (+ teste)

**Interfaces:**
- Consumes: `FixedCardBills(ctx, today)` (Task 3), `CardCharges`.
- Produces: `ExpectedExpenses` também devolve, com `Source: "FIXED_CARD"`, cada conta fixa do cartão cuja data
  (`DebtDueIn(mês, Day)`, para cada mês tocado pelo ciclo) cai no ciclo e que não tem cobrança real da chave no ciclo
  (nem a ≤ 10 dias da data). Função pura `expectedFixedBills(bills, real []domain.CardCharge, start, end, today) []ExpectedIncome`.

- [ ] **Step 1: Testes que falham** `TestExpectedFixedBills`: conta dia 10, ciclo 05/12–04/01 sem real → 1 item com
  `Late` falso antes do dia 10 e verdadeiro depois; com real em 09/12 → nenhum.
- [ ] **Step 2:** `go test ./internal/usecase/insights/ -run TestExpectedFixedBills` → FAIL.
- [ ] **Step 3:** implementar e ligar em `ExpectedExpenses`. O frontend de "a pagar" e `EssentialList` já leem a lista;
  conferir que `Source` novo não quebra nada lá (`grep -rn "source" frontend/src/shared/api/expectedIncome.ts`).
- [ ] **Step 4:** → PASS; `go test ./...` → PASS.
- [ ] **Step 5:** commit `feat: contas fixas do cartão em a pagar e nos essenciais` + push.

### Task 5: Estado na linha — desligar / religar

**Files:**
- Modify: `backend/internal/infra/db/transactions_queries.go`, `backend/internal/infra/http/transactions_api.go`, `backend/internal/domain` (campo em `Transaction`)
- Modify: `frontend/src/features/transactions/api.ts`, `components/TransactionTable.tsx`
- Create: `frontend/src/features/transactions/components/FixedBillToggle.tsx`

**Interfaces:**
- Produces (JSON de transação): `fixedKey?: string` (a `expenseKey`, só em cobrança de cartão) e
  `fixedBill?: 'AUTO' | 'ON' | 'OFF'` (de `planning.FixedStates` com a janela do Orçamento, calculado uma vez por
  requisição).
- Frontend: `FixedBillToggle({ fixedKey, state })`: AUTO/ON → botão `tx-note-btn` "conta fixa · desligar"
  (`title="Deixa de ser conta fixa no app todo: fatura prevista, a pagar, Orçamento e Projeção"`) → `PUT /api/expense-rules
  {key, class: 'VARIABLE'}`; OFF → "conta fixa desligada · religar" → `{key, class: 'AUTO'}`. Sucesso invalida tudo
  (`queryClient.invalidateQueries()`), como o `DeleteManual`. Erro: texto curto "Não salvou. Tente de novo." como no `DeleteManual`.

- [ ] **Step 1: Teste que falha** no backend (teste do handler de transações em `api_test.go` ou do mapeamento): cobrança
  de cartão de chave fixa sai com `fixedBill: "AUTO"` e `fixedKey`; compra de cartão comum sai sem os campos.
- [ ] **Step 2:** `go test ./internal/infra/http/ -run <nome>` → FAIL.
- [ ] **Step 3:** implementar backend e o toggle no frontend (na linha, só quando `fixedBill` existe).
- [ ] **Step 4:** `go test ./...` e `cd frontend && npm test && npm run build && npm run lint` → tudo passa.
  No navegador (app do Thiago, porta 8080, depois de `docker-compose up -d --build app web`): uma conta fixa do cartão
  mostra "desligar"; Faturas mostra a previsão na fatura futura; "a pagar" de Transações e Essenciais da Revisão a
  listam; desligar faz sumir das três; religar faz voltar. **Desligar e religar logo em seguida, para não deixar a
  regra mudada no app dele.**
- [ ] **Step 5:** commit `feat: desligar e religar conta fixa do cartão na linha da transação` + push.
