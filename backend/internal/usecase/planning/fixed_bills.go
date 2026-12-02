package planning

import (
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
)

// FixedStates diz, por conta, se ela é conta fixa: a mesma decisão do Orçamento (detecção de BuildBudget sem regras)
// com a correção manual por cima. Contas que não são nem foram desligadas ficam fora do mapa.
func FixedStates(rows []domain.ExpenseKeyMonth, rules map[string]domain.ExpenseClass, from, to time.Time) map[string]domain.FixedState {
	detected := BuildBudget(rows, nil, from, to).Classes
	out := map[string]domain.FixedState{}
	for key, class := range detected {
		switch rules[key] {
		case domain.ClassFixed:
			out[key] = domain.FixedOn
		case domain.ClassVariable:
			if class == domain.ClassFixed {
				out[key] = domain.FixedOff
			}
		default:
			if class == domain.ClassFixed {
				out[key] = domain.FixedAuto
			}
		}
	}
	return out
}

// CardFixedBills escolhe as contas fixas que caem todo mês no cartão: fixas (AUTO ou ON), com a cobrança mais recente
// num cartão (lastCharge é a data da mais recente em qualquer conta) e com cobrança de cartão em cada um dos 2 meses
// fechados antes do mês de today. Só mensais: assinatura anual ou que parou não entra.
func CardFixedBills(states map[string]domain.FixedState, charges []domain.CardCharge, lastCharge map[string]time.Time, today time.Time) []domain.FixedCardBill {
	thisMonth := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	prev1, prev2 := thisMonth.AddDate(0, -1, 0), thisMonth.AddDate(0, -2, 0)

	type acc struct {
		latest   domain.CardCharge
		in1, in2 bool
	}
	byKey := map[string]*acc{}
	var order []string
	for _, c := range charges {
		a := byKey[c.Key]
		if a == nil {
			a = &acc{latest: c}
			byKey[c.Key] = a
			order = append(order, c.Key)
		} else if c.Date.After(a.latest.Date) {
			a.latest = c
		}
		m := time.Date(c.Date.Year(), c.Date.Month(), 1, 0, 0, 0, 0, time.UTC)
		a.in1 = a.in1 || m.Equal(prev1)
		a.in2 = a.in2 || m.Equal(prev2)
	}

	var out []domain.FixedCardBill
	for _, key := range order {
		a := byKey[key]
		if !states[key].IsFixed() || !a.in1 || !a.in2 || lastCharge[key].After(a.latest.Date) {
			continue
		}
		c := a.latest
		out = append(out, domain.FixedCardBill{Key: key, Label: c.Label, Category: c.Category, AccountID: c.AccountID, Amount: c.Amount, Day: c.Date.Day()})
	}
	return out
}
