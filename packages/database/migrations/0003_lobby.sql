CREATE TABLE lobby_rooms (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES players(id),
 tier integer NOT NULL CHECK(tier>0),
 private boolean NOT NULL,
 invite_hash text UNIQUE,
 expires_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','STARTING','CANCELLED')),
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE lobby_seats (
 room_id uuid NOT NULL REFERENCES lobby_rooms(id),
 seat integer NOT NULL CHECK(seat BETWEEN 0 AND 3),
 player_id uuid NOT NULL REFERENCES players(id),
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(room_id,seat),
 UNIQUE(room_id,player_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX one_lobby_per_player ON lobby_seats(player_id) WHERE active;
--> statement-breakpoint
CREATE TABLE lobby_receipts (
 player_id uuid NOT NULL REFERENCES players(id),
 command_id uuid NOT NULL,
 operation text NOT NULL,
 fingerprint text NOT NULL,
 result jsonb NOT NULL,
 PRIMARY KEY(player_id,operation,command_id)
);
--> statement-breakpoint
CREATE TRIGGER immutable_lobby_receipts BEFORE UPDATE OR DELETE OR TRUNCATE ON lobby_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION wallet_immutable();
