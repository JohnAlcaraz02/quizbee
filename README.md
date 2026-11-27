# QuizBee

A server-backed quiz competition scoring app built with React/Vinext and Cloudflare D1.

## Event flow
1. Sign in and create a competition with 2–30 teams. Configure the three rounds before creation.
2. Teams & judges provides team-scoped judge links. Each link is a bearer credential: give it only to that team's judge. Site-level visitor access must also permit the judge to visit; new Sites are owner-private.
3. Open scoring for the current question. Judges submit Correct, Incorrect, or No answer. The server calculates the points; judges cannot enter arbitrary totals.
4. The scoreboard polls the shared database every two seconds. Internet access is required; offline submissions are not queued. If a save is uncertain, reconnect and inspect the recorded result before retrying.
5. Lock the question after every team has a result, then advance. Finish after the final question.
6. Score history supports reason-required corrections, including missing results. Export scores produces per-team, per-question CSV.

Equal scores share a competition rank (1, 1, 3). No deductions or automatic elimination. Tie-breaking is not automated in this version. Round and team configuration are fixed after creation.

The competition creator is the administrator, identified by the trusted Sites identity header. Judge links authorize one team. Raw links are retained in organizer sessionStorage; the database stores SHA-256 hashes. Regenerating links revokes previous links. Score entries are unique by question/team. Optimistic revision updates prevent concurrent judges from overwriting one another.

## Development
- `npm run dev` runs local preview; use its normal sign-in link for the supplied local mock identity.
- `npm run db:generate` generates migrations after schema changes.
- `npx tsc --noEmit` checks types.
- `node --experimental-strip-types --test tests/scoring.test.mjs` tests scoring invariants.
- `node tests/api-smoke.mjs` tests a running local preview (creates test-only competitions in local D1).
- Sites build helper produces deployment output. Apply generated migrations to local D1 before testing API routes.

Production authentication is supplied by Sites. Do not expose a standalone Worker deployment without a trusted identity boundary. Local and production databases are separate; test competitions are not deployed.
