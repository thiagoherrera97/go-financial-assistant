package db

import (
	"context"
	"fmt"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/google/uuid"
)

// CardCharges devolve as cobranças reais de cartão de crédito desde from (não parcelas, não previstas pelo app, não
// canceladas), com a chave da conta (expenseKey), e a data da cobrança mais recente de cada chave em qualquer conta:
// a conta fixa só vai para o cartão se a última vez que saiu foi no cartão.
func (r *BudgetRepo) CardCharges(ctx context.Context, from time.Time) ([]domain.CardCharge, map[string]time.Time, error) {
	rows, err := r.db.Pool.Query(ctx, `
		SELECT `+expenseKey+`, `+cleanDescription+`, p.category, pay.account_id, COALESCE(a.type = 'CREDIT', false),
		       pay.amount, `+txDate+`::date
		FROM payments pay
		JOIN purchases p ON p.id = pay.purchase_id
		LEFT JOIN accounts a ON a.id = pay.account_id
		WHERE p.kind = 'EXPENSE' AND pay.status != 'CANCELLED' AND p.description IS NOT NULL AND NOT `+isInstallment+`
		  AND `+notSynthetic+` AND `+txDate+`::date >= $1::date AND `+expenseKey+` <> ''
		ORDER BY `+txDate+`, pay.created_at
	`, from)
	if err != nil {
		return nil, nil, fmt.Errorf("erro ao ler cobranças do cartão: %w", err)
	}
	defer rows.Close()
	var charges []domain.CardCharge
	last := map[string]time.Time{}
	for rows.Next() {
		var (
			c       domain.CardCharge
			account *uuid.UUID
			credit  bool
		)
		if err := rows.Scan(&c.Key, &c.Label, &c.Category, &account, &credit, &c.Amount, &c.Date); err != nil {
			return nil, nil, fmt.Errorf("erro ao ler cobrança do cartão: %w", err)
		}
		c.Date = c.Date.UTC()
		if c.Date.After(last[c.Key]) {
			last[c.Key] = c.Date
		}
		if credit && account != nil {
			c.AccountID = *account
			charges = append(charges, c)
		}
	}
	return charges, last, rows.Err()
}
