package httpserver

import (
	"net/http"
	"time"
)

const maxTelemetryBodyBytes = 4096
const maxTelemetryEventsPerBatch = 25

type telemetryBatch struct {
	Events []telemetryEvent `json:"events"`
}

type telemetryEvent struct {
	Type   string  `json:"type"`
	Name   string  `json:"name"`
	Route  string  `json:"route,omitempty"`
	Value  float64 `json:"value,omitempty"`
	Rating string  `json:"rating,omitempty"`
}

// registerTelemetry expõe POST /api/telemetry para métricas RUM (Web Vitals e eventos de navegação sem dados financeiros).
// Sempre responde 204 No Content rapidamente para nunca competir com as requisições de dados do app.
func (a *api) registerTelemetry(rt routes) {
	limiter := newIPRateLimiter(60, time.Minute)
	rt.mux.Handle("POST /api/telemetry", limiter.middleware(jsonOnly(a.handleTelemetry)))
}

func (a *api) handleTelemetry(w http.ResponseWriter, r *http.Request) {
	var batch telemetryBatch
	if !decodeJSONStrict(w, r, maxTelemetryBodyBytes, &batch) {
		return
	}
	if len(batch.Events) == 0 || len(batch.Events) > maxTelemetryEventsPerBatch {
		writeError(w, http.StatusBadRequest, "lote de telemetria inválido")
		return
	}
	for _, ev := range batch.Events {
		if ev.Type == "" || ev.Name == "" || len(ev.Type) > 32 || len(ev.Name) > 64 || len(ev.Route) > 128 || len(ev.Rating) > 24 {
			continue
		}
		a.logger.Debug("telemetry",
			"type", ev.Type,
			"name", ev.Name,
			"route", ev.Route,
			"value", ev.Value,
			"rating", ev.Rating,
		)
	}
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusNoContent)
}
