import { AuctionRoomAd, DEFAULT_SIDEBAR_ACTIVITY_SLOT } from '../../../../components/AdSlot.jsx';

export default function DesktopAd() {
  return <aside aria-label="Advertisement" className="mt-14 hidden w-[300px] shrink-0 xl:block">
    <AuctionRoomAd slot={import.meta.env.VITE_ADSENSE_SIDEBAR_ACTIVITY_SLOT || DEFAULT_SIDEBAR_ACTIVITY_SLOT} />
  </aside>;
}
