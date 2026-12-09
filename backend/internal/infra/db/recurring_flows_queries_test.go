package db

import (
	"context"
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/google/uuid"
)

// Teste de integração (TEST_DATABASE_URL): marca e desmarca meses à mão e lê de volta com a recorrência.
func TestRecurringFlowSettledMonths(t *testing.T) {
	_, pg := newTestRepo(t)
	repo := &DebtsRepo{db: pg}
	ctx := context.Background()
	f := domain.RecurringFlow{ID: uuid.New(), Name: "Teste marcar mês", Amount: 16.45, Day: 7, StartMonth: time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)}
	if err := repo.CreateRecurringFlow(ctx, f); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = repo.DeleteRecurringFlow(ctx, f.ID) })

	oct, sep := time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC), time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	for _, m := range []time.Time{oct, sep, oct} { // marcar de novo não duplica
		if ok, err := repo.SetFlowMonthSettled(ctx, f.ID, m, true); err != nil || !ok {
			t.Fatalf("marcar %v: %v %v", m, ok, err)
		}
	}
	if ok, err := repo.SetFlowMonthSettled(ctx, f.ID, oct, false); err != nil || !ok {
		t.Fatalf("desmarcar: %v %v", ok, err)
	}
	if ok, err := repo.SetFlowMonthSettled(ctx, uuid.New(), oct, true); err != nil || ok {
		t.Fatalf("inexistente: %v %v", ok, err)
	}
	flows, err := repo.RecurringFlows(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range flows {
		if g.ID == f.ID {
			if len(g.Settled) != 1 || !g.Settled[0].Equal(sep) {
				t.Fatalf("meses: %v", g.Settled)
			}
			return
		}
	}
	t.Fatal("recorrência não lida")
}

// Teste de integração (TEST_DATABASE_URL): a consulta das sugestões roda e a dispensa grava uma vez só.
func TestRecurringSuggestionQueries(t *testing.T) {
	_, pg := newTestRepo(t)
	repo := &DebtsRepo{db: pg}
	ctx := context.Background()
	if _, err := repo.SuggestionMovements(ctx, time.Date(2026, 7, 1, 0, 0, 0, 0, time.UTC), time.Date(2026, 12, 9, 0, 0, 0, 0, time.UTC)); err != nil {
		t.Fatal(err)
	}
	key := "OUT:teste sugestao " + uuid.NewString()
	t.Cleanup(func() { _, _ = pg.Pool.Exec(ctx, `DELETE FROM recurring_suggestion_dismissals WHERE key = $1`, key) })
	for range 2 {
		if err := repo.DismissSuggestion(ctx, key); err != nil {
			t.Fatal(err)
		}
	}
	got, err := repo.DismissedSuggestions(ctx)
	if err != nil || !got[key] {
		t.Fatalf("dispensadas: %v %v", got, err)
	}
}
