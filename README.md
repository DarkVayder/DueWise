# Duewise

**Know before you commit.** Investigate. Compare. Verify. Decide.

Duewise is a decision intelligence platform that researches publicly available information,
organises it into traceable findings and reports honestly on what it could not confirm.

> **Status: Milestone 1 — Project Foundation.** Authentication, workspaces, memberships,
> workspace isolation, Swagger and the test/lint toolchain are in place. The research engine,
> Oxylabs integration and demo provider arrive in Milestone 2. See [Roadmap](#roadmap).

## Repository layout

```text
apps/
  api/        NestJS modular monolith (REST, Prisma, Supabase JWT verification)
  web/        Next.js App Router + Tailwind CSS + shadcn-style components
packages/
  shared/     Types, enums and Zod schemas shared by api and web
```

npm workspaces; Node.js 20.19+ (developed on Node 24).

## Quick start

### 1. Install

```bash
npm install
npm run build:shared
```

### 2. Create a Supabase project (free tier)

1. Create a project at supabase.com.
2. **Project Settings → Database → Connection string**: copy the _Transaction pooler_ URI
   (port 6543) for `DATABASE_URL` and the _Session pooler_ / direct URI (port 5432) for
   `DIRECT_URL`.
3. **Project Settings → API**: copy the project URL and the publishable (anon) key.
4. **Authentication → URL configuration**: add `http://localhost:3000/auth/callback` to the
   redirect URLs.

### 3. Configure environment

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Fill in both files. Secrets (database password, legacy JWT secret) live only in
`apps/api/.env`. The web app only receives the Supabase URL and publishable key, which are
designed to be public.

**JWT verification.** By default the API verifies tokens with the project's JWKS
(`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`), which works for projects using Supabase's
asymmetric signing keys. Projects still on the legacy shared secret set `SUPABASE_JWT_SECRET`.
Signature, issuer, audience, expiry and `role=authenticated` are always enforced.

### 4. Migrate and run

```bash
npm run prisma:deploy -w @duewise/api
npm run dev:api
npm run dev:web
```

- Web: http://localhost:3000
- API: http://localhost:4000/api/v1
- Swagger UI: http://localhost:4000/api/docs (OpenAPI JSON at `/api/docs/openapi.json`)

### Running the API without Supabase Postgres

`npm run db:local -w @duewise/api` starts an embedded Postgres (PGlite) on port 54329 with data
in `apps/api/.pglite/`. Point both URLs at it:

```text
DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable&connection_limit=1"
DIRECT_URL="postgresql://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable&connection_limit=1"
```

PGlite serves one connection at a time, so it is for development only. Authentication still
needs a Supabase project.

## Scripts

| Command                           | What it does                                                          |
| --------------------------------- | --------------------------------------------------------------------- |
| `npm run build`                   | Builds shared, api and web                                            |
| `npm run lint`                    | ESLint across the monorepo                                            |
| `npm run format` / `format:check` | Prettier                                                              |
| `npm run typecheck`               | `tsc --noEmit` in every workspace                                     |
| `npm test`                        | Unit tests (shared + api)                                             |
| `npm run test:e2e`                | API end-to-end tests against an in-memory Postgres (no Docker needed) |

## API (Milestone 1)

All routes are under `/api/v1` and require `Authorization: Bearer <Supabase access token>`
unless noted.

| Method | Path                      | Notes                                          |
| ------ | ------------------------- | ---------------------------------------------- |
| GET    | `/health`                 | Public. Reports database reachability          |
| GET    | `/users/me`               | Current profile (provisioned on first request) |
| GET    | `/workspaces`             | Workspaces the caller belongs to               |
| POST   | `/workspaces`             | Create a team workspace; caller becomes OWNER  |
| GET    | `/workspaces/:id`         | Members only                                   |
| PATCH  | `/workspaces/:id`         | OWNER or ADMIN                                 |
| GET    | `/workspaces/:id/members` | Members only                                   |

### Authorisation model

- Every request is authenticated by a global guard; routes opt out with `@Public()`.
- The first authenticated request creates the user profile and a **Personal** workspace in one
  transaction (safe under concurrent first requests).
- `WorkspaceAccessService.requireMembership(workspaceId, userId, minimumRole)` is the single
  authorisation point. Non-members get **404**, so a UUID never reveals that a record exists.
- Roles, highest first: `OWNER`, `ADMIN`, `MEMBER`, `VIEWER`.
- Workspace creation and renames are written to `AuditLog` in the same transaction.

## Security in place

- Supabase JWTs verified server-side (signature, issuer, audience, expiry, role; `alg=none`
  and foreign secrets rejected).
- Strict DTO validation (`whitelist` + `forbidNonWhitelisted`), 100 KB JSON body limit.
- Helmet headers, explicit CORS allow-list, baseline per-IP rate limit (120 requests/min).
- Internal errors are not exposed (Nest returns a generic 500 body).
- Web: the API is only called from the server with the user's token; open-redirects are
  blocked on `next` parameters; sign-out is POST-only.

## Roadmap

| Milestone | Scope                                                                     | Status                     |
| --------- | ------------------------------------------------------------------------- | -------------------------- |
| 1         | Foundation: monorepo, auth, workspaces, Swagger, tooling                  | **Done** (see limitations) |
| 2         | Research infrastructure: providers (Oxylabs + demo), jobs, usage tracking | Next                       |
| 3         | Evidence engine: queries, ranking, extraction, findings, reports          | Planned                    |
| 4         | Frontend application: dashboard, investigation workspace, reports         | Planned                    |
| 5         | Product completion: exports, search, limits, workspace management         | Planned                    |
| 6         | Production readiness: security audit, Playwright suite, deployment        | Planned                    |

## Known limitations (Milestone 1)

- Workspace invitations and member role changes are not built yet (planned for Milestone 5).
  Membership changes currently happen only through the database.
- Browser end-to-end tests (Playwright) need a real Supabase project and are scheduled for
  Milestone 6. Milestone 1 auth and isolation are covered by API end-to-end tests that sign
  tokens locally.
- The dashboard, investigation and research features are not implemented yet; the app opens on
  the workspace list.
