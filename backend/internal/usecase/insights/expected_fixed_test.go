package insights

import (
	"context"
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/google/uuid"
)

// fixedCardReader: uma conta de celular de R$ 120 todo dia 10 no cartão, há meses.
type fixedCardReader struct {
	cycleReader
	card uuid.UUID
}

func (fixedCardReader) ExpenseKeyMonths(_ context.Context, from, to time.Time) ([]domain.ExpenseKeyMonth, error) {
	var out []domain.ExpenseKeyMonth
	for m := from; !m.After(to); m = m.AddDate(0, 1, 0) {
		out = append(out, domain.ExpenseKeyMonth{Key: "celular", Label: "CELULAR", Category: "BILLS", Month: m, Total: 120, Count: 1, Day: 10, AllPaid: true})
	}
	return out, nil
}

func (r fixedCardReader) CardCharges(context.Context, time.Time) ([]domain.CardCharge, map[string]time.Time, error) {
	var out []domain.CardCharge
	for _, m := range []int{9, 10, 11} {
		out = append(out, domain.CardCharge{Key: "celular", Label: "CELULAR", Category: "BILLS", AccountID: r.card, Amount: 120, Date: d(2026, m, 10)})
	}
	return out, map[string]time.Time{"celular": d(2026, 11, 10)}, nil
}

// A conta fixa do cartão já é prevista na fatura, e a fatura já entra nas despesas do ciclo em que vence: listá-la também
// em "a pagar" (e nos essenciais, que somam o "a pagar") contaria o mesmo dinheiro duas vezes.
func TestExpectedExpenses_LeavesFixedCardBillsToTheBill(t *testing.T) {
	i := cycleInsights(nil)
	i.reader = fixedCardReader{card: uuid.New()}
	bills, _, err := i.FixedCardBills(context.Background(), d(2026, 12, 5))
	if err != nil || len(bills) != 1 {
		t.Fatalf("o celular deveria ser conta fixa do cartão: %+v, %v", bills, err)
	}
	got, err := i.ExpectedExpenses(context.Background(), d(2026, 12, 1), d(2026, 12, 5))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 0 {
		t.Errorf("a pagar deveria vir vazio, got %+v", got)
	}
}
