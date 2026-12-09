package db

import (
	"context"
	"fmt"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/google/uuid"
)

func (r *DebtsRepo) RecurringFlows(ctx context.Context) ([]domain.RecurringFlow, error) {
	rows, err := r.db.Pool.Query(ctx, `
		SELECT id, direction = 'IN', name, party, amount, step, COALESCE(max_amount, 0), day, start_month, COALESCE(installments, 0),
		       payee_match, card, created_at,
		       ARRAY(SELECT s.month FROM recurring_flow_settled_months s WHERE s.flow_id = f.id ORDER BY s.month)
		FROM recurring_flows f ORDER BY direction, day, created_at
	`)
	if err != nil {
		return nil, fmt.Errorf("erro ao ler recorrências: %w", err)
	}
	defer rows.Close()
	var result []domain.RecurringFlow
	for rows.Next() {
		var f domain.RecurringFlow
		if err := rows.Scan(&f.ID, &f.In, &f.Name, &f.Party, &f.Amount, &f.Step, &f.MaxAmount, &f.Day, &f.StartMonth, &f.Installments,
			&f.PayeeMatch, &f.Card, &f.CreatedAt, &f.Settled); err != nil {
			return nil, fmt.Errorf("erro ao escanear recorrência: %w", err)
		}
		f.StartMonth = f.StartMonth.UTC()
		for n := range f.Settled {
			f.Settled[n] = f.Settled[n].UTC()
		}
		result = append(result, f)
	}
	return result, rows.Err()
}

// flowArgs: zero em max_amount e installments vira nulo (sem limite, sem fim).
func flowArgs(f domain.RecurringFlow) (dir string, maxAmount *float64, installments *int) {
	dir = "OUT"
	if f.In {
		dir = "IN"
	}
	if f.MaxAmount > 0 {
		maxAmount = &f.MaxAmount
	}
	if f.Installments > 0 {
		installments = &f.Installments
	}
	return dir, maxAmount, installments
}

func (r *DebtsRepo) CreateRecurringFlow(ctx context.Context, f domain.RecurringFlow) error {
	dir, maxAmount, installments := flowArgs(f)
	_, err := r.db.Pool.Exec(ctx, `
		INSERT INTO recurring_flows (id, direction, name, party, amount, step, max_amount, day, start_month, installments, payee_match, card)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
	`, f.ID, dir, f.Name, f.Party, f.Amount, f.Step, maxAmount, f.Day, f.StartMonth, installments, f.PayeeMatch, f.Card)
	if err != nil {
		return fmt.Errorf("erro ao gravar recorrência: %w", err)
	}
	return nil
}

func (r *DebtsRepo) UpdateRecurringFlow(ctx context.Context, f domain.RecurringFlow) (bool, error) {
	dir, maxAmount, installments := flowArgs(f)
	tag, err := r.db.Pool.Exec(ctx, `
		UPDATE recurring_flows SET direction = $2, name = $3, party = $4, amount = $5, step = $6, max_amount = $7, day = $8,
			start_month = $9, installments = $10, payee_match = $11, card = $12
		WHERE id = $1
	`, f.ID, dir, f.Name, f.Party, f.Amount, f.Step, maxAmount, f.Day, f.StartMonth, installments, f.PayeeMatch, f.Card)
	if err != nil {
		return false, fmt.Errorf("erro ao atualizar recorrência: %w", err)
	}
	return tag.RowsAffected() > 0, nil
}

func (r *DebtsRepo) DeleteRecurringFlow(ctx context.Context, id uuid.UUID) (bool, error) {
	tag, err := r.db.Pool.Exec(ctx, `DELETE FROM recurring_flows WHERE id = $1`, id)
	if err != nil {
		return false, fmt.Errorf("erro ao apagar recorrência: %w", err)
	}
	return tag.RowsAffected() > 0, nil
}

