package openfinance

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain/ports"
	"github.com/google/uuid"
)

var (
	ErrSyncInProgress = errors.New("já existe uma sincronização em andamento")
	ErrNotConfigured  = errors.New("o Open Finance não está configurado")
)

type SyncResult struct {
	Inserted   int // lançamentos novos
	Reconciled int // casados com um lançamento manual equivalente
	Existing   int // já sincronizados antes
	Positions  int // posições de investimento atualizadas
}

// SyncOpenFinance copia as transações do Open Finance para o banco. É idempotente: o ID da
// origem é único, então reexecutar (ou sobrepor a janela de datas) nunca duplica.
type SyncOpenFinance struct {
	repo         ports.ExternalStore
	provider     ports.OpenFinanceProvider
	itemIDs      []string
	lookbackDays int
	logger       *slog.Logger
	categories   map[string]domain.Category // categoria do Pluggy (minúscula) -> categoria do app, para reclassificar Outros
	logos        ports.LogoFetcher          // opcional: sem ele, o painel usa o monograma
	clock        domain.Clock
	loc          *time.Location // fuso do dono: o dia do saldo dos investimentos (nil = UTC)
	closeDays    int            // dias entre o fechamento e o vencimento da fatura, quando o banco não informa
	fixedBills   FixedBillsFunc // opcional: contas fixas do cartão a prever nas faturas futuras
	mu           sync.Mutex
	cfgMu        sync.RWMutex
}

// FixedBillsFunc devolve as contas fixas do cartão e as cobranças reais delas (Insights.FixedCardBills).
type FixedBillsFunc func(ctx context.Context, today time.Time) ([]domain.FixedCardBill, []domain.CardCharge, error)

// SetFixedBills liga a previsão das contas fixas do cartão nas faturas futuras. Sem ela, só as parcelas são previstas.
func (s *SyncOpenFinance) SetFixedBills(f FixedBillsFunc) {
	s.cfgMu.Lock()
	s.fixedBills = f
	s.cfgMu.Unlock()
}

// SetCardCloseDays define quantos dias antes do vencimento a fatura fecha (quando o banco não informa o fechamento).
// Valores fora de 1 a 27 usam o padrão.
func (s *SyncOpenFinance) SetCardCloseDays(days int) {
	if days < 1 || days > 27 {
		days = domain.DefaultCardCloseDaysBeforeDue
	}
	s.cfgMu.Lock()
	s.closeDays = days
	s.cfgMu.Unlock()
}

// RecomputeCardBills recalcula o mês da fatura das compras no cartão (depois de mudar o fechamento, por exemplo).
func (s *SyncOpenFinance) RecomputeCardBills(ctx context.Context) error {
	s.cfgMu.RLock()
	days, fixedBills := s.closeDays, s.fixedBills
	s.cfgMu.RUnlock()
	if days == 0 {
		days = domain.DefaultCardCloseDaysBeforeDue
	}
	n, err := s.repo.RecomputeCardBills(ctx, days)
	if err != nil {
		return err
	}
	if n > 0 {
		// Só a contagem vai para o log.
		s.logger.Info("fatura das compras no cartão recalculada", "count", n, "close_days_before_due", days)
	}
	// Depende da fatura de cada compra: só agora dá para saber se cobrança e estorno caem na mesma.
	if n, err := s.repo.CancelRefundedCharges(ctx); err != nil {
		return err
	} else if n > 0 {
		s.logger.Info("cobranças estornadas na mesma fatura escondidas", "count", n)
	}
	today := s.today()
	day := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
	var fixed []domain.FixedCardBill
	var real []domain.CardCharge
	if fixedBills != nil {
		if fixed, real, err = fixedBills(ctx, day); err != nil {
			return err
		}
	}
	forecasts, adjustments, err := s.repo.RebuildCardForecasts(ctx, days, day, fixed, real)
	if err != nil {
		return err
	}
	s.logger.Info("parcelas previstas e ajustes de fatura refeitos", "forecasts", forecasts, "bill_adjustments", adjustments)
	return nil
}

// SetConfig troca os bancos e a janela de datas com o app rodando (página de configurações).
func (s *SyncOpenFinance) SetConfig(itemIDs []string, lookbackDays int) {
	s.cfgMu.Lock()
	s.itemIDs, s.lookbackDays = itemIDs, lookbackDays
	s.cfgMu.Unlock()
}

// SetCategoryMapping liga a reclassificação, ao fim da sincronização, das despesas do banco que estão em Outros
// (inclusive as mais antigas que a janela de datas). Sem o mapa, ela não roda.
func (s *SyncOpenFinance) SetCategoryMapping(m map[string]domain.Category) { s.categories = m }

// SetClock troca o relógio (testes).
func (s *SyncOpenFinance) SetClock(c domain.Clock) { s.clock = c }

// SetLocation define o fuso do dono (DIGEST_TIMEZONE). O saldo dos investimentos é gravado no dia civil dele: uma sincronização
// às 22h do último dia do mês, em Brasília, é 01h UTC do dia seguinte e entraria no mês errado. nil mantém UTC.
func (s *SyncOpenFinance) SetLocation(loc *time.Location) { s.loc = loc }

