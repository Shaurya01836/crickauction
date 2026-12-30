import { verifyFirebaseClaims } from './roomAuth.js';
import { computeAuctionFinish } from '../src/lib/auctionFinish.js';
import { confirmExpiredBest, games, play, recoverRun } from './leagueGame.js';

const battleGames = ['stat-ladder', 'stat-auction', 'stat-duel', 'franchise-roulette', 'blind-ranking'];

function safePhoto(value) {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname === 'lh3.googleusercontent.com' ? value.slice(0, 512) : null;
  } catch {
    return null;
  }
}

async function leaderboard(db, game, url, ctx, reply) {
  const key = new Request(new URL('/api/league/top?game=' + game, url.origin));
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(key);
  if (cached) return reply(await cached.json());
  const { results } = await db.prepare(`SELECT m.name, m.photo, r.best FROM league_runs r
    JOIN league_members m ON m.code=r.code WHERE r.game=? AND r.best>0
    ORDER BY r.best DESC,r.code LIMIT 20`).bind(game).all();
  if (cache && ctx) ctx.waitUntil(cache.put(key, Response.json(results, { headers: { 'Cache-Control': 'max-age=60' } })));
  return reply(results);
}

async function friends(db, code) {
  const { results } = await db.prepare(`SELECT m.code,m.name,m.photo,f.accepted,f.recipient=?1 AS incoming,
    r.game,r.best FROM league_friends f
    JOIN league_members m ON m.code=CASE WHEN f.sender=?1 THEN f.recipient ELSE f.sender END
    LEFT JOIN league_runs r ON f.accepted=1 AND r.code=m.code AND r.best>0
    WHERE f.sender=?1 OR f.recipient=?1 ORDER BY f.accepted,incoming DESC,m.name`).bind(code).all();
  const list = new Map();
  for (const { code, name, photo, accepted, incoming, game, best } of results) {
    if (!list.has(code)) list.set(code, { code, name, photo: photo || null, accepted, incoming, scores: {} });
    if (game) list.get(code).scores[game] = best;
  }
  return [...list.values()];
}

async function rivalry(db, member, other, reply) {
  const friend = await db.prepare(`SELECT uid FROM league_members WHERE code=?2 AND EXISTS (
    SELECT 1 FROM league_friends WHERE accepted=1 AND
    ((sender=?1 AND recipient=?2) OR (sender=?2 AND recipient=?1)))`).bind(member.code, other).first();
  if (!friend) return reply({ error: 'Only friends can compare results.' }, 403);

  // Bound history reads even for long-time managers. Never return private room details.
  const recent = 'SELECT auction_id,team_id FROM teams WHERE user_id=? ORDER BY created_at DESC,auction_id DESC LIMIT 100';
  const { results } = await db.prepare(`WITH mine AS (${recent}), theirs AS (${recent})
    SELECT mine.team_id AS me,t.team_id AS rival,a.settings,a.ai_analysis
    FROM mine JOIN theirs t ON t.auction_id=mine.auction_id
    JOIN auctions a ON a.id=mine.auction_id WHERE a.status='completed'
    ORDER BY a.created_at DESC,a.id DESC LIMIT 10`).bind(member.uid, friend.uid).all();
  let wins = 0, losses = 0;
  for (const row of results) {
    let teams, ai;
    try {
      teams = JSON.parse(row.settings)?.finalTeams;
      ai = JSON.parse(row.ai_analysis);
    } catch { continue; }
    if (!Array.isArray(teams) || row.me === row.rival) continue;
    // The profile comparator orders each pair independently of the other teams.
    const pair = teams.filter(t => [row.me, row.rival].includes(t?.teamId || t?.team_id));
    if (pair.length !== 2 || !pair.every(t => Array.isArray(t.squad)) ||
        (pair[0].teamId || pair[0].team_id) === (pair[1].teamId || pair[1].team_id)) continue;
    if (computeAuctionFinish(pair, row.me, ai)?.is1st) wins++;
    else losses++;
  }
  return reply({ wins, losses });
}

