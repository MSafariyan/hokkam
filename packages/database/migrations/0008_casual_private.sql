-- Null entry denotes newly created free private rooms. Existing paid rooms retain
-- their original entry and settlement semantics.
ALTER TABLE lobby_rooms ALTER COLUMN tier DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE lobby_rooms ADD CONSTRAINT lobby_free_private_only CHECK (tier IS NOT NULL OR private);
--> statement-breakpoint
CREATE TABLE casual_match_results (
  match_id uuid PRIMARY KEY REFERENCES game_snapshots(match_id),
  outcome text NOT NULL CHECK (outcome IN ('WIN','REFUND')),
  winning_team integer CHECK (winning_team IN (0,1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  writer xid8 NOT NULL DEFAULT pg_current_xact_id(),
  CHECK ((outcome='WIN' AND winning_team IS NOT NULL) OR
         (outcome='REFUND' AND winning_team IS NULL))
);
--> statement-breakpoint
CREATE TRIGGER immutable_casual_results BEFORE UPDATE OR DELETE OR TRUNCATE ON casual_match_results
 FOR EACH STATEMENT EXECUTE FUNCTION wallet_immutable();
