# WebIntentOS — Complete Setup Guide

This guide starts the existing WebIntentOS frontend, FastAPI backend, and PostgreSQL database on a local development computer. The root [README](README.md) explains the product and architecture; the [backend](backend/README.md) and [frontend](frontend/README.md) READMEs provide implementation detail.

Run commands from the directory shown above each code block. Examples use PowerShell on Windows first, with macOS/Linux equivalents where needed. Keep actual credentials in local `.env` files and never commit them.

## 1. Prerequisites

| Tool | Purpose | Check |
| --- | --- | --- |
| Python 3.13 | FastAPI and seed scripts; the existing backend was developed with this version | `python --version` |
| Docker Desktop with Compose **or** a local PostgreSQL 17 server | Application database | `docker compose version` or `psql --version` |
| Bun | Install and run the existing frontend | `bun --version` |
| Git | Obtain the repository, if needed | `git --version` |

You also need a **separately configured OpenAI-compatible API credential** to use natural-language planning in real API mode. A ChatGPT or Codex subscription does not automatically supply an API key. Direct business screens and manually structured workflow APIs can run without an LLM key.

Open a terminal at the project root. Paths below assume the repository has `backend/` and `frontend/` directories. On Windows, a path containing spaces can be handled with `Set-Location -LiteralPath 'C:\WebIntentOS – AI-Powered Smart Workflow Platform'`.

## 2. Prepare backend Python dependencies

**Windows PowerShell**, from the project root:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.lock.txt
```

**macOS/Linux**, from the project root:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.lock.txt
```

The lock file holds the tested backend versions. If PowerShell blocks activation, use `Set-ExecutionPolicy -Scope Process RemoteSigned` in that terminal, then activate again; this does not change the machine-wide policy. You can also invoke `.\.venv\Scripts\python.exe` directly without activation.

## 3. Configure the backend environment

From `backend/`, copy the template:

```powershell
Copy-Item .env.example .env
```

On macOS/Linux use `cp .env.example .env`. Edit `backend/.env` locally. The important variables are:

| Variable | What to set |
| --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Credentials and database name used by the Compose PostgreSQL service. Replace `CHANGE_ME`. |
| `DATABASE_URL` | SQLAlchemy URL for the same database, e.g. `postgresql+psycopg://webintent:<your-password>@localhost:5432/webintent`. URL-encode reserved characters in the password. |
| `JWT_SECRET_KEY` | A new random secret of at least 32 characters. Never use the example or commit the real value. |
| `JWT_ALGORITHM` | Keep `HS256` unless your deployment deliberately changes the supported algorithm. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access-token lifetime; default example is 30 minutes. |
| `CORS_ORIGINS` | JSON array of allowed frontend origins. The template includes `http://127.0.0.1:3000`. The origin must match the browser URL exactly. |
| `STORAGE_DIR` | Backend directory for generated reports; default `storage`. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Optional first Admin account used by the CLI bootstrap. |
| `SEED_MANAGER_NAME`, `SEED_MANAGER_EMAIL`, `SEED_MANAGER_PASSWORD` | Optional Manager account used by the CLI bootstrap. |
| `LLM_PROVIDER` | Currently `openai` for the OpenAI-compatible provider. |
| `LLM_API_KEY` | Private API credential for natural-language planning. Leave empty only if you do not need that feature yet. |
| `LLM_MODEL`, `LLM_BASE_URL` | Model and compatible API endpoint. The template names `gpt-4.1-mini` and `https://api.openai.com/v1`. |
| `LLM_TIMEOUT_SECONDS`, `LLM_MAX_RETRIES` | Provider timeout and retry settings. |

Generate a JWT secret without printing it into documentation:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Copy the generated value into `JWT_SECRET_KEY` in your local `.env`. Use a unique database password, and make sure it matches both `POSTGRES_PASSWORD` and the password part of `DATABASE_URL`. Set account seed passwords locally; the backend enforces password validation (at least 12 characters, with letters and digits).

`LLM_API_KEY` belongs **only** in `backend/.env`. Do not put it in frontend variables, source files, screenshots, or API requests. In production, use a secret manager rather than a checked-in environment file.

## 4. Start PostgreSQL and apply migrations

From `backend/`, with Docker running:

```powershell
docker compose up -d postgres
docker compose ps
python -m alembic upgrade head
python -m alembic current
```

