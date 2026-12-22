// reference-bots.js — the bot interface and the deterministic built-in bots.
// A bot is a plain object { id, name, version, blurb, bid(state) } where
// bid(state) returns one hidden integer bid, or null to pass. The state holds
// only what the rules let a bot see: order size, price ceiling, own capacity.
export const botInterface = {
  signature: 'bid(state) -> integer bid | null (pass)',
  stateFields: [
    'order.size (1-5)', 'order.ceiling (8-28)', 'cost (3 x size)',
    'capacityLeft (own, starts 24)', 'ordersLeft', 'orderIndex',
    'playing (1 or 2)', 'seat (A or B)', 'myScore', 'seed', 'random01 (seeded)',
  ],
  validBid: 'integer, above cost, at or below ceiling, capacityLeft >= order.size',
};

export function clampBidToValid(state, wantedBid) {
  if (state.capacityLeft < state.order.size) return null;
  if (state.order.ceiling <= state.cost) return null;
  const bid = Math.round(wantedBid);
  return Math.min(state.order.ceiling, Math.max(state.cost + 1, bid));
}

export function sprintBot(state) {
  // Bids low to win volume: cost + 3, and skips 5-unit orders early so its
  // 24 capacity lasts beyond the opening rush.
  if (state.order.size >= 5 && state.ordersLeft > 8) return null;
  return clampBidToValid(state, state.cost + 3);
}

export function margeBot(state) {
  // Bids for margin: keeps about 55% of the headroom above cost.
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 3) return null;
  return clampBidToValid(state, state.cost + Math.ceil(headroom * 0.55));
}

export function taktikV1Bot(state) {
  // Adapts to remaining capacity and orders left, fixed reserve early on.
  const pressure = state.capacityLeft / Math.max(1, state.ordersLeft);
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 2) return null;
  if (pressure > 1.1) return clampBidToValid(state, state.cost + 2);
  if (pressure > 0.7) return clampBidToValid(state, state.cost + Math.ceil(headroom * 0.35));
  return state.order.size <= 2 ? clampBidToValid(state, state.cost + Math.ceil(headroom * 0.5)) : null;
}

export function taktikV2Bot(state) {
  // v2: demands real headroom, prices profit per capacity unit, and drops
  // its margin late so leftover capacity still converts into points.
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 3) return null;
  const late = state.ordersLeft <= 8;
  const bid = state.cost + Math.ceil(headroom * (late ? 0.2 : 0.42));
  if (!late && (bid - state.cost) / state.order.size < 1.2) return null;
  return clampBidToValid(state, bid);
}

export function zufallFixBot(state) {
  // Seeded pseudo-random margin: same seed, same bids, every replay.
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 1) return null;
  if (state.random01 < 0.12) return null;
  return clampBidToValid(state, state.cost + 1 + Math.floor(state.random01 * headroom));
}

export function sparfuchsBot(state) {
  // Only takes orders that pay at least 2 points per capacity unit.
  const headroom = state.order.ceiling - state.cost;
  const bid = state.cost + Math.ceil(headroom * 0.7);
  if ((bid - state.cost) / state.order.size < 2) return null;
  return clampBidToValid(state, bid);
}

export const referenceBots = [
  { id: 'sprint', name: 'Sprint', version: 'v1', color: '#ffb454', blurb: 'Bids low to win volume', bid: sprintBot },
  { id: 'marge', name: 'Marge', version: 'v1', color: '#4dd8ff', blurb: 'Bids for margin, keeps 55% headroom', bid: margeBot },
  { id: 'taktik-v1', name: 'Taktik', version: 'v1', color: '#9dff70', blurb: 'Adapts to capacity and orders left', bid: taktikV1Bot },
  { id: 'taktik-v2', name: 'Taktik', version: 'v2', color: '#3ee08a', blurb: 'Profit per unit, spends down late', bid: taktikV2Bot },
  { id: 'zufall-fix', name: 'Zufall-fix', version: 'v1', color: '#ff7ad9', blurb: 'Seeded pseudo-random margin', bid: zufallFixBot },
  { id: 'sparfuchs', name: 'Sparfuchs', version: 'v1', color: '#c9a7ff', blurb: 'Only 2+ profit per capacity unit', bid: sparfuchsBot },
];

export function botById(id) {
  return referenceBots.find((bot) => bot.id === id) ?? referenceBots[0];
}

export function botDisplayName(bot) {
  return bot.name + ' ' + bot.version;
}
