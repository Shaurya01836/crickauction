import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, RotateCcw } from 'lucide-react';
import { leagueRequest } from '../../../../lib/directoryApi.js';
import { getCareerPathPool } from '../../career-path/engine/careerPathEngine.js';
import PlayerSearchDialog from '../../cricket-grid/components/PlayerSearchDialog.jsx';
import ComparisonPlayerCard from '../../higher-or-lower/components/ComparisonPlayerCard.jsx';
import { HOL_CATEGORY_BY_ID } from '../../higher-or-lower/engine/statCategories.js';
import { useMiniGamesData } from '../hooks/useMiniGamesData.js';
import { playCorrectSound, playIntenseTickSound, playWrongSound } from '../utils/soundEffects.js';
import PlayerAvatarImg from './PlayerAvatarImg.jsx';

const action = 'rounded-xl bg-emerald-300 px-5 py-3 text-sm font-bold text-black disabled:opacity-50';

function Clock({ end, timeout }) {
  const [seconds, setSeconds] = useState(10);
  useEffect(() => {
    let timer;
    function tick() {
      const left = Math.max(0, end - performance.now());
      const next = Math.ceil(left / 1000);
      setSeconds(next);
      if (!next) return timeout();
      if (next < 10) playIntenseTickSound(next, 10);
      timer = setTimeout(tick, left - (next - 1) * 1000 + 1);
    }
    tick();
    return () => clearTimeout(timer);
  }, [end, timeout]);
  return <span className={seconds <= 3 ? 'text-red-300' : 'text-amber-200'}>{seconds}s</span>;
}

