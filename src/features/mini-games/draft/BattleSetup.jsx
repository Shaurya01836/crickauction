import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Swords } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext.jsx';

const button = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-200 px-4 text-sm font-bold text-black hover:bg-emerald-100 disabled:cursor-default disabled:opacity-50';

export default function BattleSetup({ title, ranking, onEnter }) {
  const { user, loading, loginWithGoogle, loginAsGuest } = useAuth();
  const navigate = useNavigate();
  function enter(code, create = false) {
    if (onEnter) onEnter(code, create);
    else navigate('?battle=' + code, {state:{create}});
  }
  const [input, setInput] = useState('');
  const [failed, setFailed] = useState(false);
  const valid = /^[A-F0-9]{10}$/.test(input);

  async function login(action) {
    setFailed(false);
    try { await action(); } catch { setFailed(true); }
  }
  return <div className="text-center">
    <Swords className="mx-auto mb-3 text-emerald-200" size={32} />
    <h2 className="font-pixel text-xl">{title} · 1v1</h2>
    <p className="my-4 text-sm text-slate-300">{title === 'Stat Auction'
      ? '₹40 Cr each. Buy one player per round. Stats stay hidden until the end. The best stat earns 100 points.'
      : title === 'Stat Duel'
      ? 'Same 7 stats. Call Over or Under in 12 seconds. Highest score wins.'
      : ranking
      ? 'Same five players. Lock a rank in 20 seconds. Each exact position scores one point.'
      : 'Same spins, same positions. Pick in 30 seconds. The higher-rated XI wins.'}</p>
    {loading ? 'Checking sign-in…' : !user ? <>
      <button className={button + ' w-full'} onClick={() => login(loginWithGoogle)}>Continue with Google</button>
      <button className="mt-2 min-h-11 text-sm" onClick={() => login(() => loginAsGuest('Guest'))}>Play as guest</button>
      {failed && <p role="alert">Couldn’t sign in. Try again.</p>}
    </> : <>
      <button className={button + ' w-full'} onClick={() => enter(crypto.randomUUID().replaceAll('-','').slice(0,10).toUpperCase(), true)}>Create private challenge</button>
      <form className="mt-5 flex gap-2 border-t border-white/10 pt-5" onSubmit={event => {
        event.preventDefault();
        if (valid) enter(input);
      }}>
        <input aria-label="Challenge code" placeholder="Enter code" className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 text-base" value={input} onChange={event => setInput(event.target.value.trim().toUpperCase())} maxLength={10} />
        <button disabled={!valid} className={button}>Join</button>
      </form>
    </>}
  </div>;
}
