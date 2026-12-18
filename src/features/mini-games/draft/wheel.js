import { TEAMS } from '../../../data/teams.js';

export const colors = {
  MI: '#004ba0', CSK: '#facc15', RCB: '#be123c', KKR: '#512d82', DC: '#142779',
  PBKS: '#ed1b24', RR: '#db167b', SRH: '#ff8228', GT: '#1b2133', LSG: '#0057e7',
};

export const step = 360 / TEAMS.length;
export const spinStyle = 'rounded-full border-[3px] border-amber-300 bg-linear-to-b from-slate-800 to-slate-950 font-pixel text-amber-200 ring-[3px] ring-slate-950 shadow-lg';
const slices = TEAMS.map((team, i) => `${colors[team.id]} ${i * step}deg ${(i + 1) * step}deg`);
export const wheelBackground = `conic-gradient(from -${step / 2}deg, ${slices.join(',')})`;
