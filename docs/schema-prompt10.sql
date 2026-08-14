-- LeadX Prompt 10 — multi-source discovery, import, attribution, provider state

CREATE TABLE IF NOT EXISTS discovery_provider_configs (
  id UUID PRIMARY KEY,
  provider TEXT NOT NULL,
  tenant_id UUID REFERENCES tenants(id),
  status TEXT NOT NULL,
  configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
  has_secret BOOLEAN NOT NULL DEFAULT FALSE,
  daily_limit INTEGER,
  monthly_limit INTEGER,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  category TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lead_canonical_sources (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  provider TEXT NOT NULL,
  external_id TEXT,
  source_url TEXT,
  source_name TEXT NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_canonical_sources_lead ON lead_canonical_sources(lead_id);

CREATE TABLE IF NOT EXISTS lead_field_sources (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  field_name TEXT NOT NULL,
  value_hash TEXT NOT NULL,
  source_id UUID,
  source TEXT NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lead_field_sources_lead ON lead_field_sources(lead_id);

CREATE TABLE IF NOT EXISTS lead_discovery_history (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  provider TEXT NOT NULL,
  external_id TEXT,
  query_hash TEXT NOT NULL,
  discovered_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lead_discovery_history_campaign ON lead_discovery_history(campaign_id, provider);

CREATE TABLE IF NOT EXISTS provider_search_states (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  provider TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  cursor TEXT,
  last_successful_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id, provider, query_hash)
);

CREATE TABLE IF NOT EXISTS lead_import_batches (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID REFERENCES campaigns(id),
  file_name TEXT NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  processed_rows INTEGER NOT NULL DEFAULT 0,
  imported_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  rejected_rows INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS discovery_rejections (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  job_id UUID,
  provider TEXT NOT NULL,
  reason TEXT NOT NULL,
  business_name TEXT,
  external_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE lead_discovery_jobs
  ADD COLUMN IF NOT EXISTS query_hash TEXT,
  ADD COLUMN IF NOT EXISTS rejected_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_canonical_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_discovery_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_import_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lead_canonical_sources_tenant ON lead_canonical_sources;
CREATE POLICY lead_canonical_sources_tenant ON lead_canonical_sources
  USING (tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS lead_discovery_history_tenant ON lead_discovery_history;
CREATE POLICY lead_discovery_history_tenant ON lead_discovery_history
  USING (tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS lead_import_batches_tenant ON lead_import_batches;
CREATE POLICY lead_import_batches_tenant ON lead_import_batches
  USING (tenant_id::text = current_setting('app.tenant_id', true));
