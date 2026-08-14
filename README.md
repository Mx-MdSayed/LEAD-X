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

Development auth auto-hydrates a demo session when none exists so the app shell is easy to explore.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run build` | Typecheck + production build |
| `npm run preview` | Preview production build |
| `npm run typecheck` | TypeScript only |
| `npm run lint` | Oxlint |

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

## License

Proprietary — LeadX
