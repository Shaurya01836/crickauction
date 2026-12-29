import test from 'node:test';
import assert from 'node:assert/strict';
import { act, admitChallenger, createBattle, expireRound, startMatch, view } from '../battles/game.js';
import { isOverseasPlayer } from '../src/lib/auctionDisplay.js';
import { IPL_PLAYERS } from '../src/data/players.js';
import { TEAMS } from '../src/data/teams.js';
import data from '../public/data/ipl-mini-games.json' with { type: 'json' };
import { STAT_KEYS } from '../src/features/mini-games/higher-or-lower/engine/statCategories.js';
import { createSeededRng } from '../src/features/mini-games/shared/utils/seededRandom.js';
import { rouletteRoster } from '../src/features/mini-games/draft/draft.js';
import { rouletteProfiles } from '../src/features/mini-games/draft/rouletteProfiles.js';
import { rateXI } from '../src/features/mini-games/draft/rouletteRating.js';

function match(game) {
  const room = createBattle(game, {name:'A',uid:'first'}, 0);
  room.members.push({name:'B',uid:'second'});
  startMatch(room, 0);
  return room;
}

const pick = (r, choice) => ({type:'pick', choice, match:r.match, round:r.round});

test('Stat Auction shows players and hides stats while playing, scores real stats and resets on rematch', () => {
  const r = match('stat-auction');
  assert.equal(r.phase, 'playing');
  assert.equal(r.draw.length, 5);
  // Isolate scoring from the budget across all five rounds.
  for (const round of r.draw) for (const card of round.cards) card.price = 8;
  for (let i = 0; i < r.draw.length; i++) {
    const round = r.draw[i];
    const snap = view(r, 0, 0);
    assert.equal('totals' in snap, false);
    for (const c of snap.current.cards) {
      assert.equal(c.name, round.cards[c.slot].name);
      assert.equal(c.image, round.cards[c.slot].image);
      assert.equal('value' in c, false);
      assert.equal('points' in c, false);
    }
    const bestSlot = round.cards.findIndex(c => c.points === 100);
    const worstSlot = round.cards.findIndex(c => c.points === 15);
    assert.deepEqual(snap.current, view(r, 1, 0).current);
    assert.equal(act(r, 0, { match: r.match, round: i, type: 'pick', choice: bestSlot }, 1), true);
    assert.equal(act(r, 1, { match: r.match, round: i, type: 'pick', choice: worstSlot }, 2), true);
  }
  assert.equal(r.phase, 'done');
  const done0 = view(r, 0, 3);
  assert.equal(done0.winner, 0);
  assert.deepEqual(done0.totals, [500, 75]);
  const oldPlayers = new Set(r.draw.flatMap(round => round.cards.map(c => c.id)));
  const oldMatch = r.match;
  assert.equal(act(r, 0, { match: r.match, type: 'rematch' }, done0.deadline - 1, true), true);
  assert.equal(act(r, 1, { match: r.match, type: 'rematch' }, done0.deadline - 1, true), true);
  assert.notEqual(r.match, oldMatch);
  assert.ok(r.draw.every(round => round.cards.every(c => !oldPlayers.has(c.id))));
  assert.equal(r.phase, 'playing');
});

test('Stat Auction protects future buys, private purses and automatic picks', () => {
  const r = match('stat-auction');
  for (const round of r.draw) round.cards.forEach((c,i) => { c.price = [12,9,6,4][i]; });
  const pick = (seat, choice) => act(r,seat,{type:'pick', match:r.match, round:r.round, choice},1);
  for (let i = 0; i < 2; i++) {
    assert.ok(pick(0,0));
    assert.equal(view(r,1,1).remaining,40 - i * 4);
    assert.ok(pick(1,3));
  }
  assert.equal(view(r,0,1).limit,8);
  assert.equal(pick(0,1),false);
  assert.equal(view(r,0,1).remaining,16);
  assert.ok(pick(0,2));
  assert.ok(pick(1,3));
  assert.ok(pick(0,2));
  assert.ok(pick(1,3));
  assert.equal(view(r,0,1).remaining,4);
  expireRound(r,r.deadline);
  assert.equal(r.slots[0][4].slot,3);
  assert.equal(r.phase,'done');
});

