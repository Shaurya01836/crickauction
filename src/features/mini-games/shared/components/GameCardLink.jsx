import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Swords, Trophy, UserRound, X } from 'lucide-react';
import BattleLobby from '../../draft/BattleLobby.jsx';
import { useAuth } from '../../../../contexts/AuthContext.jsx';
import BattleSetup from '../../draft/BattleSetup.jsx';

const option = 'flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[.035] p-4 text-left transition-colors hover:border-emerald-200/50 hover:bg-emerald-200/5 focus-visible:outline-2 focus-visible:outline-emerald-200';

export default function GameCardLink({ to, gameTitle, ranked, children, ...props }) {
  const dialog = useRef(null);
  const { user } = useAuth();
  const [invite, setInvite] = useState(null);
  const [withFriend, setWithFriend] = useState(false);
  if (to !== '/mini-games/blind-ranking' && to !== '/mini-games/franchise-roulette' && to !== '/mini-games/stat-duel' && to !== '/mini-games/stat-auction' && to !== '/mini-games/stat-ladder') {
    return <Link to={to} {...props}>{children}</Link>;
  }

  function chooseMode(event) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.current.showModal();
  }

  return <>
    <Link to={to} aria-haspopup="dialog" onClick={chooseMode} {...props}>{children}</Link>
    <dialog ref={dialog} aria-label={gameTitle + ' play mode'}
      onClose={() => { setInvite(null); setWithFriend(false); }}
      onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-white/10 bg-[#0c0d10] p-0 text-white shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm">
      <div className="relative p-5 sm:p-6">
        <button type="button" aria-label="Close" onClick={() => dialog.current.close()}
          className="absolute right-2 top-2 grid size-11 cursor-pointer place-items-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white">
          <X size={18} />
        </button>
        {withFriend ? <>
          <button type="button" autoFocus onClick={() => invite ? setInvite(null) : setWithFriend(false)}
            className="-mt-3 -ml-2 flex min-h-11 cursor-pointer items-center gap-1 px-2 text-sm font-semibold text-slate-300 hover:text-white">
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
          {invite && user?.uid === invite.uid
            ? <BattleLobby {...invite} game={to.split('/').pop()} title={gameTitle} />
            : <BattleSetup onEnter={(code, create) => setInvite({code, create, uid:user.uid})} title={gameTitle} ranking={to === '/mini-games/blind-ranking'} />}
        </> : <>
        <p className="pr-8 text-xs font-bold uppercase tracking-widest text-emerald-200">{gameTitle}</p>
        <h2 className="mb-5 mt-2 font-pixel text-xl">How do you want to play?</h2>
        <div className="grid gap-3">
          <Link to={to} className={option}>
            {ranked
              ? <Trophy className="shrink-0 text-amber-300" aria-hidden="true" />
              : <UserRound className="shrink-0 text-emerald-200" aria-hidden="true" />}
            <span>
              <strong>{ranked ? 'Ranked endless' : 'Play solo'}</strong>
              <span className="block text-xs text-slate-400">{ranked ? 'Climb the global leaderboard' : 'Start right away'}</span>
            </span>
            <ChevronRight className="ml-auto text-slate-500" size={18} aria-hidden="true" />
          </Link>
          <button type="button" onClick={() => setWithFriend(true)} className={option + ' cursor-pointer'}>
            <Swords className="shrink-0 text-amber-200" aria-hidden="true" />
            <span><strong>Play with a friend</strong><span className="block text-xs text-slate-400">Create or join a private 1v1</span></span>
            <ChevronRight className="ml-auto text-slate-500" size={18} aria-hidden="true" />
          </button>
        </div>
        </>}
      </div>
    </dialog>
  </>;
}
