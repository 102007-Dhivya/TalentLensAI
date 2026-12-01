# TalentLensAI Web Application

The Next.js App Router application provides the recruiter sign-in, protected dashboard, candidates/jobs workflows, semantic comparison, skill-gap analysis, analytics, and the authenticated same-origin API proxy.

## Run locally

Configure `DATABASE_URL`, `INTERNAL_SERVICE_SECRET`, and `AUTH_SECRET` in `.env.local`, generate Prisma Client, then start the FastAPI service and the web app:

```powershell
npm ci
npm run prisma:generate
npm run dev
```

The full architecture, PostgreSQL migration guidance (including how to preserve an existing Stage 1 database), recruiter setup, backend startup, APIs, testing, and troubleshooting are documented in the [project README](../../README.md).
