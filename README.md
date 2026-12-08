# WebIntentOS – Intent-Based Web Navigation

**Turn Intent Into Action.** WebIntentOS is an intent-native web application that turns a user's natural-language goal into a reviewable, permission-aware workflow. The user can inspect the plan, approve sensitive steps, run it, and see results drawn from actual application records.

This repository contains a React and TypeScript frontend, a FastAPI modular-monolith backend, PostgreSQL persistence, and an optional OpenAI-compatible intent provider. The AI proposes actions; it does not receive database credentials or execute SQL, Python, or browser JavaScript.

> **Start here:** [Complete setup guide](setup_guide.md). The [backend README](backend/README.md) and [frontend README](frontend/README.md) contain implementation-level details.

## Problem statement

Conventional business applications make users translate a goal into many manual navigation steps: open a page, set filters, inspect records, switch screens, and initiate an operation. That process is slow and can hide why a particular action was taken. A chatbot layered over the same interface does not solve the problem if it only returns text.

WebIntentOS addresses **intent-based web navigation** by connecting a stated objective to controlled application operations. For example:

> “Find all Electronics products under price 300 and compare the two cheapest products based on price, rating, and stock.”

The system can search matching database products, select the two lowest numeric prices using real product IDs, and compare the selected records. The result is shown in the application, and the execution is persisted for review.

## What the project does

| Capability | Implementation |
| --- | --- |
| Natural-language planning | `POST /api/v1/intent/plan` classifies a bounded instruction, resolves known entities and dates, and persists a draft. |
| Clarification | Ambiguous or missing information returns `needs_clarification` with a question; no draft is executed. |
| Action Registry | 13 predefined, typed actions for products, payments, and reports. The model can select only registered actions. |
| Workflow planning | Plans use validated steps, dependencies, and allowlisted previous-step output references. |
| Permission checks | JWT authentication and backend RBAC apply during planning, draft validation, and execution. |
| Human approval | Product updates and Excel report generation require recorded approval before workflow execution. |
| Execution and verification | Runs and step outputs are stored in PostgreSQL; supported postconditions are checked and surfaced to the UI. |
| Application results | Product records, comparisons, payment histories, sales figures, report downloads, and refreshed product views use backend data. |
| Audit trail | Planning, workflow execution, and important business operations produce persistent audit records. |

The frontend also offers direct product, payment, and reporting screens. Real API mode is the default. A deterministic demo adapter exists only when `VITE_USE_MOCK_API=true` is explicitly set; it is simulated and never silently replaces a failed real API request.

## System architecture

```mermaid
flowchart TD
    U[User instruction in AI Workspace] --> F[React + TanStack Start frontend]
    F -->|JWT + HTTPS/HTTP API| I[FastAPI intent endpoint]
    I --> L[Structured LLM provider]
    L --> E[Intent understanding]
    E --> R[Backend entity and date resolver]
    R --> P[Registry-driven workflow planner]
    P --> V[Plan validation + policy checks]
    V --> D[(PostgreSQL workflow draft)]
    D --> H[User review and approval when required]
    H --> X[Existing workflow executor]
    X --> A[Registered action handlers]
    A --> B[(Products / orders / payments / reports)]
    X --> C[(Runs, steps, verification, audit logs)]
    C --> F
```

**Trust boundary:** The provider returns structured intent, not executable code. The backend validates the response against Pydantic models, checks action names against the registry, resolves record identifiers itself, verifies permissions, and validates each action input. The workflow executor alone calls action handlers. Previous-step outputs can flow into later inputs only through explicit reference rules in `backend/app/services/workflows/references.py`.

### Request lifecycle

1. The authenticated user submits an instruction and optional current-page context.
2. The intent engine asks the configured provider for a constrained response. Context excludes credentials, user identity, and full database records.
3. The backend resolves referenced products, payments, and relative dates; uncertain references prompt clarification.
4. The planner builds a structured plan from registered actions. The existing policy and draft services validate it and store it.
5. The frontend shows interpreted parameters, dependencies, permissions, risk, and expected results.
6. A sensitive draft requires an explicit approval request. Approval does **not** execute it.
7. The user explicitly starts execution. The backend rechecks authorization, executes allowed steps, stores inputs and outputs, verifies supported results, and records audit events.
8. The frontend renders the actual final result, updates relevant query caches, and links to workflow and audit history.

## Supported domains and actions