// today é o instante atual no fuso do dono; o dia civil dele é o que o repositório grava.
func (s *SyncOpenFinance) today() time.Time {
	if s.loc == nil {
		return s.clock.Now().UTC()
	}
	return s.clock.Now().In(s.loc)
}

// SetLogoFetcher liga o cache de logos dos bancos.
func (s *SyncOpenFinance) SetLogoFetcher(f ports.LogoFetcher) { s.logos = f }

func NewSyncOpenFinance(repo ports.ExternalStore, provider ports.OpenFinanceProvider, itemIDs []string, lookbackDays int, logger *slog.Logger) *SyncOpenFinance {
	return &SyncOpenFinance{repo: repo, provider: provider, itemIDs: itemIDs, lookbackDays: lookbackDays, logger: logger, clock: domain.SystemClock{}}
}

// Sync processa todos os itens. A falha de um item (ou de uma transação) não impede os
// demais; os erros são reunidos no retorno junto com o que foi possível sincronizar.
func (s *SyncOpenFinance) Sync(ctx context.Context) (SyncResult, error) {
	if !s.mu.TryLock() {
		return SyncResult{}, ErrSyncInProgress
	}
	defer s.mu.Unlock()

	s.cfgMu.RLock()
	itemIDs, lookbackDays := s.itemIDs, s.lookbackDays
	s.cfgMu.RUnlock()
	if len(itemIDs) == 0 {
		return SyncResult{}, ErrNotConfigured
	}
	from := s.clock.Now().UTC().AddDate(0, 0, -lookbackDays)

	var result SyncResult
	var errs []error
	for _, itemID := range itemIDs {
		s.syncInvestments(ctx, itemID, &result)

		data, err := s.provider.FetchItem(ctx, itemID, from)
		if err != nil {
			errs = append(errs, fmt.Errorf("item %s: %w", itemID, err))
			continue
		}

		institutionID := s.syncInstitution(ctx, itemID, data.Institution)

		accountIDs := make(map[string]uuid.UUID, len(data.Accounts))
		for _, acc := range data.Accounts {
			acc.InstitutionID = institutionID
			id, err := s.repo.UpsertAccount(ctx, acc)
			if err != nil {
				s.logger.Error("erro ao salvar conta", "account_id", acc.ID, "error", err)
				errs = append(errs, err)
				continue
			}
			accountIDs[acc.ID] = id
		}
		s.saveBills(ctx, data, accountIDs)

		for _, tx := range data.Transactions {
			accountID, ok := accountIDs[tx.AccountID]
			if !ok {
				errs = append(errs, fmt.Errorf("transação %s sem conta salva", tx.ID))
				continue
			}
			if err := s.syncOne(ctx, tx, accountID, &result); err != nil {
				s.logger.Error("erro ao sincronizar transação", "external_id", tx.ID, "error", err)
				errs = append(errs, err)
			}
		}
	}
	if n, err := s.repo.ApplyPendingNotes(ctx); err != nil {
		s.logger.Error("erro ao aplicar notas pendentes", "error", err)
		errs = append(errs, err)
	} else if n > 0 {
		s.logger.Info("notas pendentes aplicadas", "count", n)
	}
	if savings, cardPayments, fundPayments, err := s.repo.ReclassifyOwnMoves(ctx); err != nil {
		s.logger.Error("erro ao reclassificar movimentações entre contas suas", "error", err)
		errs = append(errs, err)
	} else if savings+cardPayments+fundPayments > 0 {
		s.logger.Info("movimentações reclassificadas", "savings_box", savings, "own_card_payments", cardPayments, "payments_as_expense", fundPayments)
	}
	if err := s.RecomputeCardBills(ctx); err != nil {
		s.logger.Error("erro ao calcular a fatura das compras no cartão", "error", err)
		errs = append(errs, err)
	}
	if len(s.categories) > 0 {
		// Só a contagem vai para o log: nunca descrições ou valores.
		n, err := s.repo.RecategorizeExternalOther(ctx, s.categories)
		if err != nil {
			s.logger.Error("erro ao reclassificar despesas em Outros", "error", err)
			errs = append(errs, err)
		} else if n > 0 {
			s.logger.Info("despesas reclassificadas de Outros", "count", n)
		}
	}
	return result, errors.Join(errs...)
}

// saveBills grava as faturas fechadas dos cartões. Nem todo conector oferece faturas: sem elas, só não há ajuste de
// fatura, e isso não conta como falha da sincronização.
func (s *SyncOpenFinance) saveBills(ctx context.Context, data ports.ItemData, accountIDs map[string]uuid.UUID) {
	if data.BillsErr != nil {
		s.logger.Warn("faturas do cartão não lidas", "error", data.BillsErr)
	}
	byAccount := map[string][]ports.ExternalBill{}
	for _, b := range data.Bills {
		byAccount[b.AccountID] = append(byAccount[b.AccountID], b)
	}
	for ext, bills := range byAccount {
		id, ok := accountIDs[ext]
		if !ok {
			continue
		}
		if err := s.repo.SaveCardBills(ctx, id, bills); err != nil {
			s.logger.Error("erro ao salvar faturas do cartão", "error", err)
			continue
		}
		s.logger.Info("faturas do cartão lidas", "count", len(bills))
	}
}

