# TalentLensAI

TalentLensAI is a recruiter workspace for parsing resumes, extracting job skills, comparing candidates with semantic embeddings, and preparing skill-gap learning recommendations. The existing Next.js dashboard design is retained; operational data is recruiter-scoped and stored in PostgreSQL.

## Architecture

- `apps/web` — Next.js App Router, TypeScript, Tailwind CSS, Recharts, Prisma client, recruiter sign-in, and the same-origin backend-for-frontend (BFF).
- `services/ml-api` — FastAPI, PostgreSQL access through psycopg, PDF/DOCX parsing, catalog-based skill extraction, Sentence Transformers semantic matching, and skill-gap recommendations.
- `apps/web/prisma/schema.prisma` — existing recruiter/candidate/job/skill models plus matching and skill-gap history.
- `services/ml-api/uploads` — private uploaded resume files. Candidate resume downloads are only served after session authentication and recruiter ownership checks.

The browser only calls the Next.js application. Next.js validates the signed, HTTP-only recruiter session and forwards requests to FastAPI with the shared `INTERNAL_SERVICE_SECRET` and the authenticated recruiter ID. FastAPI applies that identity to every data query. Do not expose the FastAPI service directly to an untrusted network.

## Implemented workflows

- Dashboard counts, matching statistics, recent activity, backend/database health, and live charts.
- PDF/DOCX resume upload, file-size/type validation, duplicate detection, basic contact/experience/education extraction, catalogued skills, candidate search/filter/pagination, profile details, private download, and deletion.
- Job creation and skill extraction, saved-job search/filter/pagination, status/description editing with skill re-extraction, and deletion.
- Candidate/job matching using the existing MiniLM embedding model and cosine similarity, with exact/alias matches and similarity details.
- Skill-gap analysis using saved skills, required/preferred priority, learning recommendations, and persisted analysis history.
- Recruiter-scoped matching and gap history endpoints, plus live recruitment analytics.

Contact, education, and experience extraction from resumes is heuristic and only populates a value when the parser recognizes it. Review extracted candidate data before relying on it.

## Requirements

- Node.js 20.9 or newer and npm.
- Python 3.10+ (Python 3.13 is supported by the configured packages).
- PostgreSQL with the existing TalentLensAI schema for an existing installation, or an empty database for a new installation.
- Network access on the first semantic-matching request so Sentence Transformers can download `sentence-transformers/all-MiniLM-L6-v2`. The downloaded model is cached locally.

## Environment configuration

Keep actual values in ignored local files; never commit them.

1. Copy `apps/web/.env.example` to `apps/web/.env.local` if it does not already exist.
2. Copy `services/ml-api/.env.example` to `services/ml-api/.env` if it does not already exist.
3. Configure `DATABASE_URL` to the same PostgreSQL database in both files.
4. Configure the exact same high-entropy `INTERNAL_SERVICE_SECRET` in both files.
5. Configure a separate `AUTH_SECRET` of at least 32 random characters in `apps/web/.env.local`.
6. Keep `ML_API_BASE_URL` server-side in the web env file, normally `http://127.0.0.1:8000`.

Generate a secret locally with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The web project requires a usable `DATABASE_URL`, `INTERNAL_SERVICE_SECRET`, and `AUTH_SECRET`. The FastAPI project requires its `DATABASE_URL` and matching internal secret. The health endpoint reports connectivity without returning credentials.

## PostgreSQL and Prisma migrations

Install the frontend dependencies and generate the Prisma client:

```powershell
npm --prefix apps/web ci
npm --prefix apps/web run prisma:validate
npm --prefix apps/web run prisma:generate
```

For a **new empty database**, apply the full migration history:

```powershell
npm --prefix apps/web run prisma:migrate
```

For an **existing Stage 1 database** that already has `users`, `candidates`, `jobs`, `skills`, `job_skills`, and `candidate_skills` but no `_prisma_migrations` table, first verify that the database is the intended existing database. Then baseline it without running the initial create-table SQL and deploy the additive history-table migration:

```powershell
npm --prefix apps/web run prisma:migrate:baseline
npm --prefix apps/web run prisma:migrate
```

The baseline command records the original schema as already present; it does not create, truncate, or delete core records. The next migration only creates `matching_history` and `skill_gap_history` plus their foreign keys and indexes. Back up the database before applying migrations in production.

Useful checks:

```powershell
npm --prefix apps/web run prisma:validate
npm --prefix apps/web exec prisma migrate status
```

## Create a recruiter account

From an interactive PowerShell terminal, set a unique email and name and run the account setup script. The password is prompted for without echo and must be at least 12 characters.

