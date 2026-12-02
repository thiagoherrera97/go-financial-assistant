package ports

import (
	"context"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/google/uuid"
)

type PaymentSummary struct {
	Category string
	Total    float64
}

type PaymentDetail struct {
	Description       *string
	Category          string
	PaymentMethod     string
	Amount            float64
	Status            string
	PurchaseType      string
	PurchaseKind      string // "EXPENSE", "INCOME" ou "TRANSFER"
	TransferDirection string // "IN", "OUT" ou "" para não-TRANSFER
	InstallmentNumber *int
	DueDate           *time.Time
	ReferenceMonth    *time.Time
	CreatedAt         time.Time
}

// LedgerStore guarda e consulta os lançamentos (compras e pagamentos).
type LedgerStore interface {
	Save(ctx context.Context, purchase *domain.Purchase, payments []domain.Payment) error
	FindActiveRecurring(ctx context.Context) ([]domain.Purchase, error)
	FindByDescription(ctx context.Context, description string) ([]domain.Purchase, error)
	Update(ctx context.Context, purchase *domain.Purchase) error
	SavePayment(ctx context.Context, payment *domain.Payment) error
	// SaveRecurringPaymentIfMissing grava o pagamento da recorrente no mês de payment.ReferenceMonth só se ela ainda está
	// ativa e o mês não tem nenhum pagamento dela (de qualquer status, inclusive CANCELLED). A checagem e o insert são
	// atômicos (trava na linha da recorrente). Devolve se gravou.
	SaveRecurringPaymentIfMissing(ctx context.Context, payment *domain.Payment) (bool, error)
	FindPaymentsByMonth(ctx context.Context, month time.Time) ([]PaymentSummary, error)
	FindPaymentDetailsByMonth(ctx context.Context, month time.Time) ([]PaymentDetail, error)
	FindIncomeTotalByMonth(ctx context.Context, month time.Time) (float64, error)
	FindTransferNetByMonth(ctx context.Context, month time.Time) (applied float64, redeemed float64, err error)
	ExistsPaymentByDateAndAmount(ctx context.Context, date time.Time, amount float64) (bool, error)
}

// ExternalStore guarda o que vem do Open Finance: contas, instituições, investimentos e as transações sincronizadas.
type ExternalStore interface {
	// UpsertAccount cria ou atualiza a conta e devolve seu ID interno.
	UpsertAccount(ctx context.Context, account ExternalAccount) (uuid.UUID, error)
	// UpsertInstitution cria ou atualiza a instituição do item e devolve seu ID interno. needsLogo
	// diz se vale buscar o logo agora (nunca buscado, buscado há mais de 30 dias ou falha antiga).
	UpsertInstitution(ctx context.Context, itemID string, inst ExternalInstitution) (id uuid.UUID, needsLogo bool, err error)
	// SaveInstitutionLogo guarda o logo; data nil só registra a tentativa (mantém o logo anterior).
	SaveInstitutionLogo(ctx context.Context, id uuid.UUID, data []byte, mime string) error
	// RefreshExternal informa se a transação já foi sincronizada. Se sim, vincula a conta de
	// origem (quando ainda não tinha, pois foi sincronizada antes da tabela de contas) e promove
	// a categoria de um lançamento que estava em OTHER (regras novas de classificação). Parcelas de cartão
	// também têm a data corrigida para o mês da fatura (sincronizadas antes dessa correção estavam na data da compra).
	RefreshExternal(ctx context.Context, tx ExternalTransaction, accountID uuid.UUID) (bool, error)
	// RecategorizeExternalOther reclassifica despesas externas (com external_id) que estão em OTHER, lendo a categoria
	// do Pluggy gravada em raw_input ("[open finance: X | ...]") e comparando por igualdade (minúsculas) com mapping.
	// Respeita category_rules, é idempotente e altera só a coluna category. Devolve quantas linhas mudaram.
	RecategorizeExternalOther(ctx context.Context, mapping map[string]domain.Category) (int64, error)
	// SaveInvestments grava as posições do item e o saldo de hoje; posições do item que não
	// vieram na lista (resgatadas) ficam inativas com saldo zero a partir de hoje.
	SaveInvestments(ctx context.Context, itemID string, positions []ExternalInvestment, day time.Time) error
	// ReconcileExternal liga a transação a um lançamento manual equivalente ainda não conciliado.
	ReconcileExternal(ctx context.Context, tx ExternalTransaction, accountID uuid.UUID) (bool, error)
	SaveExternal(ctx context.Context, purchase *domain.Purchase, payment *domain.Payment) error
	// RecomputeCardBills calcula o vencimento da fatura (o mês em que a compra conta) das despesas nos cartões com
	// vencimento conhecido; o fechamento é o do banco ou closeDaysBefore dias antes do vencimento. Idempotente; devolve
	// quantas linhas mudaram.
	RecomputeCardBills(ctx context.Context, closeDaysBefore int) (int64, error)
	// SaveCardBills grava as faturas fechadas do cartão (accountID interno) informadas pelo banco.
	SaveCardBills(ctx context.Context, accountID uuid.UUID, bills []ExternalBill) error
	// RebuildCardForecasts refaz as parcelas previstas, as contas fixas previstas (fixed, com as cobranças reais delas em
	// real) e o ajuste "não detalhado" das faturas fechadas. Devolve quantas previstas e quantos ajustes criou.
	RebuildCardForecasts(ctx context.Context, closeDaysBefore int, today time.Time, fixed []domain.FixedCardBill, real []domain.CardCharge) (forecasts, adjustments int, err error)
	// ReclassifyOwnMoves trata como dinheiro seu mudando de lugar a caixinha (vira aplicação e resgate) e o pagamento, por
	// uma conta, da fatura de um cartão seu (cancelado); e devolve ao gasto o pagamento que o banco classificou como
	// aplicação ("Pagamento com Pix ... FIDC"). Devolve quantos de cada.
	ReclassifyOwnMoves(ctx context.Context) (savings, cardPayments, fundPayments int64, err error)
	// CancelRefundedCharges cancela o par cobrança e estorno que cai na mesma fatura (ou no mesmo ciclo, fora do cartão).
	// Devolve quantos lançamentos cancelou.
	CancelRefundedCharges(ctx context.Context) (int64, error)
	// ApplyPendingNotes coloca as notas mandadas pelo chat antes da transação chegar nas transações que chegaram.
	ApplyPendingNotes(ctx context.Context) (int, error)
}

// PurchaseRepository é o armazenamento completo dos lançamentos; quem usa só uma parte deve pedir LedgerStore ou ExternalStore.
type PurchaseRepository interface {
	LedgerStore
	ExternalStore
}
