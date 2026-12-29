CREATE TABLE wallet_accounts (
  id text PRIMARY KEY,
  player_id uuid GENERATED ALWAYS AS (
    CASE split_part(id, ':', 1)
      WHEN 'available' THEN split_part(id, ':', 2)::uuid
      WHEN 'reserved' THEN split_part(id, ':', 3)::uuid
    END
  ) STORED REFERENCES players(id),
  balance bigint NOT NULL DEFAULT 0,
  CHECK (balance BETWEEN -9007199254740991 AND 9007199254740991),
  CHECK (id = 'issuance' OR balance >= 0),
  CHECK (id = 'issuance' OR id ~ '^escrow:[^:]+$'
    OR (player_id IS NOT NULL AND (
      id = 'available:' || player_id::text OR
      (id ~ '^reserved:[^:]+:[^:]+$' AND split_part(id, ':', 3) = player_id::text)
    )))
);
--> statement-breakpoint
CREATE UNIQUE INDEX one_active_hold ON wallet_accounts (player_id)
  WHERE id LIKE 'reserved:%' AND balance > 0;
--> statement-breakpoint
CREATE TABLE wallet_journals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_key text UNIQUE NOT NULL CHECK (business_key <> ''),
  kind text NOT NULL,
  reference text NOT NULL,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  writer xid8 NOT NULL DEFAULT pg_current_xact_id()
);
--> statement-breakpoint
CREATE TABLE wallet_postings (
  journal_id uuid NOT NULL REFERENCES wallet_journals(id),
  account_id text NOT NULL REFERENCES wallet_accounts(id),
  delta bigint NOT NULL CHECK (delta <> 0 AND delta BETWEEN -9007199254740991 AND 9007199254740991),
  PRIMARY KEY (journal_id, account_id)
);
--> statement-breakpoint
CREATE INDEX postings_by_account ON wallet_postings (account_id) INCLUDE (delta);
--> statement-breakpoint
CREATE FUNCTION wallet_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'wallet history is append only';
END $$;
--> statement-breakpoint
CREATE TRIGGER immutable_journals BEFORE UPDATE OR DELETE OR TRUNCATE
  ON wallet_journals FOR EACH STATEMENT EXECUTE FUNCTION wallet_immutable();
--> statement-breakpoint
CREATE TRIGGER immutable_postings BEFORE UPDATE OR DELETE OR TRUNCATE
  ON wallet_postings FOR EACH STATEMENT EXECUTE FUNCTION wallet_immutable();
--> statement-breakpoint
-- Only the transaction creating a header can attach its postings.
CREATE FUNCTION wallet_apply_posting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM wallet_journals
    WHERE id = NEW.journal_id AND writer = pg_current_xact_id()) THEN
    RAISE EXCEPTION 'closed wallet journal';
  END IF;
  UPDATE wallet_accounts SET balance = balance + NEW.delta WHERE id = NEW.account_id;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER apply_posting AFTER INSERT ON wallet_postings
  FOR EACH ROW EXECUTE FUNCTION wallet_apply_posting();
--> statement-breakpoint
CREATE FUNCTION wallet_check_journal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME = 'wallet_journals' THEN target := NEW.id; ELSE target := NEW.journal_id; END IF;
  IF (SELECT count(*) < 2 OR sum(delta) <> 0 FROM wallet_postings
      WHERE journal_id = target) THEN
    RAISE EXCEPTION 'unbalanced wallet journal';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER balanced_journal AFTER INSERT ON wallet_journals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION wallet_check_journal();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER balanced_postings AFTER INSERT ON wallet_postings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION wallet_check_journal();
--> statement-breakpoint
CREATE VIEW wallet_reconciliation AS
  SELECT a.id, a.balance, coalesce(sum(p.delta), 0) AS posted
  FROM wallet_accounts a LEFT JOIN wallet_postings p ON a.id = p.account_id
  GROUP BY a.id;
