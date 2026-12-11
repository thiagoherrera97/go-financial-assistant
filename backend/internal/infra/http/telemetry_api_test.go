package httpserver

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestTelemetryEndpoint(t *testing.T) {
	mux := http.NewServeMux()
	a := &api{logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	a.registerTelemetry(routes{mux: mux})

	body := `{"events":[{"type":"vital","name":"LCP","route":"/","value":420,"rating":"good"},{"type":"event","name":"route_view","route":"/mes"}]}`
	req := httptest.NewRequest(http.MethodPost, "http://localhost:8080/api/telemetry", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "http://localhost:8080")
	req.RemoteAddr = "127.0.0.1:12345"

	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("esperado 204, veio %d (%s)", rec.Code, rec.Body.String())
	}

	// Lote vazio deve ser recusado com 400.
	reqBad := httptest.NewRequest(http.MethodPost, "http://localhost:8080/api/telemetry", strings.NewReader(`{"events":[]}`))
	reqBad.Header.Set("Content-Type", "application/json")
	reqBad.Header.Set("Origin", "http://localhost:8080")
	reqBad.RemoteAddr = "127.0.0.1:12345"

	recBad := httptest.NewRecorder()
	mux.ServeHTTP(recBad, reqBad)
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("esperado 400 para lote vazio, veio %d", recBad.Code)
	}
}
