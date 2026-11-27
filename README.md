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
