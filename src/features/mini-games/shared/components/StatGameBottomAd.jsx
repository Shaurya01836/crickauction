import { useEffect, useState } from 'react';
import { AuctionMobileBannerAd, AuctionRoomAd, DEFAULT_AUCTION_ROOM_MOBILE_SLOT } from '../../../../components/AdSlot.jsx';

export default function StatGameBottomAd() {
  const [mobile, setMobile] = useState(null);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 640px)');
    const update = () => setMobile(!query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  if (mobile === null) return null;
  return <aside aria-label="Advertisement" className="mt-4 w-full overflow-hidden">
    {mobile ? <AuctionMobileBannerAd /> :
      <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_AUCTION_MOBILE_SLOT || DEFAULT_AUCTION_ROOM_MOBILE_SLOT} />}
  </aside>;
}
