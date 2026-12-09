package httpserver

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain"
	"github.com/google/uuid"
)

func TestAPI_SettleFlowMonth(t *testing.T) {
	id := uuid.New()
	r := &fakeReader{debt: debtFake{flows: []domain.RecurringFlow{
		{ID: id, Name: "Seguro", Amount: 16.45, Day: 7, StartMonth: time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC), PayeeMatch: "VINDI"},
	}}}
	s := newGoalsAPI(t, r)
	c := login(t, s)
	path := "/api/recurring/" + id.String() + "/months/"

	if rec := do(s, "PUT", path+"2026-09", "", nil, c); rec.Code != 200 {
		t.Fatalf("marcar: %d %s", rec.Code, rec.Body)
	}
	if got := r.debt.flows[0].Settled; len(got) != 1 || !got[0].Equal(time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("marcado: %+v", got)
	}

	// A lista mostra os meses desde o início até o atual (outubro, no relógio do teste), com o marcado à mão.
	rec := do(s, "GET", "/api/debts", "", nil, c)
	var body struct {
		Flows []flowJSON `json:"flows"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || len(body.Flows) != 1 {
		t.Fatalf("lista: %v %s", err, rec.Body)
	}
	want := []flowMonthJSON{{Month: "2026-09", Amount: 16.45, Done: true, Manual: true}, {Month: "2026-10", Amount: 16.45}}
	if m := body.Flows[0].Months; len(m) != 2 || m[0] != want[0] || m[1] != want[1] || body.Flows[0].Done != 1 {
		t.Fatalf("meses: %+v", body.Flows[0])
	}

	if rec := do(s, "DELETE", path+"2026-09", "", nil, c); rec.Code != 200 || len(r.debt.flows[0].Settled) != 0 {
		t.Fatalf("desmarcar: %d %+v", rec.Code, r.debt.flows[0].Settled)
	}

	for name, c2 := range map[string]struct {
		method, path string
		code         int
	}{
		"antes do início":      {"PUT", path + "2026-08", 400},
		"mês inválido":         {"PUT", path + "2026-13", 400},
		"mês com dia":          {"PUT", path + "2026-09-01", 400},
		"id inválido":          {"PUT", "/api/recurring/abc/months/2026-09", 400},
		"não existe":           {"PUT", "/api/recurring/" + uuid.NewString() + "/months/2026-09", 404},
		"desmarcar não existe": {"DELETE", "/api/recurring/" + uuid.NewString() + "/months/2026-09", 404},
	} {
		if rec := do(s, c2.method, c2.path, "", nil, c); rec.Code != c2.code {
			t.Errorf("%s = %d %s", name, rec.Code, rec.Body)
		}
	}
}
