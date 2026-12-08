# WebIntentOS backend

FastAPI modular monolith with synchronous SQLAlchemy 2 sessions, PostgreSQL, Alembic, Pydantic, Argon2, JWT, RBAC, and real Excel generation using Pandas/OpenPyXL. An optional AI Intent Engine converts natural-language instructions into validated workflow drafts. Manual structured workflows remain usable without an LLM. Python 3.13 was used for verification.

## Setup

Run commands from `backend/`. No frontend files or configuration are required.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.lock.txt
Copy-Item .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

On Linux/macOS, activate with `source .venv/bin/activate`. `requirements.txt` defines supported version ranges; `requirements.lock.txt` captures the exact installed and tested versions. If Windows `venv` cannot bootstrap pip, use `uv pip install --python .venv/Scripts/python.exe -r requirements.lock.txt`.

Put the generated random value in `JWT_SECRET_KEY` in `.env`. Set a strong `POSTGRES_PASSWORD`, and set `DATABASE_URL` to the matching credentials. Percent-encode special characters in the URL password. `.env` is ignored by Git. The application deliberately fails startup without a database URL and a JWT secret of at least 32 characters.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | `postgresql+psycopg://USER:PASSWORD@localhost:5432/webintent` |
| `JWT_SECRET_KEY` | Random signing secret, at least 32 characters |
| `JWT_ALGORITHM` | HS256 by default; HS384/HS512 also supported |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token lifetime, default 30 |
| `CORS_ORIGINS` | JSON list of explicitly allowed frontend origins |
| `STORAGE_DIR` | Report directory; relative paths resolve under `backend/` |
| `SEED_ADMIN_EMAIL` | Email for explicit administrator bootstrap |
| `SEED_ADMIN_PASSWORD` | Bootstrap password; minimum 12 characters with letters and digits |
| `SEED_MANAGER_NAME`, `SEED_MANAGER_EMAIL`, `SEED_MANAGER_PASSWORD` | Name, email, and password for explicit Manager account creation |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Local Compose database settings |

Start PostgreSQL, apply migrations, and initialize roles and sample records:

```powershell
docker compose up -d postgres
python -m alembic upgrade head
python -m app.database.init_db --sample
```

Alternatively use an existing PostgreSQL server and point `DATABASE_URL` at a dedicated database. Docker is optional. Compose binds only to localhost; change its host port and `DATABASE_URL` if 5432 is already occupied. Schema creation is performed by migrations, never during application startup.

Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env`, then explicitly create the administrator:

```powershell
python -m app.database.init_db --admin
```

The command refuses to promote an existing account or reset its password. Remove the bootstrap password from `.env` after creation. Running the initializer without flags initializes roles/permissions only. Repeated sample seeding does not duplicate records. Role seeding restores the documented default permission mappings.

To create a **new Manager account**, set `SEED_MANAGER_NAME`, `SEED_MANAGER_EMAIL`, and `SEED_MANAGER_PASSWORD` in `backend/.env`. The password must have 12–128 characters, including a letter and a digit. From `backend/`, run:

```powershell
python -m app.database.init_db --manager
```

This creates a Manager account with no Support or Admin role. The command will not promote an already registered account or change its password. Choose an email that has not been registered, and remove `SEED_MANAGER_PASSWORD` from `.env` after creation. Sign in at the frontend `/login` page using `SEED_MANAGER_EMAIL` and the password you chose. `GET /api/v1/auth/me` returns the assigned `Manager` role and effective permissions. Public `/register` still creates Support accounts only.

Start the API:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Swagger: <http://127.0.0.1:8000/docs>
- ReDoc: <http://127.0.0.1:8000/redoc>
- OpenAPI: <http://127.0.0.1:8000/openapi.json>
- Liveness: `GET /health/live`
- Readiness: `GET /health/ready` executes a database connectivity query and returns 503 on failure.

## Architecture and files

| Path | Responsibility |
| --- | --- |
| `app/main.py` | App, routers, CORS, exception handlers, health checks |
| `app/api/v1/` | Thin authenticated route handlers |
| `app/core/` | Environment settings, JWT/Argon2, authentication dependencies, RBAC |
| `app/database/` | SQLAlchemy base, session transactions, seed/admin CLI |
| `app/models/__init__.py` | Relational business, identity, workflow, report, and audit models |
| `app/schemas/common.py` | Validated request/response and structured plan schemas |
| `app/repositories/business.py` | Parameterized searches, pagination, date conditions |
| `app/services/business.py` | Product mutations and payment investigation |
| `app/services/auth/`, `audit/`, `reports/` | Authentication, secret-redacted auditing, Excel files |
| `app/services/actions/` | Registry, typed metadata and results, thirteen handlers |
| `app/services/policy/`, `verification/` | Action authorization and persistable result validation |
| `app/services/workflows/` | Existing plan validation, approval, executor, and intent/planner protocols |
| `app/services/intent/` | Structured classification, local entity/date resolution, pipeline orchestration |
| `app/services/planner/` | Registry-driven compilation into the existing Plan schema |
| `app/services/llm/` | Abstract provider and official OpenAI SDK adapter |
| `app/schemas/intent.py` | Bounded context, structured intent, preview, and clarification schemas |
| `migrations/` | Versioned, reversible schema migrations |
| `storage/` | Generated files; contents ignored by Git |

The 14 application tables are `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `products`, `orders`, `payments`, `payment_events`, `workflow_drafts`, `workflow_runs`, `workflow_steps`, `generated_reports`, and `audit_logs`. Alembic also maintains `alembic_version`. Entity identifiers use UUIDs; association tables use composite primary keys. Money uses fixed-precision decimals. Constraints enforce nonnegative money/stock, ratings, payment/workflow states, unique email/reference/order numbers, and unique workflow steps/runs. Timestamps use UTC.

