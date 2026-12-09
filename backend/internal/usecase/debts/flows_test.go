package debts

import (
	"github.com/google/uuid"
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
)

func desmame() domain.RecurringFlow {
	return domain.RecurringFlow{In: true, Name: "Desmame do aluguel", Party: "Mãe", Amount: 400, Step: 100, MaxAmount: 1300, Day: 10,
		StartMonth: day(2026, 11, 1), PayeeMatch: "Monica Nunes de Andrade"}
}

func TestFlowAmountGrowsUntilCap(t *testing.T) {
	f := desmame()
	for _, c := range []struct {
		m    int
		want float64
		ok   bool
	}{{10, 0, false}, {11, 400, true}, {12, 500, true}} {
		if got, ok := FlowAmount(f, day(2026, timeMonth(c.m), 1)); got != c.want || ok != c.ok {
			t.Fatalf("mês %d: %v %v", c.m, got, ok)
		}
	}
	if got, _ := FlowAmount(f, day(2028, 1, 1)); got != 1300 {
		t.Fatalf("limite: %v", got)
	}
}

func TestFlowStatusInstallments(t *testing.T) {
	f := domain.RecurringFlow{In: true, Name: "Insulfilm", Amount: 113, Day: 10, StartMonth: day(2026, 10, 1), Installments: 10,
		PayeeMatch: "Monica Nunes de Andrade"}
	moves := []domain.MoneyMovement{
		{Date: day(2026, 10, 8), Amount: 113, Label: "Pix recebido Monica Nunes De Andrade", In: true},
		{Date: day(2026, 11, 10), Amount: 109, Label: "Pix recebido MONICA NUNES DE ANDRADE", In: true}, // outro valor
		{Date: day(2026, 11, 10), Amount: 113, Label: "Pix recebido MONICA NUNES DE ANDRADE", In: true},
		{Date: day(2026, 11, 10), Amount: 113, Label: "Pix enviado Monica Nunes de Andrade"}, // outro sentido
	}
	v := FlowStatus(f, moves, day(2026, 11, 21))
	if v.Done != 2 || !v.ThisMonthDone || v.Remaining != 8*113 || !v.NextDate.Equal(day(2026, 12, 10)) || len(v.Matches) != 2 {
		t.Fatalf("got %+v", v)
	}
	lines := FlowLines(f, v, day(2026, 11, 21), day(2027, 1, 14))
	if len(lines) != 2 || lines[0].Amount != 113 || lines[0].Label != "Insulfilm · 3/10" {
		t.Fatalf("lines %+v", lines)
	}
}

func TestFlowLinesLateAndOut(t *testing.T) {
	f := domain.RecurringFlow{Name: "Aluguel", Party: "irmão", Amount: 1300, Day: 10, StartMonth: day(2026, 1, 1)}
	v := FlowStatus(f, nil, day(2026, 11, 21))
	lines := FlowLines(f, v, day(2026, 11, 21), day(2026, 12, 14))
	if len(lines) != 2 || lines[0].Amount != -1300 || !lines[0].Date.Equal(day(2026, 11, 21)) || lines[1].Label != "Aluguel (irmão)" {
		t.Fatalf("lines %+v", lines)
	}
}

func TestFlowStatusVaryingBill(t *testing.T) {
	f := domain.RecurringFlow{Name: "Seguro do carro", Amount: 441.04, Day: 10, StartMonth: day(2026, 9, 1), PayeeMatch: "PORTOSEG"}
	moves := []domain.MoneyMovement{
		{Date: day(2026, 10, 9), Amount: 345, Label: "Pagamento de conta PORTOSEG SA"},
		{Date: day(2026, 11, 10), Amount: 441.04, Label: "Pagamento de conta PORTOSEG SA"},
	}
	if v := FlowStatus(f, moves, day(2026, 11, 21)); v.Done != 2 || !v.ThisMonthDone {
		t.Fatalf("got %+v", v)
	}
}

func telma() domain.RecurringFlow {
	return domain.RecurringFlow{In: true, Name: "Empréstimo", Party: "Telma", Amount: 500, Day: 10, StartMonth: day(2026, 9, 1), PayeeMatch: "Telma"}
}

func pix(y int, m, d int, amount float64) domain.MoneyMovement {
	return domain.MoneyMovement{Date: day(y, timeMonth(m), d), Amount: amount, Label: "Pix recebido TELMA", In: true}
}

func TestFlowStatusBundleSettlesOpenMonths(t *testing.T) {
	// Setembro a novembro pagos de uma vez em 20/11: os três meses contam, um registro só na lista.
	v := FlowStatus(telma(), []domain.MoneyMovement{pix(2026, 11, 20, 1500)}, day(2026, 11, 25))
	if v.Done != 3 || !v.ThisMonthDone || len(v.Matches) != 1 || !v.NextDate.Equal(day(2026, 12, 10)) {
		t.Fatalf("got %+v", v)
	}
	for _, m := range v.Months {
		if !m.Done || m.Manual {
			t.Errorf("mês %+v", m)
		}
	}
}

