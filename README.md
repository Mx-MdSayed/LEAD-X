# LeadX

**Find Better Leads. Grow Faster.**

LeadX is an AI-powered lead intelligence and lead generation SaaS.

Core journey:

**Discover → Verify → Qualify → Score → Manage → Export**

LeadX is not a social media marketing tool and not a generic CRM. It helps businesses discover and qualify higher-quality relevant leads across any industry or custom lead requirement.

> LeadX does **not** promise “99% genuine leads guaranteed” and never fabricates real leads. Development mock data is clearly labeled and separated from production.

---

## Stack

- React 18 + TypeScript
- Vite
- React Router DOM
- Tailwind CSS v4
- Lucide React
- React Hook Form
- TanStack React Table
- Recharts
- date-fns
- PostgreSQL domain model (schema reference in `docs/schema.sql`)

---

## Quick start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### Demo login

- Email: `demo@leadx.app`
- Password: `password`

Development auth does **not** auto-login. Use the demo accounts below.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run build` | Typecheck + production build |
| `npm run preview` | Preview production build |
| `npm run typecheck` | TypeScript only |
| `npm run lint` | Oxlint |
| `npm test` | Vitest (Prompt 02–07) |

---

## Architecture

```
src/
  app/                 # App shell
  components/
    ui/                # Reusable UI primitives
    layout/            # Public / App / Admin layouts
    common/            # Shared page helpers
  features/            # Route-level feature modules
  config/              # Plans, features, env, permissions
  services/            # Provider abstractions + mock implementations
  types/               # Domain TypeScript models
  routes/              # Router + auth guards
  data/                # Development seed / mock data
  hooks/ lib/ utils/
docs/
  schema.sql           # PostgreSQL domain model reference
