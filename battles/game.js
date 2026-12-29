import data from '../public/data/ipl-mini-games.json' with { type: 'json' };
import { rateXI } from '../src/features/mini-games/draft/rouletteRating.js';
import { availablePlayers, drawFranchises, drawRanking, randomOpenRank, scoreRanking } from '../src/features/mini-games/draft/draft.js';
import { drawStatDuel, publicQuestion, scoreOverUnder, STAT_DUEL_ROUNDS, STAT_DUEL_TIMER_MS } from '../src/features/mini-games/stat-duel/statDuel.js';
import { budget, autoPick, drawStatAuctionBattle, STAT_AUCTION_TIMER_MS, publicStatAuctionRound } from '../src/features/mini-games/stat-auction/statAuction.js';
import { drawStatLadder, ladderTimeoutPoints, publicStatLadderRound, STAT_LADDER_ROUNDS, STAT_LADDER_TIMER_MS } from '../src/features/mini-games/stat-ladder/statLadder.js';
import { getEligiblePlayersForStat, HOL_CATEGORY_BY_ID, STAT_KEYS } from '../src/features/mini-games/higher-or-lower/engine/statCategories.js';

const isStatDuel = game => game === 'stat-duel';
const isStatAuction = game => game === 'stat-auction';
const isStatLadder = game => game === 'stat-ladder';
const isScoredBattle = game => isStatDuel(game) || isStatAuction(game) || isStatLadder(game);

const lifetime = 15 * 60_000;
const random = list => list[Math.floor(Math.random() * list.length)];
const card = ({id, name, country, team, role, image}) => ({id, name, country, team, role,
  image: image?.startsWith('data:image/svg+xml') ? undefined : image});

export function createBattle(game, host, now) {
  return { game, members: [host], phase: 'waiting', deadline: now + lifetime };
}

export function admitChallenger(room, member, guestOnline) {
  if (room.phase !== 'waiting' || guestOnline || room.members[0].uid === member.uid) return false;
  room.members[1] = member;
  return true;
}

export function startMatch(room, now) {
  if (isScoredBattle(room.game)) {
    const auction = isStatAuction(room.game);
    const ladder = isStatLadder(room.game);
    const ladderData = ladder
      ? drawStatLadder(data.players, { rounds: STAT_LADDER_ROUNDS, previousGoalId: room.ladderGoal?.id ?? null })
      : null;
    const draw = auction
      ? drawStatAuctionBattle(data.players, { previous: room.draw })
      : ladder
        ? ladderData.rungs
        : drawStatDuel(data.players, { rounds: STAT_DUEL_ROUNDS });
    delete room.ratings;
    if (ladder) room.ladderGoal = ladderData.goal;
    else delete room.ladderGoal;
    Object.assign(room, {
      match: crypto.randomUUID(), phase:'playing', round:0, draw, stat:null,
      slots: [Array(draw.length).fill(null), Array(draw.length).fill(null)],
      roundScores: [Array(draw.length).fill(0), Array(draw.length).fill(0)],
      locked: [false, false], rematch:[false, false],
      deadline:now + (auction ? STAT_AUCTION_TIMER_MS : ladder ? STAT_LADDER_TIMER_MS : STAT_DUEL_TIMER_MS),
    });
    return;
  }
  const ranking = room.game === 'blind-ranking';
  const stat = ranking ? random(STAT_KEYS) : null;
  let draw;
  if (ranking) {
    const pool = getEligiblePlayersForStat(data.players, stat).filter(p =>
      p.m >= 15 && p[stat] > 0 && (stat !== 'econ' || p.w >= 10));
    const values = new Map(pool.map(p => [p.id, p[stat]]));
    draw = drawRanking(Math.random, values).map(p => ({...card(p), value:values.get(p.id)}));
  } else {
    draw = drawFranchises(Math.random, room.draw?.[0] ?? null).map(t => t.id);
  }
  delete room.ratings;
  Object.assign(room, {
    match: crypto.randomUUID(), phase:'playing', round:0, draw, stat,
    slots: [Array(draw.length).fill(null), Array(draw.length).fill(null)],
    locked: [false, false], rematch:[false, false], deadline:now + (ranking ? 20000 : 30000),
  });
}

function options(room, seat) {
  return availablePlayers({id:room.draw[room.round]}, room.slots[seat].filter(Boolean));
}

function place(room, seat, choice, automatic, now = Date.now()) {
  const slots = room.slots[seat];
  if (isStatAuction(room.game)) {
    const r = room.draw[room.round];
    const { limit } = budget(room.draw, slots, room.round);
    const slot = automatic ? autoPick(r, limit) : choice;
    if (!Number.isInteger(slot) || slot < 0 || slot >= r.cards.length || r.cards[slot].price > limit) return false;
    slots[room.round] = { slot, automatic };
    room.roundScores[seat][room.round] = r.cards[slot].points;
    room.locked[seat] = true;
    return true;
  }
  if (isStatLadder(room.game)) {
    const r = room.draw[room.round];
    const slot = automatic ? null : choice;
    if (!automatic && (!Number.isInteger(slot) || slot < 0 || slot >= r.cards.length)) return false;
    slots[room.round] = { slot, automatic };
    room.roundScores[seat][room.round] = automatic ? ladderTimeoutPoints(r.cards, room.ladderGoal) : (r.cards[slot].value || 0);
    room.locked[seat] = true;
    return true;
  }
  if (isStatDuel(room.game)) {
    const q = room.draw[room.round];
    const guess = automatic ? null : choice;
    if (!automatic && guess !== 'over' && guess !== 'under') return false;
    slots[room.round] = { guess, automatic };
    const left = Math.max(0, room.deadline - now);
    room.roundScores[seat][room.round] = automatic ? 0 : scoreOverUnder(guess, q.answer, left, STAT_DUEL_TIMER_MS);
    room.locked[seat] = true;
    return true;
  }
  if (room.stat) {
    const rank = automatic ? randomOpenRank(slots) : choice;
    if (!Number.isInteger(rank) || slots[rank] !== null) return false;
    slots[rank] = {...room.draw[room.round], automatic};
  } else {
    const pool = options(room, seat);
    const player = automatic ? random(pool) : pool.find(p => p.id === choice);
    if (!player) return false;
    slots[room.round] = {...card(player), automatic};
  }
  room.locked[seat] = true;
  return true;
}

