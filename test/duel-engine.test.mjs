// BotArena engine tests: determinism, exact rules, league, version compare,
// and duel-log export/import round-trip. Run: node test/duel-engine.test.mjs
import assert from 'node:assert/strict';
import {
  generateOrdersFromSeed, resolveSealedBids, runSealedBidDuel,
} from '../game/src/duel-engine.js';
import { referenceBots, botById } from '../game/src/reference-bots.js';
import { hashDuelLog, exportDuelLogJson, importDuelLogJson } from '../game/src/duel-log.js';
import { runRoundRobinLeaderboard, compareBotVersions } from '../game/src/league.js';

let passed = 0;
const check = (label, fn) => { fn(); passed++; console.log('ok -', label); };

check('30 orders, sizes 1-5, ceilings 8-28', () => {
  for (const seed of ['a', 'arena-7', 'league-3', 42]) {
    const orders = generateOrdersFromSeed(seed);
    assert.equal(orders.length, 30);
    for (const order of orders) {
      assert.ok(order.size >= 1 && order.size <= 5);
      assert.ok(order.ceiling >= 8 && order.ceiling <= 28);
    }
  }
});

check('determinism: same seed + bots = identical log and hash', () => {
  const one = runSealedBidDuel('arena-7', botById('taktik-v2'), botById('marge'));
  const two = runSealedBidDuel('arena-7', botById('taktik-v2'), botById('marge'));
  assert.deepEqual(one, two);
  assert.equal(hashDuelLog(one), hashDuelLog(two));
  const other = runSealedBidDuel('arena-8', botById('taktik-v2'), botById('marge'));
  assert.notEqual(hashDuelLog(one), hashDuelLog(other));
});

check('no valid bid -> order goes to nobody', () => {
  // size 5, ceiling 8: cost 15, no bid can be both above cost and <= ceiling.
  const r = resolveSealedBids({ size: 5, ceiling: 8 }, 16, 7, 24, 24);
  assert.equal(r.winnerSeat, null);
  assert.equal(r.profit, 0);
  const passes = resolveSealedBids({ size: 2, ceiling: 20 }, null, null, 24, 24);
  assert.equal(passes.winnerSeat, null);
});

check('tie -> Seat A priority; lowest valid bid wins; profit = bid - 3*size', () => {
  const tie = resolveSealedBids({ size: 3, ceiling: 28 }, 14, 14, 24, 24);
  assert.equal(tie.winnerSeat, 'A');
  assert.equal(tie.profit, 14 - 9);
  const low = resolveSealedBids({ size: 2, ceiling: 28 }, 17, 12, 24, 24);
  assert.equal(low.winnerSeat, 'B');
  assert.equal(low.profit, 12 - 6);
  const invalid = resolveSealedBids({ size: 2, ceiling: 28 }, 6, 20, 24, 24); // 6 is not above cost 6
  assert.equal(invalid.winnerSeat, 'B');
  const noCapacity = resolveSealedBids({ size: 5, ceiling: 28 }, 16, 20, 4, 24);
  assert.equal(noCapacity.winnerSeat, 'B');
});

check('seat swap: same 30 orders twice, capacity reset to 24', () => {
  const duel = runSealedBidDuel('swap-1', botById('sprint'), botById('marge'));
  assert.equal(duel.events.length, 60);
  assert.equal(duel.playings[0].seatAId, 'sprint');
  assert.equal(duel.playings[1].seatAId, 'marge');
  assert.deepEqual(
    duel.playings[0].events.map((e) => [e.size, e.ceiling]),
    duel.playings[1].events.map((e) => [e.size, e.ceiling]),
  );
  for (const playing of duel.playings) {
    let spentA = 0;
    let spentB = 0;
    for (const e of playing.events) {
      if (e.winnerSeat === 'A') spentA += e.size;
      if (e.winnerSeat === 'B') spentB += e.size;
      assert.ok(e.seatA.capacityLeft >= 0 && e.seatB.capacityLeft >= 0);
    }
    assert.equal(playing.capacityA, 24 - spentA);
    assert.equal(playing.capacityB, 24 - spentB);
  }
  assert.equal(duel.totalA, duel.playings[0].scoreA + duel.playings[1].scoreB);
  assert.equal(duel.totalB, duel.playings[0].scoreB + duel.playings[1].scoreA);
});

check('every built-in bot only ever bids valid or passes', () => {
  for (const a of referenceBots) {
    for (const b of referenceBots) {
      const duel = runSealedBidDuel('valid-1', a, b);
      for (const e of duel.events) {
        for (const side of [e.seatA, e.seatB]) {
          if (side.bid !== null) assert.ok(side.valid, a.id + ' vs ' + b.id + ' bid ' + side.bid);
        }
      }
    }
  }
});

check('leaderboard totals add up (3/1/0 league points)', () => {
  const { table, duelsPlayed } = runRoundRobinLeaderboard(referenceBots);
  assert.equal(table.length, referenceBots.length);
  const played = table.reduce((n, r) => n + r.played, 0);
  assert.equal(played, duelsPlayed * 2);
  for (const row of table) {
    assert.equal(row.played, row.wins + row.draws + row.losses);
    assert.equal(row.leaguePoints, row.wins * 3 + row.draws);
    assert.ok(row.avgScore > 0);
  }
  for (let i = 1; i < table.length; i++) {
    assert.ok(table[i - 1].leaguePoints >= table[i].leaguePoints);
  }
});

check('version comparison finds changed orders on same seeds', () => {
  const c = compareBotVersions(
    botById('taktik-v1'), botById('taktik-v2'),
    [botById('sprint'), botById('marge'), botById('zufall-fix')],
  );
  assert.equal(c.perOpponent.length, 3);
  assert.equal(c.totalDelta, c.totalY - c.totalX);
  assert.ok(c.changedOrders.length > 0);
});

check('export/import round-trip preserves log and hash', () => {
  const duel = runSealedBidDuel('arena-7', botById('taktik-v2'), botById('marge'));
  const imported = importDuelLogJson(exportDuelLogJson(duel));
  assert.equal(imported.logHash, hashDuelLog(duel));
  assert.equal(imported.totalA, duel.totalA);
  assert.throws(() => importDuelLogJson('{"format":"nope"}'));
});

console.log('\n' + passed + ' checks passed');
