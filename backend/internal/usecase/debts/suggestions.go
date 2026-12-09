package debts

import (
	"math"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
)

// Regras das sugestões de recorrência (ver docs/regras-de-calculo.md).
const (
	SuggestionMonths     = 6    // meses olhados, contando o atual
	suggestionTolerance  = 0.15 // valor "parecido": até 15% (ou R$ 1) da mediana
	suggestionMinMonths  = 2    // em pelo menos 2 meses diferentes
	suggestionMaxPerMon  = 2    // mais que isso num mês é compra do dia a dia (mercado, Uber), não conta de todo mês
	suggestionMaxResults = 10
	// No cartão passa muita compra do dia a dia: assinatura é uma cobrança por mês, em pelo menos 3 meses, e as do cartão
	// têm a sua própria cota na lista (não empurram as da conta corrente para fora).
	cardMinMonths       = 3
	cardMaxPerMon       = 1
	cardMaxResults      = 6
	suggestionMinAmount = 5 // abaixo disso é tarifa e IOF de centavos, não conta de todo mês
)

// FlowSuggestion é uma transação de conta corrente que se repete com o mesmo nome e valor parecido em meses diferentes e
// ainda não é recorrência: o card de recorrências oferece "Criar" (formulário preenchido) ou "Dispensar".
type FlowSuggestion struct {
	Key        string // sentido + nome normalizado; é o que "Dispensar" grava
	In         bool
	Card       bool      // compra no cartão de crédito (assinatura); vira recorrência do cartão
	Label      string    // a descrição mais recente, como veio do banco
	PayeeMatch string    // trecho do nome que aparece em todas as vezes (vira o "nome no extrato")
	Amount     float64   // mediana dos valores parecidos
	Day        int       // dia do mês da mais recente
	Months     int       // em quantos meses apareceu com valor parecido
	FirstMonth time.Time // o 1º desses meses (a recorrência começa nele, e os meses já feitos contam)
	LastDate   time.Time
}

// SuggestionKey é a chave de uma sugestão: sentido + descrição sem acento, maiúscula, número nem pontuação (data, código e
// parcela mudam a cada mês).
func SuggestionKey(in bool, description string) string {
	return suggestionKey(in, false, description)
}

// suggestionKey: as compras do cartão têm chave própria ("CARD:"), separada das saídas da conta corrente.
func suggestionKey(in, card bool, description string) string {
	var b strings.Builder
	for _, r := range domain.Fold(description) {
		if unicode.IsLetter(r) {
			b.WriteRune(r)
		} else {
			b.WriteRune(' ')
		}
	}
	name := strings.Join(strings.Fields(b.String()), " ")
	if name == "" {
		return ""
	}
	switch {
	case card:
		return "CARD:" + name
	case in:
		return "IN:" + name
	}
	return "OUT:" + name
}

// SuggestFlows acha as sugestões em moves (contas correntes e compras do cartão, de SuggestionMonths meses até today): mesmo sentido, origem e chave,
// valor a até 15% da mediana (de R$ 5 para cima) em pelo menos 2 meses, no máximo 2 vezes por mês, a última neste mês ou no anterior. Fica de
// fora o que já casa com uma recorrência do mesmo sentido e origem (nome no extrato) e o que foi dispensado.
func SuggestFlows(moves []domain.MoneyMovement, flows []domain.RecurringFlow, dismissed map[string]bool, today time.Time) []FlowSuggestion {
	groups := map[string][]domain.MoneyMovement{}
	var order []string
	for _, m := range moves {
		key := suggestionKey(m.In, m.Card, m.Label)
		if key == "" || m.Amount <= 0 || dismissed[key] {
			continue
		}
		if _, ok := groups[key]; !ok {
			order = append(order, key)
		}
		groups[key] = append(groups[key], m)
	}
	recent := monthOf(today).AddDate(0, -1, 0)
	var out []FlowSuggestion
	for _, key := range order {
		g := groups[key]
		if s, ok := suggestionOf(key, g, flows, recent); ok {
			out = append(out, s)
		}
	}
	sort.SliceStable(out, func(a, b int) bool {
		if out[a].Card != out[b].Card {
			return !out[a].Card // as da conta corrente primeiro
		}
		if out[a].Months != out[b].Months {
			return out[a].Months > out[b].Months
		}
		return out[a].Amount > out[b].Amount
	})
	var kept []FlowSuggestion
	var bank, card int
	for _, s := range out {
		if s.Card && card < cardMaxResults {
			card++
			kept = append(kept, s)
		} else if !s.Card && bank < suggestionMaxResults {
			bank++
			kept = append(kept, s)
		}
	}
	return kept
}

