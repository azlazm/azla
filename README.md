# AZLA

Browser-based video conferencing platform. **Status: Phase 2 (accounts and database).** No meetings yet.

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
- [ ] Phase 2 — authentication and database (written; awaiting verification)
- [ ] Phase 3 — dashboard and meeting management
- [ ] Phase 4 — live video and audio
- [ ] Phase 5 — chat and moderation
- [ ] Phase 6 — advanced features
- [ ] Phase 7 — security and performance
- [ ] Phase 8 — deployment

## Supabase setup

1. Create a project at supabase.com.
2. SQL Editor: run `supabase/migrations/0001_schema.sql`, then `0002_avatars.sql`, once each.
3. Authentication > URL Configuration: Site URL `http://localhost:3000`, redirect URL `http://localhost:3000/**`.
4. Copy `.env.example` to `.env.local`, fill in the project URL and publishable key, restart `npm run dev`.

Email links must be opened in the browser that requested them. The built-in mail service is heavily rate limited; configure custom SMTP before real use.

### Database tests (plain PostgreSQL, empty database)

Run `supabase/tests/stub.sql`, both migrations, then `supabase/tests/rls.sql` with `psql`. Never run the stub against Supabase.