func TestFlowStatusBundleLeftoverAndAdvance(t *testing.T) {
	f := telma()
	// 1.200 não é soma de meses de 500 (sobram 200 depois de dois meses): é outro acerto, nenhum mês conta.
	v := FlowStatus(f, []domain.MoneyMovement{pix(2026, 11, 5, 1200)}, day(2026, 11, 25))
	if v.Done != 0 || len(v.Matches) != 0 {
		t.Fatalf("sobra: %+v", v)
	}
	// Pago adiantado: setembro a dezembro com 2.000 em setembro; a previsão pula outubro a dezembro.
	v = FlowStatus(f, []domain.MoneyMovement{pix(2026, 9, 10, 2000)}, day(2026, 10, 15))
	if v.Done != 2 || !v.MonthDone(day(2026, 12, 1)) || v.MonthDone(day(2027, 1, 1)) || !v.NextDate.Equal(day(2027, 1, 10)) {
		t.Fatalf("adiantado: %+v", v)
	}
	if lines := FlowLines(f, v, day(2026, 10, 15), day(2027, 1, 31)); len(lines) != 1 || !lines[0].Date.Equal(day(2027, 1, 10)) {
		t.Fatalf("previsão: %+v", lines)
	}
	// Valor tolerado (2%): 1.490 ainda fecha três meses de 500.
	if v := FlowStatus(f, []domain.MoneyMovement{pix(2026, 11, 20, 1490)}, day(2026, 11, 25)); v.Done != 3 {
		t.Fatalf("tolerância: %+v", v)
	}
}

func TestFlowStatusBundleIgnoresSmallOrZero(t *testing.T) {
	// 750 (1,5 mês) não é de vários meses e passa da tolerância de um mês: nada conta. Zero também não.
	v := FlowStatus(telma(), []domain.MoneyMovement{pix(2026, 11, 20, 750), pix(2026, 11, 21, 0)}, day(2026, 11, 25))
	if v.Done != 0 || len(v.Matches) != 0 {
		t.Fatalf("got %+v", v)
	}
}

func TestFlowStatusBundleWithRegularMonths(t *testing.T) {
	// Outubro pago no dia; setembro e novembro juntos em novembro. O Pix de outubro não é engolido pelo de vários meses, e
	// um pagamento normal no mesmo mês de um de vários meses ainda vale com a folga de conta única.
	moves := []domain.MoneyMovement{pix(2026, 10, 10, 500), pix(2026, 11, 20, 1000)}
	v := FlowStatus(telma(), moves, day(2026, 11, 25))
	if v.Done != 3 || len(v.Matches) != 2 || !v.Matches[0].Date.Equal(day(2026, 11, 20)) {
		t.Fatalf("got %+v", v)
	}
	moves = []domain.MoneyMovement{pix(2026, 11, 3, 1000), pix(2026, 11, 10, 560)}
	if v := FlowStatus(telma(), moves, day(2026, 11, 25)); v.Done != 3 {
		t.Fatalf("folga: %+v", v)
	}
}

func TestFlowStatusBundleRespectsInstallmentsAndStep(t *testing.T) {
	f := telma()
	f.Installments = 2
	v := FlowStatus(f, []domain.MoneyMovement{pix(2026, 11, 20, 1000)}, day(2026, 11, 25))
	if v.Done != 2 || v.Remaining != 0 || !v.Ended {
		t.Fatalf("parcelas: %+v", v)
	}
	// 1.500 em 2 parcelas de 500: sobra um mês inteiro, não é desta recorrência.
	if v := FlowStatus(f, []domain.MoneyMovement{pix(2026, 11, 20, 1500)}, day(2026, 11, 25)); v.Done != 0 {
		t.Fatalf("passou do total: %+v", v)
	}
	// Valor que sobe 100 por mês (400, 500, 600): 900 fecha os dois primeiros.
	d := desmame()
	v = FlowStatus(d, []domain.MoneyMovement{{Date: day(2026, 12, 12), Amount: 900, Label: "Pix MONICA NUNES DE ANDRADE", In: true}}, day(2026, 12, 20))
	if v.Done != 2 || !v.ThisMonthDone || v.MonthDone(day(2027, 1, 1)) {
		t.Fatalf("degrau: %+v", v)
	}
}

