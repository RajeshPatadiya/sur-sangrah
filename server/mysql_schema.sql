-- Sur Sangrah — MySQL Reference Schema
-- Supports normalized sync envelopes + Gujarati/Hindi UTF-8 (utf8mb4)

CREATE DATABASE IF NOT EXISTS sur_sangrah CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sur_sangrah;

CREATE TABLE IF NOT EXISTS ss_records (
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  updated_at VARCHAR(40) NOT NULL,
  deleted_at VARCHAR(40) NULL,
  checksum VARCHAR(128) NULL,
  remote_revision VARCHAR(128) NOT NULL,
  payload JSON NOT NULL,
  PRIMARY KEY (entity_type, entity_id),
  INDEX idx_updated_at (entity_type, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
