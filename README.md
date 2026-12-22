# botarena-duel-arena-99ce2e6b

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/hotlinebro/botarena-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/hotlinebro/botarena-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a replayable duel arena for autonomous bots: two bot strategies bid sealed on 30 delivery orders (size 1–5, price ceiling 8–28 points), each starting with 24 capacity units at a cost of 3 points per unit. The lowest valid bid wins (equal bids go to Seat A), the winner earns bid minus cost, and the same 30 orders are played twice with seats swapped. It ships a live arena with play/pause/step, a deterministic replay with a seed and duel-log hash, a round-robin leaderboard, a bot version comparison, and a developer page with the bot interface plus JSON export/import of a full duel log. No network requests, no build step, no external fonts or scripts.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Any static HTTP server pointed at `game/` works too. Tests: `node test/duel-engine.test.mjs`.

## Bot interface

A bot is a JavaScript function that receives the visible state and returns one hidden integer bid, or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  bid(state) {
    // state.order.size (1-5), state.order.ceiling (8-28)
    // state.cost (= 3 x size), state.capacityLeft (own, starts 24)
    // state.ordersLeft, state.orderIndex, state.playing, state.seat
    // state.myScore, state.seed, state.random01 (seeded, deterministic)
    if (state.capacityLeft < state.order.size) return null;
    return state.cost + 2; // bid, or null to pass
  },
};
```

A bid is valid only if it is an integer above cost, at or below the ceiling, and the bot has enough capacity left.

## Add a bot

Add your bot object to `referenceBots` in `game/src/reference-bots.js`. It then appears in the arena pickers, the round-robin leaderboard and the version comparison. Bots must be deterministic — use `state.random01`, never `Math.random()` — so the same seed and bots always produce the same duel log and hash.

Built-in bots: Sprint (bids low for volume), Marge (bids for margin), Taktik v1 and v2 (adaptive capacity play, two versions for comparison), Zufall-fix (seeded pseudo-random), Sparfuchs (only high profit per capacity unit).

## Layout

- `game/index.html` — the app shell and styles
- `game/src/duel-engine.js` — sealed-bid rules, order generation, duel runner
- `game/src/reference-bots.js` — bot interface and built-in bots
- `game/src/duel-log.js` — log hash, JSON export/import
- `game/src/league.js` — round-robin leaderboard, version comparison
- `game/src/arena-app.js` — arena, replay, leaderboard, version and developer screens
- `main.ts` — writes `game/`, `screenshots/` and `dossier.json` to `/output`

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
