import { useEffect, useEffectEvent, useRef } from 'react';
import { TEAMS } from '../../../data/teams.js';
import { playCorrectSound, playTickSound } from '../shared/utils/soundEffects.js';
import { spinStyle, step, wheelBackground } from './wheel.js';

export default function Wheel({ team, spinning, onSpin, sound, automatic = false }) {
  const wheel = useRef(null);
  const audible = useRef(sound);
  useEffect(() => {
    audible.current = sound;
    if (!spinning || !sound) return;
    const timers = [55, 115, 180, 250, 330, 420, 525, 650, 800, 990, 1230]
      .map(ms => setTimeout(() => playTickSound(), ms));
    return () => timers.forEach(clearTimeout);
  }, [spinning, sound]);

  async function spin() {
    if (sound) playTickSound();
    onSpin('spinning');
    const rotation = 1080 - TEAMS.indexOf(team) * step;
    const node = wheel.current;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && node.animate) {
      const animation = node.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${rotation}deg)` }],
        { duration: 1550, easing: 'cubic-bezier(.16,.75,.2,1)', fill: 'forwards' });
      await animation.finished.catch(() => {});
    }
    if (node.isConnected) {
      if (audible.current) playCorrectSound();
      onSpin('choose');
    }
  }
  const autoSpin = useEffectEvent(() => {
    if (document.hidden) onSpin('choose');
    else spin();
  });
  const finish = useEffectEvent(() => onSpin('choose'));
  useEffect(() => {
    if (!automatic) return;
    // Background tabs can freeze animations while the server clock keeps running.
    const start = setTimeout(autoSpin, 0);
    const fallback = setTimeout(finish, 1750);
    return () => { clearTimeout(start); clearTimeout(fallback); };
  }, [automatic]);

  return <div className="relative mx-auto my-3 grid w-[clamp(180px,26svh,248px)] md:my-5 md:w-64 max-w-full place-items-center">
    <div ref={wheel} className="relative aspect-square w-full rounded-full border-4 border-cyan-100/60 shadow-[0_0_40px_#22d3ee17]"
      style={{ background: wheelBackground }}>
      {TEAMS.map((t, i) => <span key={t.id} className="absolute inset-0 pt-[3%] text-center text-[9px] md:text-[11px] font-black" style={{ transform: `rotate(${i * step}deg)`, color: ['CSK','SRH'].includes(t.id) ? '#111' : '#fff' }}>
        <img className="mx-auto mb-0.5 aspect-square w-[13%] rounded-full bg-white p-0.5 object-contain" src={t.logo} alt="" />{t.id}
      </span>)}
    </div>
    <span className="absolute -top-2 border-x-[12px] border-t-[22px] border-x-transparent border-t-white" />
    <button disabled={automatic || spinning} onClick={spin} className={`${spinStyle} absolute aspect-square w-[37.5%] cursor-pointer text-base md:text-xl hover:brightness-125 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white`}>{spinning ? '…' : 'SPIN'}</button>
  </div>;
}
