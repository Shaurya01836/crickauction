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

function loadImageWithCors(src, timeoutMs = 2500) {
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

async function resolvePlayerImage(player) {
  const fallback = getPlayerAvatar(player?.name || 'Player', player?.country || '');
  if (player?.image) {
    const loaded = await loadImageWithCors(player.image, 2500);
    if (loaded) return loaded;
  }
  return loadImageWithCors(fallback, 1000);
}

function drawCoverImage(ctx, img, x, y, w, h, radius) {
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

/**
 * Renders a 1080x1080 social share card onto an offscreen canvas.
 */
export async function renderScoreCardCanvas(options) {
  const {
    gameTitle = 'Higher or Lower',
    categoryLabel = '',
    scoreLabel = 'Score',
    scoreValue = 0,
    statusLabel = 'Game Over',
    matchup = null,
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

  if (matchup?.left && matchup?.right) {
    const bannerX = pad + 48;
    const bannerY = pad + 132;
    const bannerW = cardW - 96;
    const bannerH = 128;
    roundRectPath(ctx, bannerX, bannerY, bannerW, bannerH, 28);
    ctx.fillStyle = '#12141a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `800 19px ${FONT_SANS}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(String(scoreLabel).toUpperCase(), bannerX + 36, bannerY + 40);

    ctx.font = `900 58px ${FONT_SANS}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(scoreValue), bannerX + 36, bannerY + 86);

    drawPill(ctx, String(statusLabel).toUpperCase(), bannerX + bannerW - 148, bannerY + bannerH / 2, {
      bg: 'rgba(239, 68, 68, 0.14)',
      border: 'rgba(248, 113, 113, 0.45)',
      color: '#fca5a5',
      fontSize: 20,
      padX: 28,
      padY: 13,
    });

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
  ctx.fillText('Can you beat my score?', size - pad - 48, size - pad - 42);

  return canvas;
}

/**
 * Generates and downloads a PNG score card image.
 */
export async function downloadMiniGameScoreCard(options, filename = 'crickauction-score.png') {
  if (typeof document === 'undefined') return false;
  const canvas = await renderScoreCardCanvas(options);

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
