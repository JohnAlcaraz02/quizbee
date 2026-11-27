export type Result = 'correct' | 'incorrect' | 'unanswered';
export type Team = { id: string; name: string; keyHash: string };
export type Question = { round: string; number: number; points: number };
export type Entry = { result: Result; at: string };
export type Competition = {
  teams: Team[];
  questions: Question[];
  current: number;
  open: boolean;
  finished: boolean;
  scores: Record<string, Record<string, Entry>>;
  audit: { at: string; message: string }[];
};
type ActionBody = {
  action?: string;
  question?: number;
  result?: Result;
  teamId?: string;
  reason?: string;
  expectedCurrent?: number;
};
export function applyAction(
  s: Competition,
  b: Record<string, unknown>,
  actor: { admin: boolean; teamId?: string },
) {
  const body = b as ActionBody;
  const q = s.questions[s.current];
  const at = new Date().toISOString();
  function fail(msg: string): never {
    throw new Error(msg);
  }
  function log(message: string) {
    s.audit.push({ at, message });
  }
  if (body.action === 'score') {
    const team = s.teams.find((item) => item.id === actor.teamId);
    if (!team) fail('This judge link is invalid.');
    if (s.finished || !s.open || body.question !== s.current) {
      fail('This question is no longer open. Refresh and try again.');
    }
    const result = body.result;
    if (!result || !['correct', 'incorrect', 'unanswered'].includes(result)) fail('Choose a valid result.');
    s.scores[s.current] ??= {};
    if (s.scores[s.current][team.id]) {
      fail('This team already submitted. Ask the administrator for a correction.');
    }
    s.scores[s.current][team.id] = { result, at };
    log(`${team.name}: ${result} · ${q.round} Q${q.number}`);
    return;
  }
  if (!actor.admin) fail('Only the competition administrator can do that.');
  if (body.expectedCurrent !== s.current) fail('The question changed. Refresh and try again.');
  if (body.action === 'open') {
    if (s.finished) fail('The competition has ended.');
    s.open = true;
    log(`Opened ${q.round} Q${q.number}`);
  } else if (body.action === 'lock') {
    s.open = false;
    log(`Locked ${q.round} Q${q.number}`);
  } else if (body.action === 'next') {
    if (s.open) fail('Lock this question first.');
    if (s.teams.some((team) => !s.scores[s.current]?.[team.id])) {
      fail('Record a result for every team before advancing.');
    }
    if (s.current >= s.questions.length - 1) fail('This is the final question.');
    s.current++;
    log('Advanced to the next question');
  } else if (body.action === 'finish') {
    if (s.open || s.teams.some((team) => !s.scores[s.current]?.[team.id])) {
      fail('Lock the question and complete all team results first.');
    }
    if (s.current !== s.questions.length - 1) fail('Complete the scheduled questions first.');
    s.finished = true;
    log('Competition finished');
  } else if (body.action === 'correct') {
    const question = body.question;
    const teamId = body.teamId;
    const reason = body.reason;
    const result = body.result;
    if (
      typeof question !== 'number' ||
      !Number.isInteger(question) ||
      question < 0 ||
      question > s.current ||
      typeof teamId !== 'string' ||
      !s.teams.some((team) => team.id === teamId) ||
      !result ||
      !['correct', 'incorrect', 'unanswered'].includes(result) ||
      typeof reason !== 'string' ||
      !reason.trim() ||
      reason.length > 300
    ) {
      fail('Select a team, question, result, and correction reason.');
    }
    s.scores[question] ??= {};
    const previous = s.scores[question][teamId]?.result || 'pending';
    s.scores[question][teamId] = { result, at };
    const cq = s.questions[question];
    log(
      `Correction · ${s.teams.find((team) => team.id === teamId)!.name} · ${cq.round} Q${cq.number}: ${previous} to ${result}. ${reason.trim()}`,
    );
  } else {
    fail('Unknown action.');
  }
}
export function standings(s: Competition) {
  return s.teams
    .map((team) => ({
      id: team.id,
      name: team.name,
      total: s.questions.reduce(
        (sum, question, index) => sum + (s.scores[index]?.[team.id]?.result === 'correct' ? question.points : 0),
        0,
      ),
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
