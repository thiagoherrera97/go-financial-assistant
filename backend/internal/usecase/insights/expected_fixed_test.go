package insights

import (
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/google/uuid"
)

func TestExpectedFixedBills(t *testing.T) {
	card := uuid.New()
	day := func(s string) time.Time { v, _ := time.Parse("2006-01-02", s); return v }
	bills := []domain.FixedCardBill{{Key: "celular", Label: "CELULAR", AccountID: card, Amount: 120, Day: 10}}
	start, end := day("2026-12-05"), day("2027-01-04")

	got := expectedFixedBills(bills, nil, start, end, day("2026-12-06"))
	if len(got) != 1 || got[0].Source != "FIXED_CARD" || got[0].Label != "CELULAR" || got[0].Amount != 120 ||
		got[0].Date.Format("2006-01-02") != "2026-12-10" || got[0].Late {
		t.Fatalf("antes do dia: %+v", got)
	}
	if got := expectedFixedBills(bills, nil, start, end, day("2026-12-12")); len(got) != 1 || !got[0].Late {
		t.Fatalf("depois do dia sem cobrança: %+v", got)
	}
	real := []domain.CardCharge{{Key: "celular", AccountID: card, Date: day("2026-12-09")}}
	if got := expectedFixedBills(bills, real, start, end, day("2026-12-12")); len(got) != 0 {
		t.Fatalf("já cobrada: %+v", got)
	}
	// Cobrada no ciclo, mas longe do dia (mudou de data): também não aparece.
	real = []domain.CardCharge{{Key: "celular", AccountID: card, Date: day("2027-01-02")}}
	if got := expectedFixedBills(bills, real, start, end, day("2027-01-03")); len(got) != 0 {
		t.Fatalf("cobrada no ciclo: %+v", got)
	}
	// Conta do dia 2 cai no começo do mês seguinte, dentro do ciclo.
	early := []domain.FixedCardBill{{Key: "x", Label: "X", AccountID: card, Amount: 10, Day: 2}}
	if got := expectedFixedBills(early, nil, start, end, day("2026-12-06")); len(got) != 1 || got[0].Date.Format("2006-01-02") != "2027-01-02" {
		t.Fatalf("dia 2: %+v", got)
	}
}