| Domain | Registered actions | Typical outcomes |
| --- | --- | --- |
| Products | `products.search`, `products.select_cheapest`, `products.get_details`, `products.compare`, `products.check_availability`, `products.update` | Search/filter, lowest-price selection, comparison, stock check, approved field update. |
| Payments | `payments.search`, `payments.get_details`, `payments.get_timeline`, `payments.get_failure_context` | Filter transactions, inspect a payment, trace events and failure reason. |
| Reports | `reports.get_sales_data`, `reports.calculate_revenue`, `reports.generate_excel` | Database-derived sales summary, revenue, approved Excel export. |

The dynamic comparison path is `products.search → products.select_cheapest → products.compare`. The selector uses actual search output and numeric database prices. If fewer than two products match, the workflow reports that condition rather than inventing IDs. A payment search can likewise pass its first actual reference to a subsequent permitted payment action. Other output mappings are rejected unless explicitly allowlisted.

Product updates can change only supported fields: name, description, category, price, rating, stock quantity, and active status. The backend validates the requested changes, checks the product's last-update timestamp to avoid a stale plan, requires approval, and records before/after state. The direct product PATCH API remains a separate permission-protected operation.

## Frontend experience

- Public landing page at `/`; authenticated users see the AI Workspace there.
- `/login` and `/register` use the existing API authentication flow.
- `/dashboard` summarizes accessible operations, workflow status, and payments.
- `/products` supports search, database-derived category filtering, sorting, selection, comparison, creation, updates, and soft deletion according to permissions.
- `/payments` shows real payments and event/failure details.
- `/reports` shows date-scoped metrics, trends, history, and authenticated Excel downloads.
- `/workflows` and `/workflow/$workflowId` provide draft review, approval, execution, progress, results, and recovery eligibility.
- `/audit` shows the scoped audit history.

The UI uses TanStack Query for API state and cache invalidation. Authentication tokens are held in memory; an expired token or 401 clears the session. A page reload may require a new login. User-facing workflow results are rendered as readable records and summaries rather than arbitrary code or raw model output.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, TanStack Start/Router/Query, Vite, Tailwind CSS 4, component primitives from Radix UI. |
| API | Python, FastAPI, Pydantic, synchronous SQLAlchemy 2 sessions. |
| Database | PostgreSQL 17 in the supplied Docker Compose setup; Alembic migrations. |
| Identity | Argon2 password hashing, expiring JWT access tokens, Admin/Manager/Support RBAC. |
| AI provider | Official OpenAI Python SDK behind an abstract provider interface; configurable compatible base URL and model. |
| Reporting | Pandas and OpenPyXL for persisted `.xlsx` reports. |

### Repository layout

```text
WebIntentOS/
├── README.md                 Project overview and architecture
├── setup_guide.md            Full local setup and verification guide
├── backend/
│   ├── app/api/v1/           Versioned API routes
│   ├── app/core/             Settings, JWT, permissions
│   ├── app/models/           SQLAlchemy models
│   ├── app/repositories/     Business-data queries
│   ├── app/services/         Intent, LLM, planner, actions, policy,
│   │                         workflows, verification, reports, audit
│   ├── migrations/           Alembic revisions
│   ├── scripts/              Guarded local demo-data seed
│   ├── docker-compose.yml    Local PostgreSQL service
│   └── .env.example          Backend configuration template
└── frontend/
    ├── src/api/              Typed backend clients
    ├── src/routes/           TanStack routes
    ├── src/components/       Workspace and application views
    ├── src/hooks/            Session and query integration
    ├── src/mocks/            Explicit demonstration adapter
    └── .env.example          Frontend public configuration template
```

## Data model and persistence

