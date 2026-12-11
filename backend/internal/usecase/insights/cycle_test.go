package insights

import (
	"context"
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain/ports"
	"github.com/google/uuid"
)

// cycleReader implementa só o que a tela do ciclo e o salário leem; o resto do InsightsReader entra em pânico se for usado.
type cycleReader struct {
	ports.InsightsReader
	credits  []domain.SalaryCredit
	accounts []domain.Account
	lines    map[time.Time][]domain.MonthLine
}

func (r cycleReader) MonthLines(_ context.Context, month time.Time) ([]domain.MonthLine, error) {
	if r.lines == nil {
		return nil, nil
	}
	return r.lines[month.UTC()], nil
}
func (r cycleReader) Accounts(context.Context) ([]domain.Account, error) {
	return r.accounts, nil
}
func (cycleReader) ExpenseKeyMonths(context.Context, time.Time, time.Time) ([]domain.ExpenseKeyMonth, error) {
	return nil, nil
}
func (cycleReader) ExpenseRules(context.Context) (map[string]domain.ExpenseClass, error) {
	return nil, nil
}
func (cycleReader) CardCharges(context.Context, time.Time) ([]domain.CardCharge, map[string]time.Time, error) {
	return nil, nil, nil
}
func (r cycleReader) SalaryCredits(_ context.Context, from, to time.Time) ([]domain.SalaryCredit, error) {
	var out []domain.SalaryCredit
	for _, c := range r.credits {
		if !c.Date.Before(from) && !c.Date.After(to) {
			out = append(out, c)
		}
	}
	return out, nil
}

func d(y, m, day int) time.Time { return time.Date(y, time.Month(m), day, 0, 0, 0, 0, time.UTC) }

func cycleInsights(credits []domain.SalaryCredit) *Insights {
	i := &Insights{reader: cycleReader{credits: credits}}
	parts := []domain.SalaryPart{{Day: 15, Amount: 5200}, {Day: 30, Amount: 4366.62}}
	i.SetSalarySchedule(func() []domain.SalaryPart { return parts })
	cyc := domain.NewCycles(domain.BuildCycles(parts, credits, d(2026, 10, 1), d(2027, 1, 1)))
	i.SetCycles(func() domain.Cycles { return cyc })
	return i
}

// Ciclo de novembro em 21/nov: a 1ª parte já caiu (13/nov), a de 30/nov ainda está a receber.
func TestMonthSheetUsesTheCyclesOwnSalary(t *testing.T) {
	i := cycleInsights([]domain.SalaryCredit{{Date: d(2026, 10, 15), Amount: 5200}, {Date: d(2026, 10, 30), Amount: 4366.62}, {Date: d(2026, 11, 13), Amount: 5200}})
	s, err := i.MonthSheet(context.Background(), d(2026, 11, 1), d(2026, 11, 21))
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Pending) != 1 || !s.Pending[0].Date.Equal(d(2026, 11, 30)) || s.PendingTotal != 4366.62 {
		t.Errorf("a receber no ciclo de novembro = %+v (total %v), want só a parte de 30/nov", s.Pending, s.PendingTotal)
	}
}

// Em 5/dez o ciclo ainda é o de novembro (já recebido): a previsão precisa trazer as partes de 15/dez e 30/dez.
func TestSalaryDueEarlyInTheMonth(t *testing.T) {
	i := cycleInsights([]domain.SalaryCredit{{Date: d(2026, 11, 13), Amount: 5200}, {Date: d(2026, 11, 30), Amount: 4366.62}})
	lines, err := i.salaryDue(context.Background(), d(2026, 12, 5), d(2026, 12, 31))
	if err != nil {
		t.Fatal(err)
	}
	var got []time.Time
	for _, l := range lines {
		got = append(got, *l.Date)
	}
	if len(got) < 2 || !got[0].Equal(d(2026, 12, 15)) || !got[1].Equal(d(2026, 12, 30)) {
		t.Errorf("salário previsto a partir de 5/dez = %v, want 15/dez e 30/dez", got)
	}
}

