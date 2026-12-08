# WebIntentOS

A responsive React/TypeScript frontend for the existing FastAPI workflow API. No replacement backend, database, Supabase integration, or browser LLM is included.

## Run and API activation

Install with `bun install` and run `bun run dev`. Copy `.env.example` to `.env` for local development:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
VITE_USE_MOCK_API=false
```

Real API mode is the default. Set `VITE_USE_MOCK_API=true` only for the explicit demo adapter. Supply your reachable API server origin. Do not include `/api/v1` in the base URL: the client appends it. Never put private credentials in VITE variables. In a hosted preview, `localhost:8000` means the visitor's machine; use an HTTPS API origin for deployment and redeploy after changing environment configuration.

The platform's required router is **TanStack Router**, rather than React Router. The frontend otherwise uses React 19, TypeScript, Tailwind v4, shadcn/ui, and TanStack Query. Routes include `/` (AI Workspace), `/dashboard`, `/products`, `/payments`, `/reports`, `/workflows`, `/audit`, `/login`, and `/register`. Filters, sorting and pagination use URL search parameters. Every content page has unique social metadata.

## Backend CORS

Allow your frontend's exact preview and production origins in FastAPI CORS middleware. Permit GET, POST, PATCH, DELETE, OPTIONS and the Authorization/Content-Type headers. Permit preflight requests. The browser sends `Authorization: Bearer <access token>`; no cookies or refresh-token endpoints are assumed. Serve the API over HTTPS for a hosted HTTPS frontend to avoid mixed-content failures.

## Integration structure

- `src/api/client.ts`: centralized real request transport, origin + `/api/v1`, authentication, 45-second timeout, error normalization and demo adapter selection.
- `src/api/{auth,products,payments,reports,actions,intent,workflows,audit,dashboard}.ts`: typed endpoint services.
- `src/types`: shared DTO contracts. IDs are UUID strings; monetary amounts are decimal strings without a currency symbol.
- `src/hooks/use-api.ts`: TanStack Query options and mutation hook. All requests use explicit error states; mutations and AI planning are never automatically retried.
- `src/hooks/use-session.tsx`: in-memory user and selection context, permissions and session report references.
- `src/mocks`: isolated deterministic fixtures and mock request implementation using the same services and DTO contracts.
- `src/lib/workflow-rules.ts`: input limits, approval gating and decimal formatting.

Pages use Suspense Query with loading placeholders, error boundaries and manual retry. Private caches are cleared on logout, authentication failure and demo role switching. The same typed services are used in both adapters. A real failure never falls back to mock data.

## Authentication

Real mode starts signed out. Access tokens are kept in memory only. A reload may require another login. `expires_at` is checked before API requests; 401 clears authentication and cached data. Logout is local and does not call an invented server endpoint. Registration has no role selector and creates a Support account. Passwords require 12–128 characters including letters and digits. The server remains authoritative for validation and permissions.

Demo mode starts in an Admin demonstration workspace for immediate exploration. Sign out to exercise the full login flow. The login page offers Admin, Manager and Support demonstration accounts; the user menu can switch accounts. These are visibly simulated, not real credentials or security. Manager lacks archive and approval permissions; Support has catalog/payment access, investigation, execution and scoped history, but cannot create products, export reports or approve workflows.

## Workflow behavior

Planning creates a draft, never a run. Ambiguous product comparison returns a clarification question without a draft. Context includes only supported route values, relevant selections, filters, sorting, timezone (default Asia/Kolkata) and at most six history entries of 2,000 characters. Instructions are limited to 4,000 characters and selection to 10 products. Credentials, roles, user IDs and full records are excluded.

Review shows actual ordered inputs, dependencies, confirmation state and unmodified date semantics. Approval requires an explicit confirmation dialog. Execution is a separate explicit action and remains pending while awaiting the synchronous response. A 200 response with `status: failed` is shown as a failure, with skipped steps explained. Timeouts advise checking workflow history before executing again. Repeated execution returns the existing run. Authorized reviewers can reject a draft with a reason. Failed runs expose backend recovery eligibility; only eligible idempotent work can resume through the existing run. Cancellation, draft edits, deletion, and streaming are not offered.

For an AI product update, select one product or name it exactly, then state the fields and new values. The workflow preview fetches the existing product and shows existing and proposed values. Updates require separate approval and execution. A stale product is flagged in the preview and rejected by the backend at execution. Successful execution shows updated product details and invalidates product list/detail queries so the Products page refreshes. Demo mode supports price, rating, and out-of-stock examples; real mode uses the backend's full validated `ProductPatch` fields.

Expand **Demo test scenarios** in AI Workspace to exercise clarification, provider-unavailable, permission-denied, and failed/skipped execution states. Demo time is anchored to 29 November 2026; last month means October 2026 and yesterday means 28 November 2026. These fixtures are illustrations, not live analytics. All planning and execution results are visibly labelled simulated.

## Reports and other backend limitations

Revenue includes successful payments only; refunded payments are excluded, not subtracted. Order metrics use order creation dates and existing report filters are inclusive UTC calendar dates. Summary cards always show an explicit range, and overview does not extrapolate global metrics from paginated data.

Exports call the explicit export endpoint or use an approved AI workflow. Downloads use authenticated fetch, a Blob URL and URL revocation; bearer tokens never appear in URLs. Report history is loaded from the backend and includes past reports accessible to the user. Daily trends and date shortcuts use backend calculations. Demo downloads produce a real Excel workbook from deterministic fixtures.

Archive product uses DELETE as a soft delete (`is_active=false`), with PATCH restoration. No permanent deletion exists. Payments are read/investigate-only: there are no retry, refund or processing controls. Actions are metadata only; no direct action execution endpoint exists. Audit and workflow ownership remain server-scoped.

## Verification

The local test suite was removed for the GitHub cleanup. Verify changes with `bun run typecheck`, `bun run lint`, and `bun run build`, then check the main flows against a running backend.

The real API cannot be end-to-end verified until a reachable backend origin and account are supplied. Demo verification does not certify live backend compatibility or permissions. Adjust DTOs only against the actual backend response contracts if they differ from the supplied brief.

## FastAPI contract integration

The real adapter maps `plan_json.steps` to draft previews, derives approval from `approved_at`, unwraps action results from `output_json.data`, and converts decimal rating strings for product display. The backend development CORS list should include `http://127.0.0.1:3000`. Real requests never fall back to mock data. A running PostgreSQL backend and an account are required for live login and AI workflow checks.

