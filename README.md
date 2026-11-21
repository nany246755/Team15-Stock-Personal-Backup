# Team 15 — Small Shop Inventory Management System

**Structure-only team starter + PostgreSQL SQL migrations.**

This is **one connected web application**, not three separate apps. All 18
screens will eventually use the same React + Tailwind frontend. Behind it,
API Gateway will route requests to three Node.js/Express applications hosted
inside AWS Lambda: Products, Inventory, and Sales. Neon provides **one shared
cloud PostgreSQL database**. Floci is for emulating AWS services locally.

## What is implemented

- The agreed **directory structure**, with empty folders for all 18 pages and
  the three backend modules. `.gitkeep` files preserve those empty folders in Git.
- SQL migration files `001`, `002`, `003`, plus read-only verification queries.
- Team, screen, architectural, API, and database design notes.

## What is intentionally NOT implemented

There are **no React components, CSS, Express servers, Lambda handlers,
business-logic services, routes, API calls, login code, infrastructure scripts,
configuration deployments, or tests** in this starter. Your three teammates
will decide and implement the flows inside their assigned modules.

No SQL has been run against the shared Neon database. Migration `003` has not
yet been integration-tested on a PostgreSQL server. Always try the scripts on
a separate development database/Neon branch first.

## Navigation

| Folder | Purpose |
|---|---|
| `frontend/src/pages/` | The **18 named screen folders**, no UI code |
| `frontend/src/components/` | Future common React components |
| `frontend/src/services/` | Future shared API and authentication clients |
| `backend/lambdas/products/` | Nany's Products/Pricing domain Lambda |
| `backend/lambdas/inventory/` | Zeinab's Inventory/Warehouse domain Lambda |
| `backend/lambdas/sales/` | Andro's Sales/POS/Reports domain Lambda |
| `backend/shared/` | Future common authorization/database/event utilities |
| `database/migrations/` | **The only actual implementation code in this ZIP: SQL** |
| `database/checks/` | Read-only SQL verification queries |
| `infrastructure/` | Empty planned Floci/AWS/Vercel infrastructure folders |
| `docs/` | Decisions, navigation, responsibilities, API contracts and setup |

## First steps for the team

1. Read `docs/SCREEN_MAP.md` and `docs/TEAM_RESPONSIBILITIES.md` together.
2. Read `docs/ARCHITECTURE_AND_REQUEST_FLOW.md` to understand how a button
   click eventually reaches API Gateway, a Lambda, and Neon.
3. Review `docs/API_CONTRACTS.md` before independently implementing modules.
4. Review `docs/DATABASE_SETUP.md`, then **test SQL in an isolated development
   database**. Do not execute migrations blindly on the shared production DB.
5. Add React/Tailwind/Express configuration and implementation later, after
   the team agrees on interfaces, payloads and authentication wiring.

**Security:** Never commit `.env`, PostgreSQL passwords, AWS credentials, or
real customer data to GitHub. The connection string is configured later.
