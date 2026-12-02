package planning

import (
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/google/uuid"
)

func TestFixedStates(t *testing.T) {
	var rows []domain.ExpenseKeyMonth
	rows = append(rows, monthsOf("celular", 100, 100, 100, 100, 100, 100)...) // detectada
	rows = append(rows, monthsOf("streaming", 40, 40, 40, 40, 40, 40)...)     // detectada, desligada à mão
	rows = append(rows, monthsOf("academia", 90, 400, 30, 700, 20, 800)...)   // não detectada, ligada à mão
	rows = append(rows, monthsOf("padaria", 50, 900, 10, 300, 70, 600)...)    // não detectada, regra VARIABLE
	rows = append(rows, monthsOf("mercado", 400, 900, 150, 700, 300, 800)...) // não detectada, sem regra
	rules := map[string]domain.ExpenseClass{"streaming": domain.ClassVariable, "academia": domain.ClassFixed, "padaria": domain.ClassVariable}

	got := FixedStates(rows, rules, month(2026, time.April), month(2026, time.September))

	want := map[string]domain.FixedState{"celular": domain.FixedAuto, "streaming": domain.FixedOff, "academia": domain.FixedOn}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for k, v := range want {
		if got[k] != v {
			t.Errorf("%s: got %q, want %q", k, got[k], v)
		}
	}
}

func TestCardFixedBills(t *testing.T) {
	card := uuid.New()
	day := func(s string) time.Time { v, _ := time.Parse("2006-01-02", s); return v }
	charge := func(key, date string, amount float64) domain.CardCharge {
		return domain.CardCharge{Key: key, Label: key + " label", Category: "BILLS", AccountID: card, Amount: amount, Date: day(date)}
	}
	today := day("2026-12-05")
	states := map[string]domain.FixedState{"celular": domain.FixedAuto, "streaming": domain.FixedOff, "seguro": domain.FixedOn, "revista": domain.FixedAuto, "aluguel": domain.FixedAuto}
	charges := []domain.CardCharge{
		charge("celular", "2026-10-10", 100), charge("celular", "2026-11-11", 120),
		charge("streaming", "2026-10-03", 40), charge("streaming", "2026-11-03", 40),
		charge("seguro", "2026-10-20", 80), charge("seguro", "2026-11-20", 80),
		charge("revista", "2026-10-15", 30), // só em outubro: parou
		charge("aluguel", "2026-10-05", 900), charge("aluguel", "2026-11-05", 900),
	}
	last := map[string]time.Time{
		"celular": day("2026-11-11"), "streaming": day("2026-11-03"), "seguro": day("2026-11-20"), "revista": day("2026-10-15"),
		"aluguel": day("2026-11-28"), // a mais recente foi na conta corrente
	}

	got := CardFixedBills(states, charges, last, today)

	byKey := map[string]domain.FixedCardBill{}
	for _, b := range got {
		byKey[b.Key] = b
	}
	if len(byKey) != 2 {
		t.Fatalf("want celular e seguro, got %+v", got)
	}
	if c := byKey["celular"]; c.Amount != 120 || c.Day != 11 || c.AccountID != card || c.Label != "celular label" || c.Category != "BILLS" {
		t.Errorf("celular: %+v", c)
	}
	if _, ok := byKey["seguro"]; !ok {
		t.Error("seguro ligado à mão deveria entrar")
	}
}