func TestFlowStatusManualMonths(t *testing.T) {
	f := domain.RecurringFlow{Name: "Seguro", Amount: 16.45, Day: 7, StartMonth: day(2026, 9, 1), PayeeMatch: "PORTOSEG",
		Settled: []time.Time{day(2026, 10, 1), day(2026, 10, 1), day(2026, 8, 1)}} // repetido e antes do início: ignorados
	moves := []domain.MoneyMovement{
		{Date: day(2026, 10, 7), Amount: 16.45, Label: "PORTOSEG"}, // mês já marcado à mão: conta uma vez só
		{Date: day(2026, 11, 7), Amount: 16.45, Label: "PORTOSEG"},
	}
	v := FlowStatus(f, moves, day(2026, 11, 20))
	if v.Done != 2 || !v.ThisMonthDone || v.MonthDone(day(2026, 9, 1)) || len(v.Matches) != 1 {
		t.Fatalf("got %+v", v)
	}
	want := []FlowMonth{
		{Month: day(2026, 9, 1), Amount: 16.45},
		{Month: day(2026, 10, 1), Amount: 16.45, Done: true, Manual: true},
		{Month: day(2026, 11, 1), Amount: 16.45, Done: true},
	}
	if len(v.Months) != len(want) {
		t.Fatalf("meses: %+v", v.Months)
	}
	for n := range want {
		if v.Months[n] != want[n] {
			t.Errorf("%d: %+v, want %+v", n, v.Months[n], want[n])
		}
	}
}

func TestFlowStatusRecentMonthsWindow(t *testing.T) {
	f := domain.RecurringFlow{Name: "Aluguel", Amount: 1300, Day: 10, StartMonth: day(2024, 1, 1)}
	v := FlowStatus(f, nil, day(2026, 11, 20))
	if len(v.Months) != flowRecentMonths || !v.Months[0].Month.Equal(day(2025, 12, 1)) || !v.Months[11].Month.Equal(day(2026, 11, 1)) {
		t.Fatalf("got %+v", v.Months)
	}
}

func TestFlowStatusBundleTakesOwnMonthFirst(t *testing.T) {
	// Conta que veio o dobro em novembro, com setembro em aberto: fecha novembro (o mês dela) e depois setembro.
	f := domain.RecurringFlow{Name: "Luz", Amount: 200, Day: 10, StartMonth: day(2026, 9, 1), PayeeMatch: "ENEL"}
	moves := []domain.MoneyMovement{
		{Date: day(2026, 10, 10), Amount: 200, Label: "ENEL"},
		{Date: day(2026, 11, 10), Amount: 420, Label: "ENEL"},
	}
	v := FlowStatus(f, moves, day(2026, 11, 20))
	if v.Done != 3 || !v.ThisMonthDone || !v.MonthDone(day(2026, 9, 1)) {
		t.Fatalf("got %+v", v)
	}
	// 400 exatos: novembro e setembro, nada sobra para adiantar dezembro.
	moves[1].Amount = 400
	if v := FlowStatus(f, moves, day(2026, 11, 20)); v.Done != 3 || v.MonthDone(day(2026, 12, 1)) {
		t.Fatalf("exato: %+v", v)
	}
}

func TestFlowStatusBundleSharedPayee(t *testing.T) {
	// Três recorrências da mesma pessoa (mesmo nome no extrato). O Pix de 1.000 de dezembro é a "Dívida antiga" do mês; não
	// pode contar também como dois meses do "Desmame". E um Pix grande que pode ser de qualquer uma delas não conta para
	// nenhuma (o app não sabe de qual é).
	mae := "Monica Nunes de Andrade"
	divida := domain.RecurringFlow{ID: uuid.New(), In: true, Name: "Dívida antiga", Amount: 1000, Day: 1, StartMonth: day(2026, 11, 1), PayeeMatch: mae}
	insulfilm := domain.RecurringFlow{ID: uuid.New(), In: true, Name: "Insulfilm", Amount: 113, Day: 10, StartMonth: day(2026, 10, 1), Installments: 10, PayeeMatch: mae}
	d := desmame()
	d.ID = uuid.New()
	flows := []domain.RecurringFlow{divida, insulfilm, d}
	p := func(m, dd int, amount float64) domain.MoneyMovement {
		return domain.MoneyMovement{Date: day(2026, timeMonth(m), dd), Amount: amount, Label: "Pix recebido MONICA NUNES DE ANDRADE", In: true}
	}
	moves := []domain.MoneyMovement{p(10, 1, 1000), p(10, 8, 113), p(11, 3, 1000), p(11, 7, 800), p(11, 10, 400), p(11, 10, 113), p(11, 10, 3200), p(12, 3, 1000)}
	today := day(2026, 12, 9)

	if v := FlowStatusAmong(d, flows, moves, today); v.ThisMonthDone || !v.NextDate.Equal(day(2026, 12, 10)) || v.Done != 1 {
		t.Fatalf("desmame: %+v", v)
	}
	if v := FlowStatusAmong(divida, flows, moves, today); !v.ThisMonthDone || v.Done != 2 || !v.NextDate.Equal(day(2027, 1, 1)) {
		t.Fatalf("dívida: %+v", v)
	}
	if v := FlowStatusAmong(insulfilm, flows, moves, today); v.Ended || v.ThisMonthDone || v.Done != 2 {
		t.Fatalf("insulfilm: %+v", v)
	}
	// Sozinha (sem as outras), a mesma recorrência ainda aceita pagamento de vários meses.
	if v := FlowStatusAmong(d, nil, []domain.MoneyMovement{p(12, 12, 900)}, day(2026, 12, 20)); v.Done != 2 {
		t.Fatalf("sozinha: %+v", v)
	}
}