// SetFlowMonthSettled marca (settled) ou desmarca o mês da recorrência como pago/recebido à mão; false se a recorrência não
// existe. Marcar de novo ou desmarcar o que não estava marcado não muda nada.
func (r *DebtsRepo) SetFlowMonthSettled(ctx context.Context, id uuid.UUID, month time.Time, settled bool) (bool, error) {
	var exists bool
	if err := r.db.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM recurring_flows WHERE id = $1)`, id).Scan(&exists); err != nil {
		return false, fmt.Errorf("erro ao ler recorrência: %w", err)
	}
	if !exists {
		return false, nil
	}
	query := `DELETE FROM recurring_flow_settled_months WHERE flow_id = $1 AND month = $2::date`
	if settled {
		query = `INSERT INTO recurring_flow_settled_months (flow_id, month) VALUES ($1, $2::date) ON CONFLICT DO NOTHING`
	}
	if _, err := r.db.Pool.Exec(ctx, query, id, month.Format(time.DateOnly)); err != nil {
		return false, fmt.Errorf("erro ao marcar mês da recorrência: %w", err)
	}
	return true, nil
}

// SuggestionMovements devolve as entradas e saídas com data de from a to (inclusive), para as sugestões de recorrência: da
// conta corrente, despesas, entradas fora o salário e transferências (Pix, TED) que não foram canceladas, o que deixa de
// fora as entre contas próprias; do cartão de crédito, as compras à vista (parcela não é assinatura, nem com o "(n/m)" só na descrição).
func (r *DebtsRepo) SuggestionMovements(ctx context.Context, from, to time.Time) ([]domain.MoneyMovement, error) {
	rows, err := r.db.Pool.Query(ctx, `
		SELECT `+txDate+`::date, ABS(pay.amount), COALESCE(p.description, ''),
		       p.kind = 'INCOME' OR (p.kind = 'TRANSFER' AND p.transfer_direction = 'IN'), a.type = 'CREDIT'
		FROM payments pay
		JOIN purchases p ON p.id = pay.purchase_id
		JOIN accounts a ON a.id = pay.account_id
		WHERE pay.status != 'CANCELLED' AND `+txDate+`::date BETWEEN $1::date AND $2::date AND pay.amount <> 0 AND (
		      (a.type = 'BANK' AND p.kind IN ('EXPENSE', 'INCOME', 'TRANSFER') AND p.category IS DISTINCT FROM 'SALARY')
		   OR (a.type = 'CREDIT' AND p.kind = 'EXPENSE' AND NOT `+isInstallment+` AND pay.amount > 0))
		ORDER BY 1, pay.created_at
	`, from, to)
	if err != nil {
		return nil, fmt.Errorf("erro ao ler movimentações para sugestões: %w", err)
	}
	defer rows.Close()
	var result []domain.MoneyMovement
	for rows.Next() {
		var m domain.MoneyMovement
		if err := rows.Scan(&m.Date, &m.Amount, &m.Label, &m.In, &m.Card); err != nil {
			return nil, fmt.Errorf("erro ao escanear movimentação: %w", err)
		}
		m.Date = m.Date.UTC()
		result = append(result, m)
	}
	return result, rows.Err()
}

// DismissedSuggestions devolve as chaves das sugestões de recorrência dispensadas.
func (r *DebtsRepo) DismissedSuggestions(ctx context.Context) (map[string]bool, error) {
	rows, err := r.db.Pool.Query(ctx, `SELECT key FROM recurring_suggestion_dismissals`)
	if err != nil {
		return nil, fmt.Errorf("erro ao ler sugestões dispensadas: %w", err)
	}
	defer rows.Close()
	out := map[string]bool{}
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err != nil {
			return nil, fmt.Errorf("erro ao escanear sugestão dispensada: %w", err)
		}
		out[k] = true
	}
	return out, rows.Err()
}

// DismissSuggestion grava a sugestão como dispensada (de novo não muda nada).
func (r *DebtsRepo) DismissSuggestion(ctx context.Context, key string) error {
	if _, err := r.db.Pool.Exec(ctx, `INSERT INTO recurring_suggestion_dismissals (key) VALUES ($1) ON CONFLICT DO NOTHING`, key); err != nil {
		return fmt.Errorf("erro ao dispensar sugestão: %w", err)
	}
	return nil
}
