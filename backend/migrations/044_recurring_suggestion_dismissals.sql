-- Sugestões de recorrência que a pessoa dispensou ("Dispensar" no card de recorrências): a chave é o sentido e o nome
-- normalizado (debts.SuggestionKey). Dispensada, a sugestão não volta.
--
-- Volta (à mão, se precisar desfazer esta migration):
--   DROP TABLE IF EXISTS recurring_suggestion_dismissals;
--   DELETE FROM schema_migrations WHERE version = '044_recurring_suggestion_dismissals';
CREATE TABLE IF NOT EXISTS recurring_suggestion_dismissals (
    key          TEXT        PRIMARY KEY CHECK (CHAR_LENGTH(key) BETWEEN 4 AND 300),
    dismissed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