```powershell
Set-Location apps/web
$env:RECRUITER_EMAIL = "recruiter@example.com"
$env:RECRUITER_FULL_NAME = "Recruiter Name"
node scripts/create-recruiter.cjs
```

The script refuses to overwrite an existing account. Sign in at `http://localhost:3000/login`.

## Start the application

Create/activate the Python environment once and install the backend dependencies:

```powershell
py -3.13 -m venv services/ml-api/.venv
services/ml-api/.venv/Scripts/python.exe -m pip install -r services/ml-api/requirements.txt
```

Run each service in its own PowerShell terminal:

```powershell
Set-Location services/ml-api
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

```powershell
npm --prefix apps/web run dev
```

Open `http://localhost:3000`. FastAPI's interactive API documentation is at `http://127.0.0.1:8000/docs`; state-changing and recruiter-data APIs require the trusted BFF headers and should normally be accessed through the web application.

## API reference

### Next.js endpoints

- `POST /api/auth/login` — validate recruiter credentials and set a signed HTTP-only session cookie.
- `GET /api/auth/session` — return the current session's public user data.
- `POST /api/auth/logout` — clear the session.
- `GET /api/health` — report Next.js, FastAPI, and FastAPI's PostgreSQL health check.
- Other `/api/*` paths are authenticated BFF requests forwarded to the equivalent `/api/v1/*` FastAPI route.

### FastAPI endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/health` | Service and PostgreSQL health |
| `POST` | `/api/v1/resumes/parse` | Parse and save a PDF/DOCX candidate resume |
| `GET` | `/api/v1/candidates` | Searchable, paginated candidate listing |
| `GET` | `/api/v1/candidates/{id}` | Candidate profile and extracted skills |
| `GET` | `/api/v1/candidates/{id}/resume` | Ownership-checked resume download |
| `PATCH` | `/api/v1/candidates/{id}` | Update candidate profile fields |
| `DELETE` | `/api/v1/candidates/{id}` | Delete candidate, related rows, and uploaded resume |
| `POST` | `/api/v1/jobs/parse` | Parse and save a job description and skills |
| `GET` | `/api/v1/jobs` | Searchable, paginated job listing |
| `GET` | `/api/v1/jobs/{id}` | Job details and extracted skills |
| `PATCH` | `/api/v1/jobs/{id}` | Update a job and re-extract skills when its description changes |
| `DELETE` | `/api/v1/jobs/{id}` | Delete job and dependent rows |
| `POST` | `/api/v1/matching/compare` | Compare saved candidate/job skills or explicit skill lists |
| `GET` | `/api/v1/matching/history` | Paginated saved matching history |
| `POST` | `/api/v1/skill-gap/analyze` | Analyze saved candidate/job gaps and persist the result |
| `GET` | `/api/v1/skill-gap/history` | Paginated skill-gap history |
| `GET` | `/api/v1/analytics` | Recruiter-scoped counts, skill demand, match distribution, and recent activity |

Business endpoints require `X-Internal-Service-Secret` and a trusted `X-Recruiter-ID`. The Next.js BFF sets both after validating the browser session. Do not embed the shared secret in client-side code.

## Testing and quality checks

```powershell
Set-Location services/ml-api
.\.venv\Scripts\python.exe -m compileall -q app tests
.\.venv\Scripts\python.exe -m pytest -q
```

```powershell
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run build
npm --prefix apps/web run prisma:validate
npm --prefix apps/web exec prisma migrate status
```

The FastAPI tests cover health, internal API authentication, matching/gap response behavior, and resume profile extraction. Run integration workflows against a non-production database before deploying changes.

## Troubleshooting

- **Login returns 503:** verify `DATABASE_URL` and a non-placeholder `AUTH_SECRET` in `apps/web/.env.local`.
- **BFF returns 503 / FastAPI returns 503:** verify the same non-placeholder `INTERNAL_SERVICE_SECRET` is present in both web and API env files; restart both services after changing it.
- **FastAPI is offline:** start uvicorn on port 8000 and verify `ML_API_BASE_URL`.
- **Prisma cannot connect:** confirm PostgreSQL is running, the database exists, and the same `DATABASE_URL` is used by Next.js and FastAPI.
- **Migration baseline fails:** only baseline a database that already contains the original core schema. Do not use the baseline command on an empty database.
- **Semantic matching is slow on first use:** the configured transformer model is downloaded and loaded on first inference; subsequent requests use the in-process model cache.
- **Resume rejected:** only readable PDF/DOCX files up to 10 MB are accepted; duplicate file contents are rejected for the same recruiter.