Drafts additionally store `approved_by` and `approved_at`. Steps have a stable `step_key`, and runs have a unique `draft_id` to protect against repeated and concurrent execution requests.

## Authentication and permissions

Public registration accepts only name, email, and password and always assigns Support. Unknown request fields, including client-supplied roles, are rejected. Passwords use Argon2. JWTs include subject, expiry, issued-at, type, issuer, and audience. Roles and permissions are loaded from the database, never trusted from JWT or request claims. Inactive users cannot authenticate.

| Role | Default permissions |
| --- | --- |
| Admin | All 14 permissions; cross-owner workflow/report/audit access |
| Manager | All except `products.delete`, `users.manage`, `roles.manage`; private resources remain scoped to their owner |
| Support | `products.view`, `payments.view`, `payments.investigate`, `workflows.view`, `workflows.execute` |

The complete permission set is in `app/core/permissions.py`. Cross-owner administrative authority is represented by `roles.manage`. `users.manage` and `roles.manage` are reserved for future administrative APIs; public role-management routes are intentionally not provided in this foundation. `require_permission(...)` guards routes, and the policy service repeats permission checks for action execution.

## Endpoints

All business endpoints use `/api/v1` and require a bearer token except register/login.

| Method and path | Behavior |
| --- | --- |
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | Registration, token issuance, current profile/roles/permissions |
| `GET /products` | Paginated search/category/price/stock/active filters and allowlisted sorting |
| `GET /products/{id}` | Product details |
| `POST /products`, `PATCH /products/{id}`, `DELETE /products/{id}` | Create/update/soft-delete, with audit before/after states |
| `GET /payments` | Status/date/amount/reference search, pagination, allowlisted sorting |
| `GET /payments/{id}` | Payment details |
| `GET /payments/{id}/events`, `GET /payments/{id}/failure-context` | Actual chronological event history and failure reason |
| `GET /reports/sales/summary` | Database-calculated revenue/order/payment metrics |
| `POST /reports/sales/export` | Explicit report request, file generation, metadata and audit |
| `GET /reports/{id}/download` | Permission + ownership + storage containment validation |
| `GET /reports/history`, `GET /reports/trends` | Accessible report metadata and daily sales trends |
| `GET /dashboard/summary` | Permission-scoped operational totals and recent records |
| `GET /actions` | Permission-filtered action metadata and JSON input schemas |
| `POST /workflows/drafts`, `GET /workflows/drafts` | Validate/save plan; list accessible drafts |
| `GET /workflows/drafts/{id}` | Accessible draft details |
| `POST /workflows/drafts/{id}/approve` | Persist explicit approval, requires `workflows.approve` |
| `POST /workflows/drafts/{id}/reject` | Record rejection and reason; rejected drafts cannot execute |
| `POST /workflows/drafts/{id}/execute` | Execute once, or return existing run |
| `GET /workflows/runs`, `GET /workflows/runs/{id}` | Accessible runs with step inputs/results/status |
| `GET /workflows/runs/{id}/recovery`, `POST /workflows/runs/{id}/resume` | Inspect and resume only eligible idempotent failures |
| `GET /audit` | Paginated, scoped audit history with action/status/resource/user/run/date filters |
| `POST /intent/plan` | Classify an instruction, resolve entities, and persist a validated draft; never execute it |

