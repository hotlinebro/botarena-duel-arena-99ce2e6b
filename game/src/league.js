// league.js — round-robin leaderboard and bot version comparison.
// Every number here comes from runSealedBidDuel on stated seeds; nothing is
// hard-coded. League points: 3 per win, 1 per draw, 0 per loss.
import { runSealedBidDuel } from './duel-engine.js';

export const LEAGUE_SEEDS = ['league-1', 'league-2', 'league-3', 'league-4', 'league-5', 'league-6', 'league-7', 'league-8'];
export const COMPARE_SEEDS = ['compare-1', 'compare-2', 'compare-3', 'compare-4', 'compare-5', 'compare-6'];

export function runRoundRobinLeaderboard(bots, seeds = LEAGUE_SEEDS) {
  const rows = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, leaguePoints: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const headToHead = new Map(); // "aId>bId" -> { wins, draws, losses } from aId's view
  const recordPair = (aId, bId, aWon, draw) => {
    const key = aId + '>' + bId;
    const cell = headToHead.get(key) ?? { wins: 0, draws: 0, losses: 0 };
    if (draw) cell.draws++; else if (aWon) cell.wins++; else cell.losses++;
    headToHead.set(key, cell);
  };
  let duelsPlayed = 0;
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        // Each pair in both seat orders; each duel itself plays the 30 orders
        // twice with seats swapped, so Seat A tie priority is shared fairly.
        for (const [botA, botB] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const duel = runSealedBidDuel(seed, botA, botB);
          duelsPlayed++;
          const rowA = rows.get(botA.id);
          const rowB = rows.get(botB.id);
          rowA.played++; rowB.played++;
          rowA.scoreFor += duel.totalA; rowA.scoreAgainst += duel.totalB;
          rowB.scoreFor += duel.totalB; rowB.scoreAgainst += duel.totalA;
          if (duel.isDraw) {
            rowA.draws++; rowB.draws++; rowA.leaguePoints += 1; rowB.leaguePoints += 1;
          } else if (duel.winnerBotId === botA.id) {
            rowA.wins++; rowB.losses++; rowA.leaguePoints += 3;
          } else {
            rowB.wins++; rowA.losses++; rowB.leaguePoints += 3;
          }
          recordPair(botA.id, botB.id, duel.winnerBotId === botA.id, duel.isDraw);
          recordPair(botB.id, botA.id, duel.winnerBotId === botB.id, duel.isDraw);
        }
      }
    }
  }
  const table = [...rows.values()]
    .map((row) => ({ ...row, avgScore: row.scoreFor / row.played, scoreDiff: row.scoreFor - row.scoreAgainst }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints || y.scoreDiff - x.scoreDiff || y.avgScore - x.avgScore);
  return { table, headToHead, duelsPlayed, seeds };
}

export function compareBotVersions(versionX, versionY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;
  let draws = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let opponentScoreVsX = 0;
    let opponentScoreVsY = 0;
    for (const seed of seeds) {
      const duelX = runSealedBidDuel(seed, versionX, opponent);
      const duelY = runSealedBidDuel(seed, versionY, opponent);
      scoreX += duelX.totalA; opponentScoreVsX += duelX.totalB;
      scoreY += duelY.totalA; opponentScoreVsY += duelY.totalB;
      for (let k = 0; k < duelX.events.length; k++) {
        const before = duelX.events[k];
        const after = duelY.events[k];
        const beforeKey = (before.winnerBotId ?? 'nobody') + ':' + before.profit;
        const afterKey = (after.winnerBotId ?? 'nobody') + ':' + after.profit;
        if (beforeKey !== afterKey) {
          changedOrders.push({ opponent, seed, before, after });
        }
      }
    }
    totalX += scoreX; totalY += scoreY;
    if (scoreX > scoreY) winsX++; else if (scoreY > scoreX) winsY++; else draws++;
    perOpponent.push({
      opponent, scoreX, scoreY, delta: scoreY - scoreX,
      opponentScoreVsX, opponentScoreVsY, duels: seeds.length,
    });
  }
  return {
    versionX, versionY, opponents, seeds, perOpponent, changedOrders,
    totalX, totalY, totalDelta: totalY - totalX, winsX, winsY, draws,
  };
}
