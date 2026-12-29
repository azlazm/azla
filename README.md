# AZLA

Browser-based video conferencing platform. **Status: Phase 5 (chat and moderation).**

## Run locally (Kali Linux WSL)

```bash
npm install
npm run dev        # http://localhost:3000
```

## Checks

```bash
npm run typecheck && npm run lint && npm test && npm run build
npx playwright install --with-deps chromium && npm run test:e2e
```

## Structure

| Path | Content |
| --- | --- |
| `src/app` | Routes (App Router) |
| `src/components` | UI; `ui/` follows the shadcn pattern |
| `src/lib/i18n` | English and Indonesian dictionaries |

## Conventions

- TypeScript strict mode.
- Interface text goes through `t()`; add keys to both dictionaries. Brand and language names are not translated.
- Unfinished features are labelled "Coming soon".
- Secrets live in `.env.local` (git-ignored) and never use the `NEXT_PUBLIC_` prefix. The Supabase publishable key is public by design; RLS protects the data.

## Progress

- [x] Phase 1 — foundation
- [x] Phase 2 — authentication and database
- [x] Phase 3 — dashboard and meeting management
- [ ] Phase 4 — live video and audio (deployed; live test not yet confirmed)
- [ ] Phase 5 — chat and moderation (written; awaiting verification)
- [ ] Phase 6 — advanced features (part 1 written: polls, whiteboard, local recording, attendance, calendar)
- [ ] Phase 7 — security and performance (written; awaiting verification)
- [ ] Phase 8 — deployment (scripts and guide written; awaiting verification)

## Supabase setup

1. Create a project at supabase.com.
2. SQL Editor: run `supabase/migrations/0001_schema.sql`, then `0002_avatars.sql` and `0003_meetings.sql`, once each.
3. Authentication > URL Configuration: Site URL `http://localhost:3000`, redirect URL `http://localhost:3000/**`.
4. Copy `.env.example` to `.env.local`, fill in the project URL and publishable key, restart `npm run dev`.

Email links must be opened in the browser that requested them. The built-in mail service is heavily rate limited; configure custom SMTP before real use.

### Database tests (plain PostgreSQL, empty database)

Run `supabase/tests/stub.sql`, both migrations, then `supabase/tests/rls.sql` with `psql`. Never run the stub against Supabase.

`supabase/tests/meetings.sql` needs its own empty database (stub, then all migrations).

## LiveKit setup

Create a project at cloud.livekit.io (or self-host), then set `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in `.env.local` and in Vercel. The secret must stay server side.

## Chat setup

Run `supabase/migrations/0004_chat.sql` in the Supabase SQL editor before deploying this phase.

## Class tools setup

Run `supabase/migrations/0005_class_tools.sql` in the Supabase SQL editor **before** deploying.

## Security setup

Run `supabase/migrations/0006_security.sql` **before** deploying. Turn email confirmation back on (with custom SMTP) before real use. See `docs/load-test.md`.

## Release

1. Paste `supabase/verify.sql` into the Supabase SQL editor; every row must be true.
2. Run `bash scripts/deploy.sh`.

User guide (Indonesian): `docs/panduan.md`.
