-- LeadX Prompt 11 — Lead Verification + Trust + Data Quality Engine

CREATE TABLE IF NOT EXISTS lead_verifications (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  campaign_id UUID REFERENCES campaigns(id),
  status TEXT NOT NULL,
  verification_score INTEGER,
  trust_score INTEGER,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  failure_reason TEXT,
  job_id UUID,
  profile_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_verifications_lead ON lead_verifications(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_verifications_tenant_status ON lead_verifications(tenant_id, status);

CREATE TABLE IF NOT EXISTS lead_verification_signals (
  id UUID PRIMARY KEY,
  verification_id UUID NOT NULL REFERENCES lead_verifications(id),
  signal_type TEXT NOT NULL,
  status TEXT NOT NULL,
  score INTEGER,
  evidence TEXT NOT NULL,
  provider TEXT NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ,
  metadata JSONB
);
CREATE INDEX IF NOT EXISTS idx_lead_verification_signals_verification
  ON lead_verification_signals(verification_id);

CREATE TABLE IF NOT EXISTS verification_policies (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID REFERENCES businesses(id),
  campaign_id UUID REFERENCES campaigns(id),
  name TEXT NOT NULL,
  minimum_score INTEGER NOT NULL DEFAULT 70,
  required_signals JSONB NOT NULL DEFAULT '[]'::jsonb,
  optional_signals JSONB NOT NULL DEFAULT '[]'::jsonb,
  delivery_policy TEXT NOT NULL DEFAULT 'VERIFIED_OR_PARTIAL',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lead_verification_reviews (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID REFERENCES campaigns(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  user_id UUID NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lead_verification_overrides (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  verification_id UUID,
  user_id UUID NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  previous_status TEXT NOT NULL,
  override_status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verification_batch_jobs (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID REFERENCES businesses(id),
  campaign_id UUID REFERENCES campaigns(id),
  requested_count INTEGER NOT NULL DEFAULT 0,
  processed_count INTEGER NOT NULL DEFAULT 0,
  verified_count INTEGER NOT NULL DEFAULT 0,
  partially_verified_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  requested_by UUID NOT NULL,
  lead_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  job_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT
);

-- Optional RLS sketches (tenant isolation)
-- ALTER TABLE lead_verifications ENABLE ROW LEVEL SECURITY;
-- CREATE POLICY lead_verifications_tenant ON lead_verifications
--   USING (tenant_id = current_setting('app.tenant_id')::uuid);