function advance(room, now) {
  if (!room.locked.every(Boolean)) return;
  room.round++;
  room.locked = [false, false];
  if (room.round === room.draw.length) {
    room.phase = 'done';
    if (!room.stat && !isScoredBattle(room.game)) room.ratings = room.slots.map(rateXI);
    room.deadline = now + lifetime;
  } else {
    room.deadline = now + (isStatAuction(room.game) ? STAT_AUCTION_TIMER_MS : isStatLadder(room.game) ? STAT_LADDER_TIMER_MS : isStatDuel(room.game) ? STAT_DUEL_TIMER_MS : room.stat ? 20000 : 30000);
  }
}

export function expireRound(room, now) {
  if (room.phase !== 'playing' || now < room.deadline) return false;
  for (const seat of [0, 1]) if (!room.locked[seat]) place(room, seat, null, true);
  advance(room, now);
  return true;
}

export function act(room, seat, command, now, opponentOnline = false) {
  if (!room.members[seat] || !command || command.match !== room.match || now >= room.deadline) return false;
  if (room.phase === 'done' && command.type === 'rematch' && opponentOnline && !room.rematch[seat]) {
    room.rematch[seat] = true;
    if (room.rematch.every(Boolean)) startMatch(room, now);
    return true;
  }
  if (room.phase !== 'playing' || command.type !== 'pick' || room.locked[seat] ||
      command.round !== room.round || !place(room, seat, command.choice, false, now)) return false;
  advance(room, now);
  return true;
}

export function view(room, seat, now) {
  const {game, phase, match, stat, round, deadline, locked, rematch, slots, draw} = room;
  const base = {game, phase, match, round, deadline, now, seat, locked, rematch,
    names:room.members.map(m => m.name), category:HOL_CATEGORY_BY_ID.get(stat)?.label};
  if (phase === 'waiting') return base;
  if (isScoredBattle(game)) {
    if (phase === 'done') {
      const totals = room.roundScores.map(arr => arr.reduce((a, b) => a + b, 0));
      const lowerWins = isStatLadder(game) && room.ladderGoal?.mode === 'under';
      const winner = totals[0] === totals[1] ? null : (lowerWins ? totals[0] < totals[1] : totals[0] > totals[1]) ? 0 : 1;
      const key = isStatAuction(game) ? 'rounds' : isStatLadder(game) ? 'rungs' : 'questions';
      return { ...base, ...(isStatLadder(game) ? { goal: room.ladderGoal } : {}), [key]: draw, slots, roundScores: room.roundScores, totals, winner };
    }
    if (isStatAuction(game)) {
      return { ...base, ...budget(draw, slots[seat], round), current: publicStatAuctionRound(draw[round]), totalRounds: draw.length };
    }
    if (isStatLadder(game)) {
      const myPicks = slots[seat].map((entry, idx) => entry ? (entry.slot != null ? draw[idx].cards[entry.slot]?.name : 'Missed') : null);
      return { ...base, goal: room.ladderGoal, myPicks, current: publicStatLadderRound(draw[round]), totalRounds: draw.length };
    }
    return { ...base, current: publicQuestion(draw[round]), totalRounds: draw.length };
  }
  if (phase === 'done') {
    if (!stat) {
      const ratings = room.ratings ?? slots.map(rateXI);
      if (ratings.includes(null)) return {...base, slots};
      const [a,b] = ratings.map(r => r.total);
      return {...base, slots, ratings, winner:a === b ? null : a > b ? 0 : 1};
    }
    const answer = [...draw].sort((a,b) => stat === 'econ' ? a.value-b.value : b.value-a.value);
    const exactSpots = slots.map(list => list.map((p,i) => p.id === answer[i].id));
    const exact = exactSpots.map(list => list.filter(Boolean).length);
    const scores = slots.map(list => scoreRanking(list, answer));
    const winner = scores[0] === scores[1]
      ? (exact[0] === exact[1] ? null : exact[0] > exact[1] ? 0 : 1)
      : (scores[0] > scores[1] ? 0 : 1);
    const picks = slots.map(list => list.map(p => ({...card(p), automatic:p.automatic})));
    return {...base, slots:picks, scores, exactSpots, winner};
  }
  if (stat) return {...base, current:card(draw[round]), mine:slots[seat].map(p => p && card(p))};
  return {...base, team:draw[round], mine:slots[seat],
    choices:locked[seat] ? [] : options(room,seat).map(card)};
}
