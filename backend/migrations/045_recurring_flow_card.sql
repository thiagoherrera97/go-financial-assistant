-- Recorrência paga no cartão de crédito (assinatura: academia, streaming). É reconhecida pelas compras do cartão e fica fora
-- do "a pagar" e da previsão das contas: o gasto já entra pela fatura.
--
-- Volta (à mão, se precisar desfazer esta migration):
--   ALTER TABLE recurring_flows DROP COLUMN IF EXISTS card;
--   DELETE FROM schema_migrations WHERE version = '045_recurring_flow_card';
ALTER TABLE recurring_flows ADD COLUMN IF NOT EXISTS card BOOLEAN NOT NULL DEFAULT FALSE;
