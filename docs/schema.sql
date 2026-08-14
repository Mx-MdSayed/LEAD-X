-- LeadX V1 domain model (PostgreSQL)
-- Architecture reference for Prompt 01.
-- Indexes prepare common tenant/business/campaign query paths.
-- Do not run blindly against production without migrations tooling.

-- users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  phone TEXT,
  is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- tenants (workspaces)
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  owner_user_id UUID NOT NULL REFERENCES users(id),
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_members (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  user_id UUID NOT NULL REFERENCES users(id),
  role TEXT NOT NULL,
  status TEXT NOT NULL,
  invited_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_tenant_members_user ON tenant_members(user_id);

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  description TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id),
  permission_id UUID NOT NULL REFERENCES permissions(id),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS businesses (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  business_type TEXT NOT NULL,
  industry TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  products TEXT[] NOT NULL DEFAULT '{}',
  services TEXT[] NOT NULL DEFAULT '{}',
  website TEXT,
  email TEXT,
  phone TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  country TEXT,
  postal_code TEXT,
  target_market TEXT,
  logo_url TEXT,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_businesses_tenant ON businesses(tenant_id);
CREATE INDEX IF NOT EXISTS idx_businesses_tenant_status ON businesses(tenant_id, status);

CREATE TABLE IF NOT EXISTS campaigns (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  natural_language_requirement TEXT NOT NULL,
  -- Full targeting lives in targeting JSONB + campaign_targeting_versions
  targeting JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  credits_used INTEGER NOT NULL DEFAULT 0,
  credits_remaining_placeholder INTEGER,
  activated_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  current_targeting_version_id UUID,
  schedule_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  preferred_run_time TEXT NOT NULL DEFAULT '09:00',
  days_of_week JSONB NOT NULL DEFAULT '[]',
  next_run_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  allow_repeated_leads BOOLEAN NOT NULL DEFAULT FALSE,
  location_expansion_mode TEXT NOT NULL DEFAULT 'strict',
  daily_lead_limit INTEGER,
  max_retries INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campaigns_tenant_business ON campaigns(tenant_id, business_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_campaigns_next_run ON campaigns(next_run_at) WHERE schedule_enabled = TRUE;

CREATE TABLE IF NOT EXISTS campaign_targeting_versions (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  version INTEGER NOT NULL,
  targeting_snapshot JSONB NOT NULL,
  natural_language_requirement TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('ai', 'manual', 'ai_refined')),
  created_by UUID NOT NULL REFERENCES users(id),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id, version)
);

CREATE TABLE IF NOT EXISTS campaign_activities (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  actor_user_id UUID REFERENCES users(id),
  type TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campaign_activities_campaign ON campaign_activities(campaign_id, created_at DESC);

CREATE TABLE IF NOT EXISTS leads (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  business_name TEXT NOT NULL,
  contact_name TEXT,
  description TEXT,
  email TEXT,
  phone TEXT,
  website TEXT,
  industry TEXT,
  business_type TEXT,
  city TEXT,
  state TEXT,
  country TEXT,
  address TEXT,
  postal_code TEXT,
  latitude NUMERIC,
  longitude NUMERIC,
  source_provider TEXT NOT NULL,
  source_record_id TEXT,
  source_url TEXT,
  status TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  quality_score NUMERIC,
  relevance_score NUMERIC,
  intent_score NUMERIC,
  qualification_status TEXT,
  quality_classification TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'pending',
  delivered_at TIMESTAMPTZ,
  is_saved BOOLEAN NOT NULL DEFAULT FALSE,
  follow_up_at TIMESTAMPTZ,
  is_mock BOOLEAN NOT NULL DEFAULT FALSE,
  discovery_job_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_leads_tenant_business ON leads(tenant_id, business_id);
CREATE INDEX IF NOT EXISTS idx_leads_campaign ON leads(campaign_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_leads_verification_status ON leads(tenant_id, verification_status);
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(tenant_id, email);
CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(tenant_id, phone);
CREATE INDEX IF NOT EXISTS idx_leads_website ON leads(tenant_id, website);
CREATE INDEX IF NOT EXISTS idx_leads_saved ON leads(tenant_id, is_saved);
CREATE INDEX IF NOT EXISTS idx_leads_business_name ON leads(tenant_id, business_name);

CREATE TABLE IF NOT EXISTS lead_source_records (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  provider TEXT NOT NULL,
  external_id TEXT,
  source_url TEXT,
  raw_metadata JSONB,
  fetched_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_source_provider ON lead_source_records(provider);
CREATE INDEX IF NOT EXISTS idx_lead_source_external ON lead_source_records(provider, external_id);

CREATE TABLE IF NOT EXISTS lead_duplicates (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  duplicate_lead_id UUID NOT NULL REFERENCES leads(id),
  match_type TEXT NOT NULL CHECK (match_type IN ('exact', 'probable', 'possible')),
  confidence NUMERIC NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'merged', 'dismissed')),
  signals JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_duplicates_tenant ON lead_duplicates(tenant_id, status);

CREATE TABLE IF NOT EXISTS lead_discovery_jobs (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  targeting_version_id UUID,
  provider TEXT NOT NULL,
  status TEXT NOT NULL,
  request_key TEXT NOT NULL,
  preview BOOLEAN NOT NULL DEFAULT FALSE,
  requested_by UUID NOT NULL REFERENCES users(id),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  total_fetched INTEGER NOT NULL DEFAULT 0,
  total_normalized INTEGER NOT NULL DEFAULT 0,
  total_duplicates INTEGER NOT NULL DEFAULT 0,
  total_new_leads INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_discovery_jobs_campaign ON lead_discovery_jobs(campaign_id);
CREATE INDEX IF NOT EXISTS idx_discovery_jobs_status ON lead_discovery_jobs(tenant_id, status);

CREATE TABLE IF NOT EXISTS lead_verification_queue (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lead_verification_jobs (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  status TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  requested_by UUID NOT NULL REFERENCES users(id),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  checks_completed INTEGER NOT NULL DEFAULT 0,
  checks_passed INTEGER NOT NULL DEFAULT 0,
  checks_failed INTEGER NOT NULL DEFAULT 0,
  checks_unknown INTEGER NOT NULL DEFAULT 0,
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_verification_jobs_lead ON lead_verification_jobs(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_verification_jobs_status ON lead_verification_jobs(tenant_id, status);

CREATE TABLE IF NOT EXISTS lead_verification_evidence (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  verification_job_id UUID NOT NULL REFERENCES lead_verification_jobs(id),
  check_type TEXT NOT NULL,
  status TEXT NOT NULL,
  evidence TEXT NOT NULL,
  source TEXT NOT NULL,
  source_url TEXT,
  checked_at TIMESTAMPTZ NOT NULL,
  metadata JSONB
);
CREATE INDEX IF NOT EXISTS idx_lead_verification_evidence_lead ON lead_verification_evidence(lead_id);

CREATE TABLE IF NOT EXISTS lead_verification_history (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  job_id UUID NOT NULL REFERENCES lead_verification_jobs(id),
  status TEXT NOT NULL,
  score NUMERIC,
  profile TEXT NOT NULL,
  explanation TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_verification_history_lead ON lead_verification_history(lead_id, created_at DESC);

CREATE TABLE IF NOT EXISTS lead_data_freshness (
  lead_id UUID PRIMARY KEY REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  last_discovered_at TIMESTAMPTZ,
  last_verified_at TIMESTAMPTZ,
  next_verification_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS lead_verifications (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  layer INTEGER NOT NULL,
  status TEXT NOT NULL,
  score NUMERIC,
  summary TEXT NOT NULL,
  details JSONB,
  provider TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_verifications_lead ON lead_verifications(lead_id);

CREATE TABLE IF NOT EXISTS lead_scores (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  verification_score NUMERIC,
  relevance_score NUMERIC,
  intent_score NUMERIC,
  overall_quality_score NUMERIC,
  reasons JSONB NOT NULL DEFAULT '[]',
  scored_at TIMESTAMPTZ NOT NULL,
  model_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_scores_lead ON lead_scores(lead_id);

CREATE TABLE IF NOT EXISTS lead_qualification_history (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  targeting_version_id UUID,
  provider TEXT NOT NULL,
  model TEXT,
  prompt_version TEXT NOT NULL,
  qualification_status TEXT NOT NULL,
  relevance_score NUMERIC,
  intent_score NUMERIC,
  quality_score NUMERIC,
  quality_classification TEXT,
  matched_criteria JSONB NOT NULL DEFAULT '[]',
  unmatched_criteria JSONB NOT NULL DEFAULT '[]',
  positive_signals JSONB NOT NULL DEFAULT '[]',
  negative_signals JSONB NOT NULL DEFAULT '[]',
  unknown_signals JSONB NOT NULL DEFAULT '[]',
  reasoning_summary TEXT NOT NULL,
  recommendation TEXT,
  confidence NUMERIC,
  score_breakdown JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_qualification_history_lead ON lead_qualification_history(lead_id, created_at DESC);

CREATE TABLE IF NOT EXISTS lead_reviews (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  reviewer_id UUID NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_reviews_lead ON lead_reviews(lead_id);

CREATE TABLE IF NOT EXISTS campaign_schedule_jobs (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  targeting_version_id UUID,
  scheduled_for TIMESTAMPTZ NOT NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  status TEXT NOT NULL,
  discovery_job_id UUID,
  result_count INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  new_leads INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  qualified INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  credits_used INTEGER NOT NULL DEFAULT 0,
  average_quality_score NUMERIC,
  skip_reason TEXT,
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  triggered_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id, scheduled_for)
);
CREATE INDEX IF NOT EXISTS idx_campaign_schedule_jobs_campaign ON campaign_schedule_jobs(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_schedule_jobs_tenant ON campaign_schedule_jobs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_campaign_schedule_jobs_scheduled ON campaign_schedule_jobs(scheduled_for);
CREATE INDEX IF NOT EXISTS idx_campaign_schedule_jobs_status ON campaign_schedule_jobs(status);

CREATE TABLE IF NOT EXISTS campaign_daily_stats (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  date DATE NOT NULL,
  discovered INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  new_leads INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  qualified INTEGER NOT NULL DEFAULT 0,
  rejected INTEGER NOT NULL DEFAULT 0,
  credits_used INTEGER NOT NULL DEFAULT 0,
  average_quality_score NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id, date)
);
CREATE INDEX IF NOT EXISTS idx_campaign_daily_stats_campaign ON campaign_daily_stats(campaign_id, date);
CREATE INDEX IF NOT EXISTS idx_campaign_daily_stats_tenant ON campaign_daily_stats(tenant_id);

CREATE TABLE IF NOT EXISTS lead_deliveries (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  campaign_id UUID NOT NULL REFERENCES campaigns(id),
  lead_id UUID NOT NULL REFERENCES leads(id),
  schedule_job_id UUID,
  status TEXT NOT NULL,
  delivered_at TIMESTAMPTZ,
  viewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_deliveries_lead ON lead_deliveries(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_deliveries_campaign ON lead_deliveries(campaign_id);

CREATE TABLE IF NOT EXISTS notification_preferences (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  user_id UUID NOT NULL REFERENCES users(id),
  daily_lead_summary BOOLEAN NOT NULL DEFAULT TRUE,
  new_lead_alert BOOLEAN NOT NULL DEFAULT TRUE,
  campaign_failure_alert BOOLEAN NOT NULL DEFAULT TRUE,
  credit_low_alert BOOLEAN NOT NULL DEFAULT TRUE,
  subscription_alert BOOLEAN NOT NULL DEFAULT TRUE,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS lead_tags (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  business_id UUID NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  color TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, business_id, name)
);

CREATE TABLE IF NOT EXISTS lead_tag_assignments (
  lead_id UUID NOT NULL REFERENCES leads(id),
  tag_id UUID NOT NULL REFERENCES lead_tags(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (lead_id, tag_id)
);

CREATE TABLE IF NOT EXISTS lead_notes (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  author_user_id UUID NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lead_activities (
  id UUID PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  actor_user_id UUID REFERENCES users(id),
  type TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lead_activities_lead ON lead_activities(lead_id, created_at DESC);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  monthly_price NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  billing_interval TEXT NOT NULL DEFAULT 'monthly',
  trial_days INTEGER NOT NULL DEFAULT 0,
  trial_price NUMERIC,
  active_campaign_limit INTEGER,
  active_business_limit INTEGER,
  monthly_credit_limit INTEGER,
  monthly_lead_limit INTEGER,
  daily_lead_limit INTEGER,
  team_member_limit INTEGER,
  period_credit_allocation INTEGER NOT NULL DEFAULT 0,
  features JSONB NOT NULL DEFAULT '[]',
  feature_flags JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS plan_limits (
  id UUID PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  feature TEXT NOT NULL,
  limit_value INTEGER,
  unlimited BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (plan_id, feature)
);

CREATE TABLE IF NOT EXISTS plan_features (
  plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  feature TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (plan_id, feature)
);

CREATE TABLE IF NOT EXISTS plan_versions (
  id UUID PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  version INTEGER NOT NULL,
  price NUMERIC NOT NULL,
  currency TEXT NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL,
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (plan_id, version)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  status TEXT NOT NULL,
  billing_interval TEXT NOT NULL DEFAULT 'monthly',
  provider TEXT NOT NULL DEFAULT 'mock',
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  trial_start TIMESTAMPTZ,
  trial_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  cancelled_at TIMESTAMPTZ,
  external_subscription_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant ON subscriptions(tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_one_active
  ON subscriptions(tenant_id)
  WHERE status IN ('active', 'trialing', 'past_due');

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  subscription_id UUID REFERENCES subscriptions(id),
  amount NUMERIC NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_payment_id TEXT,
  invoice_id UUID,
  plan_id TEXT,
  paid_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_tenant ON payments(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  subscription_id UUID REFERENCES subscriptions(id),
  invoice_number TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  plan_id TEXT,
  billing_period_start TIMESTAMPTZ NOT NULL,
  billing_period_end TIMESTAMPTZ NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_invoices_tenant ON invoices(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id UUID PRIMARY KEY,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, event_id)
);

CREATE TABLE IF NOT EXISTS subscription_events (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  subscription_id UUID NOT NULL REFERENCES subscriptions(id),
  event_type TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscription_events_tenant ON subscription_events(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS credit_accounts (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL UNIQUE REFERENCES tenants(id),
  balance INTEGER NOT NULL DEFAULT 0,
  reserved INTEGER NOT NULL DEFAULT 0,
  monthly_limit INTEGER,
  used_credits INTEGER NOT NULL DEFAULT 0,
  remaining_credits INTEGER,
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  credit_account_id UUID NOT NULL REFERENCES credit_accounts(id),
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  balance_before INTEGER,
  balance_after INTEGER,
  reference_type TEXT,
  reference_id TEXT,
  description TEXT NOT NULL,
  campaign_id UUID REFERENCES campaigns(id),
  metadata JSONB,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_credit_tx_tenant ON credit_transactions(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS credit_costs (
  feature TEXT PRIMARY KEY,
  credits INTEGER NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS usage_periods (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  subscription_id UUID NOT NULL REFERENCES subscriptions(id),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS usage_records (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  period_id UUID NOT NULL REFERENCES usage_periods(id),
  feature TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  credits_used INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_usage_records_period ON usage_records(period_id, feature);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  user_id UUID NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  href TEXT,
  read_at TIMESTAMPTZ,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  tenant_id UUID REFERENCES tenants(id),
  business_id UUID REFERENCES businesses(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_time ON audit_logs(tenant_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS system_settings (
  id UUID PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  value JSONB NOT NULL,
  description TEXT,
  is_secret BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
