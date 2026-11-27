# QuizBee

A server-timed quiz tournament app for school-style competitions, built with React/Vinext and Cloudflare D1.

## Tournament flow
1. Sign in and create a competition with 4–64 uniquely named teams. The organizer sets the written qualifier count (8 by default, minimum 4). The top four always advance from seeding.
2. **Written exam.** Enter each team's correct counts for Easy, Average, and Difficult questions. The server scores them at 1, 3, and 5 points. The top qualifiers advance; their written scores carry into seeding.
3. **Rapid-fire seeding.** Each qualifier gets one 60-second turn with a unique question set. Correct answers are worth 5. The combined total is written score + rapid-fire × 5. The top four advance, and seeding points are not carried further.
4. **Semifinals.** Two three-minute matches, seeded 1v4 and 2v3. Correct answers are worth 1. Flag/steal scoring is supported. Match scores start at zero.
5. **Third place and championship.** Three minutes for third place and five minutes for the final, each starting at zero. Ties trigger a sudden-death tiebreaker.
6. The organizer console controls the stage, clock, current question number, scoring, pauses, and corrections. Each team has its own device link and can only submit for its own team when active. A public scoreboard shows the live state.

The server is authoritative for timers and scoring. Devices poll every two seconds and need internet access; offline submissions are not queued. Question text is not stored — the app tracks question numbers only.

## Data and legacy events
Events live in the existing `events` table. New events store a version 2 tournament document; no destructive migration is required. Events created by the earlier scoring model remain readable and open in the legacy interface at `/legacy?event=...`. Team links are stored as SHA-256 hashes; regenerating links revokes the old ones. Updates use optimistic revisions so concurrent devices cannot overwrite one another.

## Development
- `npm run dev` runs the local preview; use its normal sign-in link for the supplied local mock identity.
- `npm run db:generate` generates migrations after schema changes.
- `npx tsc --noEmit` checks types.
- `npm run lint` checks the app.
- `node --experimental-strip-types --test tests/tournament.test.mjs tests/scoring.test.mjs` runs the tournament and legacy scoring tests.
- `node tests/api-smoke.mjs` exercises a running local preview (creates test-only competitions in local D1).
- Apply generated migrations to local D1 before testing API routes.

Production authentication is supplied by Sites. Do not expose a standalone Worker deployment without a trusted identity boundary. Local and production databases are separate; test competitions are not deployed.

## Vercel deployment (deploy/vercel branch)

This branch runs standard Next.js on Vercel with PostgreSQL. Sites/Cloudflare authentication headers are never trusted. An organizer password creates a signed, HttpOnly, 12-hour session; team links retain their existing scoped scoring behavior.

1. Authenticate with Vercel CLI, inspect your teams/projects, and link this checkout to the intended QuizBee project.
2. Provision a dedicated Postgres database through Vercel Storage (Neon or another Postgres provider). Configure `DATABASE_URL` in the project; optionally use `DATABASE_URL_POOLED` for request traffic. Use separate databases for preview/development.
3. Run `npm run setup:admin` in your local terminal. It hides password input and writes the hash and a random session secret to ignored `.env.local`. Add `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, and `ADMIN_USER_ID` to Vercel environment variables. Never commit `.env.local` or share these values in chat.
4. Verify the Vercel project and environment values, then deploy. `vercel.json` selects Next.js and `npm run vercel-build`. That command applies the idempotent Postgres schema migration before building. Missing database configuration fails the deployment instead of publishing an unusable scoreboard.
5. Open `/login`, enter the organizer password, create a tournament, and distribute the team links. Judges do not need the organizer password.

Use `npm run build` for the framework build, `npm test` for scoring/auth/database checks, and `node --experimental-strip-types tests/vercel-smoke.mjs` for an isolated production-server integration test. The test uses an in-memory Postgres-compatible database on loopback and never touches hosted competition data.

`npm run db:migrate` is the Postgres migration command. The original `drizzle/` SQL files are retained as historical D1 migration records and must not be applied to Postgres. New Postgres migrations belong in `db/migrations/`.

Existing Sites competitions are **not automatically copied**. The old hosted app remains intact. Migrate a trusted export of the original `events` rows into Postgres before switching an ongoing competition, retaining IDs and key hashes and mapping its owner to `ADMIN_USER_ID`. Team links then need the new origin; never expose an unauthenticated database export endpoint.

Changing `ADMIN_PASSWORD_HASH` or `SESSION_SECRET` invalidates existing organizer sessions. Judge link rotation is separate. Password sign-in is rate limited in the database across serverless instances.
