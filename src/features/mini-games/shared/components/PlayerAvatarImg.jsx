import { getPlayerAvatar } from '../../../../lib/auctionDisplay.js';

export default function PlayerAvatarImg({ player, className = 'w-12 h-12 rounded-xl object-cover' }) {
  const fallback = () => getPlayerAvatar(player?.name || 'Player', player?.country || '');
  return (
    <img
      key={player?.id || player?.name || 'player'}
      src={player?.image || fallback()}
      alt={player?.name || 'Player'}
      loading="lazy"
      decoding="async"
      className={className}
      onError={(e) => {
        const jersey = fallback();
        if (e.currentTarget.src !== jersey) e.currentTarget.src = jersey;
      }}
    />
  );
}