test('stat-duel hides answers and totals while playing, scores right/wrong/timeout and resets on rematch', () => {
  const r = match('stat-duel');
  assert.equal(r.phase, 'playing');
  assert.equal(r.draw.length, 7);
  for (let i = 0; i < r.draw.length; i++) {
    const q = r.draw[i];
    const snap0 = view(r, 0, 0);
    assert.equal('totals' in snap0, false);
    assert.equal('value' in snap0.current, false);
    assert.equal('answer' in snap0.current, false);
    if (i < 6) {
      assert.equal(act(r, 0, { match: r.match, round: i, type: 'pick', choice: q.answer }, r.deadline - 6000), true);
      assert.equal(act(r, 1, { match: r.match, round: i, type: 'pick', choice: q.answer === 'over' ? 'under' : 'over' }, r.deadline - 6000), true);
    } else {
      assert.equal(expireRound(r, r.deadline), true);
    }
  }
  assert.equal(r.phase, 'done');
  const done0 = view(r, 0, r.deadline);
  assert.equal(done0.winner, 0);
  assert.ok(done0.totals[0] > 0);
  assert.equal(done0.totals[1], 0);
  assert.equal(done0.roundScores[0][6], 0);
  assert.equal(done0.questions.length, 7);
  const oldMatch = r.match;
  assert.equal(act(r, 0, { match: r.match, type: 'rematch' }, r.deadline - 1, true), true);
  assert.equal(act(r, 1, { match: r.match, type: 'rematch' }, r.deadline - 1, true), true);
  assert.notEqual(r.match, oldMatch);
  assert.equal(r.phase, 'playing');
  assert.equal(r.round, 0);
});

test('all 1v1 categories use solo cards, the surprise rule and distinct verified stats', t => {
  const rng = createSeededRng('1v1 player selection');
  const roster = new Map(IPL_PLAYERS.map(p => [p.id,p]));
  const stats = new Map(data.players.map(p => [p.id,p]));
  const random = t.mock.method(Math, 'random', rng);
  for (const [i, stat] of STAT_KEYS.entries()) {
    for (const chance of [0.39, 0.4]) {
      random.mock.mockImplementationOnce(() => (i + 0.5) / STAT_KEYS.length);
      random.mock.mockImplementationOnce(() => chance, random.mock.callCount() + 1);
      const room = match('blind-ranking');
      assert.equal(room.stat, stat);
      assert.equal(new Set(room.draw.map(p => p.value)).size, 5);
      let surprises = 0;
      for (const p of room.draw) {
        const solo = roster.get(p.id);
        assert.ok(solo);
        for (const key of ['name','role','country','team']) assert.equal(p[key], solo[key]);
        assert.equal(p.image, solo.image?.startsWith('data:image/svg+xml') ? undefined : solo.image);
        assert.equal(p.value, stats.get(p.id)[stat]);
        if (solo.rating < 80 && (solo.stats?.matches ?? 0) < 80) surprises++;
        assert.deepEqual(view(room,0,0).current,view(room,1,0).current);
        expireRound(room,room.deadline);
      }
      assert.equal(surprises, chance < 0.4 ? 1 : 0);
    }
  }
});

test('only an offline challenger in a waiting room can be replaced', () => {
  const host = {uid:'host'}, guest = {uid:'guest'}, friend = {uid:'friend'};
  const room = createBattle('blind-ranking', host, 0);
  assert.equal(admitChallenger(room, host, false), false);
  assert.ok(admitChallenger(room, guest, false));
  assert.equal(admitChallenger(room, friend, true), false);
  assert.deepEqual(room.members, [host, guest]);
  assert.ok(admitChallenger(room, friend, false));
  startMatch(room, 1);
  assert.equal(admitChallenger(room, guest, false), false);
  while (room.phase === 'playing') expireRound(room, room.deadline);
  assert.equal(admitChallenger(room, guest, false), false);
  assert.deepEqual(room.members, [host, friend]);
});

