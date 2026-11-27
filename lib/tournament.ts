export type Written = { easy: number; average: number; difficult: number };
export type TeamV2 = {
  id: string;
  name: string;
  keyHash: string;
  written: Written;
  seed: number | null;
  eliminated: boolean;
};
export type EventType = 'correct' | 'incorrect' | 'pass';
export type LiveEvent = {
  at: number;
  teamId: string;
  type: EventType;
  questionNo: number;
  points: number;
  resolved: boolean;
};
export type MatchKey = 'semifinal1' | 'semifinal2' | 'third' | 'final';
export type LiveType = 'rapidfire' | 'match' | 'tiebreaker';
export type LiveState = {
  type: LiveType;
  matchKey: MatchKey | null;
  teamIds: string[];
  armedTeamId: string | null;
  questionNo: number;
  questionNos: Record<string, number>;
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  durationSec: number;
  status: 'running' | 'paused' | 'ended';
  events: LiveEvent[];
  attempts: number;
  needsTiebreak: boolean;
  winner: string | null;
};
export type BracketMatch = {
  a: string | null;
  b: string | null;
  winner: string | null;
  loser: string | null;
  status: 'pending' | 'ready' | 'done';
  scoreA: number;
  scoreB: number;
  /** True when the regulation score was tied and sudden death decided the winner. */
  tiebreak?: boolean;
};
export type Stage = 'written' | 'seeding' | 'semifinal' | 'third' | 'final' | 'complete';
export type Config = {
  qualifiers: number;
  semifinalists: number;
  writtenMinutes: number;
  rapidSeconds: number;
  semiSeconds: number;
  thirdSeconds: number;
  finalSeconds: number;
  rapidPoints: number;
  matchPoints: number;
};
export type Tournament = {
  version: 2;
  format: 'quizbee-tournament';
  config: Config;
  teams: TeamV2[];
  stage: Stage;
  seeding: {
    order: string[];
    current: number;
    done: boolean;
    results: Record<string, number>;
    rank: string[];
  };
  live: LiveState | null;
  bracket: Record<MatchKey, BracketMatch>;
  audit: { at: number; message: string }[];
};
export type PublicTeam = Omit<TeamV2, 'keyHash'>;
export type PublicTournament = Omit<Tournament, 'teams'> & { teams: PublicTeam[] };
export type Actor = { admin: boolean; teamId?: string | null };

export const DEFAULT_CONFIG: Config = {
  qualifiers: 8,
  semifinalists: 4,
  writtenMinutes: 60,
  rapidSeconds: 60,
  semiSeconds: 180,
  thirdSeconds: 180,
  finalSeconds: 300,
  rapidPoints: 5,
  matchPoints: 1,
};

const emptyMatch = (): BracketMatch => ({
  a: null,
  b: null,
  winner: null,
  loser: null,
  status: 'pending',
  scoreA: 0,
  scoreB: 0,
});

export function createTournament(
  teams: { id: string; name: string; keyHash: string }[],
  config: Partial<Config> = {},
  now = Date.now(),
): Tournament {
  const cfg: Config = { ...DEFAULT_CONFIG, ...config };
  cfg.qualifiers = Math.max(2, Math.min(cfg.qualifiers, teams.length));
  cfg.semifinalists = Math.max(2, Math.min(cfg.semifinalists, cfg.qualifiers));
  return {
    version: 2,
    format: 'quizbee-tournament',
    config: cfg,
    teams: teams.map((team) => ({
      ...team,
      written: { easy: 0, average: 0, difficult: 0 },
      seed: null,
      eliminated: false,
    })),
    stage: 'written',
    seeding: { order: [], current: 0, done: false, results: {}, rank: [] },
    live: null,
    bracket: {
      semifinal1: emptyMatch(),
      semifinal2: emptyMatch(),
      third: emptyMatch(),
      final: emptyMatch(),
    },
    audit: [{ at: now, message: 'Tournament created.' }],
  };
}

export function writtenTotal(w: Written): number {
  return w.easy + w.average * 3 + w.difficult * 5;
}

type TeamLike = { id: string; name: string; written: Written; seed: number | null; eliminated: boolean };
type SeedingLike = { config: { rapidPoints: number }; seeding: { results: Record<string, number> } };

