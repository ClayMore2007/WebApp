PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  source_id TEXT,
  title TEXT NOT NULL,
  url TEXT,
  source_type TEXT,
  media_type TEXT,
  published_at TEXT,
  fetched_at TEXT,
  summary TEXT,
  content_hash TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (source_id) REFERENCES sources(id)
);

CREATE TABLE IF NOT EXISTS graph_nodes (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  label TEXT NOT NULL,
  parent_id TEXT,
  summary TEXT NOT NULL DEFAULT '',
  focus_score REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'confirmed',
  confidence TEXT NOT NULL DEFAULT 'medium',
  freshness TEXT NOT NULL DEFAULT 'unknown',
  cycle_status TEXT NOT NULL DEFAULT 'dormant',
  obsidian_path TEXT,
  x REAL NOT NULL DEFAULT 0,
  y REAL NOT NULL DEFAULT 0,
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS entity_profiles (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  label TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stock_master (
  ticker TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  exchange TEXT NOT NULL,
  market TEXT NOT NULL DEFAULT 'A股',
  board TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT '',
  pinyin_initials TEXT NOT NULL DEFAULT '',
  pinyin_aliases TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS graph_edges (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  target TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  exposure_level TEXT NOT NULL DEFAULT '',
  confidence TEXT NOT NULL DEFAULT 'medium',
  review_status TEXT NOT NULL DEFAULT 'confirmed',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (source) REFERENCES graph_nodes(id) ON DELETE CASCADE,
  FOREIGN KEY (target) REFERENCES graph_nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS evidence_sources (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  title TEXT NOT NULL,
  publisher TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  published_at TEXT,
  fetched_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS node_evidence (
  id TEXT PRIMARY KEY,
  node_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  claim TEXT NOT NULL,
  evidence_text TEXT NOT NULL DEFAULT '',
  confidence TEXT NOT NULL DEFAULT 'candidate',
  review_status TEXT NOT NULL DEFAULT 'pending',
  reviewed_at TEXT,
  expires_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (node_id) REFERENCES graph_nodes(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES evidence_sources(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS relation_evidence (
  id TEXT PRIMARY KEY,
  edge_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  claim TEXT NOT NULL,
  evidence_text TEXT NOT NULL DEFAULT '',
  confidence TEXT NOT NULL DEFAULT 'candidate',
  review_status TEXT NOT NULL DEFAULT 'pending',
  reviewed_at TEXT,
  expires_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (edge_id) REFERENCES graph_edges(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES evidence_sources(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS agent_tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  agent_lane TEXT NOT NULL,
  node_id TEXT,
  status TEXT NOT NULL DEFAULT 'todo',
  priority INTEGER NOT NULL DEFAULT 2,
  start_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  progress REAL NOT NULL DEFAULT 0,
  depends_on TEXT,
  summary TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (node_id) REFERENCES graph_nodes(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'manual',
  source_message_id TEXT,
  sender TEXT NOT NULL DEFAULT '',
  conversation_id TEXT NOT NULL DEFAULT '',
  raw_text TEXT NOT NULL,
  normalized_text TEXT NOT NULL DEFAULT '',
  note_date TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'raw_imported',
  ai_status TEXT NOT NULL DEFAULT 'pending',
  priority TEXT NOT NULL DEFAULT 'P5',
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS note_ai_outputs (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'deepseek',
  model TEXT NOT NULL DEFAULT '',
  prompt_version TEXT NOT NULL DEFAULT 'notes-v1',
  short_title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  detailed_summary TEXT NOT NULL DEFAULT '',
  key_points_json TEXT NOT NULL DEFAULT '[]',
  tags_json TEXT NOT NULL DEFAULT '[]',
  entities_json TEXT NOT NULL DEFAULT '[]',
  action_items_json TEXT NOT NULL DEFAULT '[]',
  related_node_ids_json TEXT NOT NULL DEFAULT '[]',
  importance_level TEXT NOT NULL DEFAULT '',
  confidence TEXT NOT NULL DEFAULT 'medium',
  raw_response_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS note_links (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  relation_type TEXT NOT NULL DEFAULT 'mentions',
  confidence TEXT NOT NULL DEFAULT 'candidate',
  review_status TEXT NOT NULL DEFAULT 'pending',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
  FOREIGN KEY (node_id) REFERENCES graph_nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS note_ingest_logs (
  id TEXT PRIMARY KEY,
  note_id TEXT,
  source TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'received',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS note_overview_analyses (
  id TEXT PRIMARY KEY,
  notes_signature TEXT NOT NULL,
  note_count INTEGER NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'deepseek',
  model TEXT NOT NULL DEFAULT '',
  analysis_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS investment_news_item_analysis (
  id TEXT PRIMARY KEY,
  source_url TEXT NOT NULL DEFAULT '',
  item_text TEXT NOT NULL DEFAULT '',
  source_title TEXT NOT NULL DEFAULT '',
  source_summary TEXT NOT NULL DEFAULT '',
  article_text TEXT NOT NULL DEFAULT '',
  article_status TEXT NOT NULL DEFAULT '',
  article_error TEXT NOT NULL DEFAULT '',
  analysis_json TEXT NOT NULL DEFAULT '{}',
  request_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS investment_news_digests (
  id TEXT PRIMARY KEY,
  source_key TEXT NOT NULL UNIQUE,
  industry_key TEXT NOT NULL DEFAULT '',
  industry_name TEXT NOT NULL DEFAULT '',
  digest_date TEXT NOT NULL,
  generated_at TEXT NOT NULL DEFAULT '',
  digest_text TEXT NOT NULL DEFAULT '',
  source_items_json TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_graph_nodes_type ON graph_nodes(type);
CREATE INDEX IF NOT EXISTS idx_graph_nodes_parent ON graph_nodes(parent_id);
CREATE INDEX IF NOT EXISTS idx_entity_profiles_type ON entity_profiles(entity_type);
CREATE INDEX IF NOT EXISTS idx_stock_master_code ON stock_master(code);
CREATE INDEX IF NOT EXISTS idx_stock_master_name ON stock_master(name);
CREATE INDEX IF NOT EXISTS idx_stock_master_initials ON stock_master(pinyin_initials);
CREATE INDEX IF NOT EXISTS idx_graph_edges_source ON graph_edges(source);
CREATE INDEX IF NOT EXISTS idx_graph_edges_target ON graph_edges(target);
CREATE INDEX IF NOT EXISTS idx_node_evidence_node ON node_evidence(node_id);
CREATE INDEX IF NOT EXISTS idx_node_evidence_source ON node_evidence(source_id);
CREATE INDEX IF NOT EXISTS idx_relation_evidence_edge ON relation_evidence(edge_id);
CREATE INDEX IF NOT EXISTS idx_relation_evidence_source ON relation_evidence(source_id);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_lane ON agent_tasks(agent_lane);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_node ON agent_tasks(node_id);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_status ON agent_tasks(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_source_message ON notes(source, source_message_id) WHERE source_message_id IS NOT NULL AND source_message_id != '';
CREATE INDEX IF NOT EXISTS idx_notes_note_date ON notes(note_date);
CREATE INDEX IF NOT EXISTS idx_notes_status ON notes(status);
CREATE INDEX IF NOT EXISTS idx_notes_ai_status ON notes(ai_status);
CREATE INDEX IF NOT EXISTS idx_notes_content_hash ON notes(content_hash);
CREATE INDEX IF NOT EXISTS idx_note_ai_outputs_note ON note_ai_outputs(note_id);
CREATE INDEX IF NOT EXISTS idx_note_links_note ON note_links(note_id);
CREATE INDEX IF NOT EXISTS idx_note_links_node ON note_links(node_id);
CREATE INDEX IF NOT EXISTS idx_note_overview_created ON note_overview_analyses(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_investment_news_item_analysis_url ON investment_news_item_analysis(source_url);
CREATE INDEX IF NOT EXISTS idx_investment_news_digests_date ON investment_news_digests(digest_date DESC, industry_key);
