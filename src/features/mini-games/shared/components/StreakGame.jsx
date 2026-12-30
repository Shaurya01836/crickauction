import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../../contexts/AuthContext.jsx';
import { useMiniGamesData } from '../hooks/useMiniGamesData.js';
import { useRankedGame } from '../hooks/useRankedGame.js';
import { MiniGameError, MiniGameLoading } from './GameStatusStates.jsx';
import MiniGameHeader from './MiniGameHeader.jsx';
import PageBackground from '../../../../components/PageBackground.jsx';

const GUEST_KEY = 'ca_guest_notice_ok';
const readGuestOk = () => {
  try { return sessionStorage.getItem(GUEST_KEY) === '1'; } catch { return false; }
};

function GameSkeleton() {
  return (
    <div role="status" aria-label="Loading game" className="mx-auto w-full max-w-4xl animate-pulse space-y-3 sm:space-y-5">
      <div className="flex items-center justify-between px-1">
        <div className="flex gap-2">
          <div className="h-8 w-14 rounded-xl bg-white/10" />
          <div className="h-8 w-14 rounded-xl bg-white/10" />
          <div className="h-8 w-20 rounded-xl bg-white/10" />
        </div>
        <div className="h-8 w-20 rounded-xl bg-white/10" />
      </div>
      <div className="space-y-4 rounded-[1.5rem] border border-white/10 bg-[#0c0d10] p-4 sm:rounded-[2.2rem] sm:p-6">
        <div className="space-y-2">
          <div className="h-5 w-44 rounded bg-white/10" />
          <div className="h-3 w-56 rounded bg-white/10" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
          <div className="h-36 rounded-xl border border-white/10 bg-white/[.03] sm:h-48" />
          <div className="h-36 rounded-xl border border-white/10 bg-white/[.03] sm:h-48" />
        </div>
      </div>
    </div>
  );
}

export default function StreakGame({ id, title, Page, Practice }) {
  const { user, loading } = useAuth();
  const { status, players, error } = useMiniGamesData();
  const [guest, setGuest] = useState(readGuestOk);
  const signedIn = user && !user.isAnonymous;
  function continueAsGuest() {
    try { sessionStorage.setItem(GUEST_KEY, '1'); } catch { /* ignore storage restrictions */ }
    setGuest(true);
  }
  if (!loading && status === 'ready') {
    if (signedIn) return <Online key={user.uid} id={id} players={players} Page={Page} Practice={Practice} title={title} />;
    if (guest) return <Practice players={players} />;
  }
  return <div className="relative min-h-screen text-white">
    <PageBackground showArt={false} />
    <MiniGameHeader title={title} />
    <main className="relative z-10 mx-auto max-w-xl p-6">
      {error ? <MiniGameError message={error} /> : <MiniGameLoading />}
      {!loading && !signedIn && !guest && !error && <GuestNotice proceed={continueAsGuest} />}
    </main>
  </div>;
}

function GuestNotice({ proceed }) {
  const { loginWithGoogle } = useAuth();
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} onCancel={proceed} aria-labelledby="guest-title"
    className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-white/10 bg-[#0c0d10] p-5 text-white backdrop:bg-black/75">
    <h2 id="guest-title" className="font-pixel text-lg">Playing as a guest?</h2>
    <p className="my-3 text-sm text-slate-300">Guest scores stay on this device. Sign in to show your display name and best streak on the leaderboard.</p>
    {failed && <p role="alert" className="mb-3 text-sm text-amber-200">Couldn’t sign in. Try again or play as a guest.</p>}
    <button className="min-h-11 w-full rounded-xl bg-emerald-200 font-bold text-black" disabled={busy} onClick={async () => {
      setBusy(true);
      try { await loginWithGoogle(); }
      catch { setFailed(true); }
      finally { setBusy(false); }
    }}>Sign in with Google</button>
    <button className="mt-2 min-h-11 w-full text-sm" onClick={proceed}>Play as guest</button>
  </dialog>;
}

function Online(props) {
  const { id, players, title } = props;
  const { game, error, retry } = useRankedGame(id, players);
  const [offline, setOffline] = useState(false);
  if (offline) return <props.Practice players={players} />;
  if (game && !error) return <props.Page game={game} />;
  return <div className="relative min-h-screen text-white">
    <PageBackground showArt={false} />
    <MiniGameHeader title={title} />
    <main className="relative z-10 mx-auto max-w-[1560px] px-3 py-3 text-white sm:px-6 sm:py-7">
      {error ? <div className="mx-auto max-w-xl p-4">
        <MiniGameError message={error} />
        <button className="mr-4 min-h-12 underline" onClick={retry}>Try again</button>
        <button className="min-h-12 underline" onClick={() => setOffline(true)}>Play without saving scores</button>
      </div> : <GameSkeleton />}
    </main>
  </div>;
}
