import { getPlayerAvatar } from '../../../../lib/auctionDisplay.js';

const FONT_SANS = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawPill(ctx, text, cx, cy, { bg, border, color, fontSize = 22, padX = 26, padY = 12 }) {
  ctx.font = `800 ${fontSize}px ${FONT_SANS}`;
  const metrics = ctx.measureText(text);
  const w = metrics.width + padX * 2;
  const h = fontSize + padY * 2;
  const x = cx - w / 2;
  const y = cy - h / 2;

  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 1);
  return { x, y, w, h };
}

function truncateText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}...`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

export function loadImageWithCors(src, timeoutMs = 2500) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });
}

export async function resolvePlayerImage(player) {
  const fallback = getPlayerAvatar(player?.name || 'Player', player?.country || '');
  if (player?.image) {
    const loaded = await loadImageWithCors(player.image, 2500);
    if (loaded) return loaded;
  }
  return loadImageWithCors(fallback, 1000);
}

export function drawCoverImage(ctx, img, x, y, w, h, radius) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = '#090b10';
  ctx.fillRect(x, y, w, h);

  if (img && img.width && img.height) {
    const scale = Math.max(w / img.width, h / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = x + (w - drawW) / 2;
    const dy = y + Math.min(0, (h - drawH) * 0.15);
    ctx.drawImage(img, dx, dy, drawW, drawH);
  }
  ctx.restore();

  roundRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawMatchupPlayerCard(ctx, { x, y, w, h, player, img, statLabel, statValue, isKnockout }) {
  roundRectPath(ctx, x, y, w, h, 32);
  ctx.fillStyle = isKnockout ? 'rgba(239, 68, 68, 0.08)' : '#12141a';
  ctx.fill();
  ctx.strokeStyle = isKnockout ? 'rgba(248, 113, 113, 0.55)' : 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const imgSize = 216;
  const imgX = x + (w - imgSize) / 2;
  const imgY = y + 32;
  drawCoverImage(ctx, img, imgX, imgY, imgSize, imgSize, 26);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metaText = [player?.role, player?.country].filter(Boolean).join(' · ').toUpperCase();
  ctx.font = `800 18px ${FONT_SANS}`;
  ctx.fillStyle = isKnockout ? '#fca5a5' : '#94a3b8';
  ctx.fillText(truncateText(ctx, metaText || 'IPL PLAYER', w - 44), x + w / 2, imgY + imgSize + 34);

  ctx.font = `900 32px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(truncateText(ctx, player?.name || 'Player', w - 40), x + w / 2, imgY + imgSize + 74);

  if (player?.m !== undefined) {
    ctx.font = `600 20px ${FONT_SANS}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`${player.m} IPL matches`, x + w / 2, imgY + imgSize + 108);
  }

  const divY = y + h - 134;
  ctx.strokeStyle = isKnockout ? 'rgba(248, 113, 113, 0.25)' : 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 32, divY);
  ctx.lineTo(x + w - 32, divY);
  ctx.stroke();

  ctx.font = `800 20px ${FONT_SANS}`;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(String(statLabel || '').toUpperCase(), x + w / 2, divY + 36);

  ctx.font = `900 62px ${FONT_SANS}`;
  ctx.fillStyle = isKnockout ? '#fecaca' : '#ffffff';
  ctx.fillText(String(statValue ?? '—'), x + w / 2, divY + 90);
}

function drawOddOneOutOptionCard(ctx, { x, y, w, h, player, img, isOdd, isPickedWrong }) {
  roundRectPath(ctx, x, y, w, h, 26);
  ctx.fillStyle = isOdd
    ? 'rgba(16, 185, 129, 0.12)'
    : isPickedWrong
    ? 'rgba(239, 68, 68, 0.10)'
    : '#12141a';
  ctx.fill();
  ctx.strokeStyle = isOdd
    ? 'rgba(52, 211, 153, 0.65)'
    : isPickedWrong
    ? 'rgba(248, 113, 113, 0.55)'
    : 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const imgSize = 152;
  const imgX = x + 24;
  const imgY = y + (h - imgSize) / 2;
  drawCoverImage(ctx, img, imgX, imgY, imgSize, imgSize, 22);

  const textX = imgX + imgSize + 24;
  const textW = w - (textX - x) - 20;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const metaText = [player?.role, player?.country].filter(Boolean).join(' · ').toUpperCase();
  ctx.font = `800 16px ${FONT_SANS}`;
  ctx.fillStyle = isOdd ? '#6ee7b7' : isPickedWrong ? '#fca5a5' : '#94a3b8';
  ctx.fillText(truncateText(ctx, metaText || 'IPL PLAYER', textW), textX, y + 60);

  ctx.font = `900 28px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(truncateText(ctx, player?.name || 'Player', textW), textX, y + 102);

  const teamsText = Array.isArray(player?.teams) && player.teams.length ? player.teams.join(' · ') : '';
  ctx.font = `700 18px ${FONT_SANS}`;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(truncateText(ctx, teamsText, textW), textX, y + 142);

  if (isOdd || isPickedWrong) {
    ctx.font = `800 15px ${FONT_SANS}`;
    ctx.fillStyle = isOdd ? '#6ee7b7' : '#fca5a5';
    ctx.fillText(isOdd ? 'ODD ONE OUT' : 'YOUR PICK', textX, y + 184);
  }
}

