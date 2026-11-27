import { database } from '../../../db';
import { getOrganizer, sameOrigin } from '../../../lib/auth';
import { applyAction, type Competition } from '../../../lib/scoring';
import {
  applyTournamentAction,
  createTournament,
  remainingMs,
  settle,
  type Actor,
  type Config,
  type PublicTournament,
  type Tournament,
} from '../../../lib/tournament';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const response = (x: unknown, status = 200) =>
  Response.json(x, { status, headers: { 'Cache-Control': 'no-store' } });

const hash = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');

const token = () => crypto.randomUUID() + crypto.randomUUID();

type Row = { id: string; owner: string; title: string; data: string; revision: number };
type EventRow = { id: string; title: string; data: string };

function isTournament(data: unknown): data is Tournament {
  return !!data && typeof data === 'object' && (data as { version?: unknown }).version === 2;
}

function publicTeams(t: Tournament) {
  return t.teams.map((team) => ({
    id: team.id,
    name: team.name,
    written: team.written,
    seed: team.seed,
    eliminated: team.eliminated,
  }));
}

function sanitizeConfig(raw: unknown, teamCount: number): Partial<Config> {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const num = (key: string, fallback: number, min: number, max: number) => {
    const item = value[key];
    return typeof item === 'number' && Number.isInteger(item) && item >= min && item <= max ? item : fallback;
  };
  return {
    qualifiers: Math.min(teamCount, num('qualifiers', Math.min(8, teamCount), 4, 64)),
    semifinalists: 4,
    writtenMinutes: num('writtenMinutes', 60, 1, 600),
    rapidSeconds: num('rapidSeconds', 60, 10, 600),
    semiSeconds: num('semiSeconds', 180, 30, 3600),
    thirdSeconds: num('thirdSeconds', 180, 30, 3600),
    finalSeconds: num('finalSeconds', 300, 30, 3600),
    rapidPoints: num('rapidPoints', 5, 1, 100),
    matchPoints: num('matchPoints', 1, 1, 100),
  };
}

export async function GET(req: Request) {
  const user = await getOrganizer(req);
  const id = new URL(req.url).searchParams.get('id');

  if (!id) {
    if (!user) return response({ error: 'Sign in to manage competitions.' }, 401);
    const rows = await database.prepare('SELECT id,title,data FROM events WHERE owner=? ORDER BY rowid DESC LIMIT 30')
      .bind(user)
      .all<EventRow>();
    const events = rows.results.map((row) => {
      let legacy = true;
      try {
        legacy = !isTournament(JSON.parse(row.data) as unknown);
      } catch {
        legacy = true;
      }
      return { id: row.id, title: row.title, legacy };
    });
    return response({ events });
  }

  const row = await database.prepare('SELECT * FROM events WHERE id=?').bind(id).first<Row>();
  if (!row) return response({ error: 'Competition not found.' }, 404);

  const data = JSON.parse(row.data) as unknown;
  const key = req.headers.get('x-judge-key');
  const h = key ? await hash(key) : '';

  if (isTournament(data)) {
    const t = data;
    const teamId = key ? t.teams.find((team) => team.keyHash === h)?.id ?? null : null;
    const admin = !!user && row.owner === user;
    let revision = row.revision;
    const now = Date.now();
    if (settle(t, now)) {
      const updated = await database
        .prepare('UPDATE events SET data=?, revision=revision+1 WHERE id=? AND revision=?')
        .bind(JSON.stringify(t), id, revision)
        .run();
      if (updated.meta.changes === 1) revision += 1;
    }
    const tournament: PublicTournament = { ...t, teams: publicTeams(t), audit: admin ? t.audit : [] };
    return response({
      id,
      title: row.title,
      legacy: false,
      admin,
      teamId,
      revision,
      tournament,
      serverNow: now,
      remainingMs: t.live ? remainingMs(t.live, now) : 0,
    });
  }

  const s = data as Competition;
  const teamId = key ? s.teams.find((team) => team.keyHash === h)?.id ?? null : null;
  const admin = !!user && row.owner === user;
  return response({
    id,
    title: row.title,
    legacy: true,
    ...s,
    teams: s.teams.map((team) => ({ id: team.id, name: team.name })),
    audit: admin ? s.audit : [],
    admin,
    teamId,
    revision: row.revision,
  });
}

