-- LeadX Prompt 15 — Multi-tenant workspace + RBAC + business membership + RLS
-- Apply after docs/schema-prompt09.sql (+ prior prompts).

-- Tenants: status + plan linkage
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS plan_id UUID,
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS default_timezone TEXT DEFAULT 'Asia/Kolkata';

-- Prefer CHECK statuses: ACTIVE/TRIAL/SUSPENDED/CANCELLED (stored lower/upper per app convention)
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
ALTER TABLE tenants
  ADD CONSTRAINT tenants_status_check
  CHECK (status IN ('active', 'trial', 'suspended', 'cancelled', 'archived',
                    'ACTIVE', 'TRIAL', 'SUSPENDED', 'CANCELLED', 'ARCHIVED'));

-- Tenant memberships (unique tenant + user)
CREATE TABLE IF NOT EXISTS tenant_memberships (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  user_id UUID NOT NULL REFERENCES users(id),
  role_id UUID,
  role TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('invited', 'active', 'suspended', 'removed',
                                         'INVITED', 'ACTIVE', 'SUSPENDED', 'REMOVED')),
  joined_at TIMESTAMPTZ,
  invited_by UUID,
  invited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_tenant_memberships_user ON tenant_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_memberships_tenant ON tenant_memberships(tenant_id);

-- Roles catalog
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO roles (id, code, name, description, is_system)
VALUES
  (gen_random_uuid(), 'OWNER', 'Owner', 'Full tenant control', TRUE),
  (gen_random_uuid(), 'ADMIN', 'Admin', 'Operational + team management', TRUE),
  (gen_random_uuid(), 'MANAGER', 'Manager', 'Business/campaign/lead management', TRUE),
  (gen_random_uuid(), 'MEMBER', 'Member', 'Lead/campaign operations', TRUE),
  (gen_random_uuid(), 'VIEWER', 'Viewer', 'Read-only', TRUE),
  (gen_random_uuid(), 'CUSTOM', 'Custom', 'Future custom role', TRUE)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- Business membership access levels
ALTER TABLE business_members
  ADD COLUMN IF NOT EXISTS access_level TEXT
  CHECK (access_level IS NULL OR access_level IN ('MANAGE', 'EDIT', 'VIEW'));

-- Team invitations — store token_hash only (never raw token)
CREATE TABLE IF NOT EXISTS team_invitations (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  email TEXT NOT NULL,
  role_id UUID,
  role TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMPTZ NOT NULL,
  invited_by UUID NOT NULL REFERENCES users(id),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_team_invitations_tenant ON team_invitations(tenant_id);
CREATE INDEX IF NOT EXISTS idx_team_invitations_email ON team_invitations(lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS idx_team_invitations_token_hash ON team_invitations(token_hash);

-- Workspace settings
CREATE TABLE IF NOT EXISTS workspace_settings (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL UNIQUE REFERENCES tenants(id),
  display_name TEXT NOT NULL,
  logo_url TEXT,
  default_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  default_lead_quality_threshold INTEGER NOT NULL DEFAULT 55,
  default_notification_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  enforce_business_scope BOOLEAN NOT NULL DEFAULT FALSE,
  invitation_expiry_days INTEGER NOT NULL DEFAULT 7,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Audit logs (extend)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  tenant_id UUID,
  user_id UUID,
  business_id UUID,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id UUID,
  entity_type TEXT,
  entity_id UUID,
  metadata JSONB,
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant ON audit_logs(tenant_id, created_at DESC);

-- Security events foundation
CREATE TABLE IF NOT EXISTS security_events (
  id UUID PRIMARY KEY,
  tenant_id UUID,
  user_id UUID,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at DESC);

-- ---------------------------------------------------------------------------
-- Row Level Security (defense-in-depth; service layer still required)
-- Assumes auth.uid() and app.current_tenant_id() session GUC helpers exist.
-- ---------------------------------------------------------------------------

ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_businesses ON businesses;
CREATE POLICY tenant_isolation_businesses ON businesses
  FOR ALL
  USING (
    tenant_id::text = current_setting('app.current_tenant_id', true)
    OR current_setting('app.is_platform_owner', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_campaigns ON campaigns;
CREATE POLICY tenant_isolation_campaigns ON campaigns
  FOR ALL
  USING (
    tenant_id::text = current_setting('app.current_tenant_id', true)
    OR current_setting('app.is_platform_owner', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_leads ON leads;
CREATE POLICY tenant_isolation_leads ON leads
  FOR ALL
  USING (
    tenant_id::text = current_setting('app.current_tenant_id', true)
    OR current_setting('app.is_platform_owner', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_memberships ON tenant_memberships;
CREATE POLICY tenant_isolation_memberships ON tenant_memberships
  FOR ALL
  USING (
    tenant_id::text = current_setting('app.current_tenant_id', true)
    OR current_setting('app.is_platform_owner', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_business_members ON business_members;
CREATE POLICY tenant_isolation_business_members ON business_members
  FOR ALL
  USING (
    tenant_id::text = current_setting('app.current_tenant_id', true)
    OR current_setting('app.is_platform_owner', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_invitations ON team_invitations;
CREATE POLICY tenant_isolation_invitations ON team_invitations
  FOR ALL
  USING (
    tenant_id::text = current_setting('app.current_tenant_id', true)
    OR current_setting('app.is_platform_owner', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_workspace_settings ON workspace_settings;
CREATE POLICY tenant_isolation_workspace_settings ON workspace_settings
  FOR ALL
  USING (
    tenant_id::text = current_setting('app.current_tenant_id', true)
    OR current_setting('app.is_platform_owner', true) = 'true'
  );

DROP POLICY IF EXISTS tenant_isolation_subscriptions ON subscriptions;
CREATE POLICY tenant_isolation_subscriptions ON subscriptions
  FOR ALL
  USING (
    tenant_id::text = current_setting('app.current_tenant_id', true)
    OR current_setting('app.is_platform_owner', true) = 'true'
  );