Compose reads `backend/.env` for `POSTGRES_*` and exposes PostgreSQL only on `127.0.0.1:5432`. Its named volume persists data across restarts. Do not use `docker compose down -v` unless you intentionally want to delete that local database volume.

If using an existing local PostgreSQL service instead of Compose, create a database and user yourself, update `DATABASE_URL`, and run the same Alembic commands. Do **not** point these commands at a production or shared database while following a local setup guide. `alembic upgrade head` creates the application tables and `alembic_version`.

If port 5432 is already in use, either stop the competing local service or deliberately adjust both the Compose port mapping and `DATABASE_URL`. Check the backend connection with `GET /health/ready` after starting the API.

## 5. Initialize roles, permissions, and optional accounts

From `backend/`, seed deterministic starter records and the default RBAC mappings:

```powershell
python -m app.database.init_db --sample
```

This also adds a small set of sample products, orders, payments, and payment events. It does not create a hardcoded Admin password.

To create the **first Admin**, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in the local backend `.env`, then run:

```powershell
python -m app.database.init_db --admin
```

To create a **Manager**, set `SEED_MANAGER_NAME`, `SEED_MANAGER_EMAIL`, and `SEED_MANAGER_PASSWORD`, then run:

```powershell
python -m app.database.init_db --manager
```

The bootstrap commands reject an email that already exists; they do not promote an existing account. To create a **Support** account, use the registration page or `POST /api/v1/auth/register`. Public registration assigns only the low-privilege Support role. Sign in using the email and password you set for that account.

Role summary: Admin has all configured permissions; Manager can work with products, payments, reports, and workflows but cannot delete products or manage users/roles; Support has read-oriented product/payment access and limited workflow permissions. Backend authorization and resource ownership checks remain authoritative regardless of what the frontend displays.

## 6. Optional: load a fuller local demo dataset

If you want richer search, comparison, payment, and dashboard demonstrations, run the existing idempotent seed script from `backend/`:

```powershell
python -m scripts.seed_demo_data --local-dev
python -m scripts.seed_demo_data --local-dev --check
```

It adds **200 marked demo products** (80 Electronics, 60 Furniture, 60 Accessories), **150 associated orders and payments** (100 successful, 30 failed, 20 pending), and **300 payment events**. The second command checks the demo distribution and relationships without writing. Existing records are retained, so overall table totals can be higher if you ran `--sample` or added your own data. Re-running the seed skips its existing demo records.