```

### Multi-tenant hierarchy

```
User → Tenant/Workspace → Business Profile → Campaigns → Leads
```

One user can manage multiple businesses. Campaign and lead data stay separated by business.

### Provider switch

Configured via env (see `.env.example`):

- `VITE_AI_PROVIDER=mock|openai`
- `VITE_LEAD_PROVIDER=mock|real-provider`
- `VITE_PAYMENT_PROVIDER=mock|stripe|razorpay`
- `VITE_AUTH_PROVIDER=mock|…`

Server secrets (`AI_API_KEY`, `LEAD_PROVIDER_API_KEY`, `PAYMENT_PROVIDER_SECRET`, `DATABASE_URL`, etc.) must **never** be exposed as `VITE_*` variables.

Service factory: `src/services/index.ts`

### Centralized plan config

Pricing and campaign limits live in `src/config/plans.ts` only:

| Plan | Price | Active campaigns |
| --- | --- | --- |
| Trial (first month) | ₹99 | 1 |
| Starter | ₹599 | 2 |
| Growth | ₹1,499 | 5 |
| Professional | ₹2,999 | 10 |
| Enterprise | ₹9,999 | 25+ (configurable) |

Credit quantities are intentionally not finalized; the credit service architecture supports admin configuration later.

### Security principles (foundation)

- Never trust `tenantId`, `businessId`, role, or permission from the frontend alone
- Server-side ownership/membership checks are required for protected APIs
- Role/permission helpers in the UI are for gating only
- Audit logging sanitizes sensitive metadata
- Safe error mapping never exposes stack traces to end users

---

## Routes

### Public

`/`, `/pricing`, `/login`, `/register`, `/forgot-password`

### Customer app

`/app/dashboard`, `/app/businesses`, `/app/campaigns`, `/app/leads`, `/app/saved-leads`, `/app/analytics`, `/app/team`, `/app/subscription`, `/app/notifications`, `/app/settings`

### Admin

`/admin`, `/admin/users`, `/admin/tenants`, `/admin/businesses`, `/admin/campaigns`, `/admin/leads`, `/admin/plans`, `/admin/credits`, `/admin/settings`, `/admin/activity`

---

## What Prompt 01 includes

- Vite + React + TypeScript + Tailwind foundation
- Public, customer, and admin layouts
- Route placeholders and seeded demo screens
- Domain types for tenants, businesses, campaigns, leads, verification, scores, credits, subscriptions, notifications, audit logs
- Service abstractions + mock providers for auth, AI, lead data, verification, credits, subscription, payments, notifications, audit
- Centralized plan / feature / permission / env configuration
- PostgreSQL schema reference
- `.env.example` and this README

## Intentionally not included yet

- Real AI / lead / payment providers
- WhatsApp / SMS / email automation
- Production lead harvesting
- Full CRM workflows
- Real scraping or paid data connectors

---

## Prompt 02 — Auth, multi-tenant, businesses, RBAC

Implemented on top of Prompt 01:

- Registration → auto tenant + OWNER membership + onboarding
- Login / logout / session persistence (no auto-login)
- Onboarding wizard (welcome → business → lead interest)
- Business CRUD, archive/restore, prominent business switcher
- Team invite/role/suspend/remove foundation (email mocked, never claims delivery)
- Centralized RBAC (`OWNER` / `ADMIN` / `MANAGER` / `SALES_EXECUTIVE`)
- Tenant/business isolation in services (foreign IDs → 404)
- Profile + security settings, subscription limit service
- Audit events for auth, business, and team actions
- Tests: `npm test` (19 cases)

### Demo accounts

| Email | Password | Role |
| --- | --- | --- |
| `demo@leadx.app` | `password` | OWNER (+ super admin) |
| `manager@leadx.app` | `password` | MANAGER |
| `sales@leadx.app` | `password` | SALES_EXECUTIVE |
| `other@leadx.app` | `password` | OWNER of isolated tenant |

---

## Prompt 03 — AI Campaign Builder + Targeting Engine

Implemented on top of Prompt 02:

- Multi-step AI Campaign Builder at `/app/campaigns/new` (business → requirement → AI → targeting → settings → preview)
- Natural-language requirement analysis via `aiCampaignBuilderService`
- AI provider abstraction: `MockAIProvider` (dev) + `OpenAIProvider` adapter (structured schema; safe fail in production without server key)
- Editable targeting: lead types, business types, industries, multi-location, keywords, exclusions, ICP, qualification
- Manual campaign creation path when AI is unavailable
- Campaign lifecycle: draft, activate, pause, resume, duplicate, archive, restore
- `campaign_targeting_versions` history (`ai` / `manual` / `ai_refined`) — versions never deleted
- Campaign list + detail tabs (Overview / Targeting functional; Leads / Analytics empty until Prompt 04+)
- Server-side campaign limit checks via `subscriptionLimitService.canCreateCampaign()`
- Credit usage placeholders only — no frontend deduction
- Tenant isolation and permission checks on every campaign mutation
- Tests: `npm test` (Prompt 02 + Prompt 03 suites)

### Intentionally deferred (Prompt 04+)

- Real lead discovery / scraping / paid lead-data APIs
- Credit deduction for discovery jobs
- Payment gateway
- Lead verification pipeline depth
- Campaign analytics charts

---

## Prompt 04 — Core Lead Discovery Engine

Implemented on top of Prompt 03:

- `LeadDataProvider` abstraction + `MockLeadDataProvider` + `GenericExternalProviderAdapter`
- `leadProviderConfig` (limits, timeout, preview/standard caps)
- Discovery request/response + raw → normalized lead pipeline
- `leadNormalizationService`, `leadDeduplicationService` (exact/probable/possible; tenant-scoped)
- `leadDiscoveryService` / `leadDiscoveryJobService` with rate limiting + idempotency keys
- Active-campaign-only persistence; preview does not save production leads
- Source records + verification queue foundation (`verificationStatus = pending`, `qualityScore = null`)
- Leads list/detail with filters; campaign **Find Leads** discovery panel
- Credit check foundation (`canDiscover` / `previewUsage`) — no deduction yet
- Schema tables: `leads`, `lead_source_records`, `lead_duplicates`, `lead_discovery_jobs`
- Tests: `npm test` (Prompt 02–04)

### Intentionally deferred (Prompt 05+)

- Full verification / authenticity pipeline
- AI qualification depth
- Lead quality scoring
- Scheduled daily/weekly discovery workers
- Real paid provider credentials
- Credit deduction finalization

---

## Prompt 05 — Lead Verification + Evidence Engine

Implemented on top of Prompt 04:

- Verification jobs, evidence, history, and data freshness models
- Configurable profiles (`standard` / `strict` / `enterprise`) + weights in `src/config/verification.ts`
- Checks: business identity, website, email, phone, location, industry, business type, source, domain consistency, duplicates
- `verificationRuleEngine` + Verification Confidence Score (not a genuineness %)
- `MockVerificationProvider` with verified / partial / failed / unavailable scenarios
- Queue service: enqueue lead/campaign/selected, process, retry, re-verify
- Rate limiting + verification credit architecture (no browser deduction)
- Leads list/detail verification UI with transparent explanations
- Tests: `npm test` (Prompt 02–05)

### Intentionally deferred (Prompt 06+)

- AI qualification / campaign fit scoring depth
- Overall lead quality score beyond verification confidence
- Automatic re-verification scheduler
- Live website reachability / paid verification vendors
- Final credit billing for verification

---

## Prompt 06 — AI Lead Qualification + Lead Quality Scoring

Implemented on top of Prompt 05:

- `aiQualificationService` (`qualifyLead` / `qualifyBatch` / `requalifyLead` / `explainScore` / review APIs)
- `leadScoringService` with configurable weights (verification 25% · relevance 35% · intent 15% · completeness 15% · source 10%)
- Strongly typed `LeadQualificationResult` + qualification history + human reviews (AI result never overwritten)
- Mock AI qualification provider (deterministic scenarios) + OpenAI adapter architecture
- Strict AI output validation — invalid responses → `insufficient_data`, no invented scores
- Targeting version + provider/model/`lead-qualification-v1` prompt version on every result
- Qualification credit foundation (`estimate` / `canQualify` / reserve / consume / release) — no frontend deduction
- Leads list: Quality / Relevance / Intent / Qualification columns, filters, server-side sort, **AI Qualify Selected**
- Lead detail AI Qualification tab with score breakdown, matched/unknown signals, disclaimer
- Tests: `npm test` (Prompt 02–06)

### Intentionally deferred (Prompt 07+)

- Customer lead feed / delivery workflows
- Outreach sequences and conversion tracking
- Admin UI for live weight/threshold editing
- Final credit billing for qualification
- Scheduled requalification workers
- Production OpenAI structured-output wiring with server keys

---

## Prompt 07 — Automatic Daily Lead Generation + Scheduler + Delivery

Implemented on top of Prompt 06:

- `campaignSchedulerService` — register / update / pause / resume / calculateNextRun / executeDueCampaigns / runNow
- Server-side schedule jobs (`campaign_schedule_jobs`) with idempotency on `campaignId + scheduledFor`
- Distributed lock abstraction (`schedulerLockService`) for duplicate-run prevention
- IANA timezone scheduling (default `Asia/Kolkata`, not hard-coded for every user)
- Daily pipeline: Discovery → Verify → Qualify → Deliver → Notify → Stats → Next run
- `leadDeliveryService` with delivery statuses (pending/delivered/viewed/…)
- Lead inbox views: New Today / Verified / Qualified / High Quality / Saved / Viewed
- Campaign analytics + recharts (7/30/90 day) + health (healthy/warning/paused/limit_reached/error)
- Notifications: in-app daily summary / zero-result / failure / low-credit foundation; email channel architecture ready
- Discovery strategy rotation + targeting suggestions (rule-based, never auto-apply)
- Provider failover foundation (configured providers only)
- Credits: estimate → reserve → consume / release on failure
- Tests: `npm test` (Prompt 02–07)

### Intentionally deferred (Prompt 08+)

- Outreach / messaging (email/SMS/WhatsApp send)
- Conversion tracking CRM workflows
- Production worker process / Redis lock
- Multi-provider paid connectors

---

## Prompt 08 — Subscription + Plan + Credit + SaaS Billing Foundation

Implemented on top of Prompt 07:

- Configurable plans: Trial ₹99 (`TRIAL_99`), Starter ₹599, Growth ₹1,499, Pro ₹2,999, Enterprise ₹9,999 — prices/limits in `src/config/plans.ts` (mutable `planCatalog`)
- Plan limits + feature flags (`plan_limits` / `plan_features` schema + `planLimitService`)
- Subscriptions: one active per tenant; statuses trialing/active/past_due/paused/cancelled/expired
- Payments + invoices models; activate only after server verification / webhook (never frontend success alone)
- `PaymentProvider` abstraction + `MockPaymentProvider` (dev only) + Razorpay adapter foundation
- Idempotent `paymentWebhookService` (`provider + eventId`)
- Credits: `credit_accounts` (balance + reserved), append-only ledger, reserve → consume / release
- Configurable credit costs (`src/config/billing.ts`) — no charge for viewing/filtering/sorting leads
- Usage periods + usage records; grace period config (`gracePeriodDays`)
- Trial expire / convert; upgrade & downgrade checkout foundation; cancel-at-period-end
- UI: `/pricing`, `/app/billing`, `/checkout/:plan`, subscription status banner, `/admin/billing` (alias `/owner/billing`)
- Platform MRR from active recurring subscriptions (super-admin only)
- Plan versioning seed foundation; subscription events + billing audit actions
- Tests: `src/tests/prompt08.test.ts` (full suite Prompt 02–08)

### Intentionally deferred (Prompt 09+)

- Live Indian gateway (Razorpay/Cashfree/PayU) with server secrets + signed webhooks in production
- Complex proration engine beyond provider-supported upgrades
- Credit pack one-time purchases UI
- PDF invoice generation / download pipeline
- Production Redis-backed billing workers

---

## Prompt 09 — Multi-Tenant + Multi-Business + Multi-Campaign Management

Implemented on top of Prompt 08:

- Multi-business per tenant with slug, pause/archive/restore, soft-delete foundation, onboarding progress
- Configurable business types (`src/config/businessTypes.ts`) + separate industry
- `business_offerings`, `business_members`, `lead_campaigns` (shared master lead + campaign-specific quality)
- Cross-business lead sharing **disabled** by default
- Business switcher + dashboard business filter (All / specific)
- Business detail analytics, settings (`/app/businesses/:id/settings`), create/list search/sort
- Campaign create inherits business campaign defaults; archive business pauses/archives campaigns
- Scheduler skips `BUSINESS_INACTIVE` when business paused/archived
- Credit ledger attribution via `businessId` (+ campaignId)
- `permissionService.canAccessBusiness` / campaign / lead; RLS policies in `docs/schema-prompt09.sql`
- Tenant aggregation via `analyticsService`
- Tests: `src/tests/prompt09.test.ts` (full suite Prompt 02–09)

### Intentionally deferred (Prompt 10+)

- Full per-business RBAC UI for assigning every tenant member
- Production Postgres RLS session wiring (`SET LOCAL app.tenant_id`)
- Advanced multi-campaign lead merge UX
- Outreach / conversion CRM

---

## Prompt 10 — Multi-Source Lead Discovery + Smart Search Engine

Implemented on top of Prompt 09:

- `leadDiscoveryEngine` — discover / discoverBatch / query build / multi-provider selection / filter / normalize / dedupe / attribute
- `LeadDiscoveryProvider` + `discoveryProviderRegistry` (MOCK, EXTERNAL stub, USER_IMPORT)
- `smartQueryBuilder` + keyword normalization + controlled synonym suggestions (never auto-applied)
- Location modes strict/region/custom; Kolkata/Calcutta normalization (raw preserved)
- Excluded-keyword filtering + rejection reasons with metrics
- Identity confidence (`leadIdentityService`) separate from quality/genuineness
- Canonical sources + field provenance hashes (`leadSourceService`)
- CSV import with validation (no auto-verify)
- Discovery history, query hash, provider search cursors, provider health
- Credits: reserve → consume / release on engine discovery
- Owner `/admin/discovery` (+ nav); campaign targeting preview in discovery panel
- Schema: `docs/schema-prompt10.sql`
- Tests: `src/tests/prompt10.test.ts` (full suite Prompt 02–10)

### Intentionally deferred (Prompt 11+)

- Live paid directory/SERP providers with server keys
- Aggressive multi-provider parallel fan-out UI
- Full admin synonym dictionary CRUD
- Production rate-limit store (Redis)

---

## Prompt 11 — Lead Verification + Trust + Data Quality Engine

Implemented on top of Prompt 10 (extends Prompt 05 verification — does not rebuild it):

- Pipeline stages remain separate: Discovery → Normalization → Dedup → **Verification** → Trust → AI Qualification → Delivery
- Statuses: pending, in_progress, verified, partially_verified, failed, unverifiable, expired
- `lead_verifications` + `lead_verification_signals` (PASS/FAIL/PARTIAL/UNKNOWN/NOT_CHECKED; UNKNOWN ≠ FAIL)
- Trust Score (0–100, configurable weights) **≠** Verification Confidence **≠** Lead Quality Score
- Website / email format / phone format / address / location / category / source reliability / freshness / duplicate risk
- Email deliverability & phone reachability default to UNKNOWN (no unsolicited mail/calls)
- `verification_policies` (required/optional signals, min score, deliveryPolicy)
- Manual review + auditable override (signals never overwritten)
- Reverification preserves history; expiry → EXPIRED (lead not deleted)
- Batch jobs (`verification_batch_jobs`) + `/app/verification` queue UI
- Credits: wired to Prompt 08 `creditService` reserve → consume / release
- Delivery policy gate: ONLY_VERIFIED / VERIFIED_OR_PARTIAL / ALL_DISCOVERED
- Provider registry abstraction (mock email/phone/domain/address adapters)
- Schema: `docs/schema-prompt11.sql`
- Tests: `src/tests/prompt11.test.ts`

### Intentionally deferred (Prompt 12+)

- Live paid email/phone reachability providers with server secrets
- Full DNS/HTTPS live probes from production workers
- AI qualification gate UX refinements consuming verification status
- Admin CRUD UI for verification policy templates

---

## Prompt 12 — AI Lead Qualification + Intelligent Lead Scoring Engine

Implemented on top of Prompt 11 (extends Prompt 06 — does not rebuild):

- Campaign-specific AI qualification (`lead_qualifications`) with lifecycle statuses
- Trust Score remains separate from Lead Quality / Intent / Confidence / Risk
- Configurable factor weights + `qualification_policies` + `qualificationRuleEngine` (AI cannot override hard rules)
- `aiProviderRegistry` (LLM/CLASSIFICATION) + structured JSON validation + hallucination/safety checks
- Credits via Prompt 08 `creditService`; `ai_usage_records` + tenant usage on Billing
- Batch async jobs (`ai_qualification_jobs`), requalification, stale on targeting change, quality history
- Priority + segments + Recommended Leads inbox; delivery gate considers qualification policy
- Owner `/admin/ai` analytics (no customer lead payloads); schema `docs/schema-prompt12.sql`
- Tests: `src/tests/prompt12.test.ts`

### Intentionally deferred (Prompt 13+)

- Live OpenAI/Anthropic keys in production workers
- Embedding-based semantic match providers
- Full campaign AI dashboard charts
- Customer-facing strictness settings UI beyond service/API

---

## Prompt 13 — Daily Automatic Lead Generation + Scheduler + Lead Delivery

Extends Prompt 07 scheduler (does not rebuild). Customer activates a campaign once; the server-side worker discovers → normalizes → dedupes → verifies → qualifies → quality-gates → delivers → notifies on schedule.

- `campaign_automation_settings` — target/max daily leads, timezone, quality/trust thresholds, `AUTO_DELIVER` / `REVIEW_FIRST`, `QUALITY_FIRST` mode
- `automation_runs` + `automationRunKey` idempotency (`campaignId|localDate|scheduleId`) + `automation_run_stages`
- `campaign_exclusions` / do-not-deliver (LEAD, DOMAIN, PHONE, EMAIL, KEYWORD)
- Plan/credit/daily capacity checks before paid ops; `LIMIT_REACHED` events; fairness by campaign priority
- Missed-run handling (`MISSED`) with optional single catch-up — never multi-day backfill
- UI: `/app/leads/today`, `/app/campaigns/:id/automation`, `/app/automation/history`, `/admin/automation`
- Notifications: `LEADS_READY`, `AUTOMATION_COMPLETED` / `FAILED`, `LIMIT_REACHED`, email digest foundation
- Schema: `docs/schema-prompt13.sql` · Tests: `src/tests/prompt13.test.ts`
- No fabricated leads; daily targets are goals, not guarantees

### Intentionally deferred (Prompt 14+)

- Durable job queue (Redis/BullMQ) beyond in-process worker
- WhatsApp / SMS / push notification providers
- CUSTOM_INTERVAL calendar UI
- Cross-tenant marketplace lead sharing
- Advanced catch-up policies and owner override tooling

---

## Prompt 14 — Subscription + Billing + Usage Metering + Owner Revenue

Extends Prompt 08 billing (does not rebuild). Configuration-driven plans:

| Code | Price |
|------|-------|
| TRIAL | ₹99 / 1 month |
| STARTER | ₹599 / month |
| PRO | ₹1,499 / month |
| BUSINESS | ₹2,999 / month |
| ENTERPRISE | ₹9,999 / month (high configurable limits — not hard-coded unlimited) |

- Payment provider abstraction + `paymentProviderRegistry` (India-compatible gateway category)
- Webhook-gated activation, idempotent `payment_webhook_events`, LX invoice numbers
- Usage metering (`usageService`) with billing-period limits + concurrent-safe increments
- Customer `/app/billing` + `/app/billing/usage`; owner `/admin/revenue`, `/admin/customers`, `/admin/plans`
- MRR + Estimated ARR, trial conversion, churn (sample-aware), reconciliation flags
- Plan versioning on price change — historical invoices retain original amounts
- Schema: `docs/schema-prompt14.sql` · Tests: `src/tests/prompt14.test.ts`
- Legacy plan aliases: `growth` → `pro`, `professional` → `business`

### Intentionally deferred (Prompt 15+)

- Live Razorpay HMAC production workers with stored secrets vault
- GST e-invoice / legal tax invoice mode
- Enabled discount checkout UI
- PDF receipt generation
- Yearly billing interval activation

---

## Prompt 15 — Multi-Tenant Workspace + Team Users + RBAC + Business Management

Extends Prompt 02/09 tenancy (does not rebuild). Customer workspaces are isolated; roles and permissions are enforced in services; platform `isSuperAdmin` (`/admin`) is separate from customer `OWNER`.

Implemented:

- Tenant statuses: `active` | `trial` | `suspended` | `cancelled` (+ archived)
- Roles: OWNER, ADMIN, MANAGER, MEMBER, VIEWER (+ legacy SALES_EXECUTIVE → MEMBER)
- Permission catalog + `permissionService` / access services (`tenant` / `business` / `campaign` / `lead`)
- Business switcher + `business_memberships` access levels (MANAGE/EDIT/VIEW) + optional `enforceBusinessScope`
- Team invitations with **token hash only**, 7-day expiry, resend (rotates hash), last-OWNER protection
- Workspace settings (`/app/settings/workspace`), profile settings, team assign-business UX
- Platform tenant suspend/reactivate (`/admin/tenants`); suspended tenants block discovery/verify/qualify/automation/export
- Rate-limit + `security_events` foundation; owner dashboard `/admin/security`
- Lead export service: `lead.export` + plan quota + bulk ID authorization
- Frontend route guards (`RequirePermission`, `RequireOwner`, `RequireAdmin`, `RequireSuperAdmin`) — UX only
- Schema/RLS notes: `docs/schema-prompt15.sql`
- Tests: `src/tests/prompt15.test.ts`

### Intentionally deferred (Prompt 16+)

- Live email provider for invitation delivery
- Full Postgres RLS wiring against production auth JWT claims
- Custom role editor UI
- Session revoke-all across devices with server session store

---

## License

Proprietary — LeadX
