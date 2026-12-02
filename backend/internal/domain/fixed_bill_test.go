package domain

import (
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestForecastFixedBills(t *testing.T) {
	card, stopped := uuid.New(), uuid.New()
	day := func(s string) time.Time { v, _ := time.Parse("2006-01-02", s); return v }
	today := day("2026-12-05")
	// Cartão com vencimento dia 15, fechando 6 dias antes; previsão até a fatura de março.
	dueDay := map[uuid.UUID]int{card: 15}
	closeDays := map[uuid.UUID]int{card: 6}
	horizon := map[uuid.UUID]time.Time{card: CardForecastHorizon(today, 15)}
	bill := FixedCardBill{Key: "celular", Label: "CELULAR", Category: "BILLS", AccountID: card, Amount: 120, Day: 10}

	t.Run("prevê cada mês até o horizonte, na fatura certa", func(t *testing.T) {
		got := ForecastFixedBills([]FixedCardBill{bill}, nil, dueDay, closeDays, horizon, today)
		want := [][2]string{{"2026-12-10", "2027-01-15"}, {"2027-01-10", "2027-02-15"}, {"2027-02-10", "2027-03-15"}}
		if len(got) != len(want) {
			t.Fatalf("got %d previsões: %+v", len(got), got)
		}
		for i, w := range want {
			if got[i].Date.Format("2006-01-02") != w[0] || got[i].BillDue.Format("2006-01-02") != w[1] {
				t.Errorf("%d: got %s na fatura %s, want %s na %s", i, got[i].Date.Format("2006-01-02"), got[i].BillDue.Format("2006-01-02"), w[0], w[1])
			}
			if got[i].Amount != 120 || got[i].Label != "CELULAR" || got[i].Category != "BILLS" || got[i].AccountID != card {
				t.Errorf("%d: %+v", i, got[i])
			}
		}
	})

	t.Run("cobrança real a até 10 dias tira a previsão daquele mês, mesmo na fatura vizinha", func(t *testing.T) {
		for _, real := range []string{"2026-12-08", "2026-12-01", "2026-12-20"} {
			got := ForecastFixedBills([]FixedCardBill{bill}, []CardCharge{{Key: "celular", AccountID: card, Date: day(real)}}, dueDay, closeDays, horizon, today)
			if len(got) != 2 || got[0].Date.Format("2006-01-02") != "2027-01-10" {
				t.Errorf("real em %s: got %+v", real, got)
			}
		}
		got := ForecastFixedBills([]FixedCardBill{bill}, []CardCharge{{Key: "celular", AccountID: card, Date: day("2026-11-25")}}, dueDay, closeDays, horizon, today)
		if len(got) != 3 {
			t.Errorf("real a 15 dias não conta: got %d", len(got))
		}
		got = ForecastFixedBills([]FixedCardBill{bill}, []CardCharge{{Key: "outra", AccountID: card, Date: day("2026-12-10")}}, dueDay, closeDays, horizon, today)
		if len(got) != 3 {
			t.Errorf("real de outra conta não conta: got %d", len(got))
		}
	})

	t.Run("data que já passou não é prevista", func(t *testing.T) {
		got := ForecastFixedBills([]FixedCardBill{{Key: "x", AccountID: card, Amount: 1, Day: 3}}, nil, dueDay, closeDays, horizon, today)
		if len(got) == 0 || got[0].Date.Format("2006-01-02") != "2027-01-03" {
			t.Errorf("got %+v", got)
		}
	})

	t.Run("dia 31 cai no último dia do mês", func(t *testing.T) {
		got := ForecastFixedBills([]FixedCardBill{{Key: "x", AccountID: card, Amount: 1, Day: 31}}, nil, dueDay, closeDays, horizon, today)
		var dates []string
		for _, f := range got {
			dates = append(dates, f.Date.Format("2006-01-02"))
		}
		if strings.Join(dates, ",") != "2026-12-31,2027-01-31,2027-02-28" {
			t.Errorf("got %v", dates)
		}
	})

	t.Run("cartão sem vencimento ou parado não ganha previsão", func(t *testing.T) {
		got := ForecastFixedBills([]FixedCardBill{{Key: "x", AccountID: stopped, Amount: 1, Day: 10}}, nil, dueDay, closeDays, horizon, today)
		if len(got) != 0 {
			t.Errorf("got %+v", got)
		}
	})

	t.Run("ExternalID estável por cartão, conta e mês", func(t *testing.T) {
		got := ForecastFixedBills([]FixedCardBill{bill}, nil, dueDay, closeDays, horizon, today)
		want := "finassist:fixed:" + card.String() + ":celular:2026-12"
		if got[0].ExternalID() != want {
			t.Errorf("got %q, want %q", got[0].ExternalID(), want)
		}
	})
}
