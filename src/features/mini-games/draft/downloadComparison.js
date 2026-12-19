import { downloadCanvas, drawCoverImage, loadImageWithCors, resolvePlayerImage } from '../shared/utils/shareScoreCard.js';

export async function downloadComparison({slots, names, winner, game, ratings, scores}, title) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  const ranking = game === 'blind-ranking';
  canvas.height = ranking ? 1080 : 1350;
  const ctx = canvas.getContext('2d');
  const accents = ['#88f0d0', '#ffcc76'];
  const muted = '#afbdd2';
  function box(x,y,w,h,r,color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fill();
  }
  function text(value,x,y,size,width,color='#f8fafc',align='left') {
    ctx.font = 'bold ' + size + 'px system-ui';
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y, width);
  }
  const bg = ctx.createLinearGradient(0,0,1080,canvas.height);
  bg.addColorStop(0,'#10332f');
  bg.addColorStop(.32,'#090f18');
  bg.addColorStop(.75,'#090d15');
  bg.addColorStop(1,'#30211b');
  box(0,0,1080,canvas.height,0,bg);
  text('CRICKAUCTION',42,51,26,380,accents[0]);
  box(881,28,157,46,23,'#ffffff14');
  text('1v1  MATCH',960,51,21,138,'#fff','center');
  text(title,42,123,58,980);
  const outcome = winner == null ? 'Draw' : names[winner] + ' wins';
  text(ranking || ratings ? outcome : 'Same spins. Two playing XIs.',44,183,28,990,accents[0]);
  const step = ranking ? 130 : 86;
  const photos = new Map();
  const logos = new Map();
  for (const p of slots.flat()) {
    if (!photos.has(p.id)) photos.set(p.id, resolvePlayerImage(p));
    if (p.team && !logos.has(p.team)) logos.set(p.team, loadImageWithCors('/logos/' + p.team + '.svg'));
  }
  await Promise.all([...photos.values(), ...logos.values()]);
  for (const [seat, players] of slots.entries()) {
    const accent = accents[seat];
    const x = seat ? 575 : 40;
    box(x,228,465,78,18,accent);
    text(names[seat],x+18,268,33,ratings || scores ? 302 : 425,'#08131a');
    if (ratings) text(ratings[seat].total.toFixed(1),x+445,268,36,106,'#08131a','right');
    else if (scores) text(String(scores[seat]),x+445,268,36,106,'#08131a','right');
    for (const [i,p] of players.entries()) {
      const y = 322 + i*step;
      const h = step - 8;
      const cy = y + h/2;
      const size = ranking ? 92 : 62;
      box(x,y,465,h,16,'#16202e');
      drawCoverImage(ctx,await photos.get(p.id),x+9,cy-size/2,size,size,12);
      const start = x+size+24;
      text(p.name,start,cy-12,27, x+398-start);
      const note = [p.team || p.country, p.role].filter(Boolean).join('   ·   ');
      text(note + (p.automatic ? '   ·   Auto' : ''),start,cy+18,20,320,muted);
      const logo = await logos.get(p.team);
      if (logo) ctx.drawImage(logo,x+408,cy-22,44,44);
      if (!seat) text(String(i+1).padStart(2,'0'),540,cy,23,58,muted,'center');
    }
  }
  text('VS',540,268,22,54,'#fff','center');
  text('crickauction.in/mini-games',40,canvas.height-43,24,530,accents[0]);
  text(ranking ? 'Score out of 100' : 'XI rating out of 100',1040,canvas.height-43,24,465,muted,'right');
  return downloadCanvas(canvas, game + '-1v1.png');
}
