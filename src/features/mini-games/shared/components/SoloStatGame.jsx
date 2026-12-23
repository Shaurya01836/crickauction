import { useMiniGamesData } from '../hooks/useMiniGamesData.js';

export default function SoloStatGame(options) {
  const { game: Game, ...props } = options;
  const { status, players } = useMiniGamesData();
  if (status === 'loading') return <p className="py-12 text-center text-sm text-slate-400">Loading players…</p>;
  if (!players.length) return <p role="alert">Players unavailable. Please reload to try again.</p>;
  return <Game {...props} players={players} />;
}