export default function RankedRun({ game, title, exit, savedTurn, onRun }) {
  const { players, status, error } = useMiniGamesData();
  const byId = useMemo(() => new Map(players.map(p => [p.id, p])), [players]);
  const pool = useMemo(() => getCareerPathPool(players), [players]);
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [search, setSearch] = useState(false);
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);
  const q = run?.question;
  const stat = HOL_CATEGORY_BY_ID.get(q?.statKey);

  async function send(pick, recovering = false) {
    if (pending.current) return;
    const replace = !recovering && pick === undefined && !run && savedTurn;
    if (replace && !window.confirm('Replace your unfinished run? Your current streak will be lost.')) return;
    const controller = new AbortController();
    pending.current = controller;
    setSearch(false);
    setBusy(true);
    setFailure('');
    try {
      const path = 'play?game=' + game;
      const body = pick === undefined ? { action: 'start', ...(replace && { replace }) } : { action: 'answer', turn: run.turn, pick };
      let result;
      try {
        result = await leagueRequest(path, recovering ? null : body, controller.signal);
      } catch (e) {
        if (recovering || controller.signal.aborted || !run || body.action !== 'answer' ||
          (e.status && e.status < 500 && e.status !== 409)) throw e;
        result = await leagueRequest(path, null, controller.signal);
      }
      if (controller.signal.aborted) return;
      if (pick !== undefined && result.runId !== run.runId) throw new Error('A new run started in another tab.');
      setRun(result);
      onRun(result);
      if (typeof result.correct === 'boolean') {
        if (result.correct) playCorrectSound();
        else playWrongSound();
      }
    } catch (e) {
      if (!controller.signal.aborted) setFailure(e.message);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  if (run && !q && !failure && !run.flagged) {
    const player = byId.get(run.answer);
    const Direction = run.answer === 'higher' ? ArrowUp : ArrowDown;
    return <section aria-label="Ranked result" className="mx-auto max-w-lg rounded-3xl border border-white/10 bg-[#0c0d10] p-5 sm:p-7">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-pixel text-xl sm:text-2xl">{title}</h2>
        <span className="shrink-0 text-xs font-medium text-slate-400">{run.timedOut ? 'Time out' : 'Incorrect'}</span>
      </div>
      <dl role="status" className="my-7 grid grid-cols-2 divide-x divide-white/10 text-center text-sm text-slate-400">
        <div>
          <dt>Streak</dt>
          <dd className="mt-2 text-5xl font-bold tracking-tight text-emerald-200 tabular-nums sm:text-6xl">{run.streak}</dd>
        </div>
        <div>
          <dt>Personal best</dt>
          <dd className="mt-2 text-5xl font-bold tracking-tight text-white tabular-nums sm:text-6xl">{run.best}</dd>
        </div>
      </dl>
      <div className="flex items-center gap-3 border-t border-white/10 py-5">
        {player ? <PlayerAvatarImg player={player} className="size-11 shrink-0 rounded-full bg-white/5 object-cover object-top" />
          : <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/5"><Direction size={22} aria-hidden="true" /></span>}
        <div className="min-w-0">
          <p className="text-xs text-slate-400">Correct answer</p>
          <p className="break-words font-semibold">{player?.name || (run.answer === 'higher' ? 'Higher' : 'Lower')}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm font-semibold">
        <button className="min-h-12 rounded-xl bg-white/5 hover:bg-white/10" onClick={exit}>Back to scores</button>
        <button className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-200 text-black hover:bg-emerald-100 disabled:opacity-60" disabled={busy} onClick={() => send()}>
          <RotateCcw size={16} aria-hidden="true" />{busy ? 'Loading…' : 'Play again'}
        </button>
      </div>
    </section>;
  }

  return <section className="space-y-5 rounded-3xl border border-white/10 bg-[#0c0d10] p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-pixel text-xl">{title}</h2>
      <button onClick={exit} className="min-h-10 text-sm text-slate-300 hover:underline">Back to scores</button>
    </div>
    {q && <div className="flex justify-between gap-2 text-sm font-bold tabular-nums">
      <span className="text-emerald-200">Streak {run.streak}</span>
      <span role="status">{busy ? 'Checking…' : failure ? '' : q.deadline ? <Clock key={run.turn} end={run.end} timeout={() => send(null)} /> : `Guess ${q.guesses.length + 1} of 3`}</span>
      <span>Best {run.best}</span>
    </div>}
    {error || (failure && run) ? <div className="space-y-3">
      <p role="alert" className="text-amber-200">{failure || error}</p>
      {!error && <button className={action} disabled={busy} onClick={() => send(undefined, true)}>Check saved run</button>}
    </div> : run?.flagged ? <p role="status" className="text-amber-200">This run stopped after repeated unusually fast answers. Your previous best is saved.</p> :
      !q ? <div className="space-y-4 py-5 text-center">
        {failure && <p role="alert" className="text-amber-200">{failure}</p>}
        <p>{game === 'career-path' ? 'Identify each player in three guesses.' : 'You have 10 seconds per question.'} Your best streak is saved automatically.</p>
        <button className={action} disabled={busy || status !== 'ready'} onClick={() => send(undefined, Boolean(savedTurn))}>
          {busy || status !== 'ready' ? 'Loading…' : savedTurn ? 'Resume game' : 'Start run'}
        </button>
        <button className="block mx-auto min-h-11 text-sm text-slate-300 hover:underline" disabled={busy || status !== 'ready'} onClick={() => send(undefined, !savedTurn)}>
          {savedTurn ? 'Start new game' : 'Check saved run'}
        </button>
      </div> : q.options ? <>
        <p className="text-center font-semibold">Who never played for <span className="text-amber-200">{q.team}</span>?</p>
        <div className="grid grid-cols-2 gap-3">{q.options.map(id => <button key={id} disabled={busy} onClick={() => send(id)}
          className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm font-semibold hover:border-emerald-300 disabled:opacity-60">
          <PlayerAvatarImg player={byId.get(id)} className="size-20 rounded-xl object-cover object-top sm:size-28" />
          {byId.get(id)?.name}
        </button>)}</div>
      </> : stat ? <>
        <p className="text-center text-sm">Compare <strong className="text-amber-200">{stat.label}</strong></p>
        <div className="grid gap-3 sm:grid-cols-2">
          <ComparisonPlayerCard player={byId.get(q.left)} statLabel={stat.label} formattedValue={stat.format(byId.get(q.left)?.[q.statKey])} />
          <ComparisonPlayerCard player={byId.get(q.right)} statLabel={stat.label} isHidden disabled={busy} onGuess={send} />
        </div>
      </> : <>
        <p className="font-pixel text-xl text-sky-200">{q.teams.join(' → ')}</p>
        {q.clues.map(c => <p key={c.label}><span className="block text-xs text-slate-400">{c.label}</span>{c.value}</p>)}
        {!!q.guesses.length && <p className="text-sm text-red-200">Tried {q.guesses.map(id => byId.get(id)?.name).join(', ')}</p>}
        <button className={action} disabled={busy} onClick={() => setSearch(true)}>Guess player</button>
        <PlayerSearchDialog open={search} title="Guess the cricketer" players={pool} usedPlayerIds={q.guesses}
          onSelect={p => send(p.id)} onClose={() => setSearch(false)} />
      </>}
  </section>;
}
