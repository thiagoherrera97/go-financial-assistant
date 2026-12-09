package debts

import (
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
)

// flowTolerance: a transação conta para o mês se o valor bate com o do mês com até 2% (ou R$ 1) de diferença. Quando ela é
// a única com aquele nome no mês, vale até flowLooseTolerance (conta que varia, como seguro e luz).
const (
	flowTolerance      = 0.02
	flowLooseTolerance = 0.35
)

// FlowAmount é o valor da recorrência no mês de month; ok falso antes do início ou depois da última vez.
func FlowAmount(f domain.RecurringFlow, month time.Time) (amount float64, ok bool) {
	idx := domain.MonthsBetween(f.StartMonth, month)
	if idx < 0 || f.Installments > 0 && idx >= f.Installments {
		return 0, false
	}
	amount = f.Amount + f.Step*float64(idx)
	if f.MaxAmount > 0 {
		amount = min(amount, f.MaxAmount)
	}
	return round(amount), true
}

// FlowView é a situação de uma recorrência.
type FlowView struct {
	Done          int // meses, do início até este, em que a transação foi reconhecida
	Total         int // vezes no total (0 = sem fim)
	ThisMonth     float64
	Active        bool // vale neste mês
	ThisMonthDone bool
	NextDate      *time.Time
	NextAmount    float64
	Remaining     float64 // com número de vezes: soma do que falta; sem fim: 0
	Ended         bool
	Matches       []domain.MoneyMovement // transações reconhecidas, da mais recente à mais antiga
	Months        []FlowMonth            // os últimos flowRecentMonths meses que valem, até este, do mais antigo ao mais novo
	done          map[time.Time]bool
}

// FlowMonth é um mês recente da recorrência: feito (transação reconhecida ou marca à mão) ou em aberto.
type FlowMonth struct {
	Month  time.Time
	Amount float64
	Done   bool
	Manual bool // marcado à mão ("Já paguei" / "Já recebi")
}

// flowRecentMonths: quantos meses, até o atual, a tela mostra para marcar à mão.
const flowRecentMonths = 12

// MonthDone diz se o mês (qualquer dia dele) da recorrência já foi feito: transação reconhecida, parte de um pagamento de
// vários meses ou marca à mão.
func (v FlowView) MonthDone(t time.Time) bool { return v.done[monthOf(t)] }

func monthOf(t time.Time) time.Time { return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC) }

func flowTol(want float64) float64 { return max(1, want*flowTolerance) }

// isBundle: a transação vale pelo menos dois meses da recorrência (pagamento de vários meses de uma vez). Compara com o
// menor valor mensal, o do 1º mês (o valor só sobe), para que 400 + 500 de uma recorrência que cresce também conte.
func isBundle(f domain.RecurringFlow, m domain.MoneyMovement) bool {
	return f.Amount > 0 && m.Amount >= 2*f.Amount-flowTol(f.Amount)
}

// claimedByOther: o nome da transação casa com outra recorrência do mesmo sentido.
func claimedByOther(m domain.MoneyMovement, f domain.RecurringFlow, others []domain.RecurringFlow) bool {
	for _, g := range others {
		if g.ID != f.ID && g.In == m.In && g.Card == f.Card && domain.MatchesPayee(m.Label, g.PayeeMatch) {
			return true
		}
	}
	return false
}

// bundleLeftover: quanto pode sobrar de um pagamento de vários meses depois de fechar os meses inteiros (5% ou R$ 1).
// Sobra maior quer dizer que o valor não é a soma de meses da recorrência (outro acerto com a mesma pessoa), e aí ele não
// conta.
func bundleLeftover(amount float64) float64 { return max(1, amount*0.05) }

// settleBundle reparte o valor de um pagamento de vários meses pelos meses em aberto: primeiro o mês do próprio pagamento,
// depois do mais antigo ao mais novo desde o início da recorrência (paga os atrasados e adianta os próximos). Um mês só
// conta inteiro, e o valor tem que fechar meses inteiros (sobra até bundleLeftover); se não fecha, nenhum mês conta.
// Devolve quantos meses fechou.
func settleBundle(f domain.RecurringFlow, m domain.MoneyMovement, done map[time.Time]bool) int {
	amount := m.Amount
	var closed []time.Time
	take := func(month time.Time) bool {
		want, ok := FlowAmount(f, month)
		if !ok || done[month] || slices.Contains(closed, month) {
			return true
		}
		if amount < want-flowTol(want) {
			return false
		}
		closed = append(closed, month)
		amount -= want
		return true
	}
	take(monthOf(m.Date))
	for month, i := monthOf(f.StartMonth), 0; i < 240; month, i = month.AddDate(0, 1, 0), i+1 {
		if f.Installments > 0 && domain.MonthsBetween(f.StartMonth, month) >= f.Installments {
			break
		}
		if !take(month) {
			break
		}
	}
	if len(closed) == 0 || amount > bundleLeftover(m.Amount) {
		return 0
	}
	for _, month := range closed {
		done[month] = true
	}
	return len(closed)
}

// FlowStatus é FlowStatusAmong sem outras recorrências cadastradas.
func FlowStatus(f domain.RecurringFlow, moves []domain.MoneyMovement, today time.Time) FlowView {
	return FlowStatusAmong(f, nil, moves, today)
}