func TestMonthSheetCarryoverFromRealBankBalance(t *testing.T) {
	cardID := uuid.New()
	due12 := d(2026, 12, 12)
	due10 := d(2026, 12, 10)
	nov := d(2026, 11, 1)
	dec := d(2026, 12, 1)

	makeInsights := func(accounts []domain.Account, lines map[time.Time][]domain.MonthLine, credits []domain.SalaryCredit) *Insights {
		i := &Insights{reader: cycleReader{accounts: accounts, lines: lines, credits: credits}}
		parts := []domain.SalaryPart{{Day: 15, Amount: 1920}, {Day: 30, Amount: 2353.44}}
		i.SetSalarySchedule(func() []domain.SalaryPart { return parts })
		cyc := domain.NewCycles(domain.BuildCycles(parts, credits, d(2026, 10, 1), d(2027, 1, 1)))
		i.SetCycles(func() domain.Cycles { return cyc })
		return i
	}

	paidSalaries := []domain.SalaryCredit{{Date: d(2026, 11, 13), Amount: 1920}, {Date: d(2026, 11, 28), Amount: 2474.30}}

	// Caso 1 (Bella em 11/dez): fatura de 12/dez (3336,29) já paga (saldo do cartão caiu para 2384,17),
	// contas zeradas, entradas − despesas = +99,90 → saldo inicial real = -99,90 e sobra real = 0,00.
	t.Run("fatura paga antecipada zera sobra quando veio negativo", func(t *testing.T) {
		i := makeInsights(
			[]domain.Account{
				{ID: uuid.New(), Type: domain.AccountBank, Balance: 0},
				{ID: cardID, Type: domain.AccountCredit, Balance: 2384.17},
			},
			map[time.Time][]domain.MonthLine{
				nov: {
					{Key: "sal", Label: "Salário", Category: "SALARY", Kind: "INCOME", Amount: 6135.11},
					{Key: "pix", Label: "Pix", Category: "OTHER", Kind: "EXPENSE", Amount: 2698.92},
					{Key: "card", Label: "Compras", Category: "SHOPPING", Kind: "EXPENSE", Amount: 3336.29, Card: true, AccountID: cardID.String(), BillDueDate: &due12},
				},
			},
			paidSalaries,
		)
		s, err := i.MonthSheet(context.Background(), nov, d(2026, 12, 11))
		if err != nil {
			t.Fatal(err)
		}
		if s.Leftover != 99.90 || s.Carryover == nil || *s.Carryover != -99.90 || s.LeftoverWithCarryover != 0 {
			t.Errorf("got leftover=%v carry=%v withCarry=%v; want 99.90 / -99.90 / 0", s.Leftover, s.Carryover, s.LeftoverWithCarryover)
		}
		// Próximo ciclo (dezembro) visto hoje herda 0,00 (e não +99,90).
		next, err := i.MonthSheet(context.Background(), dec, d(2026, 12, 11))
		if err != nil {
			t.Fatal(err)
		}
		if next.Carryover == nil || *next.Carryover != 0 {
			t.Errorf("carryover de dezembro = %v, want 0", next.Carryover)
		}
	})

	// Caso 2 (antes de pagar a fatura): dinheiro está na caixinha esperando a fatura de 12/dez vencer.
	t.Run("fatura ainda em aberto desconta do saldo bancario", func(t *testing.T) {
		i := makeInsights(
			[]domain.Account{
				{ID: uuid.New(), Type: domain.AccountBank, Balance: 0, Reserved: []domain.ReservedBalance{{Name: "Cofrinho", Amount: 4384.32}}},
				{ID: cardID, Type: domain.AccountCredit, Balance: 5322.98},
			},
			map[time.Time][]domain.MonthLine{
				nov: {
					{Key: "sal", Label: "Salário", Category: "SALARY", Kind: "INCOME", Amount: 4634.22},
					{Key: "pix", Label: "Pix", Category: "OTHER", Kind: "EXPENSE", Amount: 150.00},
					{Key: "card", Label: "Compras", Category: "SHOPPING", Kind: "EXPENSE", Amount: 3336.29, Card: true, AccountID: cardID.String(), BillDueDate: &due12},
				},
			},
			paidSalaries,
		)
		s, err := i.MonthSheet(context.Background(), nov, d(2026, 12, 5))
		if err != nil {
			t.Fatal(err)
		}
		// bank (4384.32) - unpaid (3336.29) = 1048.03; leftover = 4634.22 - 3486.29 = 1147.93; carry = -99.90.
		if s.Carryover == nil || *s.Carryover != -99.90 || s.LeftoverWithCarryover != 1048.03 {
			t.Errorf("got carry=%v withCarry=%v; want -99.90 / 1048.03", s.Carryover, s.LeftoverWithCarryover)
		}
	})

	// Caso 3 (fatura já vencida com limite alto de parcelas futuras): vencimento passou → fatura paga.
	t.Run("fatura vencida conta como paga mesmo com saldo devedor alto", func(t *testing.T) {
		i := makeInsights(
			[]domain.Account{
				{ID: uuid.New(), Type: domain.AccountBank, Balance: -3566.84},
				{ID: cardID, Type: domain.AccountCredit, Balance: 13253.73},
			},
			map[time.Time][]domain.MonthLine{
				nov: {
					{Key: "sal", Label: "Salário", Category: "SALARY", Kind: "INCOME", Amount: 11982.09},
					{Key: "pix", Label: "Pix", Category: "OTHER", Kind: "EXPENSE", Amount: 3391.07},
					{Key: "card", Label: "Compras", Category: "SHOPPING", Kind: "EXPENSE", Amount: 7381.37, Card: true, AccountID: cardID.String(), BillDueDate: &due10},
				},
			},
			paidSalaries,
		)
		s, err := i.MonthSheet(context.Background(), nov, d(2026, 12, 11))
		if err != nil {
			t.Fatal(err)
		}
		if s.Carryover == nil || *s.Carryover != -4776.49 || s.LeftoverWithCarryover != -3566.84 {
			t.Errorf("got carry=%v withCarry=%v; want -4776.49 / -3566.84", s.Carryover, s.LeftoverWithCarryover)
		}
	})

	// Caso 4 (aplicação em investimento no ciclo não distorce o saldo inicial).
	t.Run("investimento no ciclo nao corrompe carryover", func(t *testing.T) {
		i := makeInsights(
			[]domain.Account{{ID: uuid.New(), Type: domain.AccountBank, Balance: 500}},
			map[time.Time][]domain.MonthLine{
				nov: {
					{Key: "sal", Label: "Salário", Category: "SALARY", Kind: "INCOME", Amount: 5000},
					{Key: "gasto", Label: "Gasto", Category: "OTHER", Kind: "EXPENSE", Amount: 3000},
					{Key: "cdb", Label: "CDB", Category: "INVESTMENT", Kind: "TRANSFER", Direction: "OUT", Amount: 1500},
				},
			},
			paidSalaries,
		)
		s, err := i.MonthSheet(context.Background(), nov, d(2026, 12, 11))
		if err != nil {
			t.Fatal(err)
		}
		if s.Carryover == nil || *s.Carryover != 0 || s.LeftoverWithCarryover != 2000 {
			t.Errorf("got carry=%v withCarry=%v; want 0 / 2000", s.Carryover, s.LeftoverWithCarryover)
		}
	})

	// Caso 5 (sobra positiva passa para o próximo ciclo somando à receita).
	t.Run("sobra positiva passa para o proximo ciclo", func(t *testing.T) {
		i := makeInsights(
			[]domain.Account{{ID: uuid.New(), Type: domain.AccountBank, Balance: 300}},
			map[time.Time][]domain.MonthLine{
				nov: {
					{Key: "sal", Label: "Salário", Category: "SALARY", Kind: "INCOME", Amount: 4394.30},
					{Key: "gasto", Label: "Gasto", Category: "OTHER", Kind: "EXPENSE", Amount: 4094.30},
				},
			},
			paidSalaries,
		)
		next, err := i.MonthSheet(context.Background(), dec, d(2026, 12, 11))
		if err != nil {
			t.Fatal(err)
		}
		// Dezembro tem 1920 + 2353.44 = 4273.44 a receber + 300 do ciclo anterior = 4573.44.
		if next.Carryover == nil || *next.Carryover != 300 || next.LeftoverWithCarryover != 4573.44 {
			t.Errorf("got carry=%v withCarry=%v; want 300 / 4573.44", next.Carryover, next.LeftoverWithCarryover)
		}
	})
}
