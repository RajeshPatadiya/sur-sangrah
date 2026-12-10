export const TAAL_KIT_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS taal_kit_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  taal_name TEXT NOT NULL DEFAULT 'Keherva',
  matra_count INTEGER NOT NULL DEFAULT 8,
  scale_sur TEXT NOT NULL DEFAULT 'C# (1 Kali)',
  tempo_bpm INTEGER,
  media_type TEXT NOT NULL DEFAULT 'audio',
  mime_type TEXT NOT NULL DEFAULT 'audio/mpeg',
  file_name TEXT NOT NULL DEFAULT '',
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  local_path TEXT,
  is_downloaded INTEGER NOT NULL DEFAULT 0,
  is_drm_protected INTEGER NOT NULL DEFAULT 1,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);
CREATE INDEX IF NOT EXISTS idx_taal_kit_taal ON taal_kit_items(taal_name, deleted_at);
`;

export const EVENT_BOOKINGS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS event_bookings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Santvani',
  event_date TEXT NOT NULL,
  event_time TEXT NOT NULL DEFAULT '20:00',
  end_time TEXT NOT NULL DEFAULT '',
  venue TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  organizer_name TEXT NOT NULL DEFAULT '',
  organizer_phone TEXT NOT NULL DEFAULT '',
  scale_sur TEXT NOT NULL DEFAULT '',
  linked_performance_list_id TEXT REFERENCES performance_lists(id) ON DELETE SET NULL,
  honorarium_amount TEXT NOT NULL DEFAULT '',
  advance_amount TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'booked',
  reminder_enabled INTEGER NOT NULL DEFAULT 1,
  reminder_minutes_before INTEGER NOT NULL DEFAULT 1440,
  notification_id TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);
CREATE INDEX IF NOT EXISTS idx_event_bookings_date ON event_bookings(event_date, deleted_at);
`;

export const SCHEMA_V1_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  stage_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_uri TEXT,
  default_tradition TEXT NOT NULL DEFAULT 'Hindustani / Gujarati Santvani',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  id TEXT PRIMARY KEY,
  app_name TEXT NOT NULL DEFAULT 'Sur Sangrah',
  theme_mode TEXT NOT NULL DEFAULT 'system',
  accent_palette TEXT NOT NULL DEFAULT 'saffron',
  font_size_scale REAL NOT NULL DEFAULT 1.0,
  gujarati_font TEXT NOT NULL DEFAULT 'noto_sans',
  layout_density TEXT NOT NULL DEFAULT 'comfortable',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  preferred_tradition TEXT NOT NULL DEFAULT 'Hindustani Classical',
  default_sa_note TEXT NOT NULL DEFAULT 'C',
  default_scale TEXT NOT NULL DEFAULT 'સફેદ 1 (C)',
  default_tanpura_pitch_hz REAL NOT NULL DEFAULT 261.63,
  default_metronome_bpm INTEGER NOT NULL DEFAULT 90,
  default_volume REAL NOT NULL DEFAULT 0.85,
  tuner_reference_hz REAL NOT NULL DEFAULT 440.0,
  auto_sync_enabled INTEGER NOT NULL DEFAULT 1,
  sync_wifi_only INTEGER NOT NULL DEFAULT 0,
  sync_on_mobile_data INTEGER NOT NULL DEFAULT 1,
  sync_paused INTEGER NOT NULL DEFAULT 0,
  sync_modules_json TEXT NOT NULL DEFAULT '{}',
  drive_root_folder_name TEXT NOT NULL DEFAULT 'Sur Sangrah',
  drive_folder_structure_json TEXT NOT NULL DEFAULT '{}',
  shortcut_order_json TEXT NOT NULL DEFAULT '[]',
  bhajan_visible_fields_json TEXT NOT NULL DEFAULT '[]',
  notifications_enabled INTEGER NOT NULL DEFAULT 1,
  reminder_config_json TEXT NOT NULL DEFAULT '{}',
  app_lock_enabled INTEGER NOT NULL DEFAULT 0,
  biometric_enabled INTEGER NOT NULL DEFAULT 0,
  log_retention_days INTEGER NOT NULL DEFAULT 90,
  media_storage_backend TEXT NOT NULL DEFAULT 'google_drive',
  structured_database_backend TEXT NOT NULL DEFAULT 'google_drive_json',
  remote_db_config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drive_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  photo_url TEXT,
  connected_at TEXT NOT NULL,
  root_folder_id TEXT,
  quota_limit_bytes INTEGER,
  quota_used_bytes INTEGER,
  last_synced_at TEXT
);