export async function league(request, env, ctx, json, checkRateLimit) {
  const url = new URL(request.url);
  const route = url.pathname.slice('/api/league/'.length);
  const db = env.DB;
  const reply = (body, status) => json(body, status, { 'Cache-Control': 'private, no-store' });
  const fail = (error, status = 400) => reply({ error }, status);
  const game = url.searchParams.get('game');
  const read = request.method === 'GET';
  if (read && route === 'top' && games.includes(game)) return leaderboard(db, game, url, ctx, reply);

  let input;
  if (request.method === 'POST') {
    const size = Number(request.headers.get('content-length'));
    const maxSize = route === 'play' ? 16384 : 1024;
    if (!(size > 0 && size <= maxSize)) return fail('Invalid request size.', 413);
    try { input = await request.json(); } catch { return fail('Invalid request.'); }
    if (!input || typeof input !== 'object') return fail('Invalid request.');
  }
  // Time the complete answer before authentication and database work.
  const receivedAt = Date.now();
  let claims;
  try {
    const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
    claims = await verifyFirebaseClaims(token, env.FIREBASE_PROJECT_ID);
  } catch { return fail('Sign in again to continue.', 401); }
  if (claims.firebase?.sign_in_provider !== 'google.com' || !claims.email_verified) return fail('Use Google sign-in to play ranked.', 403);
  const uid = claims.sub;
  const limit = checkRateLimit(uid, 'manager');
  if (!limit.allowed) return json({ error: 'Too many league requests. Please try again shortly.', retryAfter: limit.retryAfter },
    429, { 'Retry-After': String(limit.retryAfter), 'Cache-Control': 'no-store' });
  let member = await db.prepare('SELECT code,name,uid,photo FROM league_members WHERE uid=?').bind(uid).first();
  const opening = route === 'play' && games.includes(game) && (input?.action === 'open' || input?.action === 'session');
  const profile = route === 'me' && input?.action === 'friends';
  const rename = route === 'me' && input?.action === 'sync';
  if (opening || profile || rename) {
    const name = Array.from(String(claims.name || '').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').trim()).slice(0, 64).join('') || 'Manager';
    const photo = safePhoto(claims.picture);
    if (!member && !rename) {
      member = await db.prepare(`INSERT INTO league_members(code,uid,name,photo) VALUES (?,?,?,?)
        ON CONFLICT(uid) DO UPDATE SET name=excluded.name, photo=COALESCE(excluded.photo, league_members.photo)
        RETURNING code,name,uid,photo`)
        .bind(crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(), uid, name, photo).first();
    } else if (member && (member.name !== name || (photo && member.photo !== photo))) {
      await db.prepare('UPDATE league_members SET name=?, photo=COALESCE(?, photo) WHERE uid=?').bind(name, photo, uid).run();
      member.name = name;
      if (photo) member.photo = photo;
    }
    if (rename) return reply({ ok: true });
  }
  if ((read && route === 'me') || profile) {
    if (!member) return reply(null);
    const { results } = await db.prepare(`SELECT game,best,turn,state,streak FROM league_runs WHERE code=?`).bind(member.code).all();
    const active = {};
    for (const row of results) {
      const state = JSON.parse(row.state);
      await confirmExpiredBest(db, member.code, row, state);
      if (state && !state.finished && (!state.deadline || state.deadline > Date.now())) active[row.game] = row.turn;
    }
    return reply({ name: member.name, photo: member.photo || null, code: member.code, scores: Object.fromEntries(results.filter(r => r.best > 0).map(r => [r.game, r.best])),
      active,
      friends: await friends(db, member.code) });
  }
  if (read && route === 'invites') {
    if (!member) return reply([]);
    const { results } = await db.prepare(`SELECT i.id, i.game, i.room_code AS roomCode, i.expires_at AS expiresAt,
      m.name AS fromName, m.photo AS fromPhoto
      FROM league_invites i JOIN league_members m ON m.code=i.sender
      WHERE i.recipient=? AND i.expires_at>? ORDER BY i.expires_at DESC LIMIT 10`).bind(member.code, Date.now()).all();
    return reply(results);
  }
  if (read && member && route === 'rivalry') return rivalry(db, member, url.searchParams.get('code'), reply);
  if (read && member && route === 'play' && games.includes(game)) {
    return recoverRun(db, member.code, game, reply, receivedAt);
  }
  if (request.method !== 'POST') return fail('Unknown request.', 404);
  if (route === 'join') {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]{1,23}$/u.test(name)) return fail('Use 2–24 letters, numbers, spaces or simple punctuation.');
    if (!member) await db.prepare('INSERT INTO league_members(code,uid,name) VALUES (?,?,?) ON CONFLICT(uid) DO NOTHING')
      .bind(crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(), uid, name).run();
    return reply({ ok: true });
  }
  if (!member) return fail('Create a ranked profile first.', 403);
  const { code } = member;
  const { action, code: other } = input;
  if (route === 'play' && games.includes(game) && (opening || action === 'start' || (action === 'answer' && typeof input.turn === 'string') || (action === 'replay' && typeof input.sessionId === 'string'))) {
    return play(db, code, game, input, reply, receivedAt);
  }
  if (route === 'invite') {
    if (action === 'dismiss' && typeof input.id === 'string') {
      await db.prepare('DELETE FROM league_invites WHERE id=? AND (recipient=? OR sender=?)').bind(input.id, code, code).run();
      return reply({ ok: true });
    }
    if (action !== 'send' || typeof other !== 'string' || !/^[A-F0-9]{12}$/.test(other) || other === code ||
        !battleGames.includes(input.game) || typeof input.roomCode !== 'string' || !/^[A-F0-9]{10}$/.test(input.roomCode)) {
      return fail('Invalid challenge request.');
    }
    const isFriend = await db.prepare(`SELECT 1 FROM league_friends WHERE accepted=1 AND
      ((sender=?1 AND recipient=?2) OR (sender=?2 AND recipient=?1))`).bind(code, other).first();
    if (!isFriend) return fail('You can only challenge accepted friends.', 403);
    const now = Date.now();
    await db.prepare('DELETE FROM league_invites WHERE recipient=? AND (expires_at<=? OR (sender=? AND game=?))').bind(other, now, code, input.game).run();
    const id = crypto.randomUUID();
    const expiresAt = now + 10 * 60_000;
    await db.prepare('INSERT INTO league_invites(id,sender,recipient,game,room_code,expires_at) VALUES (?,?,?,?,?,?)')
      .bind(id, code, other, input.game, input.roomCode, expiresAt).run();
    return reply({ ok: true, id, expiresAt });
  }
  if (route !== 'friends' || typeof other !== 'string' || !/^[A-F0-9]{12}$/.test(other) || other === code) return fail('Enter a different manager’s friend code.');
  let result;
  if (action === 'request') {
    result = await db.prepare(`INSERT OR IGNORE INTO league_friends(sender,recipient)
      SELECT ?1,code FROM league_members WHERE code=?2
      AND (SELECT count(*) FROM league_friends WHERE sender=?1 OR recipient=?1)<50
      AND (SELECT count(*) FROM league_friends WHERE sender=?2 OR recipient=?2)<50`).bind(code, other).run();
  } else if (action === 'accept') {
    result = await db.prepare('UPDATE league_friends SET accepted=1 WHERE recipient=? AND sender=? AND accepted=0').bind(code, other).run();
  } else if (action === 'remove') {
    result = await db.prepare(`DELETE FROM league_friends WHERE (sender=?1 AND recipient=?2) OR (recipient=?1 AND sender=?2)`).bind(code, other).run();
  } else return fail('Unknown action.');
  if (!result.meta.changes) return fail('Check the code, existing requests and 50-connection limit.', 409);
  return reply({ ok: true });
}
