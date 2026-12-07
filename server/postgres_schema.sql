-- Sur Sangrah — PostgreSQL / PostgREST Reference Schema

CREATE TABLE IF NOT EXISTS public.ss_records (
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  deleted_at TEXT NULL,
  checksum TEXT NULL,
  remote_revision TEXT NOT NULL,
  payload JSONB NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_ss_records_updated_at
  ON public.ss_records (entity_type, updated_at);
