-- LeadX Prompt 13 — Daily Automatic Lead Generation + Scheduler + Delivery

CREATE TABLE IF NOT EXISTS campaign_automation_settings (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  frequency TEXT NOT NULL DEFAULT 'DAILY',
  preferred_time TEXT NOT NULL DEFAULT '09:00',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  daily_lead_target INTEGER NOT NULL DEFAULT 10,
  max_daily_leads INTEGER NOT NULL DEFAULT 20,
  minimum_quality_score INTEGER NOT NULL DEFAULT 55,
  minimum_trust_score INTEGER NOT NULL DEFAULT 50,
  require_verification BOOLEAN NOT NULL DEFAULT TRUE,
  delivery_mode TEXT NOT NULL DEFAULT 'AUTO_DELIVER',
  quality_mode TEXT NOT NULL DEFAULT 'QUALITY_FIRST',
  notification_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  email_digest_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  catch_up_missed_run BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id)
);
CREATE INDEX IF NOT EXISTS idx_cas_campaign ON campaign_automation_settings(campaign_id);
CREATE INDEX IF NOT EXISTS idx_cas_tenant ON campaign_automation_settings(tenant_id);

CREATE TABLE IF NOT EXISTS campaign_schedules (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  frequency TEXT NOT NULL,
  timezone TEXT NOT NULL,
  next_run_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  last_run_status TEXT,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campaign_schedules_next_run ON campaign_schedules(next_run_at) WHERE enabled = TRUE;
CREATE INDEX IF NOT EXISTS idx_campaign_schedules_tenant ON campaign_schedules(tenant_id);
CREATE INDEX IF NOT EXISTS idx_campaign_schedules_campaign ON campaign_schedules(campaign_id);

CREATE TABLE IF NOT EXISTS automation_runs (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  schedule_id UUID,
  automation_run_key TEXT NOT NULL,
  run_date DATE NOT NULL,
  status TEXT NOT NULL,
  requested_leads INTEGER NOT NULL DEFAULT 0,
  discovered_leads INTEGER NOT NULL DEFAULT 0,
  duplicate_leads INTEGER NOT NULL DEFAULT 0,
  verified_leads INTEGER NOT NULL DEFAULT 0,
  qualified_leads INTEGER NOT NULL DEFAULT 0,
  delivered_leads INTEGER NOT NULL DEFAULT 0,
  failed_leads INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  error_message TEXT,
  schedule_job_id UUID,
  triggered_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (automation_run_key)
);
CREATE INDEX IF NOT EXISTS idx_automation_runs_campaign ON automation_runs(campaign_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_tenant ON automation_runs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_status ON automation_runs(status);
CREATE INDEX IF NOT EXISTS idx_automation_runs_run_date ON automation_runs(run_date);
CREATE INDEX IF NOT EXISTS idx_automation_runs_key ON automation_runs(automation_run_key);

CREATE TABLE IF NOT EXISTS automation_run_stages (
  id UUID PRIMARY KEY,
  automation_run_id UUID NOT NULL REFERENCES automation_runs(id),
  stage TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  input_count INTEGER NOT NULL DEFAULT 0,
  output_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_automation_run_stages_run ON automation_run_stages(automation_run_id);

CREATE TABLE IF NOT EXISTS campaign_exclusions (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  type TEXT NOT NULL,
  value TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID
);
CREATE INDEX IF NOT EXISTS idx_campaign_exclusions_campaign ON campaign_exclusions(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_exclusions_type_value ON campaign_exclusions(type, value);

-- Extend lead_deliveries (Prompt 07) with automation fields
ALTER TABLE lead_deliveries ADD COLUMN IF NOT EXISTS automation_run_id UUID;
ALTER TABLE lead_deliveries ADD COLUMN IF NOT EXISTS quality_score INTEGER;
ALTER TABLE lead_deliveries ADD COLUMN IF NOT EXISTS trust_score INTEGER;
CREATE INDEX IF NOT EXISTS idx_lead_deliveries_status ON lead_deliveries(delivery_status);
CREATE INDEX IF NOT EXISTS idx_lead_deliveries_lead ON lead_deliveries(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_deliveries_campaign ON lead_deliveries(campaign_id);
CREATE INDEX IF NOT EXISTS idx_lead_deliveries_created ON lead_deliveries(created_at);

-- Notifications already exist; ensure type support for automation events in app layer.