export function writtenRank<T extends TeamLike>(teams: T[]): T[] {
  return [...teams].sort(
    (a, b) =>
      writtenTotal(b.written) - writtenTotal(a.written) ||
      b.written.difficult - a.written.difficult ||
      b.written.average - a.written.average ||
      b.written.easy - a.written.easy ||
      a.name.localeCompare(b.name),
  );
}

export function combinedTotal(t: SeedingLike, team: TeamLike): number {
  return writtenTotal(team.written) + (t.seeding.results[team.id] ?? 0) * t.config.rapidPoints;
}

export function combinedRank<T extends TeamLike>(t: SeedingLike & { teams: T[] }): T[] {
  return t.teams
    .filter((team) => team.seed !== null)
    .sort(
      (a, b) =>
        combinedTotal(t, b) - combinedTotal(t, a) ||
        b.written.difficult - a.written.difficult ||
        b.written.average - a.written.average ||
        b.written.easy - a.written.easy ||
        a.name.localeCompare(b.name),
    );
}

export function cutoffTie<T>(ranked: T[], n: number, score: (team: T) => number): boolean {
  return ranked.length > n && n > 0 && score(ranked[n - 1]) === score(ranked[n]);
}

export function teamName(t: { teams: { id: string; name: string }[] }, id: string | null | undefined): string {
  return t.teams.find((team) => team.id === id)?.name ?? 'TBD';
}

export function livePoints(live: LiveState, teamId: string): number {
  return live.events.filter((event) => event.teamId === teamId).reduce((sum, event) => sum + event.points, 0);
}

export function liveCorrect(live: LiveState, teamId: string): number {
  return live.events.filter((event) => event.teamId === teamId && event.type === 'correct').length;
}

export function remainingMs(live: LiveState, now: number): number {
  if (live.status === 'ended') return 0;
  const reference = live.status === 'paused' && live.pausedAt !== null ? live.pausedAt : now;
  return Math.max(0, live.durationSec * 1000 - (reference - live.startedAt - live.pausedMs));
}

export function keyLabel(key: MatchKey): string {
  if (key === 'semifinal1') return 'Semifinal 1';
  if (key === 'semifinal2') return 'Semifinal 2';
  if (key === 'third') return 'Third-place match';
  return 'Championship';
}

function newLive(
  type: LiveType,
  teamIds: string[],
  durationSec: number,
  now: number,
  matchKey: MatchKey | null = null,
): LiveState {
  return {
    type,
    matchKey,
    teamIds,
    armedTeamId: type === 'rapidfire' ? teamIds[0] : null,
    questionNo: 1,
    questionNos: type === 'rapidfire' ? { [teamIds[0]]: 1 } : {},
    startedAt: now,
    pausedAt: null,
    pausedMs: 0,
    durationSec,
    status: 'running',
    events: [],
    attempts: 0,
    needsTiebreak: false,
    winner: null,
  };
}

function allSeedingDone(t: Tournament): boolean {
  return t.seeding.order.length > 0 && t.seeding.order.every((id) => t.seeding.results[id] !== undefined);
}

function finishSeedingIfDone(t: Tournament, now: number): void {
  if (t.seeding.done || !allSeedingDone(t)) return;
  t.seeding.done = true;
  t.seeding.rank = combinedRank(t).slice(0, t.config.semifinalists).map((team) => team.id);
  t.audit.push({
    at: now,
    message: `Seeding complete. ${t.seeding.rank.length} teams advance to the semifinals.`,
  });
}

function endQuestion(live: LiveState): void {
  live.questionNo += 1;
  live.armedTeamId = null;
  live.attempts = 0;
}

function advanceBracket(t: Tournament, now: number): void {
  const { semifinal1, semifinal2, third, final } = t.bracket;
  if (semifinal1.status === 'done' && semifinal2.status === 'done') {
    let newlyReady = false;
    if (third.status === 'pending') {
      third.a = semifinal1.loser;
      third.b = semifinal2.loser;
      third.status = 'ready';
      newlyReady = true;
    }
    if (final.status === 'pending') {
      final.a = semifinal1.winner;
      final.b = semifinal2.winner;
      final.status = 'ready';
      newlyReady = true;
    }
    if (newlyReady) {
      t.audit.push({
        at: now,
        message: 'Semifinals complete. Third-place and championship matches are ready.',
      });
    }
  }
  if (third.status === 'done' && final.status === 'done') {
    t.stage = 'complete';
    t.audit.push({
      at: now,
      message: `Championship complete. ${teamName(t, final.winner)} is the champion.`,
    });
  } else if (third.status === 'done') {
    t.stage = 'final';
  } else if (final.status === 'done') {
    t.stage = 'third';
  } else if (semifinal1.status === 'done' && semifinal2.status === 'done') {
    t.stage = 'third';
  }
}

