package ports

import (
	"github.com/google/uuid"

	"context"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
)

// BudgetReader lê e grava o que a tela de orçamento precisa.
type BudgetReader interface {
	// ExpenseKeyMonths devolve as despesas agrupadas por conta e mês, de from a to (primeiros dias dos meses).
	ExpenseKeyMonths(ctx context.Context, from, to time.Time) ([]domain.ExpenseKeyMonth, error)
	// ExpenseRules devolve as correções manuais (chave -> FIXED ou VARIABLE).
	ExpenseRules(ctx context.Context) (map[string]domain.ExpenseClass, error)
	// CardCharges devolve as cobranças reais de cartão desde from (sem parcelas) e a data da cobrança mais recente de cada
	// conta em qualquer conta.
	CardCharges(ctx context.Context, from time.Time) ([]domain.CardCharge, map[string]time.Time, error)
	// IncomePayments devolve cada entrada de renda de from a to (primeiros dias dos meses).
	IncomePayments(ctx context.Context, from, to time.Time) ([]domain.IncomePayment, error)
	// MonthLines devolve os lançamentos (não cancelados) do mês, pelo mesmo critério de mês das outras telas.
	MonthLines(ctx context.Context, month time.Time) ([]domain.MonthLine, error)
	// SalaryCredits devolve os créditos de salário (entradas na categoria Salário) com data de from a to (dias, inclusive).
	SalaryCredits(ctx context.Context, from, to time.Time) ([]domain.SalaryCredit, error)
	// KnownInstallments soma, por mês (de from a to), as parcelas já cadastradas de compras parceladas.
	KnownInstallments(ctx context.Context, from, to time.Time) (map[time.Time]float64, error)
	// SetExpenseRule grava a correção manual; class vazio apaga e volta à detecção automática.
	SetExpenseRule(ctx context.Context, key string, class domain.ExpenseClass) error
}

// SalaryDecisionStore grava o que a pessoa disse que um crédito de salário é. Os créditos já voltam com a decisão em
// BudgetReader.SalaryCredits.
type SalaryDecisionStore interface {
	// DecideSalary grava (ou troca) a decisão sobre o pagamento; domain.ErrSalaryCreditNotFound se ele não é um crédito de
	// salário. month e day só valem para MONTH e PART.
	DecideSalary(ctx context.Context, paymentID uuid.UUID, kind domain.SalaryKind, month *time.Time, day int) error
	// UndoSalaryDecision apaga a decisão; o app volta a decidir pelo valor e pela data.
	UndoSalaryDecision(ctx context.Context, paymentID uuid.UUID) error
}
