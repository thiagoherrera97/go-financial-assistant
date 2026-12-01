package ledger

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain/ports"
)

type MonthlyReport struct {
	exporter  CSVExporter
	messenger ports.Messenger
	phone     string
	logger    *slog.Logger
	clock     domain.Clock
	loc       *time.Location // fuso do dono: o "mês anterior" é o do calendário dele
	cycles    func() domain.Cycles
	sent      ReportLog  // ciclos já enviados; sem ele, SendDue não envia nada
	mu        sync.Mutex // a rotina diária e a sincronização chamam SendDue em paralelo
}

// ReportLog lembra quais ciclos já tiveram o relatório enviado.
type ReportLog interface {
	LastReported(ctx context.Context) (time.Time, bool, error)
	MarkReported(ctx context.Context, cycle time.Time) error
}

func NewMonthlyReport(exporter CSVExporter, messenger ports.Messenger, phone string, logger *slog.Logger) *MonthlyReport {
	return &MonthlyReport{
		exporter:  exporter,
		messenger: messenger,
		phone:     phone,
		logger:    logger,
		clock:     domain.SystemClock{},
		loc:       time.UTC,
	}
}

// SetClock troca o relógio (testes).
func (r *MonthlyReport) SetClock(c domain.Clock) { r.clock = c }

// SetCycles liga os ciclos do salário: o relatório é do último ciclo fechado. Sem ciclos, o mês anterior.
func (r *MonthlyReport) SetCycles(f func() domain.Cycles) { r.cycles = f }

// SetLocation define o fuso do dono. O padrão é UTC.
func (r *MonthlyReport) SetLocation(loc *time.Location) {
	if loc != nil {
		r.loc = loc
	}
}

// SetReportLog liga o registro dos ciclos já enviados, usado por SendDue.
func (r *MonthlyReport) SetReportLog(l ReportLog) { r.sent = l }

// lastClosed é o último ciclo fechado: o de hoje ainda está em andamento. Sem ciclos, o mês anterior do calendário.
func (r *MonthlyReport) lastClosed() time.Time {
	now := r.clock.Now().In(r.loc)
	if r.cycles != nil {
		return r.cycles().KeyOf(now).AddDate(0, -1, 0)
	}
	return previousMonth(now)
}

// SendDue envia o relatório do ciclo que acabou de fechar, uma vez só. É chamado à meia-noite e depois de cada
// sincronização: o ciclo fecha quando o seguinte começa, no dia do salário ou antes, se o crédito chegou adiantado.
// Sem nenhum envio registrado (a primeira vez), só marca o último ciclo fechado, para não mandar um relatório antigo.
// Com o canal fora do ar, espera a próxima chamada.
func (r *MonthlyReport) SendDue(ctx context.Context) error {
	if r.sent == nil {
		return nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	closed := r.lastClosed()
	last, ok, err := r.sent.LastReported(ctx)
	if err != nil {
		return err
	}
	if !ok {
		r.logger.Info("relatório mensal: começando a contar deste ciclo", "month", closed.Format("01/2006"))
		return r.sent.MarkReported(ctx, closed)
	}
	if !closed.After(last) {
		return nil
	}
	if err := r.send(ctx, closed); err != nil {
		if errors.Is(err, ports.ErrNoChannel) {
			return nil
		}
		return err
	}
	return r.sent.MarkReported(ctx, closed)
}

// Send envia já o relatório do último ciclo fechado, sem conferir se ele já foi enviado.
func (r *MonthlyReport) Send(ctx context.Context) error {
	return r.send(ctx, r.lastClosed())
}

func (r *MonthlyReport) send(ctx context.Context, prevMonth time.Time) error {
	data, filename, summary, err := r.exporter.Execute(ctx, prevMonth)
	if err != nil {
		return fmt.Errorf("erro ao gerar relatório mensal: %w", err)
	}

	if data == nil {
		r.logger.Info("sem lançamentos no mês anterior, relatório não enviado",
			"month", prevMonth.Format("01/2006"))
		return nil
	}

	caption := BuildExportCaption(prevMonth, summary)

	if _, err := r.messenger.SendDocument(ctx, r.phone, filename, data, caption); err != nil {
		return fmt.Errorf("erro ao enviar relatório mensal: %w", err)
	}

	r.logger.Info("relatório mensal enviado", "month", prevMonth.Format("01/2006"))
	return nil
}

// previousMonth devolve o primeiro dia do mês anterior ao de now, como data (meia-noite UTC, para a coluna DATE).
func previousMonth(now time.Time) time.Time {
	first := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	return first.AddDate(0, -1, 0)
}
