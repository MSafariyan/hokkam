CREATE TABLE daily_reward_state (
 player_id uuid PRIMARY KEY REFERENCES players(id),
 last_claim_at timestamptz NOT NULL,
 sequence bigint NOT NULL CHECK(sequence>0)
);
--> statement-breakpoint
CREATE TABLE daily_claim_receipts (
 player_id uuid NOT NULL REFERENCES players(id),
 command_id uuid NOT NULL,
 response jsonb NOT NULL,
 PRIMARY KEY(player_id,command_id)
);
--> statement-breakpoint
CREATE TRIGGER immutable_claim_receipts BEFORE UPDATE OR DELETE OR TRUNCATE ON daily_claim_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION wallet_immutable();