test('ranking hides upcoming players and rival choices, scores exact ranks and requires mutual rematch', () => {
  const r = match('blind-ranking');
  assert.equal(r.deadline, 20000);
  const ordered = [...r.draw].sort((a,b) => r.stat === 'econ' ? a.value-b.value : b.value-a.value);
  assert.equal(new Set(ordered.map(p => p.value)).size,5);
  const stale = pick(r, 0);
  for (const player of r.draw) {
    const rank = ordered.indexOf(player);
    assert.equal(view(r,0,0).current.id, view(r,1,0).current.id);
    assert.equal(act(r,0,pick(r,rank),1),true);
    assert.equal(act(r,0,pick(r,0),2),false);
    const rival = view(r,1,1);
    for (const key of ['slots','draw','other','answer','members']) assert.ok(!(key in rival));
    assert.ok(!('value' in rival.current));
    assert.equal(act(r,1,pick(r,(rank+1)%5),3),true);
    assert.equal(act(r,0,stale,4),false);
  }
  for (const seat of [0,1]) {
    const result = view(r,seat,5);
    assert.ok(!('ratings' in result));
    assert.equal(result.winner,0);
    assert.deepEqual(result.scores,[100,48]);
    assert.deepEqual(result.exactSpots, [[true,true,true,true,true],[false,false,false,false,false]]);
    for (const key of ['answer','draw','mine','other','current']) assert.ok(!(key in result));
    for (const [s,list] of result.slots.entries()) {
      assert.deepEqual(list.map(p => p.id), r.slots[s].map(p => p.id));
      for (const p of list) assert.ok(!('value' in p || 'rating' in p || 'stats' in p));
    }
  }
  const near = [ordered[1], ordered[0], ordered[2], ordered[4], ordered[3]];
  const flipped = [...ordered].reverse();
  const nearVsFlip = view({...r, slots:[near, flipped]}, 0, 5);
  assert.deepEqual(nearVsFlip.scores, [68, 32]);
  assert.equal(nearVsFlip.winner, 0);
  const reversed = [...r.slots].reverse();
  assert.equal(view({...r,slots:reversed},0,5).winner,1);
  assert.equal(view({...r,slots:[ordered,ordered]},1,5).winner,null);
  const rematch = {type:'rematch',match:r.match};
  assert.ok(act(r,0,rematch,6,true));
  assert.equal(r.phase,'done');
  assert.equal(act(r,1,rematch,7,false),false);
  assert.equal(r.phase,'done');
  assert.deepEqual(r.rematch,[true,false]);
  assert.ok(act(r,1,rematch,7,true));
  assert.equal(r.round,0);
  assert.notEqual(r.match,stale.match);
  assert.equal(act(r,0,stale,8),false);
});

test('roulette allows matching picks but enforces franchise, uniqueness and overseas cap', () => {
  const r = match('franchise-roulette');
  assert.equal(r.deadline,30000);
  assert.equal(r.draw.length,11);
  assert.ok(new Set(r.draw).size >= 6);
  for (let i=0;i<r.draw.length;i++) {
    assert.ok(r.draw.filter(t => t === r.draw[i]).length <= 2);
    if (i > 0) assert.notEqual(r.draw[i], r.draw[i-1]);
  }
  for (let i=0;i<11;i++) {
    const a = view(r,0,i);
    assert.equal(a.team,view(r,1,i).team);
    assert.ok(a.choices.every(p => p.team === a.team));
    const player = a.choices.find(p => isOverseasPlayer(p)) || a.choices[0];
    assert.equal(act(r,0,pick(r,'wrong'),i),false);
    assert.ok(act(r,0,pick(r,player.id),i));
    assert.ok(!('other' in view(r,1,i)));
    assert.ok(act(r,1,pick(r,player.id),i));
  }
  assert.equal(r.phase,'done');
  assert.deepEqual(r.slots[0],r.slots[1]);
  assert.equal(new Set(r.slots[0].map(p=>p.id)).size,11);
  assert.equal(r.slots[0].filter(p=>isOverseasPlayer(p)).length,4);
  assert.ok(!view(r,1,20).scores);
  assert.equal(view(r,1,20).winner,null);
  assert.doesNotMatch(JSON.stringify(r), /data:image\/svg/);
  assert.equal(view(r,0,20).ratings,r.ratings);
  assert.deepEqual(view(r,1,20).ratings,[rateXI(r.slots[0]),rateXI(r.slots[1])]);
});

