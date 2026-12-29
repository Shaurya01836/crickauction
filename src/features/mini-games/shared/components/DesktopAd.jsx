import { AD_SLOTS } from '../../../../lib/adSlots.js';
import { AuctionRoomAd } from '../../../../components/AdSlot.jsx';

export default function DesktopAd({ side }) {
  return <aside aria-label="Advertisement" className="mt-14 hidden w-[300px] shrink-0 xl:block">
    <AuctionRoomAd slot={side === 'left' ? AD_SLOTS.desktopLeft : AD_SLOTS.desktopRight} />
  </aside>;
}
