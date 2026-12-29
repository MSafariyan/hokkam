CREATE TABLE players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  telegram_id bigint NOT NULL UNIQUE CHECK (telegram_id > 0),
  display_name varchar(128) NOT NULL,
  avatar text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE player_sessions (
  token_digest text PRIMARY KEY,
  launch_digest text UNIQUE NOT NULL,
  player_id uuid NOT NULL REFERENCES players(id),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > issued_at)
);
--> statement-breakpoint
CREATE INDEX sessions_player_issued ON player_sessions (player_id, issued_at);
