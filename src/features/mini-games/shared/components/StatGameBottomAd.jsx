import { AD_SLOTS } from '../../../../lib/adSlots.js';
import { AuctionRoomAd } from '../../../../components/AdSlot.jsx';

export default function StatGameBottomAd({ className = 'mt-4' }) {
  return <aside data-stat-banner aria-label="Advertisement" className={`w-full overflow-hidden empty:hidden ${className}`}>
    <AuctionRoomAd className="mx-auto max-w-[360px] sm:max-w-none" slot={AD_SLOTS.mobile} />
  </aside>;
}
