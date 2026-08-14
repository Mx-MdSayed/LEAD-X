-- LeadX Prompt 09 — multi-business / shared lead / business members / RLS
-- Apply after base docs/schema.sql (+ prior prompt schemas).

ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS business_type_custom TEXT,
  ADD COLUMN IF NOT EXISTS contact_email TEXT,
  ADD COLUMN IF NOT EXISTS contact_phone TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS onboarding JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS campaign_defaults JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_businesses_tenant_slug
  ON businesses(tenant_id, slug)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS business_offerings (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  type TEXT NOT NULL CHECK (type IN ('PRODUCT', 'SERVICE')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT,
  keywords TEXT[] NOT NULL DEFAULT '{}',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_business_offerings_business ON business_offerings(business_id);
CREATE INDEX IF NOT EXISTS idx_business_offerings_tenant ON business_offerings(tenant_id);

CREATE TABLE IF NOT EXISTS business_members (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  user_id UUID NOT NULL REFERENCES users(id),
  role TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_business_members_user ON business_members(user_id);
CREATE INDEX IF NOT EXISTS idx_business_members_tenant ON business_members(tenant_id);

-- Canonical leads remain in `leads`. Campaign-specific data lives here.
CREATE TABLE IF NOT EXISTS lead_campaigns (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  first_discovered_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL,
  qualification_status TEXT,
  quality_score INTEGER,
  delivery_status TEXT,
  verification_status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lead_id, campaign_id)
);
CREATE INDEX IF NOT EXISTS idx_lead_campaigns_campaign ON lead_campaigns(campaign_id);
CREATE INDEX IF NOT EXISTS idx_lead_campaigns_tenant_business ON lead_campaigns(tenant_id, business_id);
CREATE INDEX IF NOT EXISTS idx_lead_campaigns_lead ON lead_campaigns(lead_id);

ALTER TABLE credit_transactions
  ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id);
CREATE INDEX IF NOT EXISTS idx_credit_tx_business ON credit_transactions(business_id);

-- Integrity: campaigns and leads always owned
ALTER TABLE campaigns
  ALTER COLUMN tenant_id SET NOT NULL,
  ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE leads
  ALTER COLUMN tenant_id SET NOT NULL;

-- ---------------------------------------------------------------------------
-- Row Level Security (tenant isolation). App sets: SET LOCAL app.tenant_id = '...'
-- ---------------------------------------------------------------------------
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_offerings ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS businesses_tenant_isolation ON businesses;
CREATE POLICY businesses_tenant_isolation ON businesses
  USING (tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS business_offerings_tenant_isolation ON business_offerings;
CREATE POLICY business_offerings_tenant_isolation ON business_offerings
  USING (tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS business_members_tenant_isolation ON business_members;
CREATE POLICY business_members_tenant_isolation ON business_members
  USING (tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS campaigns_tenant_isolation ON campaigns;
CREATE POLICY campaigns_tenant_isolation ON campaigns
  USING (tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS leads_tenant_isolation ON leads;
CREATE POLICY leads_tenant_isolation ON leads
  USING (tenant_id::text = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS lead_campaigns_tenant_isolation ON lead_campaigns;
CREATE POLICY lead_campaigns_tenant_isolation ON lead_campaigns
  USING (tenant_id::text = current_setting('app.tenant_id', true));