func suggestionOf(key string, g []domain.MoneyMovement, flows []domain.RecurringFlow, recent time.Time) (FlowSuggestion, bool) {
	maxPerMonth, minMonths := suggestionMaxPerMon, suggestionMinMonths
	if g[0].Card {
		maxPerMonth, minMonths = cardMaxPerMon, cardMinMonths
	}
	perMonth := map[time.Time]int{}
	for _, m := range g {
		perMonth[monthOf(m.Date)]++
		if perMonth[monthOf(m.Date)] > maxPerMonth {
			return FlowSuggestion{}, false
		}
	}
	if len(perMonth) < minMonths {
		return FlowSuggestion{}, false
	}
	for _, f := range flows {
		for _, m := range g {
			if f.In == m.In && f.Card == m.Card && domain.MatchesPayee(m.Label, f.PayeeMatch) {
				return FlowSuggestion{}, false
			}
		}
	}
	amounts := make([]float64, len(g))
	for n, m := range g {
		amounts[n] = m.Amount
	}
	median := medianOf(amounts)
	tol := max(1, median*suggestionTolerance)
	var similar []domain.MoneyMovement
	months := map[time.Time]bool{}
	var values []float64
	for _, m := range g {
		if math.Abs(m.Amount-median) <= tol {
			similar = append(similar, m)
			months[monthOf(m.Date)] = true
			values = append(values, m.Amount)
		}
	}
	if len(months) < minMonths || median < suggestionMinAmount {
		return FlowSuggestion{}, false
	}
	sort.SliceStable(similar, func(a, b int) bool { return similar[a].Date.Before(similar[b].Date) })
	last := similar[len(similar)-1]
	if monthOf(last.Date).Before(recent) {
		return FlowSuggestion{}, false // parou de acontecer
	}
	labels := make([]string, len(similar))
	for n, m := range similar {
		labels[n] = m.Label
	}
	payee := commonPayee(labels)
	if payee == "" {
		return FlowSuggestion{}, false
	}
	return FlowSuggestion{
		Key: key, In: last.In, Card: last.Card, Label: last.Label, PayeeMatch: payee, Amount: round(medianOf(values)), Day: last.Date.Day(),
		Months: len(months), FirstMonth: monthOf(similar[0].Date), LastDate: last.Date,
	}, true
}

// commonPayee é o maior trecho de palavras seguidas, sem números, da descrição mais recente que aparece em todas as
// descrições (normalizadas com domain.Fold): "debito 04/11 padaria pao bom" e "debito 05/12 padaria pao bom" dão
// "padaria pao bom". É o "nome no extrato" que reconhece todas as vezes.
func commonPayee(labels []string) string {
	folded := make([]string, len(labels))
	for n, l := range labels {
		folded[n] = " " + domain.Fold(l) + " "
	}
	words := strings.Fields(domain.Fold(labels[len(labels)-1]))
	for size := len(words); size > 0; size-- {
		for start := 0; start+size <= len(words); start++ {
			part := words[start : start+size]
			if strings.ContainsFunc(strings.Join(part, ""), unicode.IsDigit) {
				continue
			}
			candidate := strings.Join(part, " ")
			if len([]rune(candidate)) < 3 {
				continue
			}
			all := true
			for _, f := range folded {
				if !strings.Contains(f, " "+candidate+" ") {
					all = false
					break
				}
			}
			if all {
				return candidate
			}
		}
	}
	return ""
}

func medianOf(v []float64) float64 {
	s := append([]float64(nil), v...)
	sort.Float64s(s)
	n := len(s)
	if n == 0 {
		return 0
	}
	if n%2 == 1 {
		return s[n/2]
	}
	return (s[n/2-1] + s[n/2]) / 2
}