Responses use typed JSON objects; list endpoints use `{ "items": [], "total": 0, "page": 1, "page_size": 20 }`. Monetary values are decimal strings. Errors use `{ "error": { "code": "http_403", "message": "Missing permission: products.create", "details": [] } }`. Validation errors do not echo raw request inputs. Private-resource ownership failures return 404.

## Example requests

Use Swagger to submit these JSON bodies, or send them with curl/your HTTP client. All identifiers below are placeholders: use the UUIDs returned by your running API. Passwords are supplied by the caller, not shipped as usable credentials.

Register with `POST /api/v1/auth/register`:

```json
{"name":"Demo User","email":"demo@example.com","password":"<your password: 12+ characters, letters and digits>"}
```

The response includes an `id`, name/email, `is_active: true`, `roles: ["Support"]`, and Support's permission list. Login with `POST /api/v1/auth/login`:

```json
{"email":"demo@example.com","password":"<the same password>"}
```

```json
{"access_token":"<JWT>","token_type":"bearer","expires_in":1800,"expires_at":"<UTC timestamp>"}
```

Set `Authorization: Bearer <JWT>` on subsequent calls. In Swagger, click **Authorize** and paste just the token. For privileged requests, log in with the administrator created by the CLI.

```http
GET /api/v1/auth/me
GET /api/v1/products?category=Electronics&min_price=100&in_stock=true&sort_by=price&sort_order=desc&page_size=5
GET /api/v1/payments?status=failed&sort_by=amount&sort_order=desc&page_size=5
GET /api/v1/payments?search=PAY-1024
GET /api/v1/payments/<payment-id>/events
GET /api/v1/payments/<payment-id>/failure-context
```

The seeded `PAY-1024` failure response has `payment_reference: "PAY-1024"`, `status: "failed"`, `failure_reason: "Insufficient funds"`, and two events (`initiated`, `failed`). IDs/timestamps come from the database. The seed dates payments/orders to the preceding UTC day, so use that date for date-filter demonstrations.

Create a product with `POST /api/v1/products`:

```json
{"name":"Travel Keyboard","description":"Compact wireless keyboard","category":"Electronics","price":"89.90","rating":"4.50","stock_quantity":12}
```

The 201 response contains those fields plus `id`, `is_active`, and timestamps. Update with `PATCH /api/v1/products/<id>` and `{"price":"84.90"}`. `DELETE` marks `is_active=false`; it does not remove the row, and an authorized PATCH can reactivate it. Inactive products are excluded from default searches.

Sales summary uses inclusive UTC calendar dates:

```http
GET /api/v1/reports/sales/summary?start_date=2026-11-01&end_date=2026-11-30
```

For a range containing only the seeded five orders/payments:

```json
{"total_revenue":"228.90","total_orders":5,"successful_payments":2,"failed_payments":2,"average_order_value":"154.38"}
```

Revenue sums successful payments by **payment creation date**. Order count and average value use **order creation date**, across all order statuses. They are separate aggregates to avoid multiplying orders with multiple payment attempts. Refunded payments are excluded, not subtracted. The initial schema assumes one currency; multi-currency/refund accounting is future work.

