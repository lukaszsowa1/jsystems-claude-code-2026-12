-- Migration 001: application core tables (ADR-002 section 4). Only app_* objects.

CREATE TABLE app_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_number TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  business_date TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('complaint', 'return')),
  reason_category TEXT NOT NULL CHECK (reason_category IN (
    'battery issue', 'connectivity issues', 'damaged in transport', 'manufacturing defect',
    'performance issues', 'screen defect', 'changed mind', 'does not meet expectations', 'wrong item delivered'
  )),
  order_number_input TEXT,
  order_state TEXT NOT NULL CHECK (order_state IN ('verified_completed', 'verified_not_completed', 'not_found', 'not_provided')),
  order_id INTEGER REFERENCES orders(id),
  product_id INTEGER REFERENCES products(id),
  customer_id INTEGER REFERENCES customers(id),
  form_category TEXT NOT NULL,
  form_model TEXT NOT NULL,
  form_purchase_date TEXT NOT NULL,
  effective_purchase_date TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  image_jpeg BLOB NOT NULL,
  image_original_type TEXT NOT NULL CHECK (image_original_type IN ('jpeg', 'png', 'webp')),
  image_original_bytes INTEGER NOT NULL,
  image_width INTEGER NOT NULL,
  image_height INTEGER NOT NULL,
  image_bytes INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  config_snapshot TEXT NOT NULL
);
CREATE INDEX app_cases_created_at ON app_cases(created_at);
CREATE INDEX app_cases_status ON app_cases(status);
CREATE INDEX app_cases_customer_id ON app_cases(customer_id);

CREATE TABLE app_case_steps (
  case_id INTEGER NOT NULL REFERENCES app_cases(id),
  step TEXT NOT NULL CHECK (step IN ('image_analysis', 'jev', 'agent')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'done', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error_code TEXT,
  last_error_message TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (case_id, step)
);

CREATE TABLE app_image_analyses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES app_cases(id),
  kind TEXT NOT NULL CHECK (kind IN ('complaint', 'return')),
  model_id TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX app_image_analyses_case ON app_image_analyses(case_id);

CREATE TABLE app_rule_evaluations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES app_cases(id),
  version INTEGER NOT NULL,
  facts TEXT NOT NULL,
  results TEXT NOT NULL,
  trigger TEXT NOT NULL CHECK (trigger IN ('created', 'facts_changed')),
  created_at TEXT NOT NULL,
  UNIQUE (case_id, version)
);

CREATE TABLE app_jev_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES app_cases(id),
  version INTEGER NOT NULL,
  model_requested TEXT NOT NULL,
  model_snapshot TEXT NOT NULL,
  request_id TEXT NOT NULL,
  state TEXT NOT NULL,
  raw_answers TEXT NOT NULL,
  judgments TEXT NOT NULL,
  thresholds TEXT NOT NULL,
  cost_usd REAL,
  created_at TEXT NOT NULL,
  UNIQUE (case_id, version)
);

CREATE TABLE app_policy_outcomes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES app_cases(id),
  version INTEGER NOT NULL,
  rule_evaluation_id INTEGER NOT NULL REFERENCES app_rule_evaluations(id),
  jev_run_id INTEGER REFERENCES app_jev_runs(id),
  outcome TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (case_id, version)
);

CREATE TABLE app_messages (
  id TEXT PRIMARY KEY,
  case_id INTEGER NOT NULL REFERENCES app_cases(id),
  seq INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system_event')),
  parts TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (case_id, seq)
);
CREATE INDEX app_messages_case_seq ON app_messages(case_id, seq);

CREATE TABLE app_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES app_cases(id),
  version INTEGER NOT NULL,
  policy_outcome_id INTEGER NOT NULL REFERENCES app_policy_outcomes(id),
  decision TEXT CHECK (decision IN ('accept', 'reject', 'partial_refund')),
  outcome TEXT,
  cited_rule_ids TEXT NOT NULL,
  known_issue_id TEXT,
  routing TEXT NOT NULL CHECK (routing IN ('ready', 'human', 'customer_info')),
  routing_reasons TEXT NOT NULL,
  conflict TEXT,
  customer_info_needed TEXT,
  source TEXT NOT NULL CHECK (source IN ('agent', 'policy_fallback')),
  message_id TEXT REFERENCES app_messages(id),
  created_at TEXT NOT NULL,
  UNIQUE (case_id, version)
);

CREATE TABLE app_final_decisions (
  case_id INTEGER PRIMARY KEY REFERENCES app_cases(id),
  decision TEXT NOT NULL CHECK (decision IN ('accept', 'reject', 'partial_refund')),
  decision_source TEXT NOT NULL CHECK (decision_source IN ('ai', 'human')),
  proposal_id INTEGER REFERENCES app_proposals(id),
  override_reason TEXT,
  decided_at TEXT NOT NULL,
  CHECK (decision_source <> 'human' OR (override_reason IS NOT NULL AND length(trim(override_reason)) > 0))
);

CREATE VIEW app_v_current_proposal AS
SELECT p.*
FROM app_proposals p
WHERE p.version = (SELECT MAX(p2.version) FROM app_proposals p2 WHERE p2.case_id = p.case_id);
