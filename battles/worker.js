import { DurableObject } from 'cloudflare:workers';
import { verifyFirebaseClaims } from '../cloudflare/roomAuth.js';
import { act, admitChallenger, createBattle, expireRound, startMatch, view } from './game.js';

function upgrade(client) {
  return new Response(null, {status:101, webSocket:client, headers:{'Sec-WebSocket-Protocol':'battle'}});
}

function reject(reason) {
  const pair = new globalThis.WebSocketPair();
  pair[1].accept();
  pair[1].close(4001, reason);
  return upgrade(pair[0]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({service:'crickauction-battles'});
    const path = /^\/(blind-ranking|franchise-roulette|stat-duel|stat-auction|stat-ladder)\/([A-F0-9]{10})$/.exec(url.pathname);
    if (!path || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null,{status:404});
    const origin = request.headers.get('Origin');
    if (origin !== 'https://crickauction.in' && origin !== 'https://www.crickauction.in' &&
        !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return new Response(null,{status:403});
    const [protocol, token] = (request.headers.get('Sec-WebSocket-Protocol') || '').split(/,\s*/);
    if (protocol !== 'battle') return new Response(null,{status:400});
    let claims;
    try {
      claims = await verifyFirebaseClaims(token, env.FIREBASE_PROJECT_ID);
    } catch {
      return reject('Sign in again to join this challenge.');
    }
    const member = {uid:claims.sub, name:String(claims.name || 'Guest').trim().slice(0,24) || 'Guest'};
    const stub = env.BATTLES.getByName(path[2]);
    return stub.fetch(url, {headers:{Upgrade:'websocket', 'Sec-WebSocket-Protocol':'battle',
      'X-Member':encodeURIComponent(JSON.stringify(member))}});
  }
};

export class Battle extends DurableObject {
  seatOnline(seat) {
    return this.ctx.getWebSockets().some(s => s.readyState === 1 && s.deserializeAttachment() === seat);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const game = url.pathname.split('/')[1];
    const member = JSON.parse(decodeURIComponent(request.headers.get('X-Member')));
    const now = Date.now();
    let room = this.ctx.storage.kv.get('match');
    const creating = url.searchParams.has('create');
    if (!room && !creating) return reject('Challenge not found or expired.');
    if (room && (room.game !== game || (creating && room.members[0].uid !== member.uid))) {
      return reject('Use the original invite link or create another challenge.');
    }
    if (room && room.phase !== 'playing' && room.deadline <= now) return reject('Challenge expired.');
    const fresh = !room;
    if (fresh) room = createBattle(game, member, now);
    let seat = room.members.findIndex(m => m.uid === member.uid);
    const joining = seat < 0;
    if (joining) {
      if (!admitChallenger(room, member, this.seatOnline(1))) {
        return reject(room.phase === 'waiting' ? 'Another friend is connected. Retry after they leave or ask for a new challenge.'
          : 'This match already started. Rejoin with your original account or guest session.');
      }
      seat = 1;
    }
    const pair = new globalThis.WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment(seat);
    if (fresh || joining || expireRound(room, now)) await this.save(room);
    else this.broadcast(room);
    return upgrade(pair[0]);
  }

  broadcast(room) {
    const sockets = this.ctx.getWebSockets().filter(ws => ws.readyState === 1);
    const online = [0,1].map(i => sockets.some(ws => ws.deserializeAttachment() === i));
    for (const ws of sockets) {
      const seat = ws.deserializeAttachment();
      try { ws.send(JSON.stringify({...view(room, seat, Date.now()), online})); }
      catch { ws.close(1011, 'Reconnect'); }
    }
  }

  async schedule(deadline) {
    if (this.confirmedAlarm?.at === deadline && deadline > Date.now()) return;
    // Only reuse a successful schedule from this instance, even if writes overlap.
    const pending = {};
    this.confirmedAlarm = pending;
    await this.ctx.storage.setAlarm(deadline);
    pending.at = deadline;
  }

  async save(room) {
    this.ctx.storage.kv.put('match', room);
    const scheduled = this.schedule(room.deadline);
    this.broadcast(room);
    await scheduled;
  }

  async webSocketMessage(ws, raw) {
    if (ws.readyState !== 1) return;
    if (typeof raw !== 'string' || raw.length > 512) return ws.close(4001,'Invalid command.');
    let command;
    try { command = JSON.parse(raw); } catch { return ws.close(4001,'Invalid command.'); }
    const room = this.ctx.storage.kv.get('match');
    if (!room) return ws.close(4001, 'Challenge expired.');
    const seat = ws.deserializeAttachment();
    const now = Date.now();
    if (expireRound(room, now)) return this.save(room);
    if (command?.type === 'start' && seat === 0 && room.phase === 'waiting' && room.deadline > now &&
        this.seatOnline(1)) {
      startMatch(room, now);
    } else if (!act(room, seat, command, now, command?.type === 'rematch' && this.seatOnline(1 - seat))) {
      ws.send(JSON.stringify({error:'That action is no longer available.'}));
      return;
    }
    await this.save(room);
  }

  webSocketClose(ws) {
    ws.close(1000);
    const room = this.ctx.storage.kv.get('match');
    if (room) this.broadcast(room);
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }

  async alarm() {
    this.confirmedAlarm = null;
    const room = this.ctx.storage.kv.get('match');
    if (!room) return;
    const now = Date.now();
    if (now < room.deadline) return this.schedule(room.deadline);
    if (expireRound(room, now)) return this.save(room);
    for (const ws of this.ctx.getWebSockets()) ws.close(4001,'Challenge expired.');
    this.ctx.storage.kv.delete('match');
  }
}