Export with `POST /api/v1/reports/sales/export`:

```json
{"start_date":"2026-11-01","end_date":"2026-11-30"}
```

```json
{"id":"<report UUID>","user_id":"<owner UUID>","report_name":"Sales 2026-11-01 to 2026-11-30","report_type":"xlsx","created_at":"<UTC timestamp>"}
```

Download `GET /api/v1/reports/<report UUID>/download`. The actual workbook contains Summary and Orders sheets. Export is capped at 10,000 orders per request. Customer text is escaped against spreadsheet formula injection; report paths are never accepted from API callers or returned in metadata. A failed metadata transaction removes its newly created file.

## Registry and workflow examples

Registered actions:

- `products.search`, `products.select_cheapest`, `products.get_details`, `products.compare`, `products.check_availability`, `products.update`
- `payments.search`, `payments.get_details`, `payments.get_timeline`, `payments.get_failure_context`
- `reports.get_sales_data`, `reports.calculate_revenue`, `reports.generate_excel`

`GET /api/v1/actions` returns 13 for Admin/Manager and 9 for Support. Each entry includes name, description, `input_schema`, `required_permission`, risk, `requires_confirmation`, and `idempotent`. Product detail/availability inputs use `product_id`; comparison uses `product_ids` (2–10). `products.update` requires `product_id`, a nonempty `changes` object conforming to `ProductPatch`, and `expected_updated_at` for stale-plan protection. It requires `products.update` permission and explicit workflow approval. Payment detail/timeline/failure inputs use `payment_reference`. Search inputs mirror API query schemas. Report inputs use `start_date`/`end_date`.

Create a structured draft with `POST /api/v1/workflows/drafts`:

```json
{
  "workflow_name":"Investigate failed payments",
  "original_prompt":"Find failed payments and inspect PAY-1024",
  "intent_json":{},
  "plan":{
    "steps":[
      {"key":"search","action_name":"payments.search","inputs":{"status":"failed","sort_by":"amount","sort_order":"desc","page_size":5},"depends_on":[]},
      {"key":"context","action_name":"payments.get_failure_context","inputs":{"payment_reference":"PAY-1024"},"depends_on":["search"]}
    ]
  }
}
```

The 201 draft response includes its `id`, validated `plan_json`, owner, status `validated`, and `requires_confirmation: false`. Execute `POST /api/v1/workflows/drafts/<id>/execute` with no body. The response includes run status, timestamps, and ordered steps. Each successful step's `output_json` is:

```json
{"action_name":"payments.get_failure_context","status":"completed","data":{"payment_reference":"PAY-1024","status":"failed","failure_reason":"Insufficient funds","events":["<actual event objects>"]},"error":null}
```

The illustrative event placeholder above is replaced by actual objects, never fake output. A failed run still returns HTTP 200 with `status: "failed"`, a sanitized error, the failed step, and remaining steps marked `skipped`; request validation/authorization failures use 4xx. Callers must inspect the run status.

For an export workflow, use an action `reports.generate_excel` with date inputs. Its draft requires confirmation. Call `POST /api/v1/workflows/drafts/<id>/approve` with `{"approved":true}` using an authorized owner or administrator before executing. Approval has an actor, timestamp, and audit entry. Direct `POST /reports/sales/export` is already an explicit user request and records the operation; there is no unrestricted action execution endpoint.

Plans have 1–50 unique keyed steps. Validation checks the entire graph, every action schema and permission, and missing/duplicate/circular dependencies. Dependencies determine topological execution order. Inputs are literal validated values except for the narrowly typed `input_refs` mapping described below. The intent pipeline resolves named/selected entities before drafting. Plans are immutable after creation, so approvals bind to the stored operation.

The executor checks current permissions again at execution and before every step. It persists the run before execution and commits each completed step and audit atomically. Failures roll back the current step's database writes, skip dependent steps, and allow independent steps to continue; earlier successful steps remain committed. Repeated or concurrent execute requests return the same run and do not regenerate reports. Create a fresh draft for an intentional new run, or use the recovery endpoint only when it declares the existing run eligible.

