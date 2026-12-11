import { Link } from 'react-router-dom';

export default function ArchivedAuctionNotice() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#0c0d10] p-4 text-white">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 p-6 text-center">
        <h1 className="font-pixel text-lg">Auction archived</h1>
        <p className="mt-2 text-sm text-slate-300">This historical auction is unavailable to play.</p>
        <Link to="/" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm font-bold text-black">Back to home</Link>
      </div>
    </main>
  );
}
