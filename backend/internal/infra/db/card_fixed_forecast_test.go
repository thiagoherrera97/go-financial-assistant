package db

import (
	"context"
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain/ports"
)

func TestRebuildCardForecasts_FixedBills(t *testing.T) {
	repo, pg := newTestRepo(t)
	ctx := context.Background()
	day := func(s string) time.Time { v, _ := time.Parse("2006-01-02", s); return v }
	due := day("2026-11-10")
	card, err := repo.UpsertAccount(ctx, ports.ExternalAccount{ID: "ff-test-card", ItemID: "ff-test", Type: "CREDIT", Name: "CARTAO FIXO TESTE", Last4: "0001", DueDate: &due})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pg.Pool.Exec(context.Background(), `DELETE FROM purchases WHERE id IN (SELECT purchase_id FROM payments WHERE account_id = $1)`, card)
		pg.Pool.Exec(context.Background(), `DELETE FROM card_bills WHERE account_id = $1`, card)
		pg.Pool.Exec(context.Background(), `DELETE FROM accounts WHERE id = $1`, card)
	})

	// Conta fixa cobrada dia 12 em outubro (fatura de 10/11) e novembro (fatura aberta de 10/12).
	cardExpense(t, repo, pg, card, "ff-t1", "ff-fixo CELULAR", 99, day("2026-10-12"))
	cardExpense(t, repo, pg, card, "ff-t2", "ff-fixo CELULAR", 99, day("2026-11-12"))
	if _, err := repo.RecomputeCardBills(ctx, 6); err != nil {
		t.Fatal(err)
	}
	if err := repo.SaveCardBills(ctx, card, []ports.ExternalBill{{ID: "ff-bill-nov", DueDate: day("2026-11-10"), Total: 99}}); err != nil {
		t.Fatal(err)
	}

	charges, last, err := (&BudgetRepo{db: pg}).CardCharges(ctx, day("2026-09-01"))
	if err != nil {
		t.Fatal(err)
	}
	var mine []domain.CardCharge
	for _, c := range charges {
		if c.Key == "ff fixo celular" {
			mine = append(mine, c)
		}
	}
	if len(mine) != 2 || mine[0].AccountID != card || !last["ff fixo celular"].Equal(day("2026-11-12")) {
		t.Fatalf("cobranças do cartão: %+v, última %v", mine, last["ff fixo celular"])
	}

	fixed := []domain.FixedCardBill{{Key: "ff fixo celular", Label: "ff-fixo CELULAR", Category: "BILLS", AccountID: card, Amount: 99, Day: 12}}
	// Hoje 20/11: novembro já foi cobrado; prevê 12/12 (fatura de 10/01) e 12/01 (fatura de 10/02, o horizonte).
	f, adj, err := repo.RebuildCardForecasts(ctx, 6, day("2026-11-20"), fixed, mine)
	if err != nil {
		t.Fatal(err)
	}
	if f != 2 || adj != 0 {
		t.Fatalf("esperava 2 previstas e nenhum ajuste, got %d e %d", f, adj)
	}
	rows, err := pg.Pool.Query(ctx, `SELECT p.description, pay.amount, pay.status, pay.due_date, pay.bill_due_date FROM payments pay
		JOIN purchases p ON p.id = pay.purchase_id WHERE pay.account_id = $1 AND pay.external_id LIKE 'finassist:fixed:%'
		ORDER BY pay.bill_due_date`, card)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	want := [][2]string{{"2026-12-12", "2027-01-10"}, {"2027-01-12", "2027-02-10"}}
	n := 0
	for rows.Next() {
		var desc, status string
		var amount float64
		var date, bill time.Time
		if err := rows.Scan(&desc, &amount, &status, &date, &bill); err != nil {
			t.Fatal(err)
		}
		if n >= len(want) || desc != "ff-fixo CELULAR" || amount != 99 || status != "PENDING" ||
			date.Format("2006-01-02") != want[n][0] || bill.Format("2006-01-02") != want[n][1] {
			t.Errorf("previsão %d: %s %.2f %s %s fatura %s", n, desc, amount, status, date.Format("2006-01-02"), bill.Format("2006-01-02"))
		}
		n++
	}
	if n != len(want) {
		t.Fatalf("esperava %d previsões, got %d", len(want), n)
	}

	// Refazer não duplica.
	if f, _, err := repo.RebuildCardForecasts(ctx, 6, day("2026-11-20"), fixed, mine); err != nil || f != 2 {
		t.Fatalf("segunda reconstrução: %d, %v", f, err)
	}
}