## Verification and migrations

The local automated test suite was removed for the GitHub cleanup. Earlier test results in this document are historical; they cannot be reproduced from this checkout. Existing manually submitted workflow plans do not require an LLM credential. Verify a deployment against a dedicated local or test database and a running API.

```powershell
python -m alembic current
python -m alembic check
# After deliberate model changes:
python -m alembic revision --autogenerate -m "Describe the change"
# Review the generated migration before applying it:
python -m alembic upgrade head
```

## Boundaries of this foundation

- AI planning requires a configured external provider. The frontend refreshes product queries after an approved update, but there is no background AI agent or autonomous execution. AI-created plans pass the existing validation/policy boundary.
- Execution is synchronous and sequential. There is no background queue, parallel execution, automatic retry, distributed transaction, or compensation. A process/database outage can leave a persisted run `running`; there is no automatic crash recovery. Inspect its steps before deciding whether to create a new draft. Duplicate requests never resume/replay an uncertain run.
- File/database updates are coordinated with rollback cleanup, not a distributed transaction. A hard process crash can leave an orphan file; retention/orphan cleanup and object storage are future work.
- Access tokens expire; refresh/logout revocation and login rate limiting are not implemented. Use HTTPS and deployment-level rate limiting before exposing this hackathon service publicly.
- No user/role management UI/API, order mutation API, or payment-processing integration. Orders/payments are queried from real database records seeded for demonstrations.

## AI Intent Engine and dynamic planning

The pipeline is:

```text
Authenticated instruction + bounded application context
  -> LLM IntentEngine (schema-constrained classification and operation selection)
  -> backend permission checks and EntityResolver
  -> backend timezone/date resolution
  -> DynamicWorkflowPlanner (literal inputs compiled from live registry metadata)
  -> existing create_draft -> validate_plan -> workflow_drafts
  -> preview for the user
  -> existing approve, when required -> existing execute
```

The LLM receives the instruction, optional history/context, and metadata for permitted
actions. It has no tools, database connection, database credentials, or action execution
capability. The classifier's operation enum is derived from the live registry. It
includes known denied operation names so the backend can explicitly reject those
requests rather than silently dropping them; denied actions' metadata is not supplied.

Planning uses one structured provider request. The deterministic compiler turns those
selected operations and locally resolved values into the existing `Plan` model. It
discovers input fields, permission, risk, confirmation, and idempotency metadata from
the registry instead of duplicating action implementations. Duplicate operations are
collapsed. Steps use literal inputs and run sequentially; no unnecessary dependencies
are added between independent operations. The existing draft service performs the final
schema/graph/permission validation and derives confirmation requirements. The product
update extension adds one registered handler and retains the existing approval and execution routes.

### Provider configuration

Install the updated lockfile, then add these settings to your existing `.env` (do not
overwrite your database or JWT settings):

```dotenv
LLM_PROVIDER=openai
LLM_API_KEY=YOUR_SEPARATE_API_KEY
LLM_MODEL=gpt-4.1-mini
LLM_BASE_URL=https://api.openai.com/v1
LLM_TIMEOUT_SECONDS=30
LLM_MAX_RETRIES=2
```

Replace the API-key placeholder with a credential from your API provider. A Codex
subscription is not an API key. API credentials and billing must be configured separately.
Restart Uvicorn after changing settings. Missing credentials produce a sanitized
`503 llm_not_configured` from the intent endpoint; other backend functionality remains
available. No fake provider can be selected through production configuration.

The adapter uses the official `openai` Python SDK's Chat Completions structured parsing
with a strict Pydantic response schema. The configured model/server must support this
schema-constrained API and `max_completion_tokens`. There is no fallback to unvalidated
free text. `LLM_BASE_URL` can target a compatible server; use HTTPS outside local
development. Connection timeout is at most five seconds; `LLM_TIMEOUT_SECONDS` controls
per-attempt I/O timeouts, not the total request deadline across retries. SDK retries are
bounded by `LLM_MAX_RETRIES`. The output budget is 3,000 tokens.