function finalizeMatch(t: Tournament, now: number, forcedWinner?: string): void {
  const live = t.live;
  if (!live || !live.matchKey) return;
  const key = live.matchKey;
  const match = t.bracket[key];
  const [a, b] = live.teamIds;
  // A tiebreaker keeps the tied regulation score; sudden-death points are not added to it.
  const suddenDeath = live.type === 'tiebreaker';
  const aScore = suddenDeath ? match.scoreA : livePoints(live, a);
  const bScore = suddenDeath ? match.scoreB : livePoints(live, b);
  const winner = forcedWinner ?? (aScore > bScore ? a : bScore > aScore ? b : null);
  if (!winner) {
    match.scoreA = aScore;
    match.scoreB = bScore;
    live.winner = null;
    live.needsTiebreak = true;
    t.audit.push({
      at: now,
      message: `${keyLabel(key)} tied ${aScore}-${bScore}. A tiebreaker is required.`,
    });
    return;
  }
  const loser = winner === a ? b : a;
  match.winner = winner;
  match.loser = loser;
  match.status = 'done';
  match.scoreA = aScore;
  match.scoreB = bScore;
  match.tiebreak = suddenDeath;
  live.winner = winner;
  live.needsTiebreak = false;
  t.audit.push({
    at: now,
    message: suddenDeath
      ? `${keyLabel(key)}: ${teamName(t, winner)} wins in sudden death after a ${aScore}-${bScore} tie.`
      : `${keyLabel(key)}: ${teamName(t, winner)} wins ${Math.max(aScore, bScore)}-${Math.min(aScore, bScore)}.`,
  });
  advanceBracket(t, now);
}

export function settle(t: Tournament, now: number): boolean {
  const live = t.live;
  if (!live || live.status === 'ended') return false;
  if (remainingMs(live, now) > 0) return false;
  live.status = 'ended';
  if (live.type === 'rapidfire') {
    const teamId = live.teamIds[0];
    if (t.seeding.results[teamId] === undefined) t.seeding.results[teamId] = 0;
    t.audit.push({ at: now, message: `Rapid-fire time ended for ${teamName(t, teamId)}.` });
    finishSeedingIfDone(t, now);
  } else {
    finalizeMatch(t, now);
  }
  return true;
}

function requireAdmin(actor: Actor): void {
  if (!actor.admin) throw new Error('Administrator access required.');
}

function requireLive(t: Tournament): LiveState {
  if (!t.live) throw new Error('No live round is in progress.');
  return t.live;
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function int(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function strArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((item): item is string => typeof item === 'string')) return null;
  return value;
}

function matchKey(value: string | undefined): MatchKey | null {
  if (value === 'semifinal1' || value === 'semifinal2' || value === 'third' || value === 'final') return value;
  return null;
}

