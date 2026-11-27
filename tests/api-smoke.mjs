import assert from 'node:assert/strict';
const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
if (!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Smoke tests create fixtures and must run on localhost.');
const login = await fetch(base+'/api/auth/login', {method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({password:process.env.TEST_ORGANIZER_PASSWORD})});
assert.equal(login.status,200,'Organizer test login failed');
const cookie=login.headers.get('set-cookie').split(';')[0];
const call = async (body, admin = false, key = '') => {
  const response = await fetch(base + '/api/event', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(admin ? { Cookie: cookie } : {}),
      ...(key ? { 'x-judge-key': key } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, ...(await response.json()) };
};

const created = await call(
  {
    action: 'create',
    title: 'Local tournament smoke test',
    names: ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel'],
    config: { qualifiers: 8 },
  },
  true,
);
assert.ok(created.id, JSON.stringify(created));
const id = created.id;
const keys = created.keys;

let data = await (await fetch(base + '/api/event?id=' + id)).json();
assert.equal(data.legacy, false);
assert.equal(data.tournament.teams.length, 8);
assert.ok(data.tournament.teams.every((team) => !('keyHash' in team)));

for (const [index, team] of data.tournament.teams.entries()) {
  const saved = await call({ action: 'written', id, teamId: team.id, easy: 10 - index, average: 0, difficult: 0 }, true);
  assert.equal(saved.status, 200, JSON.stringify(saved));
}

assert.equal((await call({ action: 'qualify', id }, false)).status, 409);
assert.equal((await call({ action: 'qualify', id }, true)).status, 200);

data = await (await fetch(base + '/api/event?id=' + id)).json();
assert.equal(data.tournament.stage, 'seeding');
assert.equal(data.tournament.seeding.order.length, 8);
const first = data.tournament.seeding.order[0];
const firstKey = keys[first];
assert.ok(firstKey);

assert.equal((await call({ action: 'startTurn', id, teamId: first }, true)).status, 200);
assert.equal((await call({ action: 'score', id, teamId: first, type: 'correct' }, false, firstKey)).status, 200);
assert.equal((await call({ action: 'score', id, teamId: first, type: 'correct' }, false, keys[data.tournament.seeding.order[1]])).status, 409);
assert.equal((await call({ action: 'endLive', id }, true)).status, 200);

for (const teamId of data.tournament.seeding.order.slice(1)) {
  assert.equal((await call({ action: 'startTurn', id, teamId }, true)).status, 200);
  assert.equal((await call({ action: 'score', id, teamId, type: 'correct' }, false, keys[teamId])).status, 200);
  assert.equal((await call({ action: 'endLive', id }, true)).status, 200);
}

data = await (await fetch(base + '/api/event?id=' + id)).json();
assert.equal(data.tournament.seeding.done, true);
assert.equal(data.tournament.seeding.rank.length, 4);
assert.equal((await call({ action: 'buildBracket', id }, true)).status, 200);

data = await (await fetch(base + '/api/event?id=' + id)).json();
assert.equal(data.tournament.stage, 'semifinal');
const match = data.tournament.bracket.semifinal1;
assert.ok(match.a && match.b);
assert.equal((await call({ action: 'startMatch', id, match: 'semifinal1' }, true)).status, 200);
assert.equal((await call({ action: 'arm', id, teamId: match.a }, true)).status, 200);
assert.equal((await call({ action: 'score', id, teamId: match.a, type: 'correct' }, false, keys[match.a])).status, 200);
assert.equal((await call({ action: 'endLive', id }, true)).status, 200);

data = await (await fetch(base + '/api/event?id=' + id)).json();
assert.equal(data.tournament.bracket.semifinal1.winner, match.a);
console.log('API smoke passed: v2 creation, written entry, qualification, full seeding, bracket build, and a head-to-head match.');
