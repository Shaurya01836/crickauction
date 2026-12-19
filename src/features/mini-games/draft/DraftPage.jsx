import { useEffect, useState } from 'react';
import { useMatch, useSearchParams } from 'react-router-dom';
import BattlePage from './BattlePage.jsx';
import { Volume2, VolumeX } from 'lucide-react';
import PageBackground from '../../../components/PageBackground.jsx';
import useDocumentTitle from '../../../hooks/useDocumentTitle.js';
import Round from './Round.jsx';
import { AuctionRoomAd, DEFAULT_SIDEBAR_ACTIVITY_SLOT } from '../../../components/AdSlot.jsx';
import MiniGameHeader from '../shared/components/MiniGameHeader.jsx';
import { getGameAudioContext } from '../shared/utils/soundEffects.js';
import { warmAudioWhenIdle } from '../../../lib/warmAudioWhenIdle.js';
import { useMiniGamesData } from '../shared/hooks/useMiniGamesData.js';


function useDesktopAds() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px) and (pointer: fine)');
    const update = () => setVisible(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return visible;
}

function DesktopAd() {
  return <aside aria-label="Advertisement" className="mt-14 hidden w-[300px] shrink-0 xl:block">
    <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_SIDEBAR_ACTIVITY_SLOT || DEFAULT_SIDEBAR_ACTIVITY_SLOT} />
  </aside>;
}

function SoloBlindRound(props) {
  const miniData = useMiniGamesData();
  if (miniData.status === 'loading') return <p className="py-12 text-center text-sm text-slate-400">Loading players…</p>;
  return <Round {...props} ranking statPlayers={miniData.players} />;
}

export default function DraftPage() {
  useDocumentTitle();
  const ranking = Boolean(useMatch('/mini-games/blind-ranking'));
  const [params] = useSearchParams();
  const battle = params.get('battle');
  const showAds = useDesktopAds();
  const title = ranking ? 'Blind Ranking' : 'Franchise Roulette';
  const [round, setRound] = useState(0);
  const [sound, setSound] = useState(true);
  useEffect(() => {
    if (sound) return warmAudioWhenIdle(getGameAudioContext);
  }, [sound]);
  return <div className="relative min-h-screen text-white">
    <PageBackground showArt={false} />
    <MiniGameHeader title={title} rightSlot={
      <button aria-label={`${title} sound`} aria-pressed={sound} className="shrink-0 cursor-pointer rounded-xl p-3 hover:bg-white/10"
        onClick={() => setSound(!sound)}>
        {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    } />
    <main className="relative mx-auto flex max-w-[1560px] items-start justify-center gap-5 px-2 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-3 md:pt-4">
      {showAds && <DesktopAd />}
      <div className="w-full min-w-0 max-w-4xl">
        {battle ? <BattlePage key={title + battle} code={battle} ranking={ranking} title={title} sound={sound} />
          : ranking ? <SoloBlindRound key={title + round} sound={sound} title={title} restart={() => setRound(round + 1)} />
          : <Round key={title + round} ranking={false} sound={sound} title={title} restart={() => setRound(round + 1)} />}
      </div>
      {showAds && <DesktopAd />}
    </main>
  </div>;
}
