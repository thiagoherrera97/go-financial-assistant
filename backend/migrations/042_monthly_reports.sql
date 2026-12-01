-- Ciclos cujo relatório mensal (o CSV automático) já foi enviado. O relatório sai quando o ciclo fecha, isto é, quando
-- começa o seguinte (no salário, que pode chegar adiantado); a tabela evita repetir e deixa a rotina diária e a
-- sincronização conferirem sem combinar entre si.
CREATE TABLE IF NOT EXISTS monthly_reports (
    cycle   DATE        PRIMARY KEY,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