export async function POST(req: Request) {
  try {
    if (req.headers.get('origin') && !sameOrigin(req)) {
      return response({ error: 'Invalid request origin.' }, 403);
    }

    const body = (await req.json()) as Record<string, unknown>;
    const user = await getOrganizer(req);

    if (body.action === 'create') {
      if (!user) return response({ error: 'Sign in to create a competition.' }, 401);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const names = Array.isArray(body.names)
        ? body.names.map((name) => (typeof name === 'string' ? name.trim() : '')).filter(Boolean)
        : [];
      if (!title || title.length > 100) {
        return response({ error: 'Enter a competition title (maximum 100 characters).' }, 400);
      }
      if (names.length < 4 || names.length > 64) {
        return response({ error: 'Enter between 4 and 64 team names.' }, 400);
      }
      if (names.some((name) => name.length > 60)) {
        return response({ error: 'Team names must be 60 characters or fewer.' }, 400);
      }
      if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
        return response({ error: 'Team names must be unique.' }, 400);
      }
      const config = sanitizeConfig(body.config, names.length);
      const id = crypto.randomUUID();
      const keys: Record<string, string> = {};
      const teams = await Promise.all(
        names.map(async (name) => {
          const teamId = crypto.randomUUID();
          keys[teamId] = token();
          return { id: teamId, name, keyHash: await hash(keys[teamId]) };
        }),
      );
      const tournament = createTournament(teams, config, Date.now());
      await database
        .prepare('INSERT INTO events(id,owner,title,data,revision) VALUES(?,?,?,?,0)')
        .bind(id, user, title, JSON.stringify(tournament))
        .run();
      return response({ id, keys });
    }

    const id = typeof body.id === 'string' ? body.id : '';
    if (!id) return response({ error: 'Missing competition.' }, 400);
    const key = req.headers.get('x-judge-key');
    const h = key ? await hash(key) : '';

    for (let attempt = 0; attempt < 6; attempt++) {
      const row = await database.prepare('SELECT * FROM events WHERE id=?').bind(id).first<Row>();
      if (!row) return response({ error: 'Competition not found.' }, 404);

      const data = JSON.parse(row.data) as unknown;
      const admin = !!user && row.owner === user;

      if (isTournament(data)) {
        const t = data;
        const teamId = key ? t.teams.find((team) => team.keyHash === h)?.id ?? null : null;

        if (body.action === 'rotate') {
          if (!admin) return response({ error: 'Administrator access required.' }, 403);
          const keys: Record<string, string> = {};
          for (const team of t.teams) {
            keys[team.id] = token();
            team.keyHash = await hash(keys[team.id]);
          }
          t.audit.push({ at: Date.now(), message: 'Team device links regenerated. Previous links revoked.' });
          const updated = await database
            .prepare('UPDATE events SET data=?, revision=revision+1 WHERE id=? AND revision=?')
            .bind(JSON.stringify(t), id, row.revision)
            .run();
          if (updated.meta.changes === 1) return response({ ok: true, keys, revision: row.revision + 1 });
          continue;
        }

        try {
          applyTournamentAction(t, body, { admin, teamId } as Actor, Date.now());
        } catch (error) {
          return response({ error: (error as Error).message }, 409);
        }
        const updated = await database
          .prepare('UPDATE events SET data=?, revision=revision+1 WHERE id=? AND revision=?')
          .bind(JSON.stringify(t), id, row.revision)
          .run();
        if (updated.meta.changes === 1) return response({ ok: true, revision: row.revision + 1 });
        continue;
      }

      const s = data as Competition;
      const teamId = key ? s.teams.find((team) => team.keyHash === h)?.id : undefined;

      if (body.action === 'rotate') {
        if (!admin) return response({ error: 'Administrator access required.' }, 403);
        const keys: Record<string, string> = {};
        for (const team of s.teams) {
          keys[team.id] = token();
          team.keyHash = await hash(keys[team.id]);
        }
        s.audit.push({ at: new Date().toISOString(), message: 'Judge links regenerated. Previous links revoked.' });
      } else {
        try {
          applyAction(s, body, { admin, teamId });
        } catch (error) {
          return response({ error: (error as Error).message }, 409);
        }
      }

      const updated = await database
        .prepare('UPDATE events SET data=?, revision=revision+1 WHERE id=? AND revision=?')
        .bind(JSON.stringify(s), id, row.revision)
        .run();
      if (updated.meta.changes === 1) return response({ ok: true });
    }

    return response({ error: 'Scores are updating. Please try again.' }, 409);
  } catch (error) {
    console.error(error);
    return response({ error: 'Unable to save. Check your connection and try again.' }, 500);
  }
}