// FlowStatusAmong reconhece, em moves, as transações da recorrência: mesmo sentido, nome em PayeeMatch (já filtrado pelo
// banco) e valor do mês. Cada mês conta uma vez. Os meses marcados à mão (f.Settled) já contam como feitos; um pagamento
// que vale dois meses ou mais e não casou com um mês só é repartido pelos meses em aberto (settleBundle), mas só quando o
// nome dele não casa com nenhuma das outras recorrências (others): com duas recorrências da mesma pessoa não dá para saber
// de qual delas é o valor, e um pagamento não pode contar para as duas.
func FlowStatusAmong(f domain.RecurringFlow, others []domain.RecurringFlow, moves []domain.MoneyMovement, today time.Time) FlowView {
	v := FlowView{Total: f.Installments}
	current := monthOf(today)
	done := map[time.Time]bool{}
	manual := map[time.Time]bool{}
	for _, t := range f.Settled {
		if m := monthOf(t); !done[m] {
			if _, ok := FlowAmount(f, m); ok {
				done[m], manual[m] = true, true
			}
		}
	}
	var mine []domain.MoneyMovement
	perMonth := map[time.Time]int{}
	for _, m := range moves {
		if m.In == f.In && domain.MatchesPayee(m.Label, f.PayeeMatch) {
			mine = append(mine, m)
			if !isBundle(f, m) {
				perMonth[monthOf(m.Date)]++
			}
		}
	}
	used := make([]bool, len(mine))
	for n, m := range mine {
		month := monthOf(m.Date)
		want, ok := FlowAmount(f, month)
		tol := flowTol(want)
		if perMonth[month] == 1 {
			tol = max(tol, want*flowLooseTolerance)
		}
		if !ok || done[month] || math.Abs(m.Amount-want) > tol {
			continue
		}
		done[month], used[n] = true, true
	}
	// Depois dos meses avulsos, os pagamentos de vários meses de uma vez, na ordem em que chegaram.
	for n, m := range mine {
		if !used[n] && isBundle(f, m) && !claimedByOther(m, f, others) && settleBundle(f, m, done) > 0 {
			used[n] = true
		}
	}
	for n, m := range mine {
		if used[n] {
			v.Matches = append([]domain.MoneyMovement{m}, v.Matches...)
		}
	}
	v.done = done
	for m := current.AddDate(0, 1-flowRecentMonths, 0); !m.After(current); m = m.AddDate(0, 1, 0) {
		if amount, ok := FlowAmount(f, m); ok {
			v.Months = append(v.Months, FlowMonth{Month: m, Amount: amount, Done: done[m], Manual: manual[m]})
		}
	}
	for m := monthOf(f.StartMonth); !m.After(current); m = m.AddDate(0, 1, 0) {
		if _, ok := FlowAmount(f, m); ok && done[m] {
			v.Done++
		}
	}
	v.ThisMonth, v.Active = FlowAmount(f, current)
	v.ThisMonthDone = done[current]
	for m, n := current, 0; n < 240; m, n = m.AddDate(0, 1, 0), n+1 {
		amount, ok := FlowAmount(f, m)
		if !ok {
			if f.Installments > 0 && domain.MonthsBetween(f.StartMonth, m) >= f.Installments {
				break
			}
			continue
		}
		if done[m] {
			continue
		}
		if v.NextDate == nil {
			d := domain.DebtDueIn(m, f.Day)
			v.NextDate, v.NextAmount = &d, amount
		}
		if f.Installments == 0 {
			break
		}
	}
	if f.Installments > 0 {
		for i := 0; i < f.Installments; i++ {
			m := monthOf(f.StartMonth).AddDate(0, i, 0)
			if amount, _ := FlowAmount(f, m); !done[m] {
				v.Remaining += amount
			}
		}
		v.Remaining = round(v.Remaining)
		v.Ended = v.NextDate == nil
	}
	return v
}

// FlowLines são as ocorrências da recorrência de hoje até until, para a previsão: entrada positiva, saída negativa. A do
// mês atual que já aconteceu fica de fora, como os meses já pagos adiantados (vários de uma vez ou à mão); a que já passou
// do dia e não apareceu entra hoje, como atrasada.
func FlowLines(f domain.RecurringFlow, v FlowView, today, until time.Time) []Line {
	var out []Line
	today = civil(today)
	for m := monthOf(today); !m.After(until); m = m.AddDate(0, 1, 0) {
		amount, ok := FlowAmount(f, m)
		if !ok || m.Equal(monthOf(today)) && v.ThisMonthDone || v.MonthDone(m) {
			continue
		}
		date := domain.DebtDueIn(m, f.Day)
		label := f.Name
		if f.Party != "" {
			label += " (" + f.Party + ")"
		}
		if date.Before(today) {
			date, label = today, label+" · atrasada"
		}
		if date.After(until) {
			continue
		}
		if f.Installments > 0 {
			label += fmt.Sprintf(" · %d/%d", domain.MonthsBetween(f.StartMonth, m)+1, f.Installments)
		}
		if !f.In {
			amount = -amount
		}
		d := date
		out = append(out, Line{Label: label, Amount: amount, Date: &d})
	}
	return out
}