/**
 * Renders a 1080x1080 social share card onto an offscreen canvas.
 */
async function renderRouletteXI({ lineup, colors, rating }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  const images = await Promise.all(lineup.map(p => Promise.all([
    resolvePlayerImage(p), loadImageWithCors(`/logos/${p.team}.svg`),
  ])));
  ctx.fillStyle = '#080e17';
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.save();
  ctx.translate(897, 102);
  const logos = new Map(lineup.map((player, i) => [player.team, images[i][1]]));
  const slice = 2 * Math.PI / Object.keys(colors).length;
  Object.entries(colors).forEach(([team, color], index) => {
    const angle = index * slice - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(0, 0, 72, angle - slice / 2, angle + slice / 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 44;
    ctx.stroke();
    const logo = logos.get(team);
    if (!logo) return;
    const x = 72 * Math.cos(angle);
    const y = 72 * Math.sin(angle);
    ctx.beginPath();
    ctx.arc(x, y, 17, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.drawImage(logo, x - 15, y - 15, 30, 30);
  });
  ctx.beginPath();
  ctx.arc(0, 0, 45, 0, 2 * Math.PI);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fcd34d';
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.font = `900 32px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('XI', 0, 0);
  ctx.restore();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#67e8f9';
  ctx.font = `800 25px ${FONT_SANS}`;
  ctx.fillText('CRICKAUCTION   /   FRANCHISE ROULETTE', 56, 56);
  ctx.font = `900 84px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('My Playing XI', 52, 136, 610);
  lineup.forEach((player, i) => {
    const y = 248 + 94 * i;
    const [photo, logo] = images[i];
    roundRectPath(ctx, 48, y - 43, 984, 86, 16);
    ctx.fillStyle = '#151e2b';
    ctx.fill();
    ctx.fillStyle = colors[player.team];
    ctx.fillRect(49, y - 28, 6, 56);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = `800 26px ${FONT_SANS}`;
    ctx.fillText(String(i + 1).padStart(2, '0'), 98, y);
    drawCoverImage(ctx, photo, 142, y - 35, 70, 70, 12);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 34px ${FONT_SANS}`;
    ctx.fillText(player.name, 238, y - 13, 590);
    ctx.font = `600 21px ${FONT_SANS}`;
    ctx.fillStyle = '#adbfd2';
    ctx.fillText(`${player.role}  ·  ${player.country}`, 239, y + 20);
    ctx.textAlign = 'right';
    ctx.font = `800 27px ${FONT_SANS}`;
    ctx.fillText(player.team, 921, y);
    if (logo) ctx.drawImage(logo, 940, y - 30, 60, 60);
  });
  ctx.fillStyle = '#67e8f9';
  ctx.font = `700 26px ${FONT_SANS}`;
  ctx.fillText('crickauction.in', 1024, 1290);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(rating ? 'XI rating  ' + rating.total.toFixed(1) + '/100' : 'Who makes your XI?', 56, 1290);
  return canvas;
}

export async function renderScoreCardCanvas(options) {
  if (options.lineup?.length === 11) return renderRouletteXI(options);
  const {
    gameTitle = 'Higher or Lower',
    categoryLabel = '',
    scoreLabel = 'Score',
    scoreValue = 0,
    statusLabel = 'Game Over',
    matchup = null,
    oddOneOut = null,
    contextTitle = '',
    contextValue = '',
  } = options;

  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Clean flat dark background matching CrickAuction UI (no gradients)
  ctx.fillStyle = '#07090d';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.lineWidth = 1;
  for (let i = 72; i < size; i += 72) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Outer card frame
  const pad = 48;
  const cardW = size - pad * 2;
  const cardH = size - pad * 2;
  roundRectPath(ctx, pad, pad, cardW, cardH, 40);
  ctx.fillStyle = '#0c0d10';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Top Header Row
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `900 30px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('CRICKAUCTION', pad + 48, pad + 62);

  ctx.textAlign = 'right';
  ctx.font = `800 21px ${FONT_SANS}`;
  ctx.fillStyle = '#94a3b8';
  const rightHeader = [gameTitle, categoryLabel].filter(Boolean).join(' · ').toUpperCase();
  ctx.fillText(rightHeader, size - pad - 48, pad + 62);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad + 48, pad + 106);
  ctx.lineTo(size - pad - 48, pad + 106);
  ctx.stroke();

function drawScoreBanner(ctx, { x, y, w, h, scoreLabel, scoreValue, statusLabel }) {
  roundRectPath(ctx, x, y, w, h, 28);
  ctx.fillStyle = '#12141a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = `800 19px ${FONT_SANS}`;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(String(scoreLabel).toUpperCase(), x + 36, y + 40);

  ctx.font = `900 58px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(scoreValue), x + 36, y + 86);

  drawPill(ctx, String(statusLabel).toUpperCase(), x + w - 148, y + h / 2, {
    bg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(248, 113, 113, 0.45)',
    color: '#fca5a5',
    fontSize: 20,
    padX: 28,
    padY: 13,
  });
}

  if (options.lineup) {
    const images = await Promise.all(options.lineup.map(p => Promise.all([
      resolvePlayerImage(p), loadImageWithCors(`/logos/${p.team}.svg`),
    ])));
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fcd34d';
    ctx.font = `900 54px ${FONT_SANS}`;
    ctx.fillText('My top five', 96, 222);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `700 23px ${FONT_SANS}`;
    ctx.fillText('20 SEC PER PICK   /   NO SWAPS', 984, 226);
    options.lineup.forEach((player, index) => {
      const first = index === 0;
      const y = first ? 365 : 524 + (index - 1) * 119;
      const height = first ? 184 : 106;
      const photoSize = first ? 148 : 82;
      const textX = first ? 370 : 302;
      const [photo, logo] = images[index];
      const accent = options.rankColors[index];
      const bg = ctx.createLinearGradient(96, y, 984, y);
      bg.addColorStop(0, first ? '#483719' : '#1c202b');
      bg.addColorStop(0.7, '#141923');
      bg.addColorStop(1, options.colors[player.team] + '55');
      roundRectPath(ctx, 96, y - height / 2, 888, height, 22);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = first ? accent : '#ffffff18';
      ctx.lineWidth = first ? 3 : 1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = accent;
      ctx.font = `900 ${first ? 62 : 38}px ${FONT_SANS}`;
      ctx.fillText(String(index + 1), 143, y);
      drawCoverImage(ctx, photo, 190, y - photoSize / 2, photoSize, photoSize, 16);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${first ? 48 : 36}px ${FONT_SANS}`;
      ctx.fillText(player.name, textX, y - 15, 864 - textX);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `600 23px ${FONT_SANS}`;
      ctx.fillText(`${player.team}  ·  ${player.role}`, textX, y + (first ? 34 : 23));
      if (logo) ctx.drawImage(logo, 886, y - 35, 70, 70);
    });
  } else if (matchup?.left && matchup?.right) {
    const bannerX = pad + 48;
    const bannerY = pad + 132;
    const bannerW = cardW - 96;
    const bannerH = 128;
    drawScoreBanner(ctx, { x: bannerX, y: bannerY, w: bannerW, h: bannerH, scoreLabel, scoreValue, statusLabel });

    ctx.textAlign = 'center';
    ctx.font = `800 20px ${FONT_SANS}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`FINAL MATCHUP · ${String(matchup.statLabel || '').toUpperCase()}`, size / 2, bannerY + bannerH + 38);

    const [leftImg, rightImg] = await Promise.all([
      resolvePlayerImage(matchup.left),
      resolvePlayerImage(matchup.right),
    ]);

    const cardsY = bannerY + bannerH + 66;
    const cardGap = 36;
    const pCardW = (bannerW - cardGap) / 2;
    const pCardH = 540;

    drawMatchupPlayerCard(ctx, {
      x: bannerX,
      y: cardsY,
      w: pCardW,
      h: pCardH,
      player: matchup.left,
      img: leftImg,
      statLabel: matchup.statLabel,
      statValue: matchup.leftValue,
      isKnockout: false,
    });

    drawMatchupPlayerCard(ctx, {
      x: bannerX + pCardW + cardGap,
      y: cardsY,
      w: pCardW,
      h: pCardH,
      player: matchup.right,
      img: rightImg,
      statLabel: matchup.statLabel,
      statValue: matchup.rightValue,
      isKnockout: true,
    });

    const vsX = size / 2;
    const vsY = cardsY + 148;
    ctx.save();
    ctx.beginPath();
    ctx.arc(vsX, vsY, 38, 0, Math.PI * 2);
    ctx.fillStyle = '#0c0d10';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 26px ${FONT_SANS}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('VS', vsX, vsY + 1);
    ctx.restore();
  } else if (oddOneOut?.options?.length === 4) {
    const bannerX = pad + 48;
    const bannerY = pad + 132;
    const bannerW = cardW - 96;
    const bannerH = 128;
    drawScoreBanner(ctx, { x: bannerX, y: bannerY, w: bannerW, h: bannerH, scoreLabel, scoreValue, statusLabel });

    ctx.textAlign = 'center';
    ctx.font = `900 26px ${FONT_SANS}`;
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`WHO NEVER PLAYED FOR ${String(oddOneOut.team || '').toUpperCase()}?`, size / 2, bannerY + bannerH + 46);

    const imgs = await Promise.all(oddOneOut.options.map((p) => resolvePlayerImage(p)));
    const gridY = bannerY + bannerH + 82;
    const gap = 24;
    const oCardW = (bannerW - gap) / 2;
    const oCardH = 242;

    oddOneOut.options.forEach((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      drawOddOneOutOptionCard(ctx, {
        x: bannerX + col * (oCardW + gap),
        y: gridY + row * (oCardH + gap),
        w: oCardW,
        h: oCardH,
        player: p,
        img: imgs[idx],
        isOdd: p.id === oddOneOut.oddPlayerId,
        isPickedWrong: p.id === oddOneOut.selectedId && p.id !== oddOneOut.oddPlayerId,
      });
    });
  } else {
    ctx.textAlign = 'center';
    ctx.font = `900 44px ${FONT_SANS}`;
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(String(gameTitle).toUpperCase(), size / 2, pad + 204);

    ctx.textAlign = 'center';
    ctx.font = `800 24px ${FONT_SANS}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(String(scoreLabel).toUpperCase(), size / 2, 466);

    ctx.font = `900 210px ${FONT_SANS}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(scoreValue ?? 0), size / 2, 598);

    if (contextTitle || contextValue) {
      const boxX = pad + 56;
      const boxY = 764;
      const boxW = cardW - 112;
      const boxH = 116;
      roundRectPath(ctx, boxX, boxY, boxW, boxH, 24);
      ctx.fillStyle = '#12141a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `800 18px ${FONT_SANS}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(String(contextTitle || '').toUpperCase(), size / 2, boxY + 36);

      ctx.font = `700 27px ${FONT_SANS}`;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(truncateText(ctx, String(contextValue || ''), boxW - 56), size / 2, boxY + 78);
    }
  }

  // Footer Branding
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('crickauction.in/mini-games', pad + 48, size - pad - 42);

  ctx.textAlign = 'right';
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(options.lineup?.length === 5 ? 'How would you rank them?' : 'Can you beat my score?', size - pad - 48, size - pad - 42);

  return canvas;
}

/**
 * Generates and downloads a PNG score card image.
 */
export async function downloadMiniGameScoreCard(options, filename = 'crickauction-score.png') {
  if (typeof document === 'undefined') return false;
  const canvas = await renderScoreCardCanvas(options);
  return downloadCanvas(canvas, filename);
}

export function downloadCanvas(canvas, filename) {
  const triggerDownload = (href, revokeAfter = false) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (revokeAfter) {
      setTimeout(() => URL.revokeObjectURL(href), 1500);
    }
  };

  return new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (blob) {
          const url = URL.createObjectURL(blob);
          triggerDownload(url, true);
          resolve(true);
        } else {
          triggerDownload(canvas.toDataURL('image/png'));
          resolve(true);
        }
      }, 'image/png');
    } else {
      triggerDownload(canvas.toDataURL('image/png'));
      resolve(true);
    }
  });
}
