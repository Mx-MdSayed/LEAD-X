-- LeadX Prompt 12 — AI Lead Qualification + Intelligent Scoring

CREATE TABLE IF NOT EXISTS lead_qualifications (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  model_provider TEXT NOT NULL,
  model_name TEXT NOT NULL,
  qualification_score INTEGER,
  intent_score INTEGER,
  relevance_score INTEGER,
  fit_score INTEGER,
  data_completeness_score INTEGER,
  risk_score INTEGER,
  confidence_score INTEGER,
  classification TEXT,
  quality_classification TEXT,
  qualification_status TEXT NOT NULL,
  lifecycle_status TEXT NOT NULL,
  reasoning TEXT NOT NULL,
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_information JSONB NOT NULL DEFAULT '[]'::jsonb,
  targeting_version_id UUID,
  prompt_version TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  priority TEXT,
  segment TEXT,
  trust_score_snapshot INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_qualifications_lead_campaign
  ON lead_qualifications(lead_id, campaign_id);

CREATE TABLE IF NOT EXISTS qualification_weights (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  campaign_id UUID,
  factor TEXT NOT NULL,
  weight NUMERIC NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qualification_policies (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID,
  campaign_id UUID,
  name TEXT NOT NULL,
  minimum_trust_score INTEGER NOT NULL DEFAULT 50,
  minimum_quality_score INTEGER NOT NULL DEFAULT 55,
  allowed_classifications JSONB NOT NULL DEFAULT '[]'::jsonb,
  require_verification BOOLEAN NOT NULL DEFAULT FALSE,
  require_contact BOOLEAN NOT NULL DEFAULT FALSE,
  require_location_match BOOLEAN NOT NULL DEFAULT FALSE,
  strictness TEXT NOT NULL DEFAULT 'BALANCED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_model_configs (
  id UUID PRIMARY KEY,
  provider TEXT NOT NULL,
  model_name TEXT NOT NULL,
  purpose TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT FALSE,
  max_tokens INTEGER NOT NULL,
  temperature NUMERIC NOT NULL,
  cost_per_unit NUMERIC NOT NULL DEFAULT 0,
  credit_cost NUMERIC NOT NULL DEFAULT 1,
  configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
  has_secret BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_usage_records (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID,
  campaign_id UUID,
  lead_id UUID,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  task TEXT NOT NULL,
  input_units INTEGER NOT NULL DEFAULT 0,
  output_units INTEGER NOT NULL DEFAULT 0,
  credits_used INTEGER NOT NULL DEFAULT 0,
  estimated_cost NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_qualification_jobs (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID,
  campaign_id UUID,
  requested_count INTEGER NOT NULL DEFAULT 0,
  processed_count INTEGER NOT NULL DEFAULT 0,
  qualified_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  requested_by UUID NOT NULL,
  lead_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS lead_quality_history (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  old_score INTEGER,
  new_score INTEGER,
  reason TEXT NOT NULL,
  model TEXT,
  policy_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