Provider rate limits return `503 llm_rate_limited`, transport/authentication/server
failures return `503 llm_unavailable`, timeouts return `504 llm_timeout`, and invalid,
truncated, or refused structured output returns `502 llm_invalid_response`. Responses
never include raw provider bodies or exception text. These use the existing error
envelope. Another provider can implement `LLMProvider.structured()` and be wired into
`get_llm_provider()`; the downstream validation/resolution/planning pipeline is shared.

References: [OpenAI quickstart](https://developers.openai.com/api/docs/quickstart),
[official Python SDK](https://github.com/openai/openai-python),
[structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

### Intent API and supported instructions

`POST /api/v1/intent/plan` requires a bearer token and `workflows.execute`.

```json
{
  "message": "Find why payment PAY-1024 failed and show its transaction history.",
  "context": {"current_route": "/dashboard", "timezone": "Asia/Kolkata"}
}
```

A successful response contains the full structured intent plus a persisted draft preview.
The following abbreviated example shows the important fields (the server returns a real UUID):

```json
{
  "status": "ready",
  "intent": {"intent_name": "investigate_payment_failure", "entity_type": "payment"},
  "workflow": {
    "draft_id": "<persisted draft UUID>",
    "workflow_name": "Investigate Payment Failure",
    "requires_confirmation": false,
    "steps": [{"key": "step_1", "action_name": "payments.get_failure_context", "inputs": {"payment_reference": "PAY-1024"}, "depends_on": []}]
  },
  "message": "Your workflow is ready for review.",
  "date_semantics": null
}
```

`payments.get_failure_context` already includes its event timeline, so one step can
fulfill this instruction. Review the preview and call the existing execution endpoint.
Nothing has executed when `status` is `ready`.

Selected-product comparison:

```json
{
  "message": "Compare these three products.",
  "context": {
    "current_route": "/products",
    "selected_product_ids": ["<actual UUID 1>", "<actual UUID 2>", "<actual UUID 3>"],
    "active_filters": {},
    "timezone": "Asia/Kolkata"
  }
}
```

Replace placeholders with IDs from `GET /api/v1/products`. Selected UUIDs are resolved
locally and only the selection count is sent to the model. Product references in text
must be actual UUIDs or exact, case-insensitive unique names, such as `Wireless Keyboard`
and `USB-C Dock`. The schema has no SKU/product-code field: `P101` is not invented or
mapped to a random record. Unknown, stale, duplicate, or ambiguous selections require
clarification. Named references must occur in the instruction or user-supplied history;
model-invented references are rejected even if the record happens to exist.

Supported examples (subject to the user's permissions):

- “Find the five highest priced in-stock Electronics products below 200.”
- “Show details for USB-C Dock.” / “Is USB-C Dock available?”
- “Compare Wireless Keyboard and USB-C Dock.” / “Compare these products.”
- “Update the price of USB-C Dock to 150.” / “Mark USB-C Dock as out of stock.”
- “Find the five highest-value failed payments from yesterday.”
- “Show payment PAY-1024.” / “Show its transaction timeline.” with selected payment context.
- “Investigate why PAY-1024 failed.”
- “Show sales data this month.” / “Calculate revenue last week.”
- “Generate a sales Excel report for last month.”

The report request produces `requires_confirmation: true`. Call
`POST /api/v1/workflows/drafts/<id>/approve` with `{"approved":true}`, then the existing
`execute` endpoint. Planning cannot approve or execute a report, regardless of prompt
instructions. Support cannot plan report actions: the backend returns 403 using its
actual permission records.

Product updates also produce `requires_confirmation: true`. The planner resolves one
actual product by UUID, exact unique name, or selected product ID; it validates only
explicitly requested fields against `ProductPatch` and stores the product's current
`updated_at` in the action input. The existing approval endpoint records confirmation,
and the existing execution endpoint locks/rechecks the record before applying changes.
If the product changed after planning, execution fails with a conflict and no update;
create a fresh plan. A completed run returns updated product details and records product
before/after values linked to the workflow run. “Out of stock” sets
`stock_quantity=0`; it does not archive the product. A request to mark a product in
stock needs an explicit positive stock quantity. The database currently has UUIDs and
names, not `PROD-101` aliases, so such references require clarification.

Context supports `current_route` (`/products`, `/payments`, `/reports`, `/dashboard`,
`/workflows`), `selected_product_ids`, `selected_payment_id`,
`selected_payment_reference`, `active_filters`, `current_sorting`, `timezone`, and
`conversation_history`. Filters use recognized search fields; sorting is
`{"sort_by":"price","sort_order":"desc"}`. Active filters apply when requested for
the matching page; explicit filters take precedence. Unknown fields, roles, permissions,
user IDs, invalid UUIDs/timezones, and history roles other than user/assistant are rejected.

Instructions are limited to 4,000 characters, history to six entries of 2,000 characters
each, selected products to ten, and search pages to 100 rows. History is untrusted context,
never a system message; assistant-history text cannot establish record identifiers.
Provide only history necessary for the current instruction.

### Clarifications and dates

Missing selections, missing report dates, ambiguous product names, unsupported filters,
unsupported destructive operations, and requests needing unknown prior-step outputs
return a clarification without storing a draft:

```json
{"status":"needs_clarification","question":"Which products would you like to use? Select them or provide their UUIDs or exact names."}
```

Submit a clarified instruction with the updated context. For example, resend “Compare
these products” with two verified selected IDs. Optionally attach relevant previous
messages in `conversation_history: [{"role":"user","content":"..."}]`. No conversation
database model was added. Clients should inspect `status`, not only HTTP 200.

Relative periods supported: today, yesterday, this week, last week, this month, last
month. They resolve using the runtime clock and validated IANA timezone (default
`Asia/Kolkata`). Weeks start Monday; week/month expressions cover the full calendar
period. Month/year rollover, leap years, and timezone date boundaries are tested.

The resulting dates preserve the existing actions' **inclusive UTC calendar-day**
semantics. For example, when it is January 1 in Kolkata but December 31 UTC, “today”
selects January 1 as the calendar label and the action filters January 1 UTC. The
`date_semantics` preview explicitly states the resolved timezone and UTC dates. Exact
local-midnight ranges cannot generally be represented by the current date-only action
schemas: an explicit request for those boundaries receives clarification instead of
silently rounding timestamps. Existing revenue/order aggregation rules are unchanged.

### Security, observability, and AI tests

All model output is revalidated, including fake-provider output in tests. The compiler
does not accept model code, SQL, tool calls, arbitrary action inputs, or output-reference
templates. Permission checks precede entity lookup, run again in the existing draft
validator, and remain enforced by the executor/policy engine. No database records are
sent to the model. User-supplied prompt/history/filter text is sent to the configured
provider, so avoid including unrelated sensitive information. As with manual drafts,
the original prompt and structured intent are stored in the access-controlled draft.

Application logs record intent name, planning status, selected action names, draft ID,
sanitized error codes, and elapsed milliseconds. They do not record prompts, history,
record values, tokens, or API keys. Successful planning also adds an `intent.plan` audit
entry. Keep third-party SDK HTTP debug logging disabled when handling sensitive prompts.

The removed test suite previously used deterministic provider overrides and isolated database fixtures. A live LLM or database check now requires an explicit development environment; do not use production records for verification.

This verifies integration and security boundaries, not a live model's language accuracy.
A real provider round trip has not been verified because no LLM credential was configured.
Review generated previews before execution. Current limits are one domain/filter set per
instruction, exact-name/UUID entity resolution, only the allowlisted payment and product result bindings,
no local-time timestamp-range actions, and no exhaustive multi-page retrieval. For “find
three products and compare the results”, run a search first and then submit their selected
IDs. These cases require clarification rather than speculative workflows.

## Workflow and dashboard enhancements

Apply the new migration to a dedicated PostgreSQL database before starting this version:

```powershell
cd backend
.venv\Scripts\python.exe -m alembic upgrade head
```

The migration adds draft rejection, per-step verification, report date metadata, and audit correlation fields. Existing report metadata has no known date range until a new report is generated. The migration's offline SQL was checked; it was not applied to the development database during implementation.

The planner can now handle “find the highest-value failed payment from yesterday and investigate it” with a `payments.search` step followed by `payments.get_failure_context`. The second step uses only `input_refs: {"payment_reference":{"source_step":"search_payments","field":"first_payment_reference"}}`. The backend requires that the source be a directly dependent `payments.search` result and validates the resolved payment reference again before executing the next action. If the search is empty, the dependent step fails without inventing an ID. Product references are also supported through the allowlisted selector described below; arbitrary JSON paths and templates remain unsupported.

`POST /api/v1/workflows/drafts/{id}/reject` accepts `{"reason":"..."}` and requires the same approval permission as the approve route. `GET /api/v1/workflows/runs/{id}/recovery` reports whether a failed run can safely resume. `POST /api/v1/workflows/runs/{id}/resume` reuses the existing run and completed steps. Attempted non-idempotent actions require manual review; the endpoint never replays them automatically. Stale running runs are considered only after a five-minute interval. These routes use the existing ownership and permission checks.

Step results include verification status and detail. Product updates and report exports check persisted postconditions; selected read-only detail actions check their returned record against the database. Other actions report verification as unavailable instead of implying success was independently confirmed. Intent planning writes a correlated audit entry without logging the full prompt. `GET /api/v1/audit` accepts `correlation_id`; records expose the actor name when accessible.

`GET /api/v1/dashboard/summary` computes current operational totals from database records and scopes personal workflow/report lists to the caller, except for administrators. `GET /api/v1/reports/history` returns accessible generated report metadata; `GET /api/v1/reports/trends?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` returns daily successful-payment revenue over at most 366 days under the existing inclusive UTC date convention. Neither endpoint changes sales calculation rules.

The local automated tests have been removed. Verify a live LLM round trip, PostgreSQL migration status, and browser session against a running development backend separately.

### Product search result mapping

For the instruction "Find all Electronics products under price 300 and compare the two cheapest products based on their price, rating and stock", the planner builds three steps: `products.search`, `products.select_cheapest`, and `products.compare`. Search uses `category=Electronics`, `max_price=300`, `sort_by=price`, `sort_order=asc`, and `page_size=2`. The registered read-only selector receives two UUIDs extracted from actual search results, orders the corresponding database records by numeric price, and supplies the IDs to comparison. Zero or one search result fails selection with a useful message and skips comparison. The rule table in `app/services/workflows/references.py` restricts each typed reference to known source and target actions. Mapped values are validated against the target action's Pydantic schema immediately before execution. No schema migration is needed for these reference fields because existing plans are stored as JSON.

## Local hackathon demo dataset

From `backend/`, run `.venv\Scripts\python.exe -m scripts.seed_demo_data --local-dev`. The script accepts only PostgreSQL on a loopback host, checks that the connected server itself reports a loopback address, and accepts the `webintent`, `webintent_dev`, or `webintent_local` database names. It inserts 200 synthetic products (80 Electronics, 60 Furniture, 60 Accessories), 150 associated orders and payments (100 successful, 30 failed, 20 pending), and 300 payment events. Product names and descriptions carry a `WebIntentOS Demo`/`WEBINTENTOS_DEMO_V1` marker; payment and order references use `DEMO-PAY-` and `DEMO-ORD-`. No existing records are deleted or updated.

The seed uses one transaction and a PostgreSQL advisory transaction lock. Repeating the command skips existing demo records; conflicting identifiers or an unexpected distribution abort the transaction. Run `.venv\Scripts\python.exe -m scripts.seed_demo_data --local-dev --check` for a read-only distribution and relationship check. Existing schema has no dedicated `is_demo` column, so the deterministic prefixes and product description marker identify demo records. Avoid renaming those products or changing the seeded payment statuses if you want future runs to validate the same distribution.
