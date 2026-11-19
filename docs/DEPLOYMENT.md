# Deploying Duewise on free tiers

| Part            | Service (free tier)                        | Notes                                            |
| --------------- | ------------------------------------------ | ------------------------------------------------ |
| Database + Auth | Supabase                                   | Postgres and email/password auth                 |
| API             | Render (web service) or any container host | `render.yaml` and `apps/api/Dockerfile` included |
| Web             | Vercel                                     | Next.js app in `apps/web`                        |
| Live research   | Oxylabs Web API                            | Optional; one-time welcome credit only           |

Free plans change; check current limits before relying on them.

## 1. Supabase

1. Create a project.
2. **Database → Connection string**: copy the _Transaction pooler_ URI (port 6543) for
   `DATABASE_URL` (append `?pgbouncer=true&connection_limit=5`) and the _Session pooler_ or direct
   URI (port 5432) for `DIRECT_URL`.
3. **Settings → API**: copy the project URL and the publishable (anon) key.
4. **Authentication → URL configuration**: set the Site URL to your web URL and add
   `https://<your-web-domain>/auth/callback` to the redirect URLs.
5. Keep email confirmation on for production.

## 2. API on Render

1. New → Blueprint → select the repository; Render reads `render.yaml`.
2. Fill the `sync: false` variables: `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`,
   `CORS_ORIGINS` (your web origin), and optionally `SUPABASE_JWT_SECRET` (legacy projects only)
   and `OXYLABS_WEB_API_KEY`.
3. Deploy. The build runs `prisma migrate deploy`. Check `https://<api>/api/v1/health`.
4. Swagger UI is served at `/api/docs`.

The free instance sleeps when idle. Research jobs pause while it sleeps and resume on wake.

### Container alternative

```bash
docker build -f apps/api/Dockerfile -t duewise-api .
```

```bash
docker run --env-file apps/api/.env -p 4000:4000 duewise-api
```

## 3. Web on Vercel

1. Import the repository. Set **Root Directory** to `apps/web`.
2. Install command: `cd ../.. && npm ci`. Build command:
   `cd ../.. && npm run build -w @duewise/shared && npm run build -w @duewise/web`.
3. Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `NEXT_PUBLIC_SITE_URL` (the Vercel URL), `API_URL` (the Render URL, server-only).
4. Redeploy after changing `NEXT_PUBLIC_*` values (they are inlined at build time, including in
   the Content Security Policy).

## 4. Turning on live research (optional)

1. Create an Oxylabs account and a Web API key. The welcome credit is one-time, not recurring.
2. Set `OXYLABS_WEB_API_KEY`, keep caps low (`OXYLABS_MAX_REQUESTS_TOTAL`,
   `OXYLABS_MAX_REQUESTS_PER_DAY`, `LIVE_RUNS_PER_USER_PER_DAY`), then set
   `OXYLABS_LIVE_ENABLED=true`.
3. Run one small investigation and check **Settings → Research provider** and the usage history.
4. If live research is disabled automatically (bad key or exhausted quota), fix the cause and run
   `npm run provider:reset -w @duewise/api` against the production database.

## 5. Demo data

Demo mode needs no configuration: sample investigations appear on the dashboard. To show real
captured data after credits run out, run `demo:capture` locally (see the README), review the
output, commit it and redeploy.