The backend has 14 application tables: `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `products`, `orders`, `payments`, `payment_events`, `workflow_drafts`, `workflow_runs`, `workflow_steps`, `generated_reports`, and `audit_logs`. Alembic maintains `alembic_version` separately. Money uses fixed-precision decimals; entity IDs are UUIDs. Constraints and foreign keys protect references, statuses, and numeric ranges.

Workflow drafts keep the original prompt, structured intent, plan, status, confirmation requirement, and approval/rejection metadata. Runs and steps persist execution status, inputs, outputs, timestamps, errors, and verification data. Reports keep metadata in PostgreSQL and `.xlsx` files under the configured storage directory. Audit records include actor, action, resource, status, time, and applicable before/after state.

## Authentication and roles

| Role | Effective scope |
| --- | --- |
| Admin | All 14 declared permissions; can view other users' private workflows, reports, and audit entries. |
| Manager | All except `products.delete`, `users.manage`, and `roles.manage`; private records remain owner-scoped. |
| Support | Product viewing, payment viewing/investigation, workflow viewing/execution; cannot approve sensitive workflows. |

Public registration always creates a Support account. Admin and Manager accounts are created explicitly with the backend initializer; existing accounts are never silently promoted. `users.manage` and `roles.manage` are declared permissions, but there is currently no public user/role-management UI or API. Frontend visibility helps guide users, while the backend remains the authorization authority.

## API at a glance

All business routes are under `/api/v1`; `/docs`, `/redoc`, `/health/live`, and `/health/ready` are at the API root.

| Area | Representative endpoints |
| --- | --- |
| Identity | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| AI planning | `POST /intent/plan`, `GET /actions` |
| Products | `GET /products`, `GET /products/categories`, `GET /products/{id}`, `POST /products`, `PATCH /products/{id}`, `DELETE /products/{id}` |
| Payments | `GET /payments`, `GET /payments/{id}`, `GET /payments/{id}/events`, `GET /payments/{id}/failure-context` |
| Reports | `GET /reports/sales/summary`, `POST /reports/sales/export`, `GET /reports/trends`, `GET /reports/history`, `GET /reports/{id}/download` |
| Workflows | `POST/GET /workflows/drafts`, `GET /workflows/drafts/{id}`, `POST /workflows/drafts/{id}/approve`, `POST /workflows/drafts/{id}/reject`, `POST /workflows/drafts/{id}/execute`, `GET /workflows/runs`, `GET /workflows/runs/{id}`, recovery and resume routes |
| Operations | `GET /dashboard/summary`, `GET /audit` |

An authenticated intent request looks like this:

```json
{
  "message": "Investigate why payment PAY-1024 failed and show its history.",
  "context": { "current_route": "/payments", "timezone": "Asia/Kolkata" }
}
```

The response is either `status: "needs_clarification"` with a question, or `status: "ready"` with structured intent and a **persisted draft ID**. It never executes the draft. See the live OpenAPI documentation for exact request and response schemas.

## Quick start

1. Start PostgreSQL with `docker compose up -d postgres` from `backend/`.
2. Configure `backend/.env`, install Python dependencies, apply Alembic migrations, and initialize roles.
3. Configure a separate LLM API key for natural-language planning. Direct business APIs and manually structured drafts can work without it.
4. Configure `frontend/.env` with the backend origin and `VITE_USE_MOCK_API=false`.
5. Start FastAPI on port 8000 and the frontend on port 3000.
6. Sign in with a bootstrapped account, or register a Support account.

Follow the exact commands and safe demo-data options in [setup_guide.md](setup_guide.md).

## Security and operating boundaries

- Environment files, credentials, installed environments, generated reports, and build caches should remain out of version control. Never put the LLM key in a `VITE_` variable.
- CORS accepts only configured origins. Use HTTPS and deployment-level rate limiting for a public deployment.
- Action inputs and plans are validated by the backend; the provider cannot add arbitrary handlers. The API does not expose unrestricted action execution.
- Report downloads check authorization, ownership, and storage-path containment.
- Automatic general-purpose recovery, a background job queue, arbitrary cross-domain plans, and unrestricted output mapping are not implemented. Only eligible idempotent failed steps may be resumed through the existing recovery API.
- The local automated test suites were removed during repository cleanup. `bun run typecheck`, `bun run lint`, `bun run build`, migration status, health checks, and manual scenario checks remain available; a successful build alone does not prove a live LLM or database integration.

## Demonstration scenarios

1. **Product comparison:** Select products on `/products`, or ask for the two cheapest matching products. Review search → selection → comparison and the actual result table.
2. **Payment investigation:** Ask why a known failed payment was declined. Inspect its reason and event timeline.
3. **Product update:** Ask to change an existing product's price or stock. Review current/proposed values, approve the draft, execute it, and confirm the refreshed product screen and audit event.
4. **Sales report:** Ask for a sales Excel report for last month. Check the resolved dates, approve, execute, and download the generated file.
5. **Clarification:** Ask “Compare these products” with no selection. The system should request the missing products instead of creating a misleading plan.

These scenarios require an actual configured API, suitable records, the relevant role permissions, and an LLM credential. The optional demo adapter is useful for UI exploration but is not proof of live execution.
