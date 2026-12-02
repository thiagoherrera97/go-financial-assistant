package domain

import (
	"time"

	"github.com/google/uuid"
)

// FixedState diz se uma conta (expenseKey) é conta fixa e por quê.
type FixedState string

const (
	FixedAuto FixedState = "AUTO" // detectada sozinha, sem correção manual
	FixedOn   FixedState = "ON"   // ligada à mão (regra FIXED)
	FixedOff  FixedState = "OFF"  // seria detectada, mas foi desligada à mão (regra VARIABLE)
)

// IsFixed: a conta conta como fixa (entra nas previsões).
func (s FixedState) IsFixed() bool { return s == FixedAuto || s == FixedOn }

// CardCharge é uma cobrança real de cartão de crédito (não parcela, não prevista pelo app).
type CardCharge struct {
	Key       string
	Label     string
	Category  string
	AccountID uuid.UUID
	Amount    float64
	Date      time.Time
}

// FixedCardBill é uma conta fixa que cai todo mês num cartão: o valor e o dia da cobrança mais recente.
type FixedCardBill struct {
	Key       string
	Label     string
	Category  string
	AccountID uuid.UUID
	Amount    float64
	Day       int
}

// FixedChargeTolerance: uma cobrança real da conta a até tantos dias da data prevista conta como a daquele mês, mesmo que
// tenha caído na fatura vizinha (o dia varia perto do fechamento).
const FixedChargeTolerance = 10

// FixedForecast é uma conta fixa prevista numa fatura futura do cartão.
type FixedForecast struct {
	Key       string
	Label     string
	Category  string
	AccountID uuid.UUID
	Amount    float64
	Date      time.Time
	BillDue   time.Time
}

// ExternalID identifica a previsão de forma estável entre as reconstruções (para notas e classificação voltarem).
func (f FixedForecast) ExternalID() string {
	return "finassist:fixed:" + f.AccountID.String() + ":" + f.Key + ":" + f.Date.Format("2006-01")
}

// ChargedNear: real tem uma cobrança da conta key a até FixedChargeTolerance dias de date.
func ChargedNear(real []CardCharge, key string, date time.Time) bool {
	for _, c := range real {
		if c.Key != key {
			continue
		}
		d := c.Date.Sub(date).Hours() / 24
		if d >= -FixedChargeTolerance && d <= FixedChargeTolerance {
			return true
		}
	}
	return false
}

// ForecastFixedBills prevê cada conta fixa do cartão nos meses a partir do de today: no dia dela (o último dia nos meses
// mais curtos), na fatura em que essa data cairia, até o horizonte do cartão. Pula a data que já passou e o mês que já
// tem a cobrança real. Cartão fora de dueDay (sem vencimento ou parado) não ganha previsão.
func ForecastFixedBills(bills []FixedCardBill, real []CardCharge, dueDay, closeDays map[uuid.UUID]int, horizon map[uuid.UUID]time.Time, today time.Time) []FixedForecast {
	var out []FixedForecast
	for _, b := range bills {
		due, ok := dueDay[b.AccountID]
		if !ok {
			continue
		}
		for m := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC); ; m = m.AddDate(0, 1, 0) {
			date := cardDueIn(m, b.Day)
			bill := CardBillDue(date, due, closeDays[b.AccountID])
			if bill.After(horizon[b.AccountID]) {
				break
			}
			if date.Before(today) || ChargedNear(real, b.Key, date) {
				continue
			}
			out = append(out, FixedForecast{Key: b.Key, Label: b.Label, Category: b.Category, AccountID: b.AccountID, Amount: b.Amount, Date: date, BillDue: bill})
		}
	}
	return out
}
