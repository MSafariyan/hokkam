CREATE TABLE technical_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 event text NOT NULL CHECK (event IN ('LOBBY_SWEEP_FAILED','LEDGER_DRIFT','LEDGER_UNAVAILABLE','MATCH_SWEEP_FAILED')),
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX technical_logs_expiry ON technical_logs(created_at);
