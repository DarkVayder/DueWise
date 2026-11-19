# Duewise

**Know before you commit.** Investigate. Compare. Verify. Decide.

Duewise is a decision intelligence platform that researches publicly available information,
organises it into traceable findings and reports honestly on what it could not confirm.

> **Status: first public portfolio release.** All six milestones are complete: authentication and
> team workspaces, live (Oxylabs) and demo research in background jobs, an explainable evidence
> engine, the full web application, PDF/Markdown exports, usage limits, and automated unit, API
> and browser tests. See [Roadmap](#roadmap), [SECURITY.md](SECURITY.md) and
> [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Repository layout

```text
apps/
  api/        NestJS modular monolith (REST, Prisma, Supabase JWT verification)
  web/        Next.js App Router + Tailwind CSS + shadcn-style components
  web/e2e/    Playwright browser tests + local test stack (mock Supabase Auth)
packages/
  shared/     Types, enums and Zod schemas shared by api and web
docs/         Deployment guide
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
| `npm run test:browser`            | Playwright browser tests of the full stack (uses installed Chrome)    |

API-only operator scripts (`npm run <script> -w @duewise/api`):

| Script           | What it does                                                                            |
| ---------------- | --------------------------------------------------------------------------------------- |
| `db:local`       | Embedded Postgres for development (see above)                                           |
| `provider:reset` | Clears automatic disablement of live research after fixing credentials or credits       |
| `demo:capture`   | Records a real live run into a demo dataset. **Spends credits**; needs `--confirm-live` |

## API

All routes are under `/api/v1` and require `Authorization: Bearer <Supabase access token>`
unless noted. Full request/response documentation is in Swagger.

| Method | Path                                    | Notes                                                                        |
| ------ | --------------------------------------- | ---------------------------------------------------------------------------- |
| GET    | `/health`                               | Public. Reports database reachability                                        |
| GET    | `/health/providers`                     | Live/demo availability, kill switch, usage vs. limits                        |
| GET    | `/users/me`                             | Current profile (provisioned on first request)                               |
| PATCH  | `/users/me`                             | Display name and research preferences                                        |
| GET    | `/workspaces`                           | Workspaces the caller belongs to                                             |
| POST   | `/workspaces`                           | Create a team workspace; caller becomes OWNER                                |
| GET    | `/workspaces/:id`                       | Members only                                                                 |
| PATCH  | `/workspaces/:id`                       | OWNER or ADMIN                                                               |
| GET    | `/workspaces/:id/members`               | Members only                                                                 |
| POST   | `/workspaces/:id/members`               | ADMIN+. Add an existing user by email (team workspaces)                      |
| PATCH  | `/workspaces/:id/members/:memberId`     | ADMIN+. Change role (never the owner or yourself)                            |
| DELETE | `/workspaces/:id/members/:memberId`     | ADMIN+ removes; any non-owner can leave                                      |
| GET    | `/investigations?workspaceId=`          | Filter by `status`, `category`, search with `q`; paged                       |
| POST   | `/investigations`                       | MEMBER+. Per-user hourly limit                                               |
| GET    | `/investigations/:id`                   | Members only                                                                 |
| PATCH  | `/investigations/:id`                   | MEMBER+; not while research is queued/running                                |
| DELETE | `/investigations/:id`                   | Creator, ADMIN or OWNER; not while running                                   |
| POST   | `/investigations/:id/run`               | MEMBER+. Body `{ providerMode: AUTO \| LIVE \| DEMO }` → 202                 |
| GET    | `/investigations/:id/status`            | Persisted job progress (survives refreshes)                                  |
| GET    | `/investigations/:id/sources`           | Collected sources without content; filter by `status`                        |
| GET    | `/investigations/:id/sources/:sourceId` | One source with its retrieved Markdown (untrusted)                           |
| GET    | `/investigations/:id/findings`          | Findings with linked sources and quoted excerpts; filter by `status`, `kind` |
| GET    | `/investigations/:id/analysis`          | Counts, coverage of expected attributes, attention points, limitations       |
| GET    | `/investigations/:id/report`            | Latest report (structured content + Markdown)                                |
| GET    | `/investigations/:id/reports`           | All report versions, newest first                                            |
| GET    | `/reports/:id`                          | A specific, immutable report version                                         |
| GET    | `/reports?workspaceId=`                 | Report library: latest report per investigation; search `q`                  |
| POST   | `/investigations/:id/export`            | Download `{ format: pdf \| markdown, version? }`                             |
| POST   | `/investigations/:id/compare`           | MEMBER+. Body `{ optionIds, criteria?, title? }`                             |
| GET    | `/investigations/:id/comparisons`       | Saved comparisons for an investigation                                       |
| GET    | `/comparisons/:id`                      | One saved comparison                                                         |
| GET    | `/comparisons?workspaceId=`             | Saved comparisons in a workspace                                             |
| GET    | `/usage?workspaceId=`                   | Workspace usage this month + global live counters                            |
| GET    | `/usage/history?workspaceId=`           | Usage records, newest first; paged                                           |

Categories (`company`, `product`, `property`, `opportunity`, `service`, `general`) live in
`packages/shared/src/investigations.ts`. Adding one is a configuration change; the research
engine is shared.

## Web application

| Area                    | Pages                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public                  | Landing, How it works (`/product`), Features, Example report (`/examples`), sign up, log in                                                                               |
| Dashboard               | Universal research input, sample investigations (demo data), templates, recent investigations, research activity, usage and live/demo status                              |
| Investigations          | List with search, status/category filters and pagination; full creation form (category, mode, question, URL, country, language, data source)                              |
| Investigation workspace | Live progress (persisted, survives refreshes), recoverable failures, re-run with a chosen data source, delete; tabs **Overview · Sources · Findings · Analysis · Report** |
| Evidence explorer       | Findings with status, evidence strength and quoted excerpts linked to sources; source viewer shows retrieved text as plain text                                           |
| Reports                 | Library with search; versioned report viewer with numbered sources; PDF and Markdown export                                                                               |
| Compare                 | Pick 2–5 completed investigations of one category; matrix with evidence links, "best" only where comparable, trade-offs                                                   |
| Workspaces              | Create team workspaces, switch workspace, rename, add members by email, change roles, remove or leave                                                                     |
| Settings                | Profile, research preferences, live-provider status and caps, workspace usage history                                                                                     |

Client components never hold the access token: they call the API through a same-origin
backend-for-frontend route (`/bff/*`) that forwards the HTTP-only session.

## Research infrastructure (Milestone 2)

```text
POST /run ──► ResearchJob (QUEUED, persisted)
                 │  worker claims with UPDATE … FOR UPDATE SKIP LOCKED
                 ▼
            ResearchPipeline: plan → search → rank/select → retrieve → persist → analyse → report
                 │                      │
                 ▼                      ▼
         ProviderFactory ──► OxylabsProvider (LIVE)   DemoProvider (DEMO)
                              │ usage meter + limits    │ datasets/*.json
                              ▼
                        OxylabsClient → webapi.oxylabs.io /v1/search, /v1/scrape
```

### Provider modes

| State      | Meaning                                                                               |
| ---------- | ------------------------------------------------------------------------------------- |
| `LIVE`     | API key set, `OXYLABS_LIVE_ENABLED=true`, not auto-disabled, under usage caps         |
| `DEMO`     | Pre-collected dataset matches the investigation query                                 |
| `DISABLED` | Neither is possible for this case; the run is refused with `409 PROVIDER_UNAVAILABLE` |

A run asks for `AUTO` (live if available, else demo), `LIVE` (never silently downgraded) or
`DEMO` (never spends credits). Every stored search query and source records the mode that
produced it, and re-running an investigation starts from a clean slate, so live and demo data
are never mixed.

### Oxylabs integration

Implemented from the official Web API documentation (developers.oxylabs.io/products/web-api):

- `POST /v1/search` with `query`, `max_results` (1–20) and optional `location` (ISO 3166-1
  alpha-2, omitted for global research). Unknown parameters are never sent.
- `POST /v1/scrape` with `output: ["markdown"]`; `run_js: true` only as a fallback when plain
  retrieval returns almost no content. Render timeouts default to 150 s, as the docs recommend.
- Bearer authentication from `OXYLABS_WEB_API_KEY`, which exists only in the API environment.
- Retries only 408, rate-limit 429 and 5xx, with exponential backoff and jitter (max 3
  attempts). 400/401/404 are never retried.
- Oxylabs response shapes are validated with Zod and never leave `modules/providers/oxylabs`.

### Credit protection

- **Kill switch:** `OXYLABS_LIVE_ENABLED` defaults to `false`.
- **Hard caps:** `OXYLABS_MAX_REQUESTS_TOTAL` and `OXYLABS_MAX_REQUESTS_PER_DAY`. Each attempt is
  reserved in `UsageRecord` under a Postgres advisory lock _before_ the request is sent, so
  concurrent workers cannot overshoot. Blocked calls are recorded as `BLOCKED`.
- **Per-user cap:** `LIVE_RUNS_PER_USER_PER_DAY`.
- **Automatic disablement:** a 401, or a 429 that persists beyond 30 s (the documented sign of
  an exhausted quota), disables live mode persistently (`ProviderState`). Demo keeps working.
  Re-enable with `provider:reset` after fixing the cause.
- **Reuse:** identical live searches and page retrievals younger than
  `RESEARCH_CACHE_TTL_HOURS` are reused instead of repeated.
- Provider health checks never call Oxylabs.

Oxylabs' one-time welcome credit is not a recurring free allowance. Keep the caps low.

### Jobs

Jobs are rows in `ResearchJob`; no Redis or paid queue. The in-process worker polls every
`RESEARCH_WORKER_POLL_MS`, processes up to `RESEARCH_WORKER_CONCURRENCY` jobs, heart-beats while
running and re-queues retryable failures with backoff up to `RESEARCH_JOB_MAX_ATTEMPTS`. Jobs
whose worker died (no heartbeat for `RESEARCH_JOB_STALE_MS`) are recovered automatically.
Completed searches are reused when a job is retried, so a retry does not repeat paid calls.

### Demo data

`apps/api/src/modules/providers/demo/datasets/*.json`. The four bundled datasets are
**synthetic**: fictional subjects on reserved `.example` domains, labelled as such in each file,
and designed to exercise the evidence engine. Try:

- `Northwind Analytics company reviews` (company; founding year conflicts between sources)
- `Was Northwind Analytics really founded in 2015?` with `mode: VERIFY` (claim assessment)
- `Global Futures Fellowship scholarship application fee` (opportunity; lookalike fee site)
- `Lumen 14 laptop review battery life` and `Corvo 14 laptop review battery life` (products;
  compare them with `POST /investigations/:id/compare`)

`demo:capture` records real search results and pages into a `captured` dataset so demo mode
can show genuine data after credits run out. Review captured content before committing it.

## Evidence engine (Milestone 3)

No AI model is used. Every step is deterministic, and every finding links to the sources and
quoted sentences it came from.

| Step     | Service                    | What it does                                                                                                                                                                                                                                                                                                                                            |
| -------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan     | `QueryGeneratorService`    | Extracts the subject from the question and fills category templates (`{q}`, `{s} reviews`, `{s} company registration`, …). Capped by `RESEARCH_MAX_QUERIES` (default 3).                                                                                                                                                                                |
| Rank     | `SourceRankingService`     | Scores results by subject relevance, a heuristic source type (registry, government, news, reviews, marketplace, forum, website using the subject's name, other) and position; prefers a mix of domains. Max `RESEARCH_SOURCES_PER_QUERY` per search.                                                                                                    |
| Extract  | `EvidenceExtractorService` | Converts retrieved Markdown to sentences and applies the category's field schema (`EXTRACTION_FIELDS` in `packages/shared/src/evidence.ts`): founding year, registration number, status, address, funding, price, rating, battery, weight, memory, storage, bedrooms, fees, deadlines, plus warning-sign patterns. Snippets are never used as evidence. |
| Evaluate | `EvidenceEvaluatorService` | Clusters agreeing values (with tolerances) and assigns a status, a confidence score and SUPPORTS / CONTRADICTS / MENTIONS links.                                                                                                                                                                                                                        |
| Report   | `ReportGeneratorService`   | Writes an immutable, versioned snapshot: summary, claim assessment, key findings, conflicts, warning signs, gaps, numbered sources, limitations, method and disclaimer, plus escaped Markdown.                                                                                                                                                          |
| Compare  | `ComparisonService`        | Lines up completed investigations on shared criteria with evidence references; marks "best" only for criteria with a clear direction, matching units and non-conflicting evidence; lists strengths, weaknesses and unknowns.                                                                                                                            |

**Statuses.** Supported = the same value on at least two independent domains (not only sites
named after the subject). Partially supported = one domain, or self-published only. Conflicting
evidence = sources state different values. Contradicted = sources only state values different
from the claim being checked (VERIFY mode). Insufficient evidence = an expected attribute no
source stated, which is never treated as proof that something is false.

**Confidence** is an internal evidence-quality score from source-type weights and the number of
independent domains (capped at 0.6 for partial support, 0.95 overall). It is not a probability.

**Warning signs** (gift-card payment, pressure to act, messaging-app contact, paying to guarantee
an outcome, late salaries, fees before viewings, several domains using the subject's name) are
reported as signals to check, never as verdicts.

Adding a category means adding its key to `INVESTIGATION_CATEGORIES`, listing it on the relevant
`EXTRACTION_FIELDS` and adding templates to `QUERY_TEMPLATES`; the engine itself is unchanged.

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
- SSRF: user URLs must be http(s) on standard ports without credentials; localhost, internal
  TLDs, metadata hosts and all private/reserved IPv4/IPv6 ranges (including encoded and
  IPv4-mapped forms) are rejected, and DNS answers are re-checked (rebinding). Search results and
  post-redirect URLs reported by the provider are re-checked before content is accepted.
- Scraped content is stored as untrusted text (control characters stripped, size-capped,
  hashed) and is never executed. It must be sanitised before rendering (Milestone 4).
- Per-user, database-backed limits on investigation creation and research runs.

## Testing

| Suite          | Command                | Covers                                                                                                                                                                                                                                                        |
| -------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared unit    | `npm test`             | Validation schemas, category registry, slugs                                                                                                                                                                                                                  |
| API unit       | `npm test`             | JWT verification, env, URL safety and normalisation, ranking, query planning, extraction, evaluation, reports, PDF text, comparisons, Oxylabs client and provider (retries, quota, kill switch)                                                               |
| API end-to-end | `npm run test:e2e`     | Real Postgres (PGlite): auth, workspace isolation and roles, investigations, demo and live research (fake Oxylabs transport), jobs and recovery, findings, reports, exports, comparisons, members, preferences, usage, rate limits                            |
| Browser        | `npm run test:browser` | Production web build + API + mock Supabase Auth: public pages, security headers, sign-up/log-in/sign-out, sample research with live progress, evidence explorer, PDF download, verify mode, comparisons, settings, team workspace roles, cross-user isolation |

The browser suite never talks to real Supabase or Oxylabs. `apps/web/e2e/mock-auth.mjs` issues
tokens with the same claims as Supabase, signed with a test-only secret.

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Supabase (database + auth), Render or any container
host for the API (`render.yaml`, `apps/api/Dockerfile`), Vercel for the web app. CI runs in
GitHub Actions (`.github/workflows/ci.yml`).

## Roadmap

| Milestone | Scope                                                                     | Status                     |
| --------- | ------------------------------------------------------------------------- | -------------------------- |
| 1         | Foundation: monorepo, auth, workspaces, Swagger, tooling                  | **Done** (see limitations) |
| 2         | Research infrastructure: providers (Oxylabs + demo), jobs, usage tracking | **Done** (see limitations) |
| 3         | Evidence engine: queries, ranking, extraction, findings, reports          | **Done** (see limitations) |
| 4         | Frontend application: dashboard, investigation workspace, reports         | **Done**                   |
| 5         | Product completion: exports, search, limits, workspace management         | **Done**                   |
| 6         | Production readiness: security audit, Playwright suite, deployment        | **Done** (see limitations) |

Future work: background monitoring of investigated subjects (spec "Monitor"), email invitations,
nonce-based CSP, and the Next 16 / Prisma 7 upgrades noted in [SECURITY.md](SECURITY.md).

## Known limitations

- **The Oxylabs adapter has not been exercised against the real service.** It follows the official
  documentation and is tested against a fake that implements the documented contract. Verify with
  a small capped run once you have a key.
- **Not deployed by this repository.** Deployment is configured and documented, but requires your
  own Supabase, Render/Vercel and (optionally) Oxylabs accounts.
- Extraction is pattern-based. It recognises common English phrasings only, misses information
  phrased differently and cannot judge context (for example, a review quoting a manufacturer's
  figure). Findings always show the quoted sentence so a person can check.
- Source types are inferred from domain names and paths. A lookalike domain can be classified as
  "website using the subject's name"; this is why several such domains raise a warning.
- Members are added by email only if they already have an account; there is no email delivery.
- The Oxylabs docs do not specify credit cost per request, so caps count requests, not credits.
- `demo:capture` calls Oxylabs directly and is not recorded in the usage table.
- Free hosting sleeps when idle; research jobs pause and resume.
- Typed response schemas are documented in Swagger for core endpoints; some evidence endpoints are
  described in prose.