## Enhanced operational views

The dashboard now calls `GET /api/v1/dashboard/summary` for database-wide operational totals and permission-scoped recent activity. Products and Payments use the same totals for their overview cards. Reports calls `GET /api/v1/reports/history` and `GET /api/v1/reports/trends`; report downloads remain authenticated. The AI Workspace displays recognized intent, relevant selections, and filters. Workflow previews show action permissions, risk, dependencies, typed payment search references, and verification outcomes. Successful product search/comparison and payment investigation runs display actual action data with links to the relevant application screen. The Payments screen accepts a `payment_id` URL parameter so an investigation result can open the matching record.

For example, a request to find the highest-value failed payment from yesterday and investigate it produces a search step and a dependent investigation step. The preview shows the typed payment-reference dependency. The execution result comes from the backend workflow run; the frontend does not interpret model-generated code. For reports, an AI-generated Excel export remains approval-gated. Reject and recovery controls call their explicit backend routes and follow the returned eligibility state.

Run `bun run typecheck`, `bun run lint`, and `bun run build` from `frontend`. These checks do not prove a browser session against live PostgreSQL and a live LLM provider. In a restricted Windows sandbox, Vite may fail to spawn child processes with `EPERM`; run the build in a normal terminal. Known limits: only allowlisted payment and product search-result references are supported, some read-only actions have no independent postcondition verifier, and recovery never automatically replays an attempted non-idempotent action.

The AI Workspace now previews all three steps for "Find all Electronics products under price 300 and compare the two cheapest products based on their price, rating and stock." The preview displays the typed dependencies; the run view displays each step's status and persisted output. In real API mode the backend chooses UUIDs from the search result and compares actual records. A search with fewer than two matches fails selection with guidance and skips comparison. Demo mode follows the same visible sequence using its labelled simulated records.
