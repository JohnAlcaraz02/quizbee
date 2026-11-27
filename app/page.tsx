'use client';
/* eslint-disable react-hooks/set-state-in-effect, react-hooks/immutability */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Flag,
  History,
  LayoutDashboard,
  ListChecks,
  Maximize2,
  Monitor,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  ShieldCheck,
  Trophy,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  combinedRank,
  combinedTotal,
  cutoffTie,
  keyLabel,
  liveCorrect,
  livePoints,
  teamName,
  writtenRank,
  writtenTotal,
  type MatchKey,
  type PublicTeam,
  type PublicTournament,
  type Stage,
  type Written,
} from '../lib/tournament';

type ViewData = {
  id: string;
  title: string;
  legacy: false;
  admin: boolean;
  teamId: string | null;
  revision: number;
  tournament: PublicTournament;
  serverNow: number;
  remainingMs: number;
  fetchedAt: number;
};
type EventRow = { id: string; title: string; legacy: boolean };
type CreateConfig = {
  qualifiers: number;
  writtenMinutes: number;
  rapidSeconds: number;
  semiSeconds: number;
  thirdSeconds: number;
  finalSeconds: number;
};

const STAGE_LABEL: Record<Stage, string> = {
  written: 'Written examination',
  seeding: 'Rapid-fire seeding',
  semifinal: 'Semifinal matches',
  third: 'Third-place match',
  final: 'Championship match',
  complete: 'Competition complete',
};
const STAGE_DESC: Record<Stage, string> = {
  written: 'Score the pen-and-paper exam, then qualify the top teams.',
  seeding: 'One minute per team. Track the question number and every correct answer.',
  semifinal: 'Two head-to-head matches. Highest seed chooses its opponent.',
  third: 'The semifinal losers play for second runner-up.',
  final: 'The semifinal winners play for the championship.',
  complete: 'Every match is final. Review the results or export the audit trail.',
};
function Bee({ size = 44, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs><clipPath id="qb-bee-body"><ellipse cx="29" cy="39" rx="19" ry="16" /></clipPath></defs>
      <ellipse cx="25" cy="17" rx="9" ry="12.5" transform="rotate(-28 25 17)" fill="#e6f6ff" stroke="#24124f" strokeWidth="2.5" />
      <ellipse cx="38" cy="16" rx="8.5" ry="11.5" transform="rotate(18 38 16)" fill="#e6f6ff" stroke="#24124f" strokeWidth="2.5" />
      <path d="M11 39 L4 41 L11 43Z" fill="#24124f" />
      <ellipse cx="29" cy="39" rx="19" ry="16" fill="#ffc21a" />
      <g clipPath="url(#qb-bee-body)" fill="#24124f"><rect x="17" y="20" width="6" height="40" /><rect x="29" y="20" width="6" height="40" /></g>
      <ellipse cx="29" cy="39" rx="19" ry="16" fill="none" stroke="#24124f" strokeWidth="2.5" />
      <path d="M44 25 Q41 15 36 12" stroke="#24124f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M51 25 Q55 16 60 15" stroke="#24124f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="36" cy="12" r="2.4" fill="#24124f" /><circle cx="60" cy="15" r="2.4" fill="#24124f" />
      <circle cx="48" cy="35" r="12" fill="#ffd54a" stroke="#24124f" strokeWidth="2.5" />
      <circle cx="44.5" cy="33" r="2" fill="#24124f" /><circle cx="51.5" cy="33" r="2" fill="#24124f" />
      <circle cx="42" cy="38.5" r="2.2" fill="#ff8fb3" opacity=".8" /><circle cx="55" cy="38.5" r="2.2" fill="#ff8fb3" opacity=".8" />
      <path d="M45 39 Q48 42 51 39" stroke="#24124f" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

const colors = ['#e05a10', '#5b2fc9', '#b98500', '#9b3fc4', '#2a8fc0', '#d24a7a'];
const pts = (n: number) => `${n} ${n === 1 ? 'pt' : 'pts'}`;
const fmt = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

export default function Home() {
  const [id, setId] = useState('');
  const [view, setView] = useState('overview');
  const [data, setData] = useState<ViewData | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [key, setKey] = useState('');
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [clock, setClock] = useState(0);
  const [draft, setDraft] = useState<Record<string, Written>>({});
  const [manualQualify, setManualQualify] = useState(false);
  const [selectedQualifiers, setSelectedQualifiers] = useState<string[]>([]);
  const [manualSemis, setManualSemis] = useState(false);
  const [selectedSemis, setSelectedSemis] = useState<string[]>([]);

  const [title, setTitle] = useState('Quiz Bee Championship');
  const [teamCount, setTeamCount] = useState(8);
  const [teamCountText, setTeamCountText] = useState('8');
  const [names, setNames] = useState<string[]>(Array.from({ length: 8 }, (_, i) => `Team ${i + 1}`));
  const [cfg, setCfg] = useState<CreateConfig>({
    qualifiers: 8,
    writtenMinutes: 60,
    rapidSeconds: 60,
    semiSeconds: 180,
    thirdSeconds: 180,
    finalSeconds: 300,
  });

  const refreshing = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const event = params.get('event') || '';
    const nextView = params.get('view') || 'overview';
    setId(event);
    setView(nextView);
    const incoming = new URLSearchParams(location.hash.slice(1)).get('key');
    if (incoming && event) {
      sessionStorage.setItem('judge-' + event, incoming);
      history.replaceState(null, '', location.pathname + location.search);
    }
    setKey(incoming || sessionStorage.getItem('judge-' + event) || '');
    try {
      setKeys(JSON.parse(sessionStorage.getItem('links-' + event) || '{}') as Record<string, string>);
    } catch {
      setKeys({});
    }
    setClock(Date.now());
    setReady(true);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const response = await fetch('/api/event' + (id ? '?id=' + encodeURIComponent(id) : ''), {
        headers: key ? { 'x-judge-key': key } : {},
        cache: 'no-store',
      });
      const payload = (await response.json()) as ({ error?: string; events?: EventRow[]; legacy?: boolean } & Partial<ViewData>);
      if (!response.ok) throw new Error(payload.error || 'Unable to load.');
      if (!id) {
        setEvents(payload.events ?? []);
        setOnline(true);
        setError('');
        return;
      }
      if (payload.legacy) {
        location.replace('/legacy' + location.search + location.hash);
        return;
      }
      setData({ ...(payload as ViewData), fetchedAt: Date.now() });
      setOnline(true);
    } catch (caught) {
      setOnline(false);
      if (!id) setError((caught as Error).message);
    } finally {
      refreshing.current = false;
    }
  }, [id, key]);

  useEffect(() => {
    if (!ready) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [ready, refresh]);

  const remaining = data?.tournament.live
    ? data.tournament.live.status === 'running'
      ? Math.max(0, data.remainingMs - (clock - data.fetchedAt))
      : data.remainingMs
    : 0;

  async function act(action: string, extra: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(key ? { 'x-judge-key': key } : {}) },
        body: JSON.stringify({ action, id, ...extra }),
      });
      const payload = (await response.json()) as {
        error?: string;
        id?: string;
        keys?: Record<string, string>;
      };
      if (!response.ok) throw new Error(payload.error || 'Unable to save.');
      if (payload.keys) {
        const target = payload.id || id;
        sessionStorage.setItem('links-' + target, JSON.stringify(payload.keys));
        setKeys(payload.keys);
        if (payload.id) {
          location.href = '/?event=' + payload.id + '&view=teams';
          return;
        }
      }
      await refresh();
      setNotice(
        action === 'create'
          ? 'Competition created.'
          : action === 'rotate'
            ? 'New team links created. Old links no longer work.'
            : 'Saved.',
      );
      setTimeout(() => setNotice(''), 4000);
      return payload;
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function navigate(next: string) {
    setView(next);
    const url = new URL(location.href);
    url.searchParams.set('view', next);
    history.replaceState(null, '', url);
  }

  function go(event: string) {
    location.href = '/?event=' + event;
  }

  function url(target: string, teamId?: string) {
    return location.origin + '/?event=' + id + '&view=' + target + (teamId ? '#key=' + keys[teamId] : '');
  }

  function setCount(next: number) {
    const count = Math.max(4, Math.min(64, Number.isFinite(next) ? next : 4));
    setTeamCount(count);
    setTeamCountText(String(count));
    setNames((current) => Array.from({ length: count }, (_, index) => current[index] ?? `Team ${index + 1}`));
    setCfg((current) => ({ ...current, qualifiers: Math.min(Math.max(4, current.qualifiers), count) }));
  }

  function setWrittenField(teamId: string, field: keyof Written, value: number) {
    const base = data?.tournament.teams.find((team) => team.id === teamId)?.written ?? { easy: 0, average: 0, difficult: 0 };
    setDraft((current) => ({ ...current, [teamId]: { ...(current[teamId] ?? base), [field]: value } }));
  }

  function createCompetition() {
    void act('create', {
      title,
      names: names.map((name) => name.trim()).filter(Boolean),
      config: cfg,
    });
  }

  function creationScreen() {
    return (
      <div className="app">
        <aside className="sidebar">
          <Link className="brand" href="/">
            <Bee size={46} className="brand-bee" />Quiz<span className="brand-dot">Bee</span>
          </Link>
          <div className="workspace">
            <span className="workspace-icon"><Trophy size={18} /></span>
            <div><strong>Competition room</strong><small>Every point counts</small></div>
          </div>
          <p className="nav-label">WORKSPACE</p>
          <nav>
            <button className="active"><Plus size={19} />New competition</button>
          </nav>
          <div className="sidebar-bottom">
            <div className="tip">
              <Bee size={58} className="tip-bee" />
              <ShieldCheck size={22} />
              <strong>Fair play, built in.</strong>
              <p>Every result is server-timed, scoped to one team, and recorded in the audit trail.</p>
            </div>
            <div className="profile"><span>Q</span><div><strong>Event organizer</strong><small>Competition workspace</small></div></div>
          </div>
        </aside>
        <div className="main">
          <header className="topbar">
            <div className="breadcrumb"><span className="crumb-root">Competition room</span><ChevronRight size={14} className="crumb-root" /><strong>New competition</strong></div>
            <span className={'connection ' + (online ? '' : 'offline')}><Wifi size={15} />{online ? 'Connected' : 'Connecting / offline'}</span>
          </header>
          <main className="content">
            {error && (
              <div className="alert" role="alert">
                {error}
                {error.startsWith('Sign in') && <a className="button secondary" href="/login" target="_top">Sign in</a>}
                <button onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button>
              </div>
            )}
            {notice && <div className="toast" role="status"><Check size={17} />{notice}</div>}
            <div className="heading">
              <div>
                <div className="eyebrow">LET THE BEST TEAM WIN</div>
                <h1>Your competition starts here.</h1>
                <p>Written exam, rapid-fire, and head-to-head — one server-timed scoreboard.</p>
              </div>
              <span className="heading-symbol"><Trophy size={38} /></span>
            </div>
            <div className="setup-grid">
              <section className="card setup">
                <div className="section-title">
                  <span className="icon-box"><ListChecks size={20} /></span>
                  <div><h2>Set the stage</h2><p>Name the teams and set the round clocks.</p></div>
                </div>
                <label>Competition name<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} /></label>
                <label>Number of teams<input
                  type="number"
                  inputMode="numeric"
                  min={4}
                  max={64}
                  value={teamCountText}
                  onChange={(event) => {
                    const text = event.target.value;
                    setTeamCountText(text);
                    const parsed = parseInt(text, 10);
                    if (parsed >= 4 && parsed <= 64) setCount(parsed);
                  }}
                  onBlur={() => setCount(parseInt(teamCountText, 10) || teamCount)}
                /></label>
                <div className="label-row"><strong>Team names</strong><span className="muted">Each team gets its own device link</span></div>
                <div className="team-name-grid">
                  {names.map((name, index) => (
                    <input
                      key={index}
                      aria-label={`Team ${index + 1} name`}
                      value={name}
                      maxLength={60}
                      onChange={(event) => setNames((current) => current.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))}
                    />
                  ))}
                </div>
                <details className="config-details">
                  <summary>Round settings</summary>
                  <div className="config-grid">
                    <label>Qualifiers<input type="number" min={4} max={teamCount} value={cfg.qualifiers} onChange={(event) => setCfg({ ...cfg, qualifiers: Number(event.target.value) })} /></label>
                    <label>Written minutes<input type="number" min={1} max={600} value={cfg.writtenMinutes} onChange={(event) => setCfg({ ...cfg, writtenMinutes: Number(event.target.value) })} /></label>
                    <label>Rapid-fire seconds<input type="number" min={10} max={600} value={cfg.rapidSeconds} onChange={(event) => setCfg({ ...cfg, rapidSeconds: Number(event.target.value) })} /></label>
                    <label>Semifinal seconds<input type="number" min={30} max={3600} value={cfg.semiSeconds} onChange={(event) => setCfg({ ...cfg, semiSeconds: Number(event.target.value) })} /></label>
                    <label>Third-place seconds<input type="number" min={30} max={3600} value={cfg.thirdSeconds} onChange={(event) => setCfg({ ...cfg, thirdSeconds: Number(event.target.value) })} /></label>
                    <label>Championship seconds<input type="number" min={30} max={3600} value={cfg.finalSeconds} onChange={(event) => setCfg({ ...cfg, finalSeconds: Number(event.target.value) })} /></label>
                  </div>
                </details>
                <button className="primary wide" disabled={busy || !online} onClick={createCompetition}>
                  <Plus size={18} />{busy ? 'Creating…' : 'Create competition'}
                </button>
              </section>
              <div>
                <section className="intro-card">
                  <div className="mini-label">THE COMPETITION TOOLKIT</div>
                  <h2>Less calculating.<br />More competing.</h2>
                  <div className="feature"><Users /><div><strong>A device for every team</strong><p>Each team gets a scoped station. Only the recognized team can submit.</p></div></div>
                  <div className="feature"><Clock /><div><strong>Server-timed rounds</strong><p>The clock keeps running even if a device disconnects. No drift, no arguments.</p></div></div>
                  <div className="feature"><Trophy /><div><strong>Carry-over handled</strong><p>Written scores carry into seeding. Every head-to-head match starts at zero.</p></div></div>
                </section>
                {events.length > 0 && (
                  <section className="card">
                    <h2>Your competitions</h2>
                    <div className="event-list">
                      {events.map((event) => (
                        <button
                          key={event.id}
                          className="event-row"
                          onClick={() => (event.legacy ? (location.href = '/legacy?event=' + event.id) : go(event.id))}
                        >
                          <span>{event.title}</span>
                          {event.legacy && <span className="pill">Legacy</span>}
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </main>
          <footer><span>Quiz<span className="green-text">Bee</span></span><p>Made for fair play. Built for the big moment.</p></footer>
        </div>
      </div>
    );
  }

  function clockLabel(live: { status: string; type: string }) {
    if (live.status === 'ended') return 'Ended';
    if (live.type === 'tiebreaker') return 'Sudden death';
    return live.status === 'paused' ? `Paused · ${fmt(remaining)}` : fmt(remaining);
  }

  function livePanel(showControls = true, asTeam = false) {
    const tournament = data!.tournament;
    const live = tournament.live;
    if (!live) return null;
    const active = live.teamIds;
    const armed = live.status === 'ended' ? null : live.armedTeamId;
    const running = live.status === 'running' && remaining > 0;
    const isAdmin = data!.admin && !asTeam;
    const self = data!.teamId;
    const points = live.type === 'rapidfire' ? tournament.config.rapidPoints : tournament.config.matchPoints;
    const question = live.type === 'rapidfire' ? (live.questionNos[active[0]] ?? live.questionNo) : live.questionNo;
    const heading =
      live.type === 'rapidfire'
        ? `${teamName(tournament, active[0])}'s rapid-fire turn`
        : live.type === 'tiebreaker'
          ? 'Sudden-death tiebreaker'
          : keyLabel(live.matchKey as MatchKey);
    const target = isAdmin
      ? armed ?? (live.type === 'rapidfire' ? active[0] : null)
      : self && active.includes(self)
        ? self
        : null;
    const canScore = isAdmin ? !!target : !!target && armed === self;
    return (
      <section className="card v2-live">
        <div className="v2-live-head">
          <div>
            <span className="eyebrow">{live.type === 'rapidfire' ? 'RAPID-FIRE' : live.type === 'tiebreaker' ? 'SUDDEN DEATH' : 'HEAD-TO-HEAD'}</span>
            <h2>{heading}</h2>
          </div>
          <div className={'v2-timer ' + (live.status === 'paused' ? 'paused' : live.status === 'ended' ? 'ended' : '')}>
            {live.type === 'tiebreaker' ? 'SD' : fmt(remaining)}
          </div>
        </div>
        <div className="v2-live-body">
          <div className="v2-live-question">
            <span>Question</span>
            <strong>{String(question).padStart(2, '0')}</strong>
          </div>
          <div className="v2-live-teams">
            {active.map((teamId) => {
              const score = live.type === 'rapidfire' ? liveCorrect(live, teamId) : livePoints(live, teamId);
              return (
                <div key={teamId} className={'v2-live-team ' + (armed === teamId ? 'armed' : '')}>
                  <span>{teamName(tournament, teamId)}</span>
                  <strong>{live.type === 'rapidfire' ? `${score} correct` : pts(score)}</strong>
                  {armed === teamId && <small>Recognized</small>}
                </div>
              );
            })}
          </div>
        </div>
        {showControls && running && target && canScore && (
          <div className="v2-score-buttons">
            <button className="correct-button" disabled={busy} onClick={() => act('score', { teamId: target, type: 'correct' })}>
              <Check size={26} /><strong>Correct</strong><span>+{points}</span>
            </button>
            {live.type !== 'rapidfire' && (
              <button className="incorrect-button" disabled={busy} onClick={() => act('score', { teamId: target, type: 'incorrect' })}>
                <X size={26} /><strong>Wrong</strong><span>Opponent chance</span>
              </button>
            )}
            <button className="secondary" disabled={busy} onClick={() => act('score', { teamId: target, type: 'pass' })}>Pass</button>
          </div>
        )}
        {showControls && running && !canScore && !isAdmin && <p className="helper">Wait until the organizer recognizes your team.</p>}
        {showControls && live.status === 'paused' && <p className="helper">Clock paused. Resume when the room is ready.</p>}
        {showControls && live.status === 'ended' && <p className="helper">This round has ended. Record the result or start the next one.</p>}
        {showControls && isAdmin && live.status !== 'ended' && (
          <div className="v2-live-controls">
            {live.type !== 'rapidfire' && active.map((teamId) => (
              <button key={teamId} className={'secondary ' + (armed === teamId ? 'active' : '')} onClick={() => act('arm', { teamId })} disabled={busy}>
                <Flag size={15} />{armed === teamId ? 'Recognized: ' : 'Arm '}{teamName(tournament, teamId)}
              </button>
            ))}
            <button className="secondary" onClick={() => act('nextQuestion')} disabled={busy}>Next question</button>
            <button className="secondary" onClick={() => act(live.status === 'paused' ? 'resume' : 'pause')} disabled={busy}>
              {live.status === 'paused' ? <Play size={15} /> : <Pause size={15} />}{live.status === 'paused' ? 'Resume' : 'Pause'}
            </button>
            <button className="secondary" onClick={() => act('undo')} disabled={busy}><RotateCcw size={15} />Undo</button>
            <button className="secondary" onClick={() => act('endLive')} disabled={busy}>End round</button>
          </div>
        )}
      </section>
    );
  }

  function rankTable(rows: PublicTeam[], value: (team: PublicTeam) => number, label: string) {
    return (
      <div className="table-wrap">
        <table>
          <thead><tr><th>RANK</th><th>TEAM</th><th className="number">{label}</th></tr></thead>
          <tbody>
            {rows.map((team, index) => {
              const rank = rows.findIndex((item) => value(item) === value(team)) + 1;
              return (
                <tr key={team.id}>
                  <td><span className={'rank ' + (rank === 1 ? 'first' : '')}>{rank === 1 && value(team) > 0 ? <Trophy size={18} /> : String(rank).padStart(2, '0')}</span></td>
                  <td><div className="team-cell"><span className="avatar" style={{ background: colors[index % 6] + '15', color: colors[index % 6] }}>{team.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span><strong>{team.name}</strong>{team.seed !== null && <span className="leader">SEED {team.seed}</span>}</div></td>
                  <td className="number score">{value(team)}<small> pts</small></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  function overviewScreen() {
    const tournament = data!.tournament;
    const live = tournament.live;
    const ranked = tournament.stage === 'written' ? writtenRank(tournament.teams) : combinedRank(tournament);
    return (
      <>
        <div className="heading">
          <div>
            <div className="eyebrow">{STAGE_LABEL[tournament.stage].toUpperCase()}</div>
            <h1>{data!.title}</h1>
            <p>{STAGE_DESC[tournament.stage]}</p>
          </div>
          <div className="heading-actions">
            <a className="button secondary" href={url('board')} target="_blank" rel="noreferrer"><Monitor size={17} />Open scoreboard</a>
          </div>
        </div>
        <div className="stats">
          <div className="stat"><div><span>Teams</span><strong>{String(tournament.teams.length).padStart(2, '0')}</strong></div><Users /></div>
          <div className="stat"><div><span>Qualifiers</span><strong>{tournament.config.qualifiers}</strong></div><ListChecks /></div>
          <div className="stat"><div><span>Stage</span><strong className="v2-stat-text">{STAGE_LABEL[tournament.stage]}</strong></div><Flag /></div>
          <div className="stat"><div><span>Clock</span><strong className="v2-stat-text">{live ? (live.status === 'ended' ? 'Ended' : live.type === 'tiebreaker' ? 'Sudden death' : fmt(remaining)) : 'Idle'}</strong></div><Clock /></div>
        </div>
        {live && livePanel()}
        <div className="overview-grid">
          <section className="card leaderboard">
            <div className="card-header"><div><h2>{tournament.stage === 'written' ? 'Written standings' : 'Combined standings'}</h2><p>Equal totals share the same rank.</p></div></div>
            {rankTable(ranked, (team) => (tournament.stage === 'written' ? writtenTotal(team.written) : combinedTotal(tournament, team)), 'POINTS')}
            <div className="card-footer"><ShieldCheck size={15} />Scores are saved after every confirmed submission.</div>
          </section>
          <aside className="control-stack">
            <section className="card v2-pad">
              <h2>Next step</h2>
              <p>{tournament.stage === 'written' ? 'Enter the written exam counts and qualify the top teams.' : tournament.stage === 'seeding' ? 'Run each team’s one-minute turn, then build the semifinals.' : 'Run the matches below and record every correct answer.'}</p>
              <div className="button-row">
                {tournament.stage === 'written' && <button className="primary" onClick={() => navigate('written')}>Open written round</button>}
                {tournament.stage === 'seeding' && <button className="primary" onClick={() => navigate('seeding')}>Open rapid-fire</button>}
                {(tournament.stage === 'semifinal' || tournament.stage === 'third' || tournament.stage === 'final' || tournament.stage === 'complete') && <button className="primary" onClick={() => navigate('bracket')}>Open bracket</button>}
                <button className="secondary" onClick={() => navigate('teams')}>Team devices</button>
              </div>
            </section>
            <section className="card v2-pad">
              <h2>Team devices</h2>
              <p className="helper">Give each team its own link. Only the recognized team can submit.</p>
              <div className="button-row"><button className="secondary" onClick={() => navigate('teams')}><Users size={16} />Manage devices</button></div>
            </section>
          </aside>
        </div>
      </>
    );
  }

  function writtenScreen() {
    const tournament = data!.tournament;
    const ranked = writtenRank(tournament.teams);
    const count = Math.min(tournament.config.qualifiers, tournament.teams.length);
    const tie = cutoffTie(ranked, count, (team) => writtenTotal(team.written));
    const qualified = tournament.stage !== 'written';
    return (
      <>
        <div className="heading">
          <div>
            <div className="eyebrow">ROUND 1 · PEN AND PAPER</div>
            <h1>Written examination</h1>
            <p>90 questions · {tournament.config.writtenMinutes} minutes. Enter the number of correct answers per difficulty; points are calculated automatically.</p>
          </div>
        </div>
        {tie && !qualified && (
          <div className="v2-warning">
            <AlertTriangle size={20} />
            <div><strong>A tie affects qualification.</strong><p>Use the official tiebreaker procedure, then choose the qualifiers manually if needed.</p></div>
            <button className="secondary" onClick={() => { setManualQualify(true); setSelectedQualifiers(ranked.slice(0, count).map((team) => team.id)); }}>Choose manually</button>
          </div>
        )}
        <section className="card">
          <div className="card-header">
            <div><h2>{qualified ? 'Qualified teams' : 'Score entry'}</h2><p>Easy = 1 point · Average = 3 points · Difficult = 5 points</p></div>
            {!qualified && <button className="primary" onClick={() => act('qualify')} disabled={busy}>Qualify top {count}</button>}
          </div>
          <div className="table-wrap v2-written-table">
            <table>
              <thead><tr><th>TEAM</th><th>EASY</th><th>AVERAGE</th><th>DIFFICULT</th><th className="number">TOTAL</th><th /></tr></thead>
              <tbody>
                {ranked.map((team) => {
                  const written = draft[team.id] ?? team.written;
                  return (
                    <tr key={team.id}>
                      <td><div className="team-cell"><strong>{team.name}</strong>{team.seed !== null && <span className="leader">SEED {team.seed}</span>}</div></td>
                      <td><input type="number" min={0} max={90} value={written.easy} disabled={qualified} onChange={(event) => setWrittenField(team.id, 'easy', Number(event.target.value))} aria-label={`${team.name} easy correct`} /></td>
                      <td><input type="number" min={0} max={90} value={written.average} disabled={qualified} onChange={(event) => setWrittenField(team.id, 'average', Number(event.target.value))} aria-label={`${team.name} average correct`} /></td>
                      <td><input type="number" min={0} max={90} value={written.difficult} disabled={qualified} onChange={(event) => setWrittenField(team.id, 'difficult', Number(event.target.value))} aria-label={`${team.name} difficult correct`} /></td>
                      <td className="number score">{writtenTotal(written)}</td>
                      <td><button className="icon-button" title="Save written score" aria-label={`Save ${team.name}`} onClick={() => act('written', { teamId: team.id, ...written })} disabled={busy || qualified}><Save size={17} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        {manualQualify && !qualified && (
          <section className="card">
            <h2>Choose qualifiers</h2>
            <p className="helper">Select exactly {count} teams. The order below becomes the seeding order.</p>
            <div className="v2-check-grid">
              {ranked.map((team) => (
                <label key={team.id} className="v2-check">
                  <input type="checkbox" checked={selectedQualifiers.includes(team.id)} onChange={() => setSelectedQualifiers((current) => current.includes(team.id) ? current.filter((item) => item !== team.id) : [...current, team.id])} />
                  <span>{team.name}</span>
                  <small>{writtenTotal(team.written)} pts</small>
                </label>
              ))}
            </div>
            <button
              className="primary"
              disabled={busy || selectedQualifiers.length !== count}
              onClick={() => {
                const order = ranked.filter((team) => selectedQualifiers.includes(team.id)).map((team) => team.id);
                void act('qualify', { teamIds: order }).then(() => navigate('seeding'));
              }}
            >Qualify selected</button>
          </section>
        )}
      </>
    );
  }

  function seedingScreen() {
    const tournament = data!.tournament;
    const qualified = tournament.teams.filter((team) => team.seed !== null).sort((a, b) => (a.seed ?? 0) - (b.seed ?? 0));
    const ranked = combinedRank(tournament);
    const semifinalCount = tournament.config.semifinalists;
    const tie = tournament.seeding.done && cutoffTie(ranked, semifinalCount, (team) => combinedTotal(tournament, team));
    const liveRunning = !!tournament.live && tournament.live.status !== 'ended';
    return (
      <>
        <div className="heading">
          <div>
            <div className="eyebrow">ROUND 2 · RAPID-FIRE</div>
            <h1>Seeding round</h1>
            <p>One minute per team. Tap correct or pass as the quizmaster reads. The question number advances automatically.</p>
          </div>
        </div>
        {tournament.seeding.done && (
          <div className="v2-warning success">
            <Trophy size={20} />
            <div><strong>Seeding complete.</strong><p>Build the semifinals with the top {semifinalCount} teams.</p></div>
            {tie ? (
              <button className="secondary" onClick={() => { setManualSemis(true); setSelectedSemis(ranked.slice(0, semifinalCount).map((team) => team.id)); }}>Choose semifinalists</button>
            ) : (
              <button className="primary" onClick={() => void act('buildBracket').then(() => navigate('bracket'))} disabled={busy}>Build semifinals</button>
            )}
          </div>
        )}
        <div className="overview-grid">
          <section className="card leaderboard">
            <div className="card-header"><div><h2>Combined standings</h2><p>Written score + 5 points per correct rapid-fire answer.</p></div></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>RANK</th><th>TEAM</th><th className="number">WRITTEN</th><th className="number">RAPID</th><th className="number">COMBINED</th></tr></thead>
                <tbody>
                  {ranked.map((team, index) => {
                    const combined = combinedTotal(tournament, team);
                    const rank = ranked.findIndex((item) => combinedTotal(tournament, item) === combined) + 1;
                    const correct = tournament.seeding.results[team.id];
                    return (
                      <tr key={team.id}>
                        <td><span className={'rank ' + (rank === 1 ? 'first' : '')}>{rank === 1 && combined > 0 ? <Trophy size={18} /> : String(rank).padStart(2, '0')}</span></td>
                        <td><div className="team-cell"><span className="avatar" style={{ background: colors[index % 6] + '15', color: colors[index % 6] }}>{team.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span><strong>{team.name}</strong>{team.seed !== null && <span className="leader">SEED {team.seed}</span>}</div></td>
                        <td className="number">{writtenTotal(team.written)}</td>
                        <td className="number">{correct === undefined ? '—' : `${correct} × ${tournament.config.rapidPoints}`}</td>
                        <td className="number score">{combined}<small> pts</small></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <aside className="control-stack">
            <section className="card">
              <div className="card-header"><div><h2>Turn order</h2><p>Each team has a unique question set.</p></div></div>
              <div className="v2-turn-list">
                {qualified.map((team) => {
                  const correct = tournament.seeding.results[team.id];
                  const isLive = tournament.live?.type === 'rapidfire' && tournament.live.teamIds[0] === team.id && tournament.live.status !== 'ended';
                  return (
                    <div key={team.id} className="v2-turn-row">
                      <div><strong>{team.name}</strong><small>{correct === undefined ? 'Not played' : `${correct} correct · ${correct * tournament.config.rapidPoints} pts`}</small></div>
                      {isLive ? <span className="pill green">Live</span> : correct !== undefined ? (
                        <div className="button-row">
                          <span className="pill">Done</span>
                          <button className="text-button" disabled={busy || liveRunning || tournament.seeding.done} onClick={() => { if (confirm(`Restart ${team.name}'s turn? The current result will be cleared.`)) void act('startTurn', { teamId: team.id }); }}>Redo</button>
                        </div>
                      ) : <button className="secondary" disabled={busy || liveRunning || tournament.seeding.done} onClick={() => act('startTurn', { teamId: team.id })}>Start</button>}
                    </div>
                  );
                })}
              </div>
            </section>
            {tournament.live && tournament.live.type === 'rapidfire' && livePanel()}
          </aside>
        </div>
        {manualSemis && tournament.seeding.done && (
          <section className="card">
            <h2>Choose semifinalists</h2>
            <p className="helper">Select exactly {semifinalCount} teams. The ranking order sets the seeds.</p>
            <div className="v2-check-grid">
              {ranked.map((team) => (
                <label key={team.id} className="v2-check">
                  <input type="checkbox" checked={selectedSemis.includes(team.id)} onChange={() => setSelectedSemis((current) => current.includes(team.id) ? current.filter((item) => item !== team.id) : [...current, team.id])} />
                  <span>{team.name}</span>
                  <small>{combinedTotal(tournament, team)} pts</small>
                </label>
              ))}
            </div>
            <button
              className="primary"
              disabled={busy || selectedSemis.length !== semifinalCount}
              onClick={() => {
                const order = ranked.filter((team) => selectedSemis.includes(team.id)).map((team) => team.id);
                void act('buildBracket', { teamIds: order }).then(() => navigate('bracket'));
              }}
            >Build semifinals</button>
          </section>
        )}
      </>
    );
  }

  function matchCard(matchKey: MatchKey) {
    const tournament = data!.tournament;
    const match = tournament.bracket[matchKey];
    const live = tournament.live && tournament.live.matchKey === matchKey ? tournament.live : null;
    const inPlay = live?.type === 'match' && live.status !== 'ended';
    const aScore = inPlay && match.a ? livePoints(live!, match.a) : match.scoreA;
    const bScore = inPlay && match.b ? livePoints(live!, match.b) : match.scoreB;
    const canStart = match.status === 'ready' && !live && data!.admin;
    const status =
      match.status === 'done'
        ? `Winner: ${teamName(tournament, match.winner)}${match.tiebreak ? ' (sudden death)' : ''}`
        : live?.type === 'tiebreaker'
          ? `Tied ${aScore}–${bScore} · sudden-death tiebreaker`
          : live?.needsTiebreak
            ? `Tied ${aScore}–${bScore} · tiebreaker required`
            : live
              ? live.status === 'paused' ? 'Paused' : 'In progress'
              : match.status === 'ready'
                ? 'Ready to start'
                : 'Waiting for the previous round';
    return (
      <section key={matchKey} className="card v2-match-card">
        <div className="card-header">
          <div><h2>{keyLabel(matchKey)}</h2><p>{status}</p></div>
          <span className={'pill ' + (live && match.status !== 'done' ? 'green' : '')}>{match.status === 'done' ? 'Final' : live ? (live.needsTiebreak ? 'Tied' : live.type === 'tiebreaker' ? 'Sudden death' : live.status === 'paused' ? 'Paused' : 'Live') : match.status === 'ready' ? 'Ready' : 'Pending'}</span>
        </div>
        <div className="v2-match-row"><span>{teamName(tournament, match.a)}</span><strong>{aScore}</strong></div>
        <div className="v2-match-row"><span>{teamName(tournament, match.b)}</span><strong>{bScore}</strong></div>
        {live && live.status !== 'ended' && <p className="helper">Question {live.questionNo} · {live.armedTeamId ? `${teamName(tournament, live.armedTeamId)} is recognized` : 'Waiting for the flag judge'}</p>}
        {canStart && <button className="primary wide" onClick={() => act('startMatch', { match: matchKey })} disabled={busy}>Start match</button>}
        {live?.status === 'ended' && live.needsTiebreak && data!.admin && (
          <button className="primary wide" onClick={() => act('startTiebreaker', { match: matchKey })} disabled={busy}>Start tiebreaker</button>
        )}
      </section>
    );
  }

  function bracketScreen() {
    const tournament = data!.tournament;
    if (tournament.stage === 'written' || tournament.stage === 'seeding') {
      const ranked = tournament.stage === 'written' ? writtenRank(tournament.teams) : combinedRank(tournament);
      return (
        <>
          <div className="heading"><div><div className="eyebrow">KNOCKOUT STAGE</div><h1>Bracket</h1><p>Finish the seeding round to build the semifinals.</p></div></div>
          <section className="card leaderboard">
            <div className="card-header"><div><h2>Current standings</h2><p>Equal totals share the same rank.</p></div></div>
            {rankTable(ranked, (team) => (tournament.stage === 'written' ? writtenTotal(team.written) : combinedTotal(tournament, team)), 'POINTS')}
          </section>
        </>
      );
    }
    const rank = tournament.seeding.rank;
    const canPick = tournament.stage === 'semifinal' && rank.length === 4 && (!tournament.live || tournament.live.status === 'ended') && tournament.bracket.semifinal1.status === 'ready' && tournament.bracket.semifinal2.status === 'ready';
    return (
      <>
        <div className="heading">
          <div><div className="eyebrow">KNOCKOUT STAGE</div><h1>Bracket</h1><p>Every match starts at zero. Correct answers are worth {pts(tournament.config.matchPoints)}.</p></div>
          <div className="heading-actions"><a className="button secondary" href={url('board')} target="_blank" rel="noreferrer"><Monitor size={17} />Open scoreboard</a></div>
        </div>
        {canPick && (
          <section className="card v2-pad v2-gap">
            <h2>Highest seed chooses its opponent</h2>
            <p className="helper">{teamName(tournament, rank[0])} chooses between the third- and fourth-ranked teams.</p>
            <div className="button-row">
              <button className="secondary" onClick={() => act('selectOpponent', { opponentTeamId: rank[2] })} disabled={busy}>{teamName(tournament, rank[0])} vs {teamName(tournament, rank[2])}</button>
              <button className="secondary" onClick={() => act('selectOpponent', { opponentTeamId: rank[3] })} disabled={busy}>{teamName(tournament, rank[0])} vs {teamName(tournament, rank[3])}</button>
            </div>
          </section>
        )}
        {tournament.live && livePanel()}
        <div className="v2-match-grid">
          {matchCard('semifinal1')}
          {matchCard('semifinal2')}
          {matchCard('third')}
          {matchCard('final')}
        </div>
        {tournament.stage === 'complete' && (
          <section className="card v2-champion">
            <Trophy size={40} />
            <div><div className="eyebrow">CHAMPION</div><h2>{teamName(tournament, tournament.bracket.final.winner)}</h2><p>First runner-up: {teamName(tournament, tournament.bracket.final.loser)} · Second runner-up: {teamName(tournament, tournament.bracket.third.winner)}</p></div>
          </section>
        )}
      </>
    );
  }

  function teamsScreen() {
    const tournament = data!.tournament;
    return (
      <>
        <div className="heading">
          <div><div className="eyebrow">DEVICE ACCESS</div><h1>Teams &amp; devices</h1><p>Each link is a bearer credential for one team. Give it only to that team’s neutral scorer.</p></div>
        </div>
        <div className="info-banner">
          <ShieldCheck size={21} />
          <p>Team devices can only submit for their own team, and only when the organizer recognizes them. Regenerating links revokes every previous link.</p>
          <button className="secondary" disabled={busy} onClick={() => { if (confirm('Replace all team links? Existing links will stop working.')) void act('rotate'); }}>Regenerate links</button>
        </div>
        <div className="team-grid">
          {tournament.teams.map((team, index) => (
            <section className="card team-card" key={team.id}>
              <span className="large-avatar" style={{ background: colors[index % 6] + '18', color: colors[index % 6] }}>{team.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
              <h2>{team.name}</h2>
              <p>{team.eliminated ? 'Eliminated' : team.seed !== null ? `Seed ${team.seed}` : 'Awaiting qualification'}</p>
              {keys[team.id] ? (
                <>
                  <input readOnly value={url('team', team.id)} aria-label={`${team.name} device link`} onFocus={(event) => event.target.select()} />
                  <div className="button-row">
                    <button className="secondary" onClick={() => void navigator.clipboard.writeText(url('team', team.id)).then(() => { setNotice('Link copied'); setTimeout(() => setNotice(''), 2500); })}><Copy size={15} />Copy link</button>
                    <a className="button primary" href={url('team', team.id)} target="_blank" rel="noreferrer">Open station</a>
                  </div>
                </>
              ) : (
                <p className="helper">Regenerate links to issue a device link on this browser.</p>
              )}
            </section>
          ))}
        </div>
        <p className="footnote">Links are retained in this browser session. A regenerated link revokes the previous one.</p>
      </>
    );
  }

  function historyScreen() {
    const tournament = data!.tournament;
    return (
      <>
        <div className="heading"><div><div className="eyebrow">AUDIT TRAIL</div><h1>Every point, accounted for.</h1><p>Review every action from setup to the championship.</p></div></div>
        {data!.admin ? (
          <section className="card audit">
            {[...tournament.audit].reverse().map((entry, index) => (
              <div key={index}>
                <span className="audit-icon">{entry.message.startsWith('Correction') ? <RotateCcw size={17} /> : <Check size={17} />}</span>
                <p>{entry.message}</p>
                <time>{new Date(entry.at).toLocaleString()}</time>
              </div>
            ))}
          </section>
        ) : (
          <section className="card empty">Only the competition administrator can access this view.</section>
        )}
      </>
    );
  }

  function organizerScreen() {
    const tournament = data!.tournament;
    const nav = [
      ['overview', 'Overview', LayoutDashboard],
      ['written', 'Written round', ListChecks],
      ['seeding', 'Rapid-fire', Radio],
      ['bracket', 'Bracket', Trophy],
      ['teams', 'Teams & devices', Users],
      ['history', 'History', History],
    ] as const;
    const activeLabel = nav.find(([value]) => value === view)?.[1] ?? 'Overview';
    return (
      <div className="app">
        <aside className="sidebar">
          <Link className="brand" href="/"><Bee size={46} className="brand-bee" />Quiz<span className="brand-dot">Bee</span></Link>
          <div className="workspace"><span className="workspace-icon"><Trophy size={18} /></span><div><strong>{data!.title}</strong><small>{STAGE_LABEL[tournament.stage]}</small></div></div>
          <p className="nav-label">WORKSPACE</p>
          <nav>
            {nav.map(([value, label, Icon]) => (
              <button key={value} className={view === value ? 'active' : ''} onClick={() => navigate(value)}><Icon size={19} />{label}{value === 'teams' && <span className="nav-count">{tournament.teams.length}</span>}</button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="tip"><Bee size={58} className="tip-bee" /><ShieldCheck size={22} /><strong>Fair play, built in.</strong><p>Server-timed rounds. One result per team. Every correction recorded.</p></div>
            <button className="text-button" onClick={() => (location.href = '/')}><Plus size={17} />New competition</button>
            <div className="profile"><span>Q</span><div><strong>Event organizer</strong><small>Competition workspace</small></div></div>
          </div>
        </aside>
        <div className="main">
          <header className="topbar">
            <div className="breadcrumb"><span className="crumb-root">Competition room</span><ChevronRight size={14} className="crumb-root" /><strong>{activeLabel}</strong></div>
            <div className="v2-top-actions"><form action="/api/auth/logout" method="post"><button className="secondary" type="submit">Sign out</button></form>
              {tournament.live && <span className={'pill ' + (tournament.live.status === 'running' ? 'green' : '')}><Clock size={14} />{clockLabel(tournament.live)}</span>}
              <span className={'connection ' + (online ? '' : 'offline')}><Wifi size={15} />{online ? <>Connected<span className="sync-detail"> · syncs every 2s</span></> : 'Connecting / offline'}</span>
            </div>
          </header>
          <main className="content">
            {error && <div className="alert" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button></div>}
            {notice && <div className="toast" role="status"><Check size={17} />{notice}</div>}
            {view === 'overview' && overviewScreen()}
            {view === 'written' && writtenScreen()}
            {view === 'seeding' && seedingScreen()}
            {view === 'bracket' && bracketScreen()}
            {view === 'teams' && teamsScreen()}
            {view === 'history' && historyScreen()}
          </main>
          <footer><span>Quiz<span className="green-text">Bee</span></span><p>Made for fair play. Built for the big moment.</p></footer>
        </div>
      </div>
    );
  }

  function teamScreen() {
    const tournament = data!.tournament;
    const team = tournament.teams.find((item) => item.id === data!.teamId);
    if (!team) {
      return (
        <div className="app solo">
          <div className="main">
            <header className="topbar"><div className="breadcrumb">Judge station<ChevronRight size={14} /><strong>Team access</strong></div></header>
            <main className="content">
              <section className="card empty"><ShieldCheck size={36} /><h2>A team link is required</h2><p>Ask the organizer for this team’s device link.</p></section>
            </main>
          </div>
        </div>
      );
    }
    const correct = tournament.seeding.results[team.id];
    const inLive = tournament.live?.teamIds.includes(team.id) ?? false;
    return (
      <div className="app solo">
        <div className="main">
          <header className="topbar">
            <div className="breadcrumb">Judge station<ChevronRight size={14} /><strong>{team.name}</strong></div>
            <div className="v2-top-actions">
              {tournament.live && <span className={'pill ' + (tournament.live.status === 'running' ? 'green' : '')}><Clock size={14} />{clockLabel(tournament.live)}</span>}
              <span className={'connection ' + (online ? '' : 'offline')}><Wifi size={15} />{online ? 'Connected' : 'Offline'}</span>
            </div>
          </header>
          <main className="content">
            {error && <div className="alert" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button></div>}
            {notice && <div className="toast" role="status"><Check size={17} />{notice}</div>}
            <div className="heading">
              <div><div className="eyebrow">YOUR TEAM. YOUR CALL.</div><h1>{team.name}</h1><p>{STAGE_DESC[tournament.stage]}</p></div>
              <span className="heading-symbol"><Trophy size={38} /></span>
            </div>
            <div className="stats">
              <div className="stat"><div><span>Written score</span><strong>{writtenTotal(team.written)}</strong></div><ListChecks /></div>
              <div className="stat"><div><span>Rapid-fire correct</span><strong>{correct === undefined ? '—' : correct}</strong></div><Radio /></div>
              <div className="stat"><div><span>Combined</span><strong>{combinedTotal(tournament, team)}</strong></div><Trophy /></div>
              <div className="stat"><div><span>Status</span><strong className="v2-stat-text">{team.eliminated ? 'Eliminated' : team.seed !== null ? `Seed ${team.seed}` : 'Pending'}</strong></div><Flag /></div>
            </div>
            {inLive ? livePanel(true, true) : (
              <section className="card empty">
                <Clock size={36} />
                <h2>{tournament.live ? 'Another team is playing' : 'Waiting for the organizer'}</h2>
                <p>{tournament.live ? 'Your station will activate when your team is recognized.' : 'The next round has not started yet.'}</p>
              </section>
            )}
          </main>
        </div>
      </div>
    );
  }

  function boardScreen() {
    const tournament = data!.tournament;
    const live = tournament.live;
    const ranked = tournament.stage === 'written' ? writtenRank(tournament.teams) : combinedRank(tournament);
    return (
      <div className="app presentation">
        <div className="main">
          <header className="topbar">
            <div className="breadcrumb"><span className="crumb-root">Live scoreboard</span><ChevronRight size={14} className="crumb-root" /><strong>{data!.title}</strong></div>
            <div className="v2-top-actions">
              {live && <span className={'pill ' + (live.status === 'running' ? 'green' : '')}><Clock size={14} />{clockLabel(live)}</span>}
              <span className={'connection ' + (online ? '' : 'offline')}><Wifi size={15} />{online ? 'Live' : 'Offline'}</span>
              <button className="secondary" aria-label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}><Maximize2 size={16} /><span className="fs-label">Full screen</span></button>
            </div>
          </header>
          <main className="content">
            <div className="heading">
              <div><div className="eyebrow">{STAGE_LABEL[tournament.stage].toUpperCase()}</div><h1>{data!.title}</h1><p>{STAGE_DESC[tournament.stage]}</p></div>
            </div>
            {live && livePanel(false)}
            {tournament.stage === 'written' || tournament.stage === 'seeding' ? (
              <section className="card leaderboard">
                <div className="card-header"><div><h2>{tournament.stage === 'written' ? 'Written standings' : 'Combined standings'}</h2><p>Equal totals share the same rank.</p></div></div>
                {rankTable(ranked, (team) => (tournament.stage === 'written' ? writtenTotal(team.written) : combinedTotal(tournament, team)), 'POINTS')}
              </section>
            ) : (
              <>
                <div className="v2-match-grid">{matchCard('semifinal1')}{matchCard('semifinal2')}{matchCard('third')}{matchCard('final')}</div>
                {tournament.stage === 'complete' && (
                  <section className="card v2-champion">
                    <Trophy size={40} />
                    <div><div className="eyebrow">CHAMPION</div><h2>{teamName(tournament, tournament.bracket.final.winner)}</h2><p>First runner-up: {teamName(tournament, tournament.bracket.final.loser)} · Third place: {teamName(tournament, tournament.bracket.third.winner)}</p></div>
                  </section>
                )}
              </>
            )}
          </main>
        </div>
      </div>
    );
  }

  if (!ready) {
    return <div className="app solo"><div className="main"><main className="content"><p>Loading…</p></main></div></div>;
  }
  if (!id) return creationScreen();
  if (!data) {
    return (
      <div className="app solo">
        <div className="main">
          <header className="topbar"><div className="breadcrumb"><span className="crumb-root">Competition room</span><ChevronRight size={14} className="crumb-root" /><strong>Loading</strong></div></header>
          <main className="content">
            {error && <div className="alert" role="alert">{error}{error.startsWith('Sign in') && <a className="button secondary" href="/login" target="_top">Sign in</a>}<button onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button></div>}
            <p>Loading competition…</p>
          </main>
        </div>
      </div>
    );
  }
  if (view === 'board') return boardScreen();
  if (view === 'team') return teamScreen();
  return organizerScreen();
}