// Conta mensal e um parcelamento com o mesmo nome no extrato ("CONTA X" e "CONTA X (3/18)") são contas diferentes: senão
// a conta mensal herda a classe "parcelada" e nunca vira conta fixa.
func TestExpenseKeyMonths_InstallmentsHaveTheirOwnKey(t *testing.T) {
	repo, pg := newTestRepo(t)
	ctx := context.Background()
	day := func(s string) time.Time { v, _ := time.Parse("2006-01-02", s); return v }
	due := day("2026-11-10")
	card, err := repo.UpsertAccount(ctx, ports.ExternalAccount{ID: "ik-test-card", ItemID: "ik-test", Type: "CREDIT", Name: "CARTAO KEY TESTE", Last4: "0002", DueDate: &due})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pg.Pool.Exec(context.Background(), `DELETE FROM purchases WHERE id IN (SELECT purchase_id FROM payments WHERE account_id = $1)`, card)
		pg.Pool.Exec(context.Background(), `DELETE FROM accounts WHERE id = $1`, card)
	})
	cardExpense(t, repo, pg, card, "ik-t1", "IKCONTA OPERADORA", 120, day("1998-03-10"))
	cardExpense(t, repo, pg, card, "ik-t2", "IKCONTA OPERADORA (3/18)", 6.5, day("1998-03-05"))

	rows, err := (&BudgetRepo{db: pg}).ExpenseKeyMonths(ctx, day("1998-03-01"), day("1998-03-01"))
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, r := range rows {
		if r.Key == "ikconta operadora" || r.Key == "ikconta operadora parcelado" {
			got[r.Key] = r.Installment
		}
	}
	if inst, ok := got["ikconta operadora"]; !ok || inst {
		t.Errorf("conta mensal deveria ter a chave própria, sem parcela: %v", got)
	}
	if inst, ok := got["ikconta operadora parcelado"]; !ok || !inst {
		t.Errorf("parcelamento deveria ter a chave com sufixo: %v", got)
	}

	// A planilha do mês e a Revisão juntam as linhas às classes pela mesma chave.
	lines, err := (&BudgetRepo{db: pg}).MonthLines(ctx, day("1998-03-01"))
	if err != nil {
		t.Fatal(err)
	}
	keys := map[string]bool{}
	for _, l := range lines {
		keys[l.Key] = true
	}
	if !keys["ikconta operadora"] || !keys["ikconta operadora parcelado"] {
		t.Errorf("planilha do mês: %v", keys)
	}
	pays, err := (&ReviewRepo{db: pg}).ExpensePayments(ctx, day("1998-03-01"), day("1998-03-01"))
	if err != nil {
		t.Fatal(err)
	}
	keys = map[string]bool{}
	for _, p := range pays {
		keys[p.Key] = true
	}
	if !keys["ikconta operadora"] || !keys["ikconta operadora parcelado"] {
		t.Errorf("revisão: %v", keys)
	}
}

// A conta fixa prevista é uma linha prevista em todo lugar: tracejada na fatura, "prevista" na planilha do mês.
func TestFixedForecast_IsForecastEverywhere(t *testing.T) {
	repo, pg := newTestRepo(t)
	ctx := context.Background()
	day := func(s string) time.Time { v, _ := time.Parse("2006-01-02", s); return v }
	due := day("2026-11-10")
	card, err := repo.UpsertAccount(ctx, ports.ExternalAccount{ID: "fe-test-card", ItemID: "fe-test", Type: "CREDIT", Name: "CARTAO PREV TESTE", Last4: "0003", DueDate: &due})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pg.Pool.Exec(context.Background(), `DELETE FROM purchases WHERE id IN (SELECT purchase_id FROM payments WHERE account_id = $1)`, card)
		pg.Pool.Exec(context.Background(), `DELETE FROM accounts WHERE id = $1`, card)
	})
	cardExpense(t, repo, pg, card, "fe-t1", "fe-OUTRA COMPRA", 10, day("2026-11-12"))
	if _, err := repo.RecomputeCardBills(ctx, 6); err != nil {
		t.Fatal(err)
	}
	fixed := []domain.FixedCardBill{{Key: "fe prevista", Label: "fe-PREVISTA", Category: "BILLS", AccountID: card, Amount: 77, Day: 12}}
	if _, _, err := repo.RebuildCardForecasts(ctx, 6, day("2026-11-20"), fixed, nil); err != nil {
		t.Fatal(err)
	}

	lines, err := (&DebtsRepo{db: pg}).CardBillLines(ctx, card, day("2027-01-10"))
	if err != nil {
		t.Fatal(err)
	}
	if len(lines) != 1 || lines[0].Origin != domain.CardBillOrigin("FORECAST") {
		t.Fatalf("fatura de janeiro: %+v", lines)
	}

	month, err := (&BudgetRepo{db: pg}).MonthLines(ctx, day("2027-01-01"))
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, l := range month {
		if l.AccountID == card.String() {
			found = true
			if l.Synthetic != "forecast" {
				t.Errorf("planilha: %+v", l)
			}
		}
	}
	if !found {
		t.Fatal("previsão fora da planilha de janeiro")
	}
}

// O toggle refaz as previsões enquanto a sincronização pode estar refazendo também: as duas têm de terminar bem.
func TestRebuildCardForecasts_Concurrent(t *testing.T) {
	repo, pg := newTestRepo(t)
	ctx := context.Background()
	day := func(s string) time.Time { v, _ := time.Parse("2006-01-02", s); return v }
	due := day("2026-11-10")
	card, err := repo.UpsertAccount(ctx, ports.ExternalAccount{ID: "fc-test-card", ItemID: "fc-test", Type: "CREDIT", Name: "CARTAO CONC TESTE", Last4: "0004", DueDate: &due})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pg.Pool.Exec(context.Background(), `DELETE FROM purchases WHERE id IN (SELECT purchase_id FROM payments WHERE account_id = $1)`, card)
		pg.Pool.Exec(context.Background(), `DELETE FROM accounts WHERE id = $1`, card)
	})
	cardExpense(t, repo, pg, card, "fc-t1", "fc-OUTRA COMPRA", 10, day("2026-11-12"))
	if _, err := repo.RecomputeCardBills(ctx, 6); err != nil {
		t.Fatal(err)
	}
	fixed := []domain.FixedCardBill{{Key: "fc conc", Label: "fc-CONC", Category: "BILLS", AccountID: card, Amount: 5, Day: 12}}
	for round := 0; round < 30; round++ {
		errs := make(chan error, 4)
		for range 4 {
			go func() {
				_, _, err := repo.RebuildCardForecasts(ctx, 6, day("2026-11-20"), fixed, nil)
				errs <- err
			}()
		}
		for range 4 {
			if err := <-errs; err != nil {
				t.Fatalf("rodada %d: %v", round, err)
			}
		}
	}
}
