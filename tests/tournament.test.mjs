import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTournamentAction,
  combinedTotal,
  createTournament,
  livePoints,
  remainingMs,
  settle,
  writtenTotal,
} from '../lib/tournament.ts';

const admin = { admin: true, teamId: null };

function make(count = 8, now = 1_000) {
  const teams = Array.from({ length: count }, (_, index) => ({
    id: `t${index + 1}`,
    name: `Team ${index + 1}`,
    keyHash: `hash-${index + 1}`,
  }));
  return createTournament(teams, {}, now);
}

function act(t, body, now, actor = admin) {
  applyTournamentAction(t, body, actor, now);
  return t;
}

function seedThrough(t, start = 2_000) {
  t.teams.forEach((team, index) => {
    act(t, { action: 'written', teamId: team.id, easy: 10 - index, average: 0, difficult: 0 }, start + index);
  });
  act(t, { action: 'qualify' }, start + 20);
  return start + 30;
}

function playSeeding(t, start) {
  let now = start;
  for (const teamId of t.seeding.order) {
    act(t, { action: 'startTurn', teamId }, now++);
    act(t, { action: 'score', teamId, type: 'correct' }, now++);
    act(t, { action: 'endLive' }, now++);
  }
  return now;
}

test('written totals weight each difficulty', () => {
  assert.equal(writtenTotal({ easy: 1, average: 2, difficult: 3 }), 22);
  assert.equal(writtenTotal({ easy: 0, average: 0, difficult: 0 }), 0);
});

test('written ranking and qualification set seeds and eliminate the rest', () => {
  const t = make(8);
  seedThrough(t);
  assert.equal(t.stage, 'seeding');
  assert.equal(t.seeding.order.length, 8);
  assert.equal(t.teams.find((team) => team.id === t.seeding.order[0]).seed, 1);
  assert.equal(t.teams.find((team) => team.id === t.seeding.order[7]).seed, 8);
  assert.ok(t.teams.every((team) => team.eliminated === false));
  assert.throws(
    () => act(t, { action: 'written', teamId: t.teams[0].id, easy: 1, average: 0, difficult: 0 }, 3_000),
    /locked/,
  );
});

test('teams outside the qualifier cut are eliminated', () => {
  const t = make(10);
  seedThrough(t);
  assert.equal(t.teams.filter((team) => team.eliminated).length, 2);
  assert.equal(t.seeding.order.length, 8);
  assert.ok(t.teams.filter((team) => team.seed !== null).every((team) => !team.eliminated));
});

test('rapid-fire scores, tracks question numbers, and pauses safely', () => {
  const t = make(8);
  const now = seedThrough(t);
  const teamId = t.seeding.order[0];
  act(t, { action: 'startTurn', teamId }, now);
  assert.equal(t.live.type, 'rapidfire');
  assert.equal(t.live.questionNo, 1);
  act(t, { action: 'score', teamId, type: 'correct' }, now + 1);
  assert.equal(t.seeding.results[teamId], 1);
  assert.equal(t.live.questionNo, 2);
  act(t, { action: 'score', teamId, type: 'pass' }, now + 2);
  assert.equal(t.seeding.results[teamId], 1);
  assert.equal(t.live.questionNo, 3);
  act(t, { action: 'pause' }, now + 3);
  assert.equal(t.live.status, 'paused');
  const frozen = remainingMs(t.live, now + 100_000);
  assert.equal(frozen, remainingMs(t.live, now + 3));
  act(t, { action: 'resume' }, now + 5_000);
  assert.equal(t.live.status, 'running');
  assert.equal(remainingMs(t.live, now + 5_000), frozen);
  act(t, { action: 'endLive' }, now + 6_000);
  assert.equal(t.live.status, 'ended');
});

test('team devices can only score for their own team when recognized', () => {
  const t = make(8);
  const now = seedThrough(t);
  const teamId = t.seeding.order[0];
  const other = t.seeding.order[1];
  act(t, { action: 'startTurn', teamId }, now);
  assert.throws(
    () => act(t, { action: 'score', teamId, type: 'correct' }, now + 1, { admin: false, teamId: other }),
    /own team/,
  );
  assert.throws(
    () => act(t, { action: 'score', teamId: other, type: 'correct' }, now + 1, { admin: false, teamId: other }),
    /not in this round/,
  );
  act(t, { action: 'score', teamId, type: 'correct' }, now + 2, { admin: false, teamId });
  assert.equal(t.seeding.results[teamId], 1);
});

