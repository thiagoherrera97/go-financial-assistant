package httpserver

import (
	"encoding/json"
	"strings"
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

func TestAPI_FlowSuggestions(t *testing.T) {
	// Relógio dos testes: 15/10/2026.
	pix := func(m time.Month, d int) domain.MoneyMovement {
		return domain.MoneyMovement{Date: time.Date(2026, m, d, 0, 0, 0, 0, time.UTC), Amount: 16.45, Label: "Pagamento com Pix VINDI SA"}
	}
	r := &fakeReader{debt: debtFake{suggest: []domain.MoneyMovement{pix(9, 7), pix(10, 7)}}}
	s := newGoalsAPI(t, r)
	c := login(t, s)

	rec := do(s, "GET", "/api/recurring/suggestions", "", nil, c)
	var body struct {
		Suggestions []flowSuggestionJSON `json:"suggestions"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || len(body.Suggestions) != 1 {
		t.Fatalf("lista: %d %s", rec.Code, rec.Body)
	}
	want := flowSuggestionJSON{Key: "OUT:pagamento com pix vindi sa", Label: "Pagamento com Pix VINDI SA", PayeeMatch: "pagamento com pix vindi sa",
		Amount: 16.45, Day: 7, Months: 2, FirstMonth: "2026-09", LastDate: "2026-10-07"}
	if body.Suggestions[0] != want {
		t.Fatalf("got %+v", body.Suggestions[0])
	}

	json := map[string]string{"Content-Type": "application/json"}
	if rec := do(s, "POST", "/api/recurring/suggestions/dismiss", `{"key":"`+want.Key+`"}`, json, c); rec.Code != 200 || !r.debt.dismissed[want.Key] {
		t.Fatalf("dispensar: %d %s", rec.Code, rec.Body)
	}
	if rec := do(s, "GET", "/api/recurring/suggestions", "", nil, c); rec.Body.String() != `{"suggestions":[]}`+"\n" {
		t.Errorf("depois de dispensar: %s", rec.Body)
	}
	for name, b := range map[string]string{"sem prefixo": `{"key":"vindi"}`, "vazia": `{"key":""}`, "campo a mais": `{"key":"OUT:x","y":1}`} {
		if rec := do(s, "POST", "/api/recurring/suggestions/dismiss", b, json, c); rec.Code != 400 {
			t.Errorf("%s = %d", name, rec.Code)
		}
	}
}

func TestAPI_CardFlow(t *testing.T) {
	// Relógio dos testes: 15/10/2026. A recorrência do cartão é reconhecida pelas compras do cartão, não pela conta.
	charge := domain.MoneyMovement{Date: time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC), Amount: 100, Label: "Wellhub", Card: true}
	r := &fakeReader{debt: debtFake{cardHits: []domain.MoneyMovement{charge}}}
	s := newGoalsAPI(t, r)
	c := login(t, s)
	json := map[string]string{"Content-Type": "application/json"}

	body := `{"in":false,"card":true,"name":"Academia","amount":100,"day":5,"startMonth":"2026-10","payeeMatch":"wellhub"}`
	if rec := do(s, "POST", "/api/recurring", body, json, c); rec.Code != 201 && rec.Code != 200 {
		t.Fatalf("criar: %d %s", rec.Code, rec.Body)
	}
	if len(r.debt.flows) != 1 || !r.debt.flows[0].Card {
		t.Fatalf("gravada: %+v", r.debt.flows)
	}
	rec := do(s, "GET", "/api/debts", "", nil, c)
	if !strings.Contains(rec.Body.String(), `"card":true`) || !strings.Contains(rec.Body.String(), `"thisMonthDone":true`) {
		t.Fatalf("lista: %s", rec.Body)
	}

	in := `{"in":true,"card":true,"name":"X","amount":100,"day":5,"startMonth":"2026-10"}`
	if rec := do(s, "POST", "/api/recurring", in, json, c); rec.Code != 400 {
		t.Errorf("entrada no cartão = %d", rec.Code)
	}
}
