-- Meses de uma recorrência que a pessoa marcou à mão como pagos ou recebidos ("Já paguei" / "Já recebi"): o banco não
-- mostrou o pagamento com o nome e o valor esperados (outro nome no extrato, dinheiro vivo, cartão, mês trocado). A marca
-- não lança dinheiro: só tira o mês do "a pagar" / "a receber". Apagar a recorrência apaga as marcas.
--
-- Volta (à mão, se precisar desfazer esta migration):
--   DROP TABLE IF EXISTS recurring_flow_settled_months;
--   DELETE FROM schema_migrations WHERE version = '043_recurring_flow_settled_months';
CREATE TABLE IF NOT EXISTS recurring_flow_settled_months (
    flow_id    UUID        NOT NULL REFERENCES recurring_flows(id) ON DELETE CASCADE,
    month      DATE        NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (flow_id, month)
);
