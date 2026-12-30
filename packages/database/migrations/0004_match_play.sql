CREATE TABLE game_snapshots (
 match_id uuid PRIMARY KEY REFERENCES lobby_rooms(id),
 version integer NOT NULL CHECK(version>=0),
 state jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE game_events (
 match_id uuid NOT NULL REFERENCES game_snapshots(match_id),
 version integer NOT NULL CHECK(version>=0),
 events jsonb NOT NULL,
 PRIMARY KEY(match_id,version)
);
--> statement-breakpoint
CREATE TABLE game_command_receipts (
 match_id uuid NOT NULL REFERENCES game_snapshots(match_id),
 player_id uuid NOT NULL REFERENCES players(id),
 command_id uuid NOT NULL,
 fingerprint text NOT NULL,
 version integer NOT NULL CHECK(version>0),
 PRIMARY KEY(match_id,player_id,command_id)
);
--> statement-breakpoint
CREATE TRIGGER immutable_game_events BEFORE UPDATE OR DELETE OR TRUNCATE ON game_events
 FOR EACH STATEMENT EXECUTE FUNCTION wallet_immutable();
--> statement-breakpoint
CREATE TRIGGER immutable_game_receipts BEFORE UPDATE OR DELETE OR TRUNCATE ON game_command_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION wallet_immutable();
