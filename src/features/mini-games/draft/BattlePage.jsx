import BattleSetup from './BattleSetup.jsx';
import Round from './Round.jsx';
import Rating from './Rating.jsx';
import BattleLobby from './BattleLobby.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Trophy } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext.jsx';
import PlayerAvatarImg from '../shared/components/PlayerAvatarImg.jsx';
import { downloadComparison } from './downloadComparison.js';

const panel = 'rounded-2xl border border-white/10 bg-[#0c0d10] p-4 sm:p-6';
const button = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 px-4 text-sm font-bold text-black hover:bg-emerald-100 disabled:cursor-default disabled:opacity-50';
const validCode = /^[A-F0-9]{10}$/;

export default function BattlePage({code, ranking, title, sound}) {
  const { user } = useAuth();
  const { state } = useLocation();
  const game = ranking ? 'blind-ranking' : 'franchise-roulette';
  if (!user || !validCode.test(code)) return <LobbyDialog>
    <BattleSetup title={title} ranking={ranking} />
  </LobbyDialog>;
  return <BattleLobby key={user.uid} uid={user.uid} game={game} code={code} title={title} create={state?.create === true} dialog={LobbyDialog}>
    {({room, send, error}) => {
      const rival = 1-room.seat;
      return <div className="space-y-3 py-2">
        {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
        {room.phase === 'done' ? <Results room={room} title={title} send={send} /> : <>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-xs">
            <span className="font-pixel text-emerald-200">1v1</span>
            <span className="truncate">{room.names[rival]} · {!room.online[rival] ? 'Offline' : room.locked[rival] ? 'Locked in' : 'Choosing'}</span>
            {room.locked[room.seat] && <span className="shrink-0 text-emerald-200">Pick locked</span>}
            {!ranking && <Timer endsAt={room.endsAt} />}
          </div>
          <Round key={room.match + room.round} room={room} send={send} sound={sound} ranking={ranking} title={title} />
        </>}
      </div>;
    }}
  </BattleLobby>;
}

function LobbyDialog({children}) {
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} aria-label="Private challenge" onCancel={() => navigate('/mini-games')}
    className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-white/10 bg-[#0c0d10] p-5 text-white shadow-2xl backdrop:bg-black/75">
    <Link to="/mini-games" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm"><ArrowLeft size={16} /> Back</Link>
    {children}
  </dialog>;
}

function Timer({endsAt}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt-now)/1000));
  return <span role="timer" className={left <= 5 ? 'text-red-300' : 'text-emerald-200'}>{left}s</span>;
}

function Results({room, title, send}) {
  const {winner, slots, seat, rematch} = room;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const rival = 1-seat;
  const ranking = room.game === 'blind-ranking';
  const outcome = winner == null ? 'Draw' : winner === seat ? 'You win' : room.names[rival] + ' wins';
  return <section className={panel}>
    {ranking || room.ratings ? <div role="status" className="py-4 text-center">
      <Trophy aria-hidden="true" className="mx-auto mb-4 text-amber-200" size={44} />
      <h1 className="break-words font-pixel text-3xl text-emerald-200">{outcome}</h1>
    </div> : <h1 className="mb-4 text-center font-pixel text-2xl text-emerald-200">Compare your XIs</h1>}
    <div className="grid grid-cols-2 gap-x-3">
      <h2 className="py-2 text-sm font-bold text-emerald-200">You</h2>
      <h2 className="truncate py-2 text-sm font-bold text-amber-200">{room.names[rival]}</h2>
      {room.scores && [seat,rival].map(s => <div key={s} className="pb-2 font-pixel text-2xl text-white">
        {room.scores[s]}<span className="ml-1 font-sans text-xs font-medium text-slate-400">/100</span>
      </div>)}
      {room.ratings && [seat,rival].map(s => <Rating key={s} rating={room.ratings[s]} />)}
      {slots[seat].flatMap((player,i) => [player,slots[rival][i]].map((p,column) =>
        <div key={i + '-' + column} className="flex min-h-14 items-center gap-2 border-t border-white/10 py-1 text-xs sm:text-sm">
          <span className="text-slate-400">{i+1}</span>
          <PlayerAvatarImg player={p} className="hidden size-9 rounded-lg object-cover sm:block" />
          <div className="min-w-0 break-words">{p.name}
            <small className="block text-slate-400">{p.team}{p.automatic && ' · auto'}</small></div>
        </div>))}
    </div>
    <div className="mt-4 flex flex-wrap gap-2">
      <button className={button + ' flex-1'} disabled={rematch[seat] || !room.online[rival]} onClick={() => send('rematch')}>{!room.online[rival] ? 'Friend offline' : rematch[seat] ? 'Waiting…' : rematch[rival] ? 'Accept rematch' : 'Rematch'}</button>
      <button disabled={saving} className={button + ' flex-1 bg-white/90'} onClick={async () => {
        setSaving(true);
        setFailed(false);
        try { await downloadComparison(room,title); } catch { setFailed(true); } finally { setSaving(false); }
      }}><Download size={16}/>{saving ? 'Saving…' : 'Download'}</button>
    </div>
    {failed && <p role="alert">Couldn’t download the comparison.</p>}
    <Link className="mt-4 block text-center text-sm text-slate-300" to="?battle=play">New challenge</Link>
  </section>;
}
