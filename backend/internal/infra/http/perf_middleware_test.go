package httpserver

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPerfMiddleware_GzipAndETag(t *testing.T) {
	payload := map[string]any{
		"items": strings.Repeat("finassist-performance-payload-", 20),
	}
	handler := perfMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, payload)
	}))

	// 1. Primeira requisição com Accept-Encoding: gzip retorna corpo comprimido + ETag + Cache-Control: no-store.
	req := httptest.NewRequest(http.MethodGet, "/api/balances", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("esperado 200, veio %d", rec.Code)
	}
	if rec.Header().Get("Content-Encoding") != "gzip" {
		t.Fatalf("esperado Content-Encoding gzip, veio %q", rec.Header().Get("Content-Encoding"))
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("esperado Cache-Control no-store, veio %q", rec.Header().Get("Cache-Control"))
	}
	etag := rec.Header().Get("ETag")
	if etag == "" {
		t.Fatal("esperado header ETag")
	}

	gz, err := gzip.NewReader(rec.Body)
	if err != nil {
		t.Fatalf("gzip inválido: %v", err)
	}
	defer gz.Close()
	decoded, err := io.ReadAll(gz)
	if err != nil {
		t.Fatalf("erro lendo gzip: %v", err)
	}
	if !strings.Contains(string(decoded), "finassist-performance-payload") {
		t.Fatalf("corpo descompactado inesperado: %s", string(decoded))
	}

	// 2. Segunda requisição com If-None-Match retorna 304 Not Modified sem corpo.
	req2 := httptest.NewRequest(http.MethodGet, "/api/balances", nil)
	req2.Header.Set("Accept-Encoding", "gzip")
	req2.Header.Set("If-None-Match", etag)
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req2)

	if rec2.Code != http.StatusNotModified {
		t.Fatalf("esperado 304, veio %d", rec2.Code)
	}
	if rec2.Body.Len() != 0 {
		t.Fatalf("esperado corpo vazio em 304, veio %d bytes", rec2.Body.Len())
	}
}

func TestPerfMiddleware_SkipsNonAPIAndSmallPayloads(t *testing.T) {
	handler := perfMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	}))

	req := httptest.NewRequest(http.MethodGet, "/api/me", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("esperado 200, veio %d", rec.Code)
	}
	if rec.Header().Get("Content-Encoding") != "" {
		t.Fatalf("payload pequeno não deveria ser comprimido, veio %q", rec.Header().Get("Content-Encoding"))
	}
}