// syncInstitution grava o banco do item e, quando preciso, busca o logo. É só enfeite: qualquer
// falha aqui (inclusive de um imageUrl malicioso) é registrada e a sincronização segue sem logo.
func (s *SyncOpenFinance) syncInstitution(ctx context.Context, itemID string, inst *ports.ExternalInstitution) *uuid.UUID {
	if inst == nil {
		return nil
	}
	id, needsLogo, err := s.repo.UpsertInstitution(ctx, itemID, *inst)
	if err != nil {
		s.logger.Error("erro ao salvar instituição", "error", err)
		return nil
	}
	if needsLogo && s.logos != nil && inst.ImageURL != "" {
		data, mime, err := s.logos.Fetch(ctx, inst.ImageURL)
		if err != nil {
			// Só o erro: a URL é de terceiros e não deve ir para o log.
			s.logger.Warn("logo da instituição não baixado", "institution", inst.Name, "error", err)
			data, mime = nil, ""
		}
		if err := s.repo.SaveInstitutionLogo(ctx, id, data, mime); err != nil {
			s.logger.Error("erro ao salvar logo", "error", err)
		}
	}
	return &id
}

// syncInvestments atualiza as posições do item. É independente das transações: um item pode
// não ter investimentos (ou o Pluggy não os oferecer), e isso não deve contar como falha.
func (s *SyncOpenFinance) syncInvestments(ctx context.Context, itemID string, result *SyncResult) {
	positions, err := s.provider.FetchInvestments(ctx, itemID)
	if err != nil {
		s.logger.Warn("investimentos não sincronizados", "error", err)
		return
	}
	if err := s.repo.SaveInvestments(ctx, itemID, positions, s.today()); err != nil {
		s.logger.Error("erro ao salvar investimentos", "error", err)
		return
	}
	result.Positions += len(positions)

	// Mostra se o banco entrega as movimentações, de que depende a estimativa do histórico.
	var withMovements, failed, total int
	for _, p := range positions {
		total += len(p.Movements)
		if len(p.Movements) > 0 {
			withMovements++
		}
		if p.MovementsFailed {
			failed++
		}
	}
	s.logger.Info("investimentos sincronizados", "positions", len(positions), "with_movements", withMovements, "movements", total, "movements_failed", failed)
}

func (s *SyncOpenFinance) syncOne(ctx context.Context, tx ports.ExternalTransaction, accountID uuid.UUID, result *SyncResult) error {
	exists, err := s.repo.RefreshExternal(ctx, tx, accountID)
	if err != nil {
		return err
	}
	if exists {
		result.Existing++
		return nil
	}

	// Estorno não casa com lançamento manual (que é sempre positivo).
	if !tx.Refund {
		reconciled, err := s.repo.ReconcileExternal(ctx, tx, accountID)
		if err != nil {
			return err
		}
		if reconciled {
			result.Reconciled++
			return nil
		}
	}

	purchase, err := newPurchaseFromExternal(tx)
	if err != nil {
		return fmt.Errorf("transação externa inválida: %w", err)
	}

	payment := domain.NewPayment(purchase.ID, purchase.TotalAmount, domain.PaymentStatusPaid)
	payment.DueDate, payment.PaidAt, payment.ExternalID, payment.AccountID = &tx.Date, &tx.Date, &tx.ID, &accountID
	payment.BankTime = tx.BankTime
	if tx.BillID != "" {
		payment.CardBillID = &tx.BillID
	}
	if tx.Pending {
		payment.Status, payment.PaidAt = domain.PaymentStatusPending, nil
	}

	if err := s.repo.SaveExternal(ctx, purchase, payment); err != nil {
		return err
	}
	result.Inserted++
	return nil
}

func newPurchaseFromExternal(tx ports.ExternalTransaction) (*domain.Purchase, error) {
	switch {
	case tx.Refund:
		return domain.NewCardRefund(tx.Amount, &tx.Description, tx.Category, tx.RawInput)
	case tx.Kind == domain.KindIncome:
		return domain.NewIncome(tx.Amount, &tx.Description, tx.Category, tx.PaymentMethod, domain.PurchaseTypeSingle, tx.RawInput)
	case tx.Kind == domain.KindTransfer:
		return domain.NewTransfer(tx.Amount, &tx.Description, tx.PaymentMethod, domain.PurchaseTypeSingle, tx.RawInput, tx.Direction)
	default:
		return domain.NewPurchase(tx.Amount, &tx.Description, tx.Category, tx.PaymentMethod, domain.PurchaseTypeSingle, tx.RawInput)
	}
}