test('Roulette profiles cover recorded IPL positions and XI scoring handles missing history', () => {
  for (const [id,profile] of Object.entries(rouletteProfiles)) {
    assert.ok(rouletteRoster.some(p => p.id === id));
    assert.equal(profile.positions.length,11);
    assert.ok(profile.positions.every(n => Number.isInteger(n) && n >= 0));
    assert.ok(profile.positions.reduce((a,b) => a+b) <= profile.games);
  }
  const fallback = rouletteRoster.filter(p => !rouletteProfiles[p.id]).slice(0,11);
  assert.ok(Number.isFinite(rateXI(fallback).total));
  assert.equal(rateXI(fallback.slice(1)),null);
  assert.equal(rateXI(Array(11).fill(fallback[0])),null);
  assert.equal(rateXI([...fallback.slice(1),{id:'unknown'}]),null);
});

test('Roulette rewards order, treats openers equally and uses roster ratings on both clients', () => {
  const xi = ['Virat Kohli','Shubman Gill','Suryakumar Yadav','Rishabh Pant','Hardik Pandya',
    'Rinku Singh','Ravindra Jadeja','Rashid Khan','Mohammed Shami','Trent Boult','Jasprit Bumrah']
    .map(name => rouletteRoster.find(p => p.name === name));
  const other = [...xi].reverse();
  const good = rateXI(xi);
  const bad = rateXI(other);
  assert.equal(good.quality,bad.quality);
  assert.ok(good.position > bad.position && good.total > bad.total);
  assert.deepEqual(rateXI([xi[1],xi[0],...xi.slice(2)]),good);
  assert.deepEqual(rateXI(xi.map(({id}) => ({id,rating:1}))),good);
  const r = match('franchise-roulette');
  assert.ok(!('ratings' in view(r,0,0)));
  r.phase = 'done';
  r.slots = [xi,other];
  for (const seat of [0,1]) {
    assert.equal(view(r,seat,0).winner,0);
    assert.deepEqual(view(r,seat,0).ratings,[good,bad]);
  }
  r.slots.reverse();
  assert.equal(view(r,0,0).winner,1);
});

for (const game of ['blind-ranking','franchise-roulette']) {
  test(game + ' resumes after storage roundtrip, fills only missing slots and rejects late picks', () => {
    let r = match(game);
    const first = pick(r,r.stat ? 1 : view(r,0,0).choices[0].id);
    assert.equal(act(r,0,first,r.deadline),false);
    assert.ok(act(r,0,first,1));
    r = JSON.parse(JSON.stringify(r));
    while (r.phase === 'playing') {
      const now = r.deadline;
      assert.equal(expireRound(r,now-1),false);
      assert.ok(expireRound(r,now));
      assert.equal(expireRound(r,now),false);
    }
    assert.equal(r.slots[0].filter(p=>!p.automatic).length,1);
    assert.ok(r.slots[1].every(p=>p.automatic));
    assert.equal(expireRound(r,r.deadline),false);
  });
}

test('Roulette credits bowling all-rounders at #8-#11 and penalizes off-role slots', () => {
  const base = ['Virat Kohli','Shubman Gill','Suryakumar Yadav','Rishabh Pant','Hardik Pandya',
    'Rinku Singh','Ravindra Jadeja','Rashid Khan','Mohammed Shami','Trent Boult','Jasprit Bumrah']
    .map(name => rouletteRoster.find(p => p.name === name));
  const swap = (arr, i, p) => arr.map((x, idx) => idx === i ? p : x);
  const narine = rouletteRoster.find(p => p.name === 'Sunil Narine');
  const narineOpen = rateXI(swap(base, 0, narine));
  const narineBowl = rateXI(swap(base, 8, narine));
  const narineMid = rateXI(swap(base, 3, narine));
  assert.ok(narineOpen.position >= 95 && narineBowl.position >= 95);
  assert.ok(narineMid.position < narineOpen.position - 5 && narineMid.position < narineBowl.position - 5);
  const ashutosh = rouletteRoster.find(p => p.name === 'Ashutosh Sharma');
  if (ashutosh) {
    assert.ok(rateXI(swap(base, 7, ashutosh)).position < rateXI(swap(base, 6, ashutosh)).position);
  }
});

