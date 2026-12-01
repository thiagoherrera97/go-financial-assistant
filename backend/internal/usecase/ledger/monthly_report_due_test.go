package ledger

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain/ports"
)

type memReportLog struct{ sent []time.Time }

func (l *memReportLog) LastReported(context.Context) (time.Time, bool, error) {
	if len(l.sent) == 0 {
		return time.Time{}, false, nil
	}
	last := l.sent[0]
	for _, s := range l.sent {
		if s.After(last) {
			last = s
		}
	}
	return last, true, nil
}

func (l *memReportLog) MarkReported(_ context.Context, c time.Time) error {
	l.sent = append(l.sent, c)
	return nil
}

func month(y int, m time.Month) time.Time { return time.Date(y, m, 1, 0, 0, 0, 0, time.UTC) }

// Ciclos do salário: novembro começa em 05/11, dezembro em 04/12 (dia útil anterior ao salário).
func salaryCycles() domain.Cycles {
	return domain.NewCycles([]domain.CycleStart{
		{Key: month(2026, 10), Start: time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC)},
		{Key: month(2026, 11), Start: time.Date(2026, 11, 5, 0, 0, 0, 0, time.UTC)},
		{Key: month(2026, 12), Start: time.Date(2026, 12, 4, 0, 0, 0, 0, time.UTC)},
	})
}

func newDueReport(log *memReportLog, cyc *domain.Cycles, sendErr error) (*MonthlyReport, *[]time.Time) {
	var sent []time.Time
	var current time.Time
	exporter := &mockCSVExporterUC{}
	messenger := &mockMessengerUC{sendDocumentFn: func(_ context.Context, _, _ string, _ []byte, _ string) (string, error) {
		if sendErr != nil {
			return "", sendErr
		}
		sent = append(sent, current)
		return "", nil
	}}
	r := NewMonthlyReport(exporter, messenger, "x", silentReportLogger())
	exporter.executeFn = func(_ context.Context, m time.Time) ([]byte, string, *ExportSummary, error) {
		current = m
		return []byte("csv"), "f.csv", nil, nil
	}
	r.SetReportLog(log)
	if cyc != nil {
		r.SetCycles(func() domain.Cycles { return *cyc })
	}
	return r, &sent
}

func at(r *MonthlyReport, y int, m time.Month, d int) {
	r.SetClock(domain.FixedClock{T: time.Date(y, m, d, 12, 0, 0, 0, time.UTC)})
}

func TestSendDue_SendsWhenTheCycleCloses(t *testing.T) {
	log := &memReportLog{sent: []time.Time{month(2026, 10)}}
	cyc := salaryCycles()
	r, sent := newDueReport(log, &cyc, nil)

	// Dia 1/12: o ciclo de novembro ainda está aberto, nada sai (antes saía outubro, atrasado).
	at(r, 2026, 12, 1)
	if err := r.SendDue(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(*sent) != 0 {
		t.Fatalf("1/12 não deveria enviar nada, enviou %v", *sent)
	}

	// 4/12: começa o ciclo de dezembro, novembro fecha e sai uma vez só.
	at(r, 2026, 12, 4)
	for i := 0; i < 3; i++ {
		if err := r.SendDue(context.Background()); err != nil {
			t.Fatal(err)
		}
	}
	if len(*sent) != 1 || !(*sent)[0].Equal(month(2026, 11)) {
		t.Fatalf("esperava só novembro, enviou %v", *sent)
	}
}

func TestSendDue_EarlySalaryClosesTheCycleSooner(t *testing.T) {
	log := &memReportLog{sent: []time.Time{month(2026, 10)}}
	cyc := salaryCycles()
	r, sent := newDueReport(log, &cyc, nil)

	at(r, 2026, 12, 2)
	_ = r.SendDue(context.Background())
	if len(*sent) != 0 {
		t.Fatalf("antes do salário não envia, enviou %v", *sent)
	}
	// O salário caiu adiantado em 02/12: a sincronização recalcula o ciclo e confere de novo no mesmo dia.
	cyc = domain.NewCycles([]domain.CycleStart{
		{Key: month(2026, 11), Start: time.Date(2026, 11, 5, 0, 0, 0, 0, time.UTC)},
		{Key: month(2026, 12), Start: time.Date(2026, 12, 2, 0, 0, 0, 0, time.UTC)},
	})
	_ = r.SendDue(context.Background())
	if len(*sent) != 1 || !(*sent)[0].Equal(month(2026, 11)) {
		t.Fatalf("esperava novembro no dia do salário adiantado, enviou %v", *sent)
	}
}

func TestSendDue_FirstRunOnlyMarks(t *testing.T) {
	log := &memReportLog{}
	cyc := salaryCycles()
	r, sent := newDueReport(log, &cyc, nil)
	at(r, 2026, 12, 1)
	if err := r.SendDue(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(*sent) != 0 {
		t.Fatalf("a primeira vez não reenvia um ciclo antigo, enviou %v", *sent)
	}
	if len(log.sent) != 1 || !log.sent[0].Equal(month(2026, 10)) {
		t.Fatalf("deveria marcar outubro como ponto de partida, marcou %v", log.sent)
	}
}

func TestSendDue_CalendarMonthStillOnDayOne(t *testing.T) {
	log := &memReportLog{sent: []time.Time{month(2026, 10)}}
	r, sent := newDueReport(log, nil, nil)
	at(r, 2026, 11, 30)
	_ = r.SendDue(context.Background())
	at(r, 2026, 12, 1)
	_ = r.SendDue(context.Background())
	if len(*sent) != 1 || !(*sent)[0].Equal(month(2026, 11)) {
		t.Fatalf("sem ciclos, novembro sai em 1/12; enviou %v", *sent)
	}
}

func TestSendDue_ChannelDownRetriesLater(t *testing.T) {
	log := &memReportLog{sent: []time.Time{month(2026, 10)}}
	cyc := salaryCycles()
	r, _ := newDueReport(log, &cyc, fmt.Errorf("x: %w", ports.ErrNoChannel))
	at(r, 2026, 12, 4)
	if err := r.SendDue(context.Background()); err != nil {
		t.Fatalf("canal fora do ar não é erro: %v", err)
	}
	if len(log.sent) != 1 {
		t.Fatalf("sem envio, novembro não pode ficar marcado: %v", log.sent)
	}
}
