package db

import (
	"context"
	"fmt"
	"regexp"
	"strconv"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain/ports"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Lançamentos criados pelo próprio app nos cartões, marcados pelo external_id: parcelas previstas e o ajuste da fatura.
// São refeitos a cada sincronização (apagados e recriados), nunca editados.
const (
	syntheticPrefix = "finassist:"
	forecastPrefix  = syntheticPrefix + "forecast:"
	billGapPrefix   = syntheticPrefix + "bill:"
	fixedPrefix     = syntheticPrefix + "fixed:"
)

// isForecast: o lançamento (alias pay) foi previsto pelo app e ainda não veio do banco: parcela ou conta fixa do cartão.
const isForecast = `(pay.external_id LIKE '` + forecastPrefix + `%' OR pay.external_id LIKE '` + fixedPrefix + `%')`

// rebuildLock serializa RebuildCardForecasts: a sincronização e a troca de regra do Orçamento podem refazer as previsões
// ao mesmo tempo, e a segunda recriaria os mesmos external_id antes de enxergar o que a primeira apagou e inseriu.
const rebuildLock = 7234001

// notSynthetic filtra os lançamentos que vieram do banco ou foram anotados (fora os criados pelo app).
const notSynthetic = `(pay.external_id IS NULL OR pay.external_id NOT LIKE '` + syntheticPrefix + `%')`

// replacedInstallment diz se a parcela (aliases pay e p) é de uma série trocada por lançamento manual
// (installment_replacements): mesmo cartão, mesmo total de parcelas, série que começou na fatura first_bill (a parcela n
// cai n-1 meses depois dela) e fatura a partir de from_bill. Vale para a real do banco e para a prevista pelo app.
const replacedInstallment = `EXISTS (SELECT 1 FROM installment_replacements r
	WHERE r.account_id = pay.account_id AND pay.bill_due_date >= r.from_bill
	  AND p.description ~ ('\(\d+/' || r.installments || '\)$')
	  AND DATE_TRUNC('month', pay.bill_due_date)
	      - (SUBSTRING(p.description FROM '\((\d+)/\d+\)$')::int - 1) * INTERVAL '1 month'
	      = DATE_TRUNC('month', r.first_bill))`

// activeOrReplaced conta a parcela trocada como se estivesse ativa: ela foi cobrada pelo banco (não pode virar ajuste da
// fatura) e já chegou (não pode ser prevista de novo); só some da tela.
const activeOrReplaced = `(pay.status != 'CANCELLED' OR ` + replacedInstallment + `)`

var installmentDesc = regexp.MustCompile(`^(.*?)\s*\((\d+)/(\d+)\)$`)

// SaveCardBills grava (ou atualiza) as faturas fechadas do cartão informadas pelo banco.
func (r *LedgerRepo) SaveCardBills(ctx context.Context, accountID uuid.UUID, bills []ports.ExternalBill) error {
	for _, b := range bills {
		if _, err := r.db.Pool.Exec(ctx, `
			INSERT INTO card_bills (external_id, account_id, due_date, total_amount, updated_at)
			VALUES ($1, $2, $3, $4, NOW())
			ON CONFLICT (external_id) DO UPDATE SET account_id = EXCLUDED.account_id, due_date = EXCLUDED.due_date,
				total_amount = EXCLUDED.total_amount, updated_at = NOW()
		`, b.ID, accountID, b.DueDate, b.Total); err != nil {
			return fmt.Errorf("erro ao salvar fatura do cartão: %w", err)
		}
	}
	return nil
}

// RebuildCardForecasts refaz os lançamentos que o app cria nos cartões, numa transação:
//   - parcelas previstas: as parcelas seguintes das compras parceladas que ainda não chegaram do banco, até a fatura
//     de daqui a domain.CardInstallmentMonthsAhead meses (domain.ForecastCardInstallments);
//   - ajuste da fatura: para cada fatura fechada informada pelo banco, o que ela cobrou além do que o app conhece
//     (reais + previstas) vira um lançamento "não detalhado no Open Finance".
//
// Tudo o que o app criou antes é apagado e recriado; o que veio do banco não é tocado.
//
// fixed são as contas fixas do cartão (planning.CardFixedBills) e real as cobranças reais delas: cada uma é prevista nas
// faturas futuras até domain.CardForecastMonthsAhead meses (domain.ForecastFixedBills), com external_id "finassist:fixed:...".
func (r *LedgerRepo) RebuildCardForecasts(ctx context.Context, closeDaysBefore int, today time.Time, fixed []domain.FixedCardBill, real []domain.CardCharge) (forecasts, adjustments int, err error) {
	tx, err := r.db.Pool.Begin(ctx)
	if err != nil {
		return 0, 0, fmt.Errorf("erro ao iniciar transação: %w", err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, rebuildLock); err != nil {
		return 0, 0, fmt.Errorf("erro ao esperar outra reconstrução das previsões: %w", err)
	}

	// As notas escritas nesses lançamentos (ex.: o que compõe o ajuste da fatura) voltam depois de recriá-los: o
	// external_id de cada um é estável (id da fatura, chave da parcela), então a nota acha o mesmo lançamento.
	if _, err := tx.Exec(ctx, `CREATE TEMP TABLE synthetic_notes ON COMMIT DROP AS
		SELECT external_id, note FROM payments WHERE external_id LIKE '`+syntheticPrefix+`%' AND note IS NOT NULL`); err != nil {
		return 0, 0, fmt.Errorf("erro ao guardar as notas das previsões: %w", err)
	}
	// Idem para o que a pessoa corrigiu à mão (categoria, subcategoria, essencial/supérfluo).
	if _, err := tx.Exec(ctx, `CREATE TEMP TABLE synthetic_classes ON COMMIT DROP AS
		SELECT pay.external_id, p.category, p.subcategory, p.subcategory_manual, p.essential, p.essential_manual
		FROM payments pay JOIN purchases p ON p.id = pay.purchase_id
		WHERE pay.external_id LIKE '`+syntheticPrefix+`%' AND (p.subcategory_manual OR p.essential_manual)`); err != nil {
		return 0, 0, fmt.Errorf("erro ao guardar a classificação das previsões: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM purchases WHERE id IN (SELECT purchase_id FROM payments WHERE external_id LIKE '`+syntheticPrefix+`%')`); err != nil {
		return 0, 0, fmt.Errorf("erro ao apagar previsões antigas: %w", err)
	}

	dueDay, closeDays, fixedHorizon, installmentHorizon, err := cardHorizons(ctx, tx, closeDaysBefore, today)
	if err != nil {
		return 0, 0, err
	}

	known, err := knownCardInstallments(ctx, tx)
	if err != nil {
		return 0, 0, err
	}
	for _, f := range domain.ForecastCardInstallments(known, dueDay, installmentHorizon) {
		desc := f.Description()
		raw := "[previsto pelo FinAssist: a parcela ainda não chegou do banco]"
		if err := insertSynthetic(ctx, tx, desc, f.Category, f.Amount, domain.PaymentStatusPending, raw, f.BillDue, f.AccountID, forecastPrefix+f.Key); err != nil {
			return 0, 0, err
		}
		forecasts++
	}
	for _, f := range domain.ForecastFixedBills(fixed, real, dueDay, closeDays, fixedHorizon, today) {
		raw := "[previsto pelo FinAssist: conta fixa que ainda não chegou do banco]"
		if err := insertSyntheticOn(ctx, tx, f.Label, domain.Category(f.Category), f.Amount, domain.PaymentStatusPending, raw, f.Date, f.BillDue, f.AccountID, f.ExternalID()); err != nil {
			return 0, 0, err
		}
		forecasts++
	}

	adjustments, err = insertBillGaps(ctx, tx)
	if err != nil {
		return 0, 0, err
	}
	// Por último, some com as parcelas trocadas por lançamento manual (reais e previstas): já entraram nas contas acima.
	if _, err := tx.Exec(ctx, `UPDATE payments pay SET status = 'CANCELLED' FROM purchases p
		WHERE p.id = pay.purchase_id AND pay.status != 'CANCELLED' AND `+replacedInstallment); err != nil {
		return 0, 0, fmt.Errorf("erro ao ocultar parcelas trocadas: %w", err)
	}
	if err := insertReplacementEntries(ctx, tx, today); err != nil {
		return 0, 0, err
	}
	if _, err := tx.Exec(ctx, `UPDATE payments pay SET note = s.note FROM synthetic_notes s WHERE pay.external_id = s.external_id`); err != nil {
		return 0, 0, fmt.Errorf("erro ao devolver as notas das previsões: %w", err)
	}
	if _, err := inheritNotes(ctx, tx, ""); err != nil {
		return 0, 0, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE purchases p SET category = c.category, subcategory = c.subcategory, subcategory_manual = c.subcategory_manual,
			essential = c.essential, essential_manual = c.essential_manual
		FROM payments pay JOIN synthetic_classes c ON c.external_id = pay.external_id
		WHERE pay.purchase_id = p.id`); err != nil {
		return 0, 0, fmt.Errorf("erro ao devolver a classificação das previsões: %w", err)
	}
	if err := inheritInstallmentClassification(ctx, tx); err != nil {
		return 0, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, 0, fmt.Errorf("erro ao gravar previsões: %w", err)
	}
	return forecasts, adjustments, nil
}

// cardHorizons dá, por cartão com vencimento conhecido, o dia do vencimento e os horizontes de previsão:
// domain.CardForecastMonthsAhead meses para contas fixas e domain.CardInstallmentMonthsAhead meses para parcelas, para
// refletir todas as parcelas restantes sem cortar o fim das compras mais longas. Cartão parado (sem lançamento real na
// fatura aberta nem na última fechada) não ganha parcela prevista.
func cardHorizons(ctx context.Context, tx pgx.Tx, closeDaysBefore int, today time.Time) (dueDay, closeDays map[uuid.UUID]int, fixedHorizon, installmentHorizon map[uuid.UUID]time.Time, err error) {
	rows, err := tx.Query(ctx, `
		SELECT a.id, EXTRACT(DAY FROM a.due_date)::int,
		       CASE WHEN a.close_date IS NOT NULL AND a.close_date < a.due_date THEN (a.due_date - a.close_date) END,
		       (SELECT MAX(pay.bill_due_date) FROM payments pay WHERE pay.account_id = a.id AND `+notSynthetic+`)
		FROM accounts a WHERE a.type = 'CREDIT' AND a.due_date IS NOT NULL
	`)
	if err != nil {
		return nil, nil, nil, nil, fmt.Errorf("erro ao ler cartões: %w", err)
	}
	defer rows.Close()
	dueDay, closeDays = map[uuid.UUID]int{}, map[uuid.UUID]int{}
	fixedHorizon, installmentHorizon = map[uuid.UUID]time.Time{}, map[uuid.UUID]time.Time{}
	for rows.Next() {
		var id uuid.UUID
		var day int
		var bankClose *int
		var lastReal *time.Time
		if err := rows.Scan(&id, &day, &bankClose, &lastReal); err != nil {
			return nil, nil, nil, nil, fmt.Errorf("erro ao ler cartão: %w", err)
		}
		days := closeDaysBefore
		if bankClose != nil && *bankClose > 0 && *bankClose < 28 {
			days = *bankClose
		}
		if lastReal == nil {
			continue
		}
		open := domain.CardBillDue(today, day, days)
		if domain.MonthsBetween(*lastReal, open) > 1 {
			continue // nada real desde antes da última fatura fechada: o cartão parou
		}
		dueDay[id], closeDays[id] = day, days
		fixedHorizon[id] = domain.CardForecastHorizon(today, day)
		installmentHorizon[id] = domain.CardInstallmentHorizon(today, day)
	}
	return dueDay, closeDays, fixedHorizon, installmentHorizon, rows.Err()
}

// displacedDays: parcela com fatura mais de 70 dias depois do dia em que o banco a datou está deslocada (o normal é o
// banco datar a parcela no mês da fatura ou no anterior).
const displacedDays = "70"

// knownCardInstallments lê as parcelas de cartão que vieram do banco, com a fatura já calculada.
func knownCardInstallments(ctx context.Context, tx pgx.Tx) ([]domain.CardInstallment, error) {
	rows, err := tx.Query(ctx, `
		SELECT pay.account_id, p.description, p.category, pay.amount, pay.bill_due_date,
		       pay.bill_due_date - COALESCE(pay.due_date, pay.created_at::date) > `+displacedDays+`
		FROM payments pay
		JOIN purchases p ON p.id = pay.purchase_id
		JOIN accounts a ON a.id = pay.account_id
		WHERE a.type = 'CREDIT' AND p.kind = 'EXPENSE' AND `+activeOrReplaced+` AND pay.bill_due_date IS NOT NULL
		  AND p.description ~ '`+installmentSuffix+`' AND `+notSynthetic)
	if err != nil {
		return nil, fmt.Errorf("erro ao ler parcelas do cartão: %w", err)
	}
	defer rows.Close()
	var out []domain.CardInstallment
	for rows.Next() {
		var (
			k    domain.CardInstallment
			desc string
		)
		if err := rows.Scan(&k.AccountID, &desc, &k.Category, &k.Amount, &k.BillDue, &k.Displaced); err != nil {
			return nil, fmt.Errorf("erro ao ler parcela do cartão: %w", err)
		}
		m := installmentDesc.FindStringSubmatch(desc)
		if m == nil {
			continue
		}
		k.Base = m[1]
		k.Number, _ = strconv.Atoi(m[2])
		k.Total, _ = strconv.Atoi(m[3])
		out = append(out, k)
	}
	return out, rows.Err()
}

// insertBillGaps lança, para cada fatura fechada do banco a partir do começo do histórico do cartão, a parte do total
// que o app não conhece (reais + previstas do mesmo cartão no mesmo mês de fatura).
func insertBillGaps(ctx context.Context, tx pgx.Tx) (int, error) {
	rows, err := tx.Query(ctx, `
		SELECT b.external_id, b.account_id, b.due_date, b.total_amount, a.name,
		       COALESCE((SELECT SUM(pay.amount) FROM payments pay JOIN purchases p ON p.id = pay.purchase_id
		                 WHERE pay.account_id = b.account_id AND p.kind = 'EXPENSE' AND `+activeOrReplaced+`
		                   AND DATE_TRUNC('month', pay.bill_due_date) = DATE_TRUNC('month', b.due_date)), 0)
		FROM card_bills b
		JOIN accounts a ON a.id = b.account_id
		WHERE b.due_date >= (SELECT MIN(pay.bill_due_date) FROM payments pay WHERE pay.account_id = b.account_id AND `+notSynthetic+`)
		ORDER BY b.due_date
	`)
	if err != nil {
		return 0, fmt.Errorf("erro ao ler faturas do cartão: %w", err)
	}
	type gap struct {
		id, name string
		account  uuid.UUID
		due      time.Time
		amount   float64
	}
	var gaps []gap
	for rows.Next() {
		var g gap
		var total, known float64
		if err := rows.Scan(&g.id, &g.account, &g.due, &total, &g.name, &known); err != nil {
			rows.Close()
			return 0, fmt.Errorf("erro ao ler fatura do cartão: %w", err)
		}
		if g.amount = domain.CardBillGap(total, known); g.amount != 0 {
			gaps = append(gaps, g)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("erro ao ler faturas do cartão: %w", err)
	}
	for _, g := range gaps {
		desc := fmt.Sprintf("Fatura %s %s · não detalhado no Open Finance", g.name, g.due.Format("02/01"))
		if g.amount < 0 {
			desc = fmt.Sprintf("Fatura %s %s · créditos não detalhados no Open Finance", g.name, g.due.Format("02/01"))
		}
		raw := "[ajuste do FinAssist: total da fatura informado pelo banco menos os lançamentos conhecidos]"
		if err := insertSynthetic(ctx, tx, desc, domain.CategoryOther, g.amount, domain.PaymentStatusPaid, raw, g.due, g.account, billGapPrefix+g.id); err != nil {
			return 0, err
		}
	}
	return len(gaps), nil
}

// insertSynthetic grava um lançamento criado pelo app num cartão: compra avulsa no crédito, pagamento com a fatura já
// definida (bill_due_date) e o external_id que o identifica como sintético.
func insertSynthetic(ctx context.Context, tx pgx.Tx, desc string, category domain.Category, amount float64, status domain.PaymentStatus, raw string, billDue time.Time, account uuid.UUID, externalID string) error {
	return insertSyntheticOn(ctx, tx, desc, category, amount, status, raw, billDue, billDue, account, externalID)
}

// insertSyntheticOn é insertSynthetic com o dia do lançamento (date) separado do vencimento da fatura (billDue).
func insertSyntheticOn(ctx context.Context, tx pgx.Tx, desc string, category domain.Category, amount float64, status domain.PaymentStatus, raw string, date, billDue time.Time, account uuid.UUID, externalID string) error {
	var p *domain.Purchase
	var err error
	if amount < 0 { // crédito da fatura: entra como estorno
		p, err = domain.NewCardRefund(-amount, &desc, category, raw)
	} else {
		p, err = domain.NewPurchase(amount, &desc, category, domain.PaymentMethodCreditCard, domain.PurchaseTypeSingle, raw)
	}
	if err != nil {
		return fmt.Errorf("lançamento do cartão inválido: %w", err)
	}
	if err := insertPurchase(ctx, tx, p); err != nil {
		return err
	}
	var paidAt *time.Time
	if status == domain.PaymentStatusPaid {
		paidAt = &billDue
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO payments (id, purchase_id, amount, status, due_date, bill_due_date, paid_at, external_id, account_id, created_at)
		VALUES ($1, $2, $3, $4, $5, $9, $6, $7, $8, NOW())
	`, uuid.New(), p.ID, amount, status, date, paidAt, externalID, account, billDue); err != nil {
		return fmt.Errorf("erro ao salvar lançamento do cartão: %w", err)
	}
	return nil
}

// insertReplacementEntries lança o gasto que substitui cada série trocada (installment_replacements com description,
// category, amount e day, e a nota entry_note): um por mês, só quando o dia chega (domain.ReplacementDates), para os meses
// seguintes não aparecerem antes da hora. Entra pago. Não é sintético (não é apagado ao refazer). A regra guarda o último
// mês lançado (last_entry_month): cada mês entra uma vez só, sem consultar os já lançados, e a regra que já lançou a
// última parcela da série nem é lida.
func insertReplacementEntries(ctx context.Context, tx pgx.Tx, today time.Time) error {
	rows, err := tx.Query(ctx, `
		SELECT r.id, r.installments, r.first_bill, r.from_bill, r.description, r.category, r.amount, r.day,
		       NULLIF(r.entry_note, ''), r.last_entry_month
		FROM installment_replacements r
		WHERE r.description IS NOT NULL AND r.category IS NOT NULL AND r.amount IS NOT NULL AND r.day IS NOT NULL
		  AND (r.last_entry_month IS NULL
		       OR r.last_entry_month < DATE_TRUNC('month', r.first_bill) + (r.installments - 1) * INTERVAL '1 month')
	`)
	if err != nil {
		return fmt.Errorf("erro ao ler parcelas trocadas: %w", err)
	}
	type entry struct {
		rule      uuid.UUID
		key, desc string
		category  domain.Category
		amount    float64
		day       time.Time
		note      *string
	}
	var entries []entry
	for rows.Next() {
		var (
			id                  uuid.UUID
			installments, day   int
			firstBill, fromBill time.Time
			desc                string
			category            domain.Category
			amount              float64
			note                *string
			last                *time.Time
		)
		if err := rows.Scan(&id, &installments, &firstBill, &fromBill, &desc, &category, &amount, &day, &note, &last); err != nil {
			rows.Close()
			return fmt.Errorf("erro ao ler parcela trocada: %w", err)
		}
		for _, d := range domain.ReplacementDates(firstBill, fromBill, today, installments, day) {
			if last != nil && d.Before(last.AddDate(0, 1, 0)) {
				continue // mês já lançado
			}
			key := fmt.Sprintf("[troca de parcelas do cartão: %s %s]", id, d.Format("2006-01"))
			entries = append(entries, entry{rule: id, key: key, desc: desc, category: category, amount: amount, day: d, note: note})
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("erro ao ler parcelas trocadas: %w", err)
	}
	for _, e := range entries {
		p, err := domain.NewPurchase(e.amount, &e.desc, e.category, domain.PaymentMethodOther, domain.PurchaseTypeSingle, e.key)
		if err != nil {
			return fmt.Errorf("gasto da troca inválido: %w", err)
		}
		if err := insertPurchase(ctx, tx, p); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO payments (id, purchase_id, amount, status, due_date, paid_at, note, created_at)
			VALUES ($1, $2, $3, 'PAID', $4::date, $4::timestamptz, $5, NOW())`, uuid.New(), p.ID, e.amount, e.day, e.note); err != nil {
			return fmt.Errorf("erro ao salvar gasto da troca: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE installment_replacements SET last_entry_month = DATE_TRUNC('month', $2::date)
			WHERE id = $1`, e.rule, e.day); err != nil {
			return fmt.Errorf("erro ao marcar o mês da troca: %w", err)
		}
	}
	return nil
}