export function applyTournamentAction(
  t: Tournament,
  body: Record<string, unknown>,
  actor: Actor,
  now = Date.now(),
): void {
  settle(t, now);
  const action = str(body.action);

  if (action === 'written') {
    requireAdmin(actor);
    if (t.stage !== 'written') throw new Error('Written scores are locked after qualification.');
    const team = t.teams.find((item) => item.id === str(body.teamId));
    if (!team) throw new Error('Team not found.');
    const easy = int(body.easy);
    const average = int(body.average);
    const difficult = int(body.difficult);
    if (easy === null || average === null || difficult === null) {
      throw new Error('Enter whole numbers for each difficulty.');
    }
    if ([easy, average, difficult].some((count) => count < 0 || count > 90)) {
      throw new Error('Counts must be between 0 and 90.');
    }
    if (easy + average + difficult > 90) {
      throw new Error('The written examination has 90 questions.');
    }
    team.written = { easy, average, difficult };
    t.audit.push({
      at: now,
      message: `Written score updated for ${team.name}: ${easy} easy, ${average} average, ${difficult} difficult (${writtenTotal(team.written)} points).`,
    });
    return;
  }

  if (action === 'qualify') {
    requireAdmin(actor);
    if (t.stage !== 'written') throw new Error('Qualification is already complete.');
    const count = Math.min(t.config.qualifiers, t.teams.length);
    const ranked = writtenRank(t.teams);
    const requested = strArray(body.teamIds);
    const ids = requested ?? ranked.slice(0, count).map((team) => team.id);
    if (ids.length !== count) throw new Error(`Select exactly ${count} qualifying teams.`);
    if (new Set(ids).size !== ids.length) throw new Error('Each qualifying team can only be selected once.');
    if (ids.some((id) => !t.teams.some((team) => team.id === id))) {
      throw new Error('One of the selected teams no longer exists.');
    }
    t.teams.forEach((team) => {
      team.seed = null;
      team.eliminated = true;
    });
    ids.forEach((id, index) => {
      const team = t.teams.find((item) => item.id === id)!;
      team.seed = index + 1;
      team.eliminated = false;
    });
    t.seeding = { order: ids, current: 0, done: false, results: {}, rank: [] };
    t.stage = 'seeding';
    t.audit.push({
      at: now,
      message: `${ids.length} teams qualified for the rapid-fire seeding round.`,
    });
    return;
  }

  if (action === 'startTurn') {
    requireAdmin(actor);
    if (t.stage !== 'seeding') throw new Error('The seeding round is not active.');
    if (t.seeding.done) throw new Error('Seeding is already complete.');
    const teamId = str(body.teamId);
    if (!teamId || !t.seeding.order.includes(teamId)) {
      throw new Error('That team is not in the seeding round.');
    }
    if (t.live && t.live.status !== 'ended') throw new Error('End the current round first.');
    const restarted = t.seeding.results[teamId] !== undefined;
    t.seeding.results[teamId] = 0;
    t.seeding.current = t.seeding.order.indexOf(teamId);
    t.live = newLive('rapidfire', [teamId], t.config.rapidSeconds, now);
    t.live.armedTeamId = teamId;
    t.live.questionNos = { [teamId]: 1 };
    t.audit.push({
      at: now,
      message: `${restarted ? 'Restarted' : 'Started'} the rapid-fire turn for ${teamName(t, teamId)}.`,
    });
    return;
  }

  if (action === 'buildBracket') {
    requireAdmin(actor);
    if (t.stage !== 'seeding') throw new Error('The semifinal bracket has already been built.');
    if (!t.seeding.done) throw new Error('Complete the seeding round first.');
    const ranked = combinedRank(t);
    const requested = strArray(body.teamIds);
    const rank = requested ?? (t.seeding.rank.length ? t.seeding.rank : ranked.slice(0, t.config.semifinalists).map((team) => team.id));
    if (rank.length !== 4) throw new Error('The semifinals require exactly four teams.');
    if (new Set(rank).size !== rank.length) throw new Error('Each semifinalist can only be selected once.');
    if (rank.some((id) => !t.teams.some((team) => team.id === id && team.seed !== null))) {
      throw new Error('Every semifinalist must be a qualified team.');
    }
    t.seeding.rank = rank;
    const [first, second, third, fourth] = rank;
    t.bracket.semifinal1 = { a: first, b: fourth, winner: null, loser: null, status: 'ready', scoreA: 0, scoreB: 0 };
    t.bracket.semifinal2 = { a: second, b: third, winner: null, loser: null, status: 'ready', scoreA: 0, scoreB: 0 };
    t.bracket.third = emptyMatch();
    t.bracket.final = emptyMatch();
    t.stage = 'semifinal';
    t.audit.push({
      at: now,
      message: `Semifinals set: ${teamName(t, first)} vs ${teamName(t, fourth)}, ${teamName(t, second)} vs ${teamName(t, third)}.`,
    });
    return;
  }

  if (action === 'selectOpponent') {
    requireAdmin(actor);
    if (t.stage !== 'semifinal') throw new Error('Semifinal opponent selection is closed.');
    if (t.live && t.live.status !== 'ended') throw new Error('End the current round first.');
    if (t.bracket.semifinal1.status === 'done' || t.bracket.semifinal2.status === 'done') {
      throw new Error('The semifinals have already started.');
    }
    const rank = t.seeding.rank;
    if (rank.length !== 4) throw new Error('Build the semifinal bracket first.');
    const [first, second, third, fourth] = rank;
    const opponent = str(body.opponentTeamId);
    if (opponent !== third && opponent !== fourth) {
      throw new Error('Choose the third- or fourth-ranked team.');
    }
    const other = opponent === third ? fourth : third;
    t.bracket.semifinal1 = { a: first, b: opponent, winner: null, loser: null, status: 'ready', scoreA: 0, scoreB: 0 };
    t.bracket.semifinal2 = { a: second, b: other, winner: null, loser: null, status: 'ready', scoreA: 0, scoreB: 0 };
    t.audit.push({
      at: now,
      message: `Semifinal pairing: ${teamName(t, first)} chose ${teamName(t, opponent)}. ${teamName(t, second)} faces ${teamName(t, other)}.`,
    });
    return;
  }

  if (action === 'startMatch') {
    requireAdmin(actor);
    const key = matchKey(str(body.match));
    if (!key) throw new Error('Choose a valid match.');
    const match = t.bracket[key];
    if (match.status !== 'ready' || !match.a || !match.b) throw new Error('That match is not ready.');
    if (t.live && t.live.status !== 'ended') throw new Error('End the current round first.');
    if (t.live?.needsTiebreak && t.live.matchKey === key) throw new Error('Start the sudden-death tiebreaker first.');
    const duration = key === 'final' ? t.config.finalSeconds : key === 'third' ? t.config.thirdSeconds : t.config.semiSeconds;
    t.live = newLive('match', [match.a, match.b], duration, now, key);
    t.stage = key === 'final' ? 'final' : key === 'third' ? 'third' : 'semifinal';
    t.audit.push({
      at: now,
      message: `${keyLabel(key)} started: ${teamName(t, match.a)} vs ${teamName(t, match.b)}.`,
    });
    return;
  }

  if (action === 'arm') {
    requireAdmin(actor);
    const live = requireLive(t);
    if (live.status !== 'running') throw new Error('The clock is not running.');
    const teamId = str(body.teamId);
    if (!teamId || !live.teamIds.includes(teamId)) throw new Error('That team is not in this round.');
    live.armedTeamId = teamId;
    return;
  }

  if (action === 'score') {
    const live = requireLive(t);
    if (live.status !== 'running') throw new Error('The clock is not running.');
    if (remainingMs(live, now) <= 0) throw new Error('Time is up for this round.');
    const teamId = str(body.teamId);
    const type = str(body.type);
    if (!teamId || !live.teamIds.includes(teamId)) throw new Error('That team is not in this round.');
    if (type !== 'correct' && type !== 'incorrect' && type !== 'pass') {
      throw new Error('Choose a valid result.');
    }
    if (!actor.admin) {
      if (actor.teamId !== teamId) throw new Error('You can only record your own team.');
      if (live.armedTeamId !== teamId) throw new Error('Wait until your team is recognized.');
    }

    if (live.type === 'rapidfire') {
      const points = type === 'correct' ? t.config.rapidPoints : 0;
      live.events.push({ at: now, teamId, type, questionNo: live.questionNo, points, resolved: true });
      if (type === 'correct') {
        t.seeding.results[teamId] = (t.seeding.results[teamId] ?? 0) + 1;
      }
      live.questionNo += 1;
      live.questionNos[teamId] = live.questionNo;
      t.audit.push({
        at: now,
        message: `${teamName(t, teamId)}: ${type}${points ? ` +${points}` : ''} · Q${live.questionNo - 1}.`,
      });
      return;
    }

    if (live.type === 'match') {
      const points = type === 'correct' ? t.config.matchPoints : 0;
      let resolved = false;
      if (type === 'correct') {
        resolved = true;
      } else if (type === 'incorrect') {
        if (live.attempts === 0) {
          live.attempts = 1;
          live.armedTeamId = live.teamIds.find((id) => id !== teamId) ?? null;
        } else {
          resolved = true;
        }
      } else {
        resolved = true;
      }
      live.events.push({ at: now, teamId, type, questionNo: live.questionNo, points, resolved });
      t.audit.push({
        at: now,
        message: `${teamName(t, teamId)}: ${type}${points ? ` +${points}` : ''} · Q${live.questionNo}.`,
      });
      if (resolved) endQuestion(live);
      return;
    }

    if (type === 'correct') {
      live.events.push({
        at: now,
        teamId,
        type,
        questionNo: live.questionNo,
        points: t.config.matchPoints,
        resolved: true,
      });
      live.winner = teamId;
      live.status = 'ended';
      t.audit.push({ at: now, message: `Tiebreaker: ${teamName(t, teamId)} answers correctly.` });
      finalizeMatch(t, now, teamId);
      return;
    }
    const resolved = type === 'pass' || live.attempts > 0;
    live.events.push({ at: now, teamId, type, questionNo: live.questionNo, points: 0, resolved });
    if (type === 'incorrect' && live.attempts === 0) {
      live.attempts = 1;
      live.armedTeamId = live.teamIds.find((id) => id !== teamId) ?? null;
    } else {
      endQuestion(live);
    }
    t.audit.push({ at: now, message: `Tiebreaker: ${teamName(t, teamId)} ${type}.` });
    return;
  }

  if (action === 'nextQuestion') {
    requireAdmin(actor);
    const live = requireLive(t);
    if (live.status !== 'running') throw new Error('The clock is not running.');
    if (live.type === 'rapidfire') {
      const teamId = live.teamIds[0];
      live.events.push({
        at: now,
        teamId,
        type: 'pass',
        questionNo: live.questionNo,
        points: 0,
        resolved: true,
      });
      live.questionNo += 1;
      live.questionNos[teamId] = live.questionNo;
      t.audit.push({ at: now, message: `Skipped question ${live.questionNo - 1} for ${teamName(t, teamId)}.` });
      return;
    }
    endQuestion(live);
    t.audit.push({ at: now, message: 'Advanced to the next question.' });
    return;
  }

  if (action === 'pause') {
    requireAdmin(actor);
    const live = requireLive(t);
    if (live.status !== 'running') throw new Error('The clock is not running.');
    live.status = 'paused';
    live.pausedAt = now;
    t.audit.push({ at: now, message: 'Clock paused.' });
    return;
  }

  if (action === 'resume') {
    requireAdmin(actor);
    const live = requireLive(t);
    if (live.status !== 'paused' || live.pausedAt === null) throw new Error('The clock is not paused.');
    live.pausedMs += now - live.pausedAt;
    live.pausedAt = null;
    live.status = 'running';
    t.audit.push({ at: now, message: 'Clock resumed.' });
    return;
  }

  if (action === 'endLive') {
    requireAdmin(actor);
    const live = requireLive(t);
    if (live.status === 'ended') throw new Error('This round has already ended.');
    live.status = 'ended';
    if (live.type === 'rapidfire') {
      const teamId = live.teamIds[0];
      if (t.seeding.results[teamId] === undefined) t.seeding.results[teamId] = 0;
      t.audit.push({ at: now, message: `Rapid-fire turn ended for ${teamName(t, teamId)}.` });
      finishSeedingIfDone(t, now);
      return;
    }
    if (live.type === 'match') {
      finalizeMatch(t, now);
      return;
    }
    if (!live.winner) {
      live.needsTiebreak = true;
      t.audit.push({ at: now, message: 'Tiebreaker ended without a winner.' });
    }
    return;
  }

  if (action === 'startTiebreaker') {
    requireAdmin(actor);
    const key = matchKey(str(body.match));
    if (!key) throw new Error('Choose a valid match.');
    const live = t.live;
    if (!live || !live.needsTiebreak || live.matchKey !== key) {
      throw new Error('That match is not tied.');
    }
    const match = t.bracket[key];
    if (!match.a || !match.b) throw new Error('That match does not have two teams.');
    t.live = newLive('tiebreaker', [match.a, match.b], 3600, now, key);
    t.stage = key === 'final' ? 'final' : key === 'third' ? 'third' : 'semifinal';
    t.audit.push({ at: now, message: `Sudden-death tiebreaker started for ${keyLabel(key)}.` });
    return;
  }

  if (action === 'undo') {
    requireAdmin(actor);
    const live = requireLive(t);
    if (live.status === 'ended') throw new Error('Cannot undo after the round has ended.');
    const last = live.events.pop();
    if (!last) throw new Error('There is nothing to undo.');
    if (live.type === 'rapidfire') {
      const teamId = live.teamIds[0];
      t.seeding.results[teamId] = live.events.filter((event) => event.type === 'correct').length;
      live.questionNo = live.events.length + 1;
      live.questionNos[teamId] = live.questionNo;
    } else {
      live.questionNo = 1 + live.events.filter((event) => event.resolved).length;
      live.armedTeamId = null;
      live.attempts = 0;
    }
    t.audit.push({ at: now, message: `Undid the last result: ${teamName(t, last.teamId)} ${last.type}.` });
    return;
  }

  throw new Error('Unknown action.');
}