CREATE TABLE IF NOT EXISTS drive_folders (
  id TEXT PRIMARY KEY,
  logical_key TEXT NOT NULL UNIQUE,
  folder_name TEXT NOT NULL,
  parent_logical_key TEXT,
  cloud_folder_id TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_operations (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  local_file_path TEXT,
  target_folder_key TEXT,
  upload_session_uri TEXT,
  bytes_uploaded INTEGER NOT NULL DEFAULT 0,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'queued',
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_ops_status ON sync_operations(status, created_at);

CREATE TABLE IF NOT EXISTS sync_manifests (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  last_sync_at TEXT NOT NULL,
  total_synced_records INTEGER NOT NULL DEFAULT 0,
  manifest_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  local_json TEXT NOT NULL,
  cloud_json TEXT NOT NULL,
  local_updated_at TEXT NOT NULL,
  cloud_updated_at TEXT NOT NULL,
  cloud_revision TEXT,
  resolved_at TEXT,
  resolution TEXT
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gujarati_name TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL,
  kind TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#D97706',
  icon TEXT NOT NULL DEFAULT 'musical-notes',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS subcategories (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  gujarati_name TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS thaats (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gujarati_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS prahars (
  id TEXT PRIMARY KEY,
  index_number INTEGER NOT NULL,
  name TEXT NOT NULL,
  gujarati_name TEXT NOT NULL DEFAULT '',
  time_of_day_label TEXT NOT NULL DEFAULT '',
  start_time_24 TEXT NOT NULL,
  end_time_24 TEXT NOT NULL,
  icon_name TEXT NOT NULL DEFAULT 'sunny',
  color_hex TEXT NOT NULL DEFAULT '#D97706',
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS raags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gujarati_name TEXT NOT NULL DEFAULT '',
  hindi_name TEXT NOT NULL DEFAULT '',
  thaat TEXT NOT NULL DEFAULT '',
  jaati TEXT NOT NULL DEFAULT '',
  vadi TEXT NOT NULL DEFAULT '',
  samvadi TEXT NOT NULL DEFAULT '',
  aaroh TEXT NOT NULL DEFAULT '',
  avaroh TEXT NOT NULL DEFAULT '',
  pakad TEXT NOT NULL DEFAULT '',
  singing_time TEXT NOT NULL DEFAULT '',
  prahar_id TEXT REFERENCES prahars(id) ON DELETE SET NULL,
  prahar_name TEXT NOT NULL DEFAULT '',
  mood_rasa TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Classical',
  icon_key TEXT NOT NULL DEFAULT 'musical-notes',
  color_hex TEXT NOT NULL DEFAULT '#4338CA',
  description TEXT NOT NULL DEFAULT '',
  special_characteristics TEXT NOT NULL DEFAULT '',
  riyaz_notes TEXT NOT NULL DEFAULT '',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS raag_prahar_mappings (
  id TEXT PRIMARY KEY,
  raag_id TEXT NOT NULL REFERENCES raags(id) ON DELETE CASCADE,
  prahar_id TEXT NOT NULL REFERENCES prahars(id) ON DELETE CASCADE,
  tradition TEXT NOT NULL DEFAULT 'Hindustani Classical',
  priority INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS music_albums (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  cover_uri TEXT,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS music_tracks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  album_id TEXT REFERENCES music_albums(id) ON DELETE SET NULL,
  album_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Audio',
  singer TEXT NOT NULL DEFAULT '',
  instrument TEXT NOT NULL DEFAULT '',
  raag_id TEXT REFERENCES raags(id) ON DELETE SET NULL,
  raag_name TEXT NOT NULL DEFAULT '',
  scale_sur TEXT NOT NULL DEFAULT '',
  taal TEXT NOT NULL DEFAULT '',
  tempo_bpm INTEGER,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'audio/mpeg',
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  local_path TEXT,
  cover_uri TEXT,
  is_downloaded INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS playlist_items (
  id TEXT PRIMARY KEY,
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  music_track_id TEXT NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS pdf_books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  book_category TEXT NOT NULL DEFAULT 'Bhajan Books',
  description TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  file_name TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  page_count INTEGER NOT NULL DEFAULT 0,
  last_opened_page INTEGER NOT NULL DEFAULT 1,
  local_path TEXT,
  is_downloaded INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  last_opened_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS pdf_bookmarks (
  id TEXT PRIMARY KEY,
  pdf_book_id TEXT NOT NULL REFERENCES pdf_books(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS pdf_page_references (
  id TEXT PRIMARY KEY,
  pdf_book_id TEXT NOT NULL REFERENCES pdf_books(id) ON DELETE CASCADE,
  cloud_file_id_snapshot TEXT,
  pdf_title_snapshot TEXT NOT NULL,
  page_number INTEGER NOT NULL,
  custom_title TEXT NOT NULL,
  category_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS bhajans (
  id TEXT PRIMARY KEY,
  entry_type TEXT NOT NULL DEFAULT 'bhajan',
  title TEXT NOT NULL,
  alternate_title TEXT NOT NULL DEFAULT '',
  saakhi_doha TEXT NOT NULL DEFAULT '',
  linked_saakhi_id TEXT,
  gujarati_lyrics TEXT NOT NULL DEFAULT '',
  hindi_lyrics TEXT NOT NULL DEFAULT '',
  other_lyrics TEXT NOT NULL DEFAULT '',
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  subcategory_id TEXT REFERENCES subcategories(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  poet_writer TEXT NOT NULL DEFAULT '',
  singer TEXT NOT NULL DEFAULT '',
  traditional_source TEXT NOT NULL DEFAULT '',
  raag_id TEXT REFERENCES raags(id) ON DELETE SET NULL,
  raag_name TEXT NOT NULL DEFAULT '',
  thaat TEXT NOT NULL DEFAULT '',
  vadi TEXT NOT NULL DEFAULT '',
  samvadi TEXT NOT NULL DEFAULT '',
  aaroh TEXT NOT NULL DEFAULT '',
  avaroh TEXT NOT NULL DEFAULT '',
  pakad TEXT NOT NULL DEFAULT '',
  jaati TEXT NOT NULL DEFAULT '',
  prahar TEXT NOT NULL DEFAULT '',
  recommended_singing_time TEXT NOT NULL DEFAULT '',
  scale_sur TEXT NOT NULL DEFAULT '',
  taal TEXT NOT NULL DEFAULT '',
  laya TEXT NOT NULL DEFAULT '',
  music_track_id TEXT REFERENCES music_tracks(id) ON DELETE SET NULL,
  linked_pdf_book_id TEXT REFERENCES pdf_books(id) ON DELETE SET NULL,
  linked_pdf_page INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);
CREATE INDEX IF NOT EXISTS idx_bhajans_category ON bhajans(category_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_bhajans_music ON bhajans(music_track_id);

CREATE TABLE IF NOT EXISTS performance_lists (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  category_name TEXT NOT NULL DEFAULT '',
  subcategory_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  cover_color TEXT NOT NULL DEFAULT '#D97706',
  cover_icon TEXT NOT NULL DEFAULT 'mic',
  event_date TEXT,
  venue TEXT NOT NULL DEFAULT '',
  estimated_minutes INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS performance_list_items (
  id TEXT PRIMARY KEY,
  performance_list_id TEXT NOT NULL REFERENCES performance_lists(id) ON DELETE CASCADE,
  item_kind TEXT NOT NULL,
  sequence_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  category_name TEXT NOT NULL DEFAULT '',
  source_label TEXT NOT NULL DEFAULT '',
  bhajan_id TEXT REFERENCES bhajans(id) ON DELETE SET NULL,
  pdf_book_id TEXT REFERENCES pdf_books(id) ON DELETE SET NULL,
  pdf_page_number INTEGER,
  pdf_page_ref_id TEXT REFERENCES pdf_page_references(id) ON DELETE SET NULL,
  music_track_id TEXT REFERENCES music_tracks(id) ON DELETE SET NULL,
  raag_name TEXT NOT NULL DEFAULT '',
  prahar TEXT NOT NULL DEFAULT '',
  scale_sur TEXT NOT NULL DEFAULT '',
  estimated_minutes INTEGER NOT NULL DEFAULT 5,
  notes TEXT NOT NULL DEFAULT '',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);
CREATE INDEX IF NOT EXISTS idx_perf_items_list ON performance_list_items(performance_list_id, sequence_number);

CREATE TABLE IF NOT EXISTS favorite_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'heart',
  color TEXT NOT NULL DEFAULT '#EA580C',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS favorites (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES favorite_groups(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  title_snapshot TEXT NOT NULL,
  subtitle_snapshot TEXT NOT NULL DEFAULT '',
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);
CREATE INDEX IF NOT EXISTS idx_favorites_target ON favorites(target_type, target_id);

CREATE TABLE IF NOT EXISTS riyaz_routines (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  focus_type TEXT NOT NULL DEFAULT 'mixed',
  target_minutes INTEGER NOT NULL DEFAULT 30,
  raag_id TEXT REFERENCES raags(id) ON DELETE SET NULL,
  bhajan_id TEXT REFERENCES bhajans(id) ON DELETE SET NULL,
  tanpura_pitch TEXT NOT NULL DEFAULT 'C',
  metronome_bpm INTEGER NOT NULL DEFAULT 80,
  notes TEXT NOT NULL DEFAULT '',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS riyaz_sessions (
  id TEXT PRIMARY KEY,
  routine_id TEXT REFERENCES riyaz_routines(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  focus_type TEXT NOT NULL DEFAULT 'mixed',
  raag_id TEXT REFERENCES raags(id) ON DELETE SET NULL,
  bhajan_id TEXT REFERENCES bhajans(id) ON DELETE SET NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  target_minutes INTEGER NOT NULL DEFAULT 30,
  completed INTEGER NOT NULL DEFAULT 0,
  tanpura_note TEXT NOT NULL DEFAULT 'C',
  metronome_bpm INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  practiced_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS practice_recordings (
  id TEXT PRIMARY KEY,
  session_id TEXT REFERENCES riyaz_sessions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  raag_name TEXT NOT NULL DEFAULT '',
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  local_path TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS tanpura_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sa_note_index INTEGER NOT NULL DEFAULT 0,
  octave INTEGER NOT NULL DEFAULT 3,
  fine_cents INTEGER NOT NULL DEFAULT 0,
  pattern TEXT NOT NULL DEFAULT 'Sa-Pa',
  timbre TEXT NOT NULL DEFAULT 'classical_warm',
  volume REAL NOT NULL DEFAULT 0.85,
  gender_preset TEXT NOT NULL DEFAULT 'male',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS metronome_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  bpm INTEGER NOT NULL DEFAULT 90,
  beats_per_bar INTEGER NOT NULL DEFAULT 4,
  time_signature TEXT NOT NULL DEFAULT '4/4',
  sound_type TEXT NOT NULL DEFAULT 'tabla_dhin',
  accent_first_beat INTEGER NOT NULL DEFAULT 1,
  volume REAL NOT NULL DEFAULT 0.9,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS poster_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  format_id TEXT NOT NULL,
  background_color TEXT NOT NULL,
  gradient_colors_json TEXT NOT NULL,
  layers_json TEXT NOT NULL,
  default_event_fields_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS posters (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  template_id TEXT REFERENCES poster_templates(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  format_id TEXT NOT NULL,
  background_color TEXT NOT NULL,
  gradient_colors_json TEXT NOT NULL,
  layers_json TEXT NOT NULL,
  event_fields_json TEXT NOT NULL,
  exported_image_path TEXT,
  is_draft INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  record_id TEXT,
  record_title TEXT,
  duration_seconds INTEGER,
  metadata_json TEXT,
  timestamp TEXT NOT NULL,
  synced_to_drive INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_activity_logs_ts ON activity_logs(timestamp DESC);

CREATE TABLE IF NOT EXISTS backup_records (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  backup_type TEXT NOT NULL,
  format TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  local_path TEXT,
  cloud_file_id TEXT,
  record_summary_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS search_history (
  id TEXT PRIMARY KEY,
  query TEXT NOT NULL,
  filter_type TEXT NOT NULL DEFAULT 'all',
  searched_at TEXT NOT NULL
);
` + EVENT_BOOKINGS_TABLE_SQL + TAAL_KIT_TABLE_SQL;

export const NOTION_ECOSYSTEM_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS notion_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  auth_type TEXT NOT NULL DEFAULT 'internal',
  workspace_id TEXT NOT NULL,
  workspace_name TEXT NOT NULL,
  workspace_icon TEXT,
  bot_id TEXT,
  owner_label TEXT NOT NULL DEFAULT '',
  scopes_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  last_validated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notion_workspaces (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  icon TEXT,
  api_version TEXT NOT NULL DEFAULT '2025-09-03',
  page_count INTEGER NOT NULL DEFAULT 0,
  database_count INTEGER NOT NULL DEFAULT 0,
  last_discovered_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notion_page_mappings (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  sur_entity_type TEXT NOT NULL,
  sur_record_id TEXT NOT NULL,
  notion_page_id TEXT NOT NULL,
  notion_database_id TEXT,
  notion_data_source_id TEXT,
  notion_url TEXT NOT NULL DEFAULT '',
  parent_notion_page_id TEXT,
  parent_sur_record_id TEXT,
  category_id TEXT,
  source_provider TEXT NOT NULL DEFAULT 'notion',
  title TEXT NOT NULL DEFAULT '',
  local_updated_at TEXT,
  remote_updated_at TEXT,
  last_synced_at TEXT,
  checksum TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  conflict_status TEXT NOT NULL DEFAULT 'none',
  last_error TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(notion_page_id, sur_entity_type)
);
CREATE INDEX IF NOT EXISTS idx_notion_page_map_sur ON notion_page_mappings(sur_entity_type, sur_record_id);

CREATE TABLE IF NOT EXISTS notion_database_mappings (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  notion_database_id TEXT NOT NULL,
  notion_data_source_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  notion_url TEXT NOT NULL DEFAULT '',
  target_entity_type TEXT NOT NULL DEFAULT 'bhajan',
  target_category_id TEXT,
  property_map_json TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_synced_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notion_category_mappings (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  notion_source_id TEXT NOT NULL UNIQUE,
  notion_source_type TEXT NOT NULL DEFAULT 'page',
  notion_source_name TEXT NOT NULL,
  sur_category_id TEXT NOT NULL,
  sur_category_name TEXT NOT NULL,
  target_entity_type TEXT NOT NULL DEFAULT 'bhajan',
  auto_import_children INTEGER NOT NULL DEFAULT 1,
  sync_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notion_sync_configs (
  id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  connection_id TEXT,
  workspace_id TEXT,
  selected_category_ids_json TEXT NOT NULL DEFAULT '[]',
  selected_database_ids_json TEXT NOT NULL DEFAULT '[]',
  direction TEXT NOT NULL DEFAULT 'two_way',
  auto_sync_enabled INTEGER NOT NULL DEFAULT 0,
  sync_frequency_minutes INTEGER NOT NULL DEFAULT 30,
  sync_only_changed INTEGER NOT NULL DEFAULT 1,
  conflict_policy TEXT NOT NULL DEFAULT 'manual',
  delete_behavior TEXT NOT NULL DEFAULT 'preserve',
  sync_attachments INTEGER NOT NULL DEFAULT 1,
  bridge_drive_and_notion INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notion_sync_logs (
  id TEXT PRIMARY KEY,
  connection_id TEXT,
  direction TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  notion_page_id TEXT,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notion_sync_logs_ts ON notion_sync_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS notion_sync_queue (
  id TEXT PRIMARY KEY,
  connection_id TEXT,
  operation_type TEXT NOT NULL,
  sur_entity_type TEXT NOT NULL,
  sur_record_id TEXT NOT NULL,
  notion_page_id TEXT,
  notion_data_source_id TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued',
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notion_sync_queue_status ON notion_sync_queue(status, created_at);

CREATE TABLE IF NOT EXISTS notion_conflicts (
  id TEXT PRIMARY KEY,
  mapping_id TEXT NOT NULL,
  sur_entity_type TEXT NOT NULL,
  sur_record_id TEXT NOT NULL,
  notion_page_id TEXT NOT NULL,
  title TEXT NOT NULL,
  local_snapshot_json TEXT NOT NULL,
  notion_snapshot_json TEXT NOT NULL,
  local_updated_at TEXT NOT NULL,
  notion_updated_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  resolution TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notion_migrations (
  id TEXT PRIMARY KEY,
  migration_key TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  migration_version TEXT NOT NULL,
  seeder_name TEXT NOT NULL,
  status TEXT NOT NULL,
  records_processed INTEGER NOT NULL DEFAULT 0,
  records_created INTEGER NOT NULL DEFAULT 0,
  records_updated INTEGER NOT NULL DEFAULT 0,
  records_skipped INTEGER NOT NULL DEFAULT 0,
  errors_json TEXT NOT NULL DEFAULT '[]',
  executed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notion_backups (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  backup_scope TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  migration_version TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  record_count INTEGER NOT NULL DEFAULT 0,
  attachment_count INTEGER NOT NULL DEFAULT 0,
  local_path TEXT,
  checksum TEXT NOT NULL,
  manifest_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
`;

export const SAAKHI_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS saakhi_items (
  id TEXT PRIMARY KEY,
  verse_type TEXT NOT NULL DEFAULT 'saakhi',
  title TEXT NOT NULL,
  content_gujarati TEXT NOT NULL DEFAULT '',
  content_hindi TEXT NOT NULL DEFAULT '',
  content_other TEXT NOT NULL DEFAULT '',
  meaning_notes TEXT NOT NULL DEFAULT '',
  poet_writer TEXT NOT NULL DEFAULT '',
  raag_name TEXT NOT NULL DEFAULT '',
  category_label TEXT NOT NULL DEFAULT 'Santvani Saakhi',
  linked_bhajan_id TEXT REFERENCES bhajans(id) ON DELETE SET NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);
CREATE INDEX IF NOT EXISTS idx_saakhi_items_type ON saakhi_items(verse_type, deleted_at);
`;

export const POSTER_ASSETS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS poster_assets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  asset_category TEXT NOT NULL DEFAULT 'clipart',
  mime_type TEXT NOT NULL DEFAULT 'image/svg+xml',
  file_name TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  local_path TEXT,
  svg_markup TEXT,
  is_downloaded INTEGER NOT NULL DEFAULT 1,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'pending',
  cloud_file_id TEXT,
  cloud_revision TEXT,
  checksum TEXT
);
CREATE INDEX IF NOT EXISTS idx_poster_assets_cat ON poster_assets(asset_category, deleted_at);
`;
