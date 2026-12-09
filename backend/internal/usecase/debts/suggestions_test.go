package debts

import (
	"testing"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
)

func out(y, m, d int, amount float64, label string) domain.MoneyMovement {
	return domain.MoneyMovement{Date: day(y, timeMonth(m), d), Amount: amount, Label: label}
}

func TestSuggestFlowsFindsMonthlyBills(t *testing.T) {
	today := day(2026, 12, 9)
	moves := []domain.MoneyMovement{
		// Seguro pelo Pix: 3 meses, mesmo valor.
		out(2026, 10, 8, 16.45, "Pagamento com Pix VINDI INTERMEDIADORA SA"),
		out(2026, 11, 4, 16.45, "Pagamento com Pix VINDI INTERMEDIADORA SA"),
		out(2026, 12, 7, 16.45, "Pagamento com Pix VINDI INTERMEDIADORA SA"),
		// Débito com a data no meio da descrição e valor que varia pouco: vira uma sugestão só, com o nome sem a data.
		out(2026, 11, 4, 100, "DEBITO 04/11 PADARIA PAO BOM"),
		out(2026, 12, 5, 110, "DEBITO 05/12 PADARIA PAO BOM"),
		// Entrada de uma pessoa todo mês.
		{Date: day(2026, 11, 10), Amount: 500, Label: "Pix recebido TELMA", In: true},
		{Date: day(2026, 12, 10), Amount: 500, Label: "Pix recebido TELMA", In: true},
	}
	got := SuggestFlows(moves, nil, nil, today)
	if len(got) != 3 {
		t.Fatalf("got %+v", got)
	}
	vindi := got[0]
	if vindi.Key != "OUT:pagamento com pix vindi intermediadora sa" || vindi.Months != 3 || vindi.Amount != 16.45 || vindi.Day != 7 ||
		!vindi.FirstMonth.Equal(day(2026, 10, 1)) || vindi.PayeeMatch != "pagamento com pix vindi intermediadora sa" || vindi.In {
		t.Errorf("vindi: %+v", vindi)
	}
	// Mesmo número de meses: o maior valor vem antes.
	if got[1].PayeeMatch != "pix recebido telma" || !got[1].In || got[1].Amount != 500 {
		t.Errorf("telma: %+v", got[1])
	}
	if got[2].PayeeMatch != "padaria pao bom" || got[2].Amount != 105 || got[2].Label != "DEBITO 05/12 PADARIA PAO BOM" {
		t.Errorf("padaria: %+v", got[2])
	}
}

func TestSuggestFlowsSkips(t *testing.T) {
	today := day(2026, 12, 9)
	moves := []domain.MoneyMovement{
		// Um mês só.
		out(2026, 12, 1, 50, "NETFLIX"),
		// Valor muito diferente a cada mês.
		out(2026, 10, 3, 40, "POSTO SHELL"), out(2026, 11, 3, 200, "POSTO SHELL"), out(2026, 12, 3, 90, "POSTO SHELL"),
		// Muitas vezes no mês: compra do dia a dia.
		out(2026, 11, 2, 20, "UBER TRIP"), out(2026, 11, 5, 20, "UBER TRIP"), out(2026, 11, 9, 20, "UBER TRIP"), out(2026, 12, 2, 20, "UBER TRIP"),
		// Parou de acontecer (último em setembro).
		out(2026, 8, 10, 30, "ACADEMIA"), out(2026, 9, 10, 30, "ACADEMIA"),
		// Já é recorrência (nome no extrato) e foi dispensada.
		out(2026, 11, 10, 1300, "Pix enviado IRMAO"), out(2026, 12, 10, 1300, "Pix enviado IRMAO"),
		out(2026, 11, 15, 99, "SPOTIFY"), out(2026, 12, 15, 99, "SPOTIFY"),
		// Mesmo nome, sentido oposto ao da recorrência: entra.
		{Date: day(2026, 11, 20), Amount: 1300, Label: "Pix recebido IRMAO", In: true},
		{Date: day(2026, 12, 20), Amount: 1300, Label: "Pix recebido IRMAO", In: true},
		// Abaixo de R$ 5 (IOF, tarifa), valor zero e descrição sem letras não contam.
		out(2026, 11, 2, 1.61, "IOF IMPOSTO"), out(2026, 12, 2, 1.61, "IOF IMPOSTO"),
		out(2026, 11, 1, 0, "TARIFA"), out(2026, 12, 1, 0, "TARIFA"),
		out(2026, 11, 1, 10, "123 456"), out(2026, 12, 1, 10, "123 456"),
	}
	flows := []domain.RecurringFlow{{Name: "Aluguel", Amount: 1300, Day: 10, StartMonth: day(2026, 1, 1), PayeeMatch: "irmao"}}
	got := SuggestFlows(moves, flows, map[string]bool{"OUT:spotify": true}, today)
	if len(got) != 1 || got[0].Key != "IN:pix recebido irmao" {
		t.Fatalf("got %+v", got)
	}
}

func TestSuggestFlowsOutlierAndLimit(t *testing.T) {
	today := day(2026, 12, 9)
	// Um mês fora do padrão (multa) não derruba a sugestão: conta os 2 meses parecidos e a mediana deles.
	moves := []domain.MoneyMovement{out(2026, 10, 5, 89.9, "CLARO"), out(2026, 11, 5, 250, "CLARO"), out(2026, 12, 5, 89.9, "CLARO")}
	got := SuggestFlows(moves, nil, nil, today)
	if len(got) != 1 || got[0].Months != 2 || got[0].Amount != 89.9 || !got[0].FirstMonth.Equal(day(2026, 10, 1)) {
		t.Fatalf("got %+v", got)
	}
	// No máximo 10 sugestões.
	moves = nil
	for n := range 12 {
		label := "CONTA " + string(rune('A'+n)) + "XYZ"
		moves = append(moves, out(2026, 11, 1, float64(10+n), label), out(2026, 12, 1, float64(10+n), label))
	}
	if got := SuggestFlows(moves, nil, nil, today); len(got) != suggestionMaxResults || got[0].Amount != 21 {
		t.Fatalf("limite: %d %+v", len(got), got[0])
	}
}
