package httpserver

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"strings"
	"sync"
)

const minGzipBytes = 256

var gzipWriterPool = sync.Pool{
	New: func() any {
		w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
		return w
	},
}

// perfMiddleware comprime respostas JSON/texto com gzip quando o cliente aceita e suporta ETag/304 em GETs JSON,
// mantendo Cache-Control: no-store intacto para segurança dos dados financeiros.
func perfMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}

		acceptsGzip := strings.Contains(r.Header.Get("Accept-Encoding"), "gzip")
		isGet := r.Method == http.MethodGet

		if !acceptsGzip && !isGet {
			next.ServeHTTP(w, r)
			return
		}

		buf := &bufferedResponseWriter{
			ResponseWriter: w,
			status:         http.StatusOK,
		}
		next.ServeHTTP(buf, r)

		body := buf.body.Bytes()
		ct := w.Header().Get("Content-Type")
		isJSON := strings.HasPrefix(ct, "application/json")

		// ETag condicional para GETs JSON bem-sucedidos: permite 304 Not Modified sem gravar nada em cache público.
		if isGet && buf.status == http.StatusOK && isJSON && len(body) > 0 {
			sum := sha256.Sum256(body)
			etag := `W/"` + hex.EncodeToString(sum[:8]) + `"`
			w.Header().Set("ETag", etag)
			if ifNoneMatchMatches(r.Header.Get("If-None-Match"), etag) {
				w.Header().Del("Content-Length")
				w.WriteHeader(http.StatusNotModified)
				return
			}
		}

		shouldGzip := acceptsGzip &&
			len(body) >= minGzipBytes &&
			w.Header().Get("Content-Encoding") == "" &&
			(isJSON || strings.HasPrefix(ct, "text/"))

		if shouldGzip {
			w.Header().Set("Content-Encoding", "gzip")
			w.Header().Add("Vary", "Accept-Encoding")
			w.Header().Del("Content-Length")
			w.WriteHeader(buf.status)

			gz := gzipWriterPool.Get().(*gzip.Writer)
			gz.Reset(w)
			_, _ = gz.Write(body)
			_ = gz.Close()
			gzipWriterPool.Put(gz)
			return
		}

		w.WriteHeader(buf.status)
		if len(body) > 0 {
			_, _ = w.Write(body)
		}
	})
}

type bufferedResponseWriter struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
	body        bytes.Buffer
}

func (b *bufferedResponseWriter) WriteHeader(code int) {
	if b.wroteHeader {
		return
	}
	b.status = code
	b.wroteHeader = true
}

func (b *bufferedResponseWriter) Write(p []byte) (int, error) {
	if !b.wroteHeader {
		b.wroteHeader = true
	}
	return b.body.Write(p)
}

func ifNoneMatchMatches(header, etag string) bool {
	if header == "" {
		return false
	}
	if strings.TrimSpace(header) == "*" {
		return true
	}
	for _, part := range strings.Split(header, ",") {
		if strings.TrimSpace(part) == etag {
			return true
		}
	}
	return false
}
