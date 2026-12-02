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
