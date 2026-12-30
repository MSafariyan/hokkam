ALTER TABLE game_snapshots ADD COLUMN runtime jsonb;
--> statement-breakpoint
ALTER TABLE lobby_rooms DROP CONSTRAINT lobby_rooms_status_check;
--> statement-breakpoint
ALTER TABLE lobby_rooms ADD CONSTRAINT lobby_rooms_status_check
 CHECK (status IN ('OPEN','STARTING','CANCELLED','COMPLETED'));
--> statement-breakpoint
CREATE TABLE match_settlements (
 match_id uuid PRIMARY KEY REFERENCES game_snapshots(match_id),
 outcome text NOT NULL CHECK (outcome IN ('WIN','REFUND')),
 winning_team integer CHECK (winning_team IN (0,1)),
 journal_id uuid NOT NULL UNIQUE REFERENCES wallet_journals(id),
 CHECK ((outcome='WIN' AND winning_team IS NOT NULL) OR
        (outcome='REFUND' AND winning_team IS NULL))
);
--> statement-breakpoint
CREATE TRIGGER immutable_match_settlements BEFORE UPDATE OR DELETE OR TRUNCATE ON match_settlements
 FOR EACH STATEMENT EXECUTE FUNCTION wallet_immutable();
