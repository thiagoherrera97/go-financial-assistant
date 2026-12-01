package db

import (
	"context"
	"fmt"
	"time"
)

// MonthlyReportRepo guarda os ciclos cujo relatório mensal já foi enviado (tabela monthly_reports).
type MonthlyReportRepo struct{ db *DB }

func NewMonthlyReportRepo(db *DB) *MonthlyReportRepo { return &MonthlyReportRepo{db: db} }

// LastReported é o ciclo mais recente já enviado; ok é false se nenhum foi.
func (r *MonthlyReportRepo) LastReported(ctx context.Context) (time.Time, bool, error) {
	var last *time.Time
	if err := r.db.Pool.QueryRow(ctx, `SELECT MAX(cycle) FROM monthly_reports`).Scan(&last); err != nil {
		return time.Time{}, false, fmt.Errorf("erro ao ler relatórios enviados: %w", err)
	}
	if last == nil {
		return time.Time{}, false, nil
	}
	return time.Date(last.Year(), last.Month(), last.Day(), 0, 0, 0, 0, time.UTC), true, nil
}

// MarkReported registra o ciclo como enviado (repetir não faz nada).
func (r *MonthlyReportRepo) MarkReported(ctx context.Context, cycle time.Time) error {
	if _, err := r.db.Pool.Exec(ctx, `INSERT INTO monthly_reports (cycle) VALUES ($1) ON CONFLICT DO NOTHING`, cycle); err != nil {
		return fmt.Errorf("erro ao registrar relatório enviado: %w", err)
	}
	return nil
}
