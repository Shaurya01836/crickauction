import { Link } from 'react-router-dom'
import { BookOpen, Home } from 'lucide-react'
import useDocumentTitle from '../hooks/useDocumentTitle'
import Navbar from '../components/Navbar'
import PanelSurface from '../components/PanelSurface'
import Footer from '../components/Footer'

export default function NotFound() {
  useDocumentTitle(
    'Page Not Found (404) | CrickAuction',
    'The page you are looking for does not exist or has been moved.',
    true
  )

  return (
    <div className="flex min-h-dvh flex-col bg-[#080808] text-white selection:bg-emerald-200 selection:text-black">
      <Navbar />
      <main className="mx-auto flex w-full max-w-xl flex-1 items-center px-3 py-8 sm:px-6 sm:py-14">
        <PanelSurface>
          <div className="rounded-[2rem] border border-white/10 bg-[#0c0d10] px-5 py-8 text-center sm:px-10 sm:py-12">
            <div aria-hidden="true" className="flex items-center justify-center gap-1 font-pixel text-[clamp(5rem,21vw,7rem)] leading-none text-emerald-200">
              4<img src="/favicon.svg" alt="" className="size-[0.72em] -rotate-12" />4
            </div>
            <h1 className="mt-5 font-pixel text-2xl sm:text-3xl">
              <span className="sr-only">404 </span>Page not found
            </h1>
            <p className="mx-auto mt-3 max-w-xs text-balance text-sm leading-relaxed text-slate-300">
              Check the link or head home to create or join an auction.
            </p>
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              <Link to="/" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white text-sm font-bold text-black transition-colors hover:bg-slate-200">
                <Home size={17} aria-hidden="true" /> Back home
              </Link>
              <Link to="/guide" className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 text-sm font-bold transition-colors hover:bg-white/10">
                <BookOpen size={17} aria-hidden="true" /> Game guide
              </Link>
            </div>
          </div>
        </PanelSurface>
      </main>
      <Footer />
    </div>
  )
}