This script accepts only specifically named local development databases (`webintent`, `webintent_dev`, or `webintent_local`) on a loopback PostgreSQL connection. It refuses other targets. The records are synthetic; no payment gateway is contacted. See [backend demo-seed details](backend/README.md#local-hackathon-demo-dataset) for markers and caveats.

## 7. Start the backend

In a terminal at `backend/` with the virtual environment active:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open:

| Address | Expected purpose |
| --- | --- |
| `http://127.0.0.1:8000/health/live` | Process liveness |
| `http://127.0.0.1:8000/health/ready` | Database connectivity; should be ready only when PostgreSQL is reachable |
| `http://127.0.0.1:8000/docs` | Interactive FastAPI Swagger UI |
| `http://127.0.0.1:8000/redoc` | ReDoc API reference |
| `http://127.0.0.1:8000/openapi.json` | Generated API contract |

If readiness fails, inspect the PostgreSQL container status and `DATABASE_URL`, without pasting the full URL into public reports.

## 8. Configure and start the frontend

Open a **second terminal** at `frontend/`:

```powershell
Copy-Item .env.example .env
bun install
bun run dev
```

On macOS/Linux, use `cp .env.example .env`. The local frontend template is:

```ini
VITE_API_BASE_URL=http://127.0.0.1:8000
VITE_USE_MOCK_API=false
```

Open `http://127.0.0.1:3000`. Leave `VITE_USE_MOCK_API=false` for real backend data. The frontend client appends `/api/v1`, so **do not** add `/api/v1` to `VITE_API_BASE_URL`. Setting `VITE_USE_MOCK_API=true` explicitly enables the isolated UI demo adapter; those simulated results do not prove real persistence, and a failed live API call never silently falls back to mock mode.

If you change either `.env` file, restart its respective development server. If you open the frontend using `localhost:3000` rather than `127.0.0.1:3000`, keep that exact origin in `CORS_ORIGINS`.

## 9. Sign in and check the complete flow

1. At the landing page, choose **Login** and sign in with the Admin or Manager credentials you created. Alternatively, register a Support account.
2. Verify the dashboard, Products, Payments, and Reports pages load real records.
3. Open AI Workspace and enter a natural-language goal. A configured `LLM_API_KEY` is required for this step in real API mode.
4. Inspect the interpreted intent and persisted workflow draft. Clarification responses do not create an executable draft.
5. For a read-only plan, choose **Execute** explicitly. For `products.update` or `reports.generate_excel`, review the proposed operation, **Approve**, then separately **Execute**.
6. Inspect the result, workflow run, and audit history. For product updates, confirm the refreshed Products page displays the database value. For Excel reports, download the actual generated file.

Good local demonstration prompts, assuming suitable demo records and permissions:

```text
Find all Electronics products under price 300 and compare the two cheapest products by price, rating, and stock.
Investigate a failed payment using a payment reference visible on the Payments page.
Generate a sales report for last month.
Compare these products.  (Try this without selecting products to see clarification.)
```

Use a payment reference that actually exists in your local database. For an update demonstration, choose a product you are comfortable changing in your local demo database and inspect the proposed old and new values before approval.

### Direct API checks

Swagger UI at `/docs` is the easiest way to inspect request and response schemas. The following read-only PowerShell checks need no account:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health/live
Invoke-RestMethod http://127.0.0.1:8000/health/ready
```

`POST /api/v1/auth/login` accepts JSON `email` and `password` and returns an expiring access token. Use Swagger's **Authorize** control or send `Authorization: Bearer <access-token>` for protected requests. `GET /api/v1/auth/me` shows your assigned roles and permissions; `GET /api/v1/actions` shows the actions available to that account. Do not share a copied token.

The intent API accepts, for example:

```json
{
  "message": "Find Electronics products under 300 and compare the two cheapest.",
  "context": { "current_route": "/products", "timezone": "Asia/Kolkata" }
}
```

If it returns a ready draft, execution remains a separate request to `POST /api/v1/workflows/drafts/{draft_id}/execute`; approval-required drafts must first use `POST /api/v1/workflows/drafts/{draft_id}/approve` with `{"approved":true}`. The AI planning endpoint never executes the workflow itself.

## 10. Validation commands

From `backend/`:

```powershell
python -m compileall -q app
python -m alembic current
```

From `frontend/`:

```powershell
bun run typecheck
bun run lint
bun run build
```

The repository's earlier automated backend and frontend test suites were removed during cleanup. These commands check syntax, migration state, types, lint, and build, but do not replace a live browser/API check. For a production build preview, run `bun run preview` from `frontend/` after the build.

## 11. Troubleshooting

| Symptom | Check |
| --- | --- |
| `health/ready` fails | PostgreSQL is running, database exists, `DATABASE_URL` matches it, and migrations completed. |
| Compose reports missing password | Set `POSTGRES_PASSWORD` in `backend/.env` before `docker compose up`. |
| Browser reports a CORS error | Use the exact frontend origin in `CORS_ORIGINS`, including scheme and port; restart backend. |
| Login fails | Account was bootstrapped or registered, password meets requirements, and API points at the intended database. Do not run bootstrap again to reset an existing account. |
| AI plan returns `llm_not_configured` | Set a valid separate `LLM_API_KEY` in `backend/.env` and restart FastAPI. |
| Provider timeout/rate-limit error | Check provider access, model, base URL, timeout, and rate limit. No draft should be treated as successful on an API failure. |
| Frontend shows no live records | Confirm `VITE_USE_MOCK_API=false`, backend origin is reachable, authorization is valid, and records exist in the current database. |
| Report download unavailable | Confirm report execution completed, the signed-in user owns it or is Admin, and `STORAGE_DIR` is writable. |
| Approval required on execution | Review and approve the draft through the existing approval endpoint, then execute separately. |
| A workflow asks for clarification | Provide the missing entity, value, or selection and submit the instruction again with relevant context. |

For deployment beyond a local demo, provide HTTPS, a managed PostgreSQL database, persistent report storage, secure secret delivery, backups, and deployment-level request limits. Configure a reachable HTTPS backend origin in the frontend build; `127.0.0.1` from a visitor's browser refers to that visitor's machine. Review the [architecture and security boundaries](README.md#security-and-operating-boundaries) before exposing the service publicly.