test('seeding completes, builds the bracket, and matches start at zero', () => {
  const t = make(8);
  const start = seedThrough(t);
  const now = playSeeding(t, start);
  assert.equal(t.seeding.done, true);
  assert.equal(t.seeding.rank.length, 4);
  assert.equal(combinedTotal(t, t.teams.find((team) => team.id === t.seeding.rank[0])), 15);
  act(t, { action: 'buildBracket' }, now);
  assert.equal(t.stage, 'semifinal');
  assert.equal(t.bracket.semifinal1.status, 'ready');
  assert.equal(t.bracket.semifinal2.status, 'ready');
  const match = t.bracket.semifinal1;
  act(t, { action: 'startMatch', match: 'semifinal1' }, now + 1);
  assert.equal(t.live.type, 'match');
  assert.equal(livePoints(t.live, match.a), 0);
  assert.equal(livePoints(t.live, match.b), 0);
  act(t, { action: 'score', teamId: match.a, type: 'correct' }, now + 2);
  assert.equal(livePoints(t.live, match.a), 1);
  act(t, { action: 'endLive' }, now + 3);
  assert.equal(t.bracket.semifinal1.status, 'done');
  assert.equal(t.bracket.semifinal1.winner, match.a);
});

test('a tied match requires a sudden-death tiebreaker', () => {
  const t = make(8);
  const start = seedThrough(t);
  const now = playSeeding(t, start);
  act(t, { action: 'buildBracket' }, now);
  act(t, { action: 'startMatch', match: 'semifinal1' }, now + 1);
  act(t, { action: 'endLive' }, now + 2);
  assert.equal(t.bracket.semifinal1.status, 'ready');
  assert.equal(t.live.needsTiebreak, true);
  assert.throws(() => act(t, { action: 'startMatch', match: 'semifinal1' }, now + 3), /tiebreaker/);
  act(t, { action: 'startTiebreaker', match: 'semifinal1' }, now + 3);
  assert.equal(t.live.type, 'tiebreaker');
  act(t, { action: 'score', teamId: t.live.teamIds[0], type: 'correct' }, now + 4);
  assert.equal(t.bracket.semifinal1.status, 'done');
  assert.equal(t.bracket.semifinal1.winner, t.live.teamIds[0]);
});

test('a sudden-death win keeps the tied regulation score', () => {
  const t = make(8);
  const start = seedThrough(t);
  const now = playSeeding(t, start);
  act(t, { action: 'buildBracket' }, now);
  act(t, { action: 'startMatch', match: 'semifinal1' }, now + 1);
  const [a, b] = t.live.teamIds;
  act(t, { action: 'arm', teamId: a }, now + 2);
  act(t, { action: 'score', teamId: a, type: 'correct' }, now + 3);
  act(t, { action: 'arm', teamId: b }, now + 4);
  act(t, { action: 'score', teamId: b, type: 'correct' }, now + 5);
  act(t, { action: 'endLive' }, now + 6);
  assert.equal(t.bracket.semifinal1.scoreA, 1);
  assert.equal(t.bracket.semifinal1.scoreB, 1);
  act(t, { action: 'startTiebreaker', match: 'semifinal1' }, now + 7);
  act(t, { action: 'arm', teamId: b }, now + 8);
  act(t, { action: 'score', teamId: b, type: 'correct' }, now + 9);
  const match = t.bracket.semifinal1;
  assert.equal(match.winner, b);
  assert.equal(match.scoreA, 1);
  assert.equal(match.scoreB, 1);
  assert.equal(match.tiebreak, true);
});

test('the clock settles expired rounds exactly once', () => {
  const t = make(8);
  const start = seedThrough(t);
  const now = playSeeding(t, start);
  act(t, { action: 'buildBracket' }, now);
  act(t, { action: 'startMatch', match: 'semifinal1' }, now + 1);
  const end = now + 1 + t.config.semiSeconds * 1000;
  assert.equal(settle(t, end - 1), false);
  assert.equal(settle(t, end), true);
  assert.equal(t.live.status, 'ended');
  assert.equal(t.live.needsTiebreak, true);
  assert.equal(settle(t, end + 1), false);
});