test('stat-ladder hides card values while playing, accumulates totals across 5 picks and resets on rematch', () => {
  const r = createBattle('stat-ladder', { uid: 'a', name: 'A' }, 0);
  assert.ok(admitChallenger(r, { uid: 'b', name: 'B' }, false));
  startMatch(r, 1000);
  assert.equal(r.draw.length, 5);
  assert.ok(r.ladderGoal?.target > 0);
  const seenPlayers = new Set();
  for (const rung of r.draw) {
    assert.equal(rung.cards.length, 4);
    for (const c of rung.cards) {
      assert.ok(!seenPlayers.has(c.id));
      seenPlayers.add(c.id);
    }
  }
  const hidden = view(r, 0, 1000);
  assert.ok(!('myTotal' in hidden));
  assert.equal(hidden.goal.id, r.ladderGoal.id);
  assert.ok(hidden.current.cards.every(c => !('value' in c)));

  // Seat 0 always picks the highest value card, seat 1 always picks the lowest.
  let expectedA = 0, expectedB = 0;
  for (let i = 0; i < 5; i++) {
    const vals = r.draw[i].cards.map((c, idx) => ({ idx, v: c.value })).sort((a, b) => b.v - a.v);
    expectedA += vals[0].v;
    expectedB += vals[3].v;
    assert.ok(act(r, 0, { type: 'pick', match: r.match, round: i, choice: vals[0].idx }, r.deadline - 1000));
    assert.ok(act(r, 1, { type: 'pick', match: r.match, round: i, choice: vals[3].idx }, r.deadline - 1000));
    if (i < 4) {
      const mid = view(r, 0, r.deadline - 500);
      assert.ok(!('myTotal' in mid));
      assert.equal(mid.myPicks[i], r.draw[i].cards[vals[0].idx].name);
    }
  }
  const done0 = view(r, 0, r.deadline);
  assert.equal(done0.phase, 'done');
  assert.equal(done0.totals[0], expectedA);
  assert.equal(done0.totals[1], expectedB);
  const lowerWins = r.ladderGoal.mode === 'under';
  assert.equal(done0.winner, expectedA === expectedB ? null : (lowerWins ? expectedA < expectedB : expectedA > expectedB) ? 0 : 1);
  assert.equal(done0.rungs.length, 5);

  const prevMatch = r.match;
  assert.ok(act(r, 0, { type: 'rematch', match: r.match }, r.deadline - 100, true));
  assert.ok(act(r, 1, { type: 'rematch', match: r.match }, r.deadline - 100, true));
  assert.equal(r.phase, 'playing');
  assert.notEqual(r.match, prevMatch);
});

test('stat-ladder reverse goal penalizes timeouts with max value and lower total wins', () => {
  const r = createBattle('stat-ladder', { uid: 'a', name: 'A' }, 0);
  assert.ok(admitChallenger(r, { uid: 'b', name: 'B' }, false));
  startMatch(r, 1000);
  r.ladderGoal = { id: 'm_under', mode: 'under', label: 'Under 540 Matches', unit: 'matches', target: 540 };
  let expectedA = 0, expectedB = 0;
  for (let i = 0; i < 5; i++) {
    const vals = r.draw[i].cards.map((c, idx) => ({ idx, v: c.value })).sort((a, b) => a.v - b.v);
    expectedA += vals[0].v; // Seat 0 picks lowest every round.
    expectedB += i === 0 ? vals[3].v : vals[0].v; // Seat 1 times out in round 0 -> worst (max) penalty.
    assert.ok(act(r, 0, { type: 'pick', match: r.match, round: i, choice: vals[0].idx }, r.deadline - 1000));
    if (i === 0) assert.ok(expireRound(r, r.deadline));
    else assert.ok(act(r, 1, { type: 'pick', match: r.match, round: i, choice: vals[0].idx }, r.deadline - 1000));
  }
  const done = view(r, 0, r.deadline);
  assert.equal(done.phase, 'done');
  assert.equal(done.totals[0], expectedA);
  assert.equal(done.totals[1], expectedB);
  assert.equal(done.winner, expectedA === expectedB ? null : 0);
});
