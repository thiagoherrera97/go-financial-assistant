// Package app monta o aplicativo: abre o banco, lê as configurações, cria os serviços e liga canal, jobs e servidor HTTP.
// É o único lugar que conhece todas as peças; as regras de negócio ficam em usecase e as integrações em infra.
package app

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync/atomic"
	"time"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/usecase/cycles"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/usecase/insights"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/usecase/ledger"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/usecase/openfinance"

	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/config"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/domain/ports"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/infra/db"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/infra/gemini"
	httpserver "github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/infra/http"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/settings"
	"github.com/MarcosAAlbanoJunior/go-financial-assistant/internal/setup"
)

// app reúne as peças compartilhadas entre as etapas de montagem.
type app struct {
	ctx    context.Context
	cancel context.CancelFunc // encerra o app (usado pelo botão "Reiniciar" das configurações)
	logger *slog.Logger
	cfg    *config.Config

	db       *db.DB
	settings *settings.Service
	store    *db.SettingsStore
	onChange func() <-chan struct{} // devolve um canal que acorda quem lê a configuração quando ela muda

	gemini         *gemini.Client
	ledger         ports.PurchaseRepository
	analyzeExpense *ledger.AnalyzeExpense
	exportCSV      *ledger.ExportCSV
	monthlyReport  *ledger.MonthlyReport // o CSV do ciclo que fechou, enviado sozinho
	insights       *insights.Insights
	cycles         *cycles.Service // ciclos do salário (ver docs/regras-de-calculo.md)
	syncer         *openfinance.SyncOpenFinance
	subcategories  interface {
		RefreshSubcategories(context.Context) (int64, error)
	} // preenche subcategoria e essencial/supérfluo das despesas
	server       *httpserver.Server
	settingsDeps *httpserver.SettingsDeps
	secondFactor *httpserver.SecondFactor
	setup        *setup.Service

	channel           channelSwitch // por onde o app fala com o dono; liga sem reiniciar
	channelConfigured atomic.Bool   // há canal configurado (ambiente ou setup), no ar ou não
	channelStarted    atomic.Bool   // o canal já foi ligado neste processo (no boot ou pelo setup)
}

// Run monta e executa o app até o contexto ser cancelado. Devolve erro só para falhas de inicialização ou do servidor.
func Run(ctx context.Context, cancel context.CancelFunc, logger *slog.Logger) error {
	a := &app{ctx: ctx, cancel: cancel, logger: logger}
	defer a.close()

	steps := []struct {
		name string
		do   func() error
	}{
		{"configuração", a.loadConfig},
		{"serviços", a.buildServices},
		{"sincronização", a.startSync},
		{"dashboard", a.mountDashboard},
	}
	for _, s := range steps {
		if err := s.do(); err != nil {
			return fmt.Errorf("%s: %w", s.name, err)
		}
	}

	err := a.startChannel()
	if errors.Is(err, context.Canceled) {
		return nil // encerrado enquanto esperava o WhatsApp conectar
	}
	if err != nil {
		return fmt.Errorf("canal: %w", err)
	}
	a.startJobs()

	logger.Info("starting go-financial-assistant", "port", a.cfg.Port)
	if err := a.server.Start(ctx); err != nil {
		return fmt.Errorf("servidor: %w", err)
	}
	logger.Info("server stopped gracefully")
	return nil
}

// buildServices cria os clientes externos, os repositórios e os casos de uso.
func (a *app) buildServices() error {
	var err error
	if a.gemini, err = gemini.NewClient(a.ctx, a.cfg.GeminiAPIKey); err != nil {
		return fmt.Errorf("cliente do Gemini: %w", err)
	}
	if !a.gemini.Ready() {
		a.logger.Warn("IA desligada (sem GEMINI_API_KEY): o chat atende os comandos e o dashboard funciona; configure a chave em Configurações → IA")
	}
	a.gemini.SetCoachModel(a.settings.Get("COACH_GEMINI_MODEL"))
	// A chave e o modelo valem sem reiniciar.
	a.settings.OnChange(func() {
		a.gemini.SetCoachModel(a.settings.Get("COACH_GEMINI_MODEL"))
		if err := a.gemini.SetAPIKey(a.ctx, a.settings.Get("GEMINI_API_KEY")); err != nil {
			a.logger.Error("chave do Gemini não aplicada", "error", err)
		}
	})

	a.ledger = db.NewPurchaseRepository(a.db)
	a.analyzeExpense = ledger.NewAnalyzeExpense(a.ledger, a.gemini, a.logger)
	a.analyzeExpense.SetLocation(a.cfg.DigestLocation)
	a.exportCSV = ledger.NewExportCSV(a.ledger)
	reader := db.NewDashboardReader(a.db)
	a.insights = insights.NewInsights(reader)
	a.cycles = cycles.New(db.NewCycleRepo(a.db), reader.SalaryCredits, a.settings.SalaryParts, a.settings.CycleRule, time.Now)
	a.insights.SetCycles(a.cycles.Current)
	a.analyzeExpense.SetCycles(a.cycles.Current)
	if err := a.cycles.Refresh(a.ctx); err != nil {
		a.logger.Error("erro ao calcular os ciclos; as telas usam o mês do calendário", "error", err)
	}
	a.monthlyReport = ledger.NewMonthlyReport(a.exportCSV, &a.channel, "", a.logger)
	a.monthlyReport.SetLocation(a.location())
	a.monthlyReport.SetCycles(a.cycles.Current)
	a.monthlyReport.SetReportLog(db.NewMonthlyReportRepo(a.db))
	a.insights.SetCardCloseDays(func() int { return a.settings.Int("CARD_CLOSE_DAYS_BEFORE_DUE") })
	a.insights.SetSalarySchedule(a.settings.SalaryParts)

	if err := a.analyzeExpense.GenerateRecurringExpenses(a.ctx); err != nil {
		a.logger.Error("erro ao gerar despesas recorrentes no startup", "error", err)
	}
	return nil
}

// applyTimezone adota o fuso configurado: a imagem roda em UTC, então sem isto horários e vencimentos saem 3 h adiantados.
// O banco recebe o mesmo fuso, para o dia e o mês dos lançamentos manuais (que só têm created_at) serem os do dono.
// Vale a partir do início: trocar o fuso nas configurações pede reiniciar.
func (a *app) applyTimezone() {
	if a.cfg.DigestLocation != nil {
		time.Local = a.cfg.DigestLocation
		a.db.SetTimezone(a.cfg.DigestLocation)
	}
}

// close libera o que já tinha sido aberto, mesmo se a montagem falhou no meio.
func (a *app) close() {
	if a.gemini != nil {
		_ = a.gemini.Close()
	}
	if a.db != nil {
		a.db.Close()
	}
}
