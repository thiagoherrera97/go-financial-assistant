package insights

import (
	"context"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/usecase/planning"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/usecase/review"
)

// FixedStates diz, por conta, se ela é conta fixa: a mesma decisão do Orçamento na janela que termina no mês de today.
func (i *Insights) FixedStates(ctx context.Context, today time.Time) (map[string]domain.FixedState, error) {
	to := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	from := to.AddDate(0, -(review.BudgetMonths - 1), 0)
	rows, err := i.reader.ExpenseKeyMonths(ctx, from, to)
	if err != nil {
		return nil, err
	}
	rules, err := i.reader.ExpenseRules(ctx)
	if err != nil {
		return nil, err
	}
	return planning.FixedStates(rows, rules, from, to), nil
}

// FixedCardBills devolve as contas fixas que caem todo mês no cartão e as cobranças reais de cartão dos últimos meses
// (para reconhecer o mês já cobrado). Alimenta a fatura prevista e o "a pagar".
func (i *Insights) FixedCardBills(ctx context.Context, today time.Time) ([]domain.FixedCardBill, []domain.CardCharge, error) {
	states, err := i.FixedStates(ctx, today)
	if err != nil {
		return nil, nil, err
	}
	charges, last, err := i.reader.CardCharges(ctx, time.Date(today.Year(), today.Month()-3, 1, 0, 0, 0, 0, time.UTC))
	if err != nil {
		return nil, nil, err
	}
	return planning.CardFixedBills(states, charges, last, today), charges, nil
}
