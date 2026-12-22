// duel-engine.js — the real sealed-bid engine every BotArena screen is driven by.
// Rules, exactly: a duel is 30 delivery orders (size 1-5, ceiling 8-28 points),
// each bot starts each playing with 24 capacity units, cost is 3 points per unit,
// a hidden integer bid is valid only above cost, at or below the ceiling, with
// enough capacity left; the lowest valid bid wins, equal bids go to Seat A,
// the winner spends the capacity and earns bid minus cost, no valid bid means
// the order goes to nobody. The same 30 orders are played twice, seats swapped,
// capacity reset to 24; higher total wins, equal totals are a draw.
export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 'A';

export function hashSeedToInt(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededRandomFromSeed(seed) {
  let state = hashSeedToInt(seed) || 1;
  return function nextRandom01() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrdersFromSeed(seed) {
  const random01 = seededRandomFromSeed('orders:' + String(seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(random01() * 5),
      ceiling: 8 + Math.floor(random01() * 21),
    });
  }
  return orders;
}

export function isValidBid(bid, order, capacityLeft) {
  return (
    Number.isInteger(bid) &&
    bid > COST_PER_UNIT * order.size &&
    bid <= order.ceiling &&
    capacityLeft >= order.size
  );
}

export function resolveSealedBids(order, bidSeatA, bidSeatB, capacityA, capacityB) {
  const validA = isValidBid(bidSeatA, order, capacityA);
  const validB = isValidBid(bidSeatB, order, capacityB);
  let winnerSeat = null;
  let reason = 'no-valid-bid';
  if (validA && validB) {
    if (bidSeatA < bidSeatB) { winnerSeat = 'A'; reason = 'lowest-bid'; }
    else if (bidSeatB < bidSeatA) { winnerSeat = 'B'; reason = 'lowest-bid'; }
    else { winnerSeat = TIE_PRIORITY_SEAT; reason = 'tie-seat-a-priority'; }
  } else if (validA) { winnerSeat = 'A'; reason = 'only-valid-bid'; }
  else if (validB) { winnerSeat = 'B'; reason = 'only-valid-bid'; }
  const winningBid = winnerSeat === 'A' ? bidSeatA : winnerSeat === 'B' ? bidSeatB : null;
  const profit = winningBid === null ? 0 : winningBid - COST_PER_UNIT * order.size;
  return { validA, validB, winnerSeat, winningBid, profit, reason };
}

export function visibleStateForBot(context) {
  // Everything a bot may see: the order, the ceiling, its own capacity.
  // The opponent's bid and capacity stay hidden, as the rules require.
  return {
    seed: context.seed,
    playing: context.playing,
    seat: context.seat,
    orderIndex: context.order.index,
    ordersLeft: ORDERS_PER_DUEL - context.order.index + 1,
    order: { size: context.order.size, ceiling: context.order.ceiling },
    costPerUnit: COST_PER_UNIT,
    cost: COST_PER_UNIT * context.order.size,
    capacityLeft: context.capacityLeft,
    startCapacity: START_CAPACITY,
    myScore: context.myScore,
    random01: seededRandomFromSeed(
      [context.seed, context.playing, context.order.index, context.botId].join(':'),
    )(),
  };
}

export function runOnePlaying(seed, orders, botSeatA, botSeatB, playing) {
  let capacityA = START_CAPACITY;
  let capacityB = START_CAPACITY;
  let scoreA = 0;
  let scoreB = 0;
  const events = [];
  for (const order of orders) {
    const bidA = botSeatA.bid(visibleStateForBot({
      seed, playing, seat: 'A', order, capacityLeft: capacityA, myScore: scoreA, botId: botSeatA.id,
    }));
    const bidB = botSeatB.bid(visibleStateForBot({
      seed, playing, seat: 'B', order, capacityLeft: capacityB, myScore: scoreB, botId: botSeatB.id,
    }));
    const resolved = resolveSealedBids(order, bidA, bidB, capacityA, capacityB);
    if (resolved.winnerSeat === 'A') { capacityA -= order.size; scoreA += resolved.profit; }
    if (resolved.winnerSeat === 'B') { capacityB -= order.size; scoreB += resolved.profit; }
    events.push({
      playing,
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: COST_PER_UNIT * order.size,
      seatA: { botId: botSeatA.id, bid: bidA ?? null, valid: resolved.validA, capacityLeft: capacityA, score: scoreA },
      seatB: { botId: botSeatB.id, bid: bidB ?? null, valid: resolved.validB, capacityLeft: capacityB, score: scoreB },
      winnerSeat: resolved.winnerSeat,
      winnerBotId: resolved.winnerSeat === 'A' ? botSeatA.id : resolved.winnerSeat === 'B' ? botSeatB.id : null,
      winningBid: resolved.winningBid,
      profit: resolved.profit,
      reason: resolved.reason,
    });
  }
  return { playing, seatAId: botSeatA.id, seatBId: botSeatB.id, scoreA, scoreB, capacityA, capacityB, events };
}

export function runSealedBidDuel(seed, botA, botB) {
  const orders = generateOrdersFromSeed(seed);
  const first = runOnePlaying(seed, orders, botA, botB, 1);
  const second = runOnePlaying(seed, orders, botB, botA, 2); // seats swapped, capacity reset
  const totalA = first.scoreA + second.scoreB;
  const totalB = first.scoreB + second.scoreA;
  return {
    format: 'botarena-duel/1',
    seed: String(seed),
    botA: { id: botA.id, name: botA.name },
    botB: { id: botB.id, name: botB.name },
    rules: {
      orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT, tiePrioritySeat: TIE_PRIORITY_SEAT, playings: 2,
    },
    orders,
    playings: [first, second],
    events: [...first.events, ...second.events],
    totalA,
    totalB,
    winnerBotId: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null,
    isDraw: totalA === totalB,
  };
}

export function explainOrderOutcome(event, nameOfBot) {
  const a = nameOfBot(event.seatA.botId);
  const b = nameOfBot(event.seatB.botId);
  const bidText = (side) => (side.bid === null ? 'passed' : 'bid ' + side.bid + (side.valid ? '' : ' (invalid)'));
  if (event.winnerSeat === null) {
    return 'No valid bid — order unfilled. ' + a + ' ' + bidText(event.seatA) + ', ' + b + ' ' +
      bidText(event.seatB) + '; cost is ' + event.cost + ', ceiling ' + event.ceiling + '.';
  }
  const winner = nameOfBot(event.winnerBotId);
  const loser = event.winnerSeat === 'A' ? b : a;
  const loserSide = event.winnerSeat === 'A' ? event.seatB : event.seatA;
  if (event.reason === 'tie-seat-a-priority') {
    return 'Equal bids ' + event.winningBid + ' — Seat A priority decides: ' + winner +
      ' wins, +' + event.profit + ' profit (bid ' + event.winningBid + ' − cost ' + event.cost + ').';
  }
  if (event.reason === 'only-valid-bid') {
    return winner + ' bid ' + event.winningBid + ', the only valid bid (' + loser + ' ' +
      bidText(loserSide) + ') — wins, +' + event.profit + ' profit.';
  }
  return winner + ' bid ' + event.winningBid + ' < ' + loser + ' ' + loserSide.bid +
    ' — lowest valid bid wins, +' + event.profit + ' profit (bid − cost ' + event.cost + ').';
}
