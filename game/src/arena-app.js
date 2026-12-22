// arena-app.js — BotArena screens, all driven by the real duel engine:
// renderArenaLiveDuel, renderReplayWithWhy, renderRoundRobinLeaderboard,
// renderVersionComparison and renderDeveloperPage. No hard-coded results:
// every bid, score, table and delta below is computed from a seed at load.
import { runSealedBidDuel, explainOrderOutcome, START_CAPACITY } from './duel-engine.js';
import { referenceBots, botById, botDisplayName, botInterface } from './reference-bots.js';
import { hashDuelLog, exportDuelLogJson, importDuelLogJson } from './duel-log.js';
import { runRoundRobinLeaderboard, compareBotVersions, LEAGUE_SEEDS, COMPARE_SEEDS } from './league.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('shot') || 'arena',
  botAId: params.get('a') || 'taktik-v1',
  botBId: params.get('b') || 'taktik-v2',
  seed: params.get('seed') || 'arena-1',
  step: Math.min(60, Math.max(1, Number(params.get('step')) || 18)),
  playing: false,
  timer: null,
  importedDuel: null,
  devMessage: '',
};
let duel = runSealedBidDuel(state.seed, botById(state.botAId), botById(state.botBId));
let leaderboardCache = null;
let compareCache = null;

const app = document.getElementById('app');
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const nameOf = (botId) => botDisplayName(botById(botId));
const colorOf = (botId) => botById(botId).color;

function rebuildDuel() {
  duel = runSealedBidDuel(state.seed, botById(state.botAId), botById(state.botBId));
  state.importedDuel = null;
}

function botOptions(selectedId) {
  return referenceBots.map((bot) =>
    '<option value="' + bot.id + '"' + (bot.id === selectedId ? ' selected' : '') + '>' +
    esc(botDisplayName(bot)) + ' — ' + esc(bot.blurb) + '</option>').join('');
}

function duelControlsHtml(showHash = true) {
  return '<div class="controls">' +
    '<label>Bot A</label><select id="sel-a">' + botOptions(state.botAId) + '</select>' +
    '<label>Bot B</label><select id="sel-b">' + botOptions(state.botBId) + '</select>' +
    '<label>Seed</label><input type="text" id="inp-seed" value="' + esc(state.seed) + '" size="12">' +
    '<button class="act primary" id="btn-run">Run duel</button>' +
    (showHash ? '<span class="seedhash">seed ' + esc(duel.seed) + ' · log #' + hashDuelLog(duel) + '</span>' : '') +
    '</div>';
}

function stepControlsHtml() {
  return '<div class="controls">' +
    '<button class="act" id="btn-back">◀ Step back</button>' +
    '<button class="act primary" id="btn-play">' + (state.playing ? '❚❚ Pause' : '▶ Play') + '</button>' +
    '<button class="act" id="btn-fwd">Step forward ▶</button>' +
    '<button class="act" id="btn-reset">Restart</button>' +
    '<label>Order ' + state.step + ' of 60 (30 orders × 2 playings, seats swapped)</label></div>';
}

function totalsUpTo(step) {
  let totalA = 0;
  let totalB = 0;
  for (let i = 0; i < step; i++) {
    const event = duel.events[i];
    if (event.winnerBotId === duel.botA.id) totalA += event.profit;
    if (event.winnerBotId === duel.botB.id) totalB += event.profit;
  }
  return { totalA, totalB };
}

function botPanelHtml(seat, event) {
  const side = seat === 'A' ? event.seatA : event.seatB;
  const bot = botById(side.botId);
  const totals = totalsUpTo(state.step);
  const total = side.botId === duel.botA.id ? totals.totalA : totals.totalB;
  const won = event.winnerSeat === seat;
  const bidHtml = side.bid === null
    ? '<span class="bid-chip">PASS</span>'
    : '<span class="bid-chip' + (won ? ' win' : side.valid ? '' : ' invalid') + '">bid ' + side.bid +
      (side.valid ? '' : ' invalid') + '</span>' +
      (won ? '<span class="profit-badge">+' + event.profit + ' profit</span>' : '');
  return '<section class="bot-panel' + (won ? ' winner' : '') + '">' +
    '<div class="seat-label">SEAT ' + seat + (seat === 'A' ? ' · TIE PRIORITY' : '') + '</div>' +
    '<div class="bot-name" style="color:' + bot.color + '">' + esc(botDisplayName(bot)) + '</div>' +
    '<div class="bot-blurb">' + esc(bot.blurb) + '</div>' +
    '<div class="score-row"><div class="score-num">' + total + '</div>' +
    '<div class="score-cap">points<br>so far</div></div>' +
    '<div class="cap-bar"><div class="cap-fill" style="width:' + (side.capacityLeft / START_CAPACITY * 100) +
    '%;background:' + bot.color + '"></div></div>' +
    '<div class="cap-text">Capacity left: ' + side.capacityLeft + ' / ' + START_CAPACITY + ' units</div>' +
    bidHtml + '</section>';
}

function historyStripHtml(playing) {
  const cells = duel.events.filter((e) => e.playing === playing).map((event) => {
    const globalIndex = (playing - 1) * 30 + event.orderIndex;
    let cls = 'cell';
    if (globalIndex <= state.step) {
      cls += event.winnerBotId === duel.botA.id ? ' done-a'
        : event.winnerBotId === duel.botB.id ? ' done-b' : ' done-none';
    }
    if (globalIndex === state.step) cls += ' current';
    return '<div class="' + cls + '">' + event.orderIndex + '</div>';
  }).join('');
  const seatNote = playing === 1
    ? nameOf(duel.botA.id) + ' in Seat A'
    : 'seats swapped: ' + nameOf(duel.botB.id) + ' in Seat A, capacity reset to 24';
  return '<div class="history-title">PLAYING ' + playing + ' — ' + esc(seatNote) +
    ' · orange = ' + esc(nameOf(duel.botA.id)) + ' won · blue = ' + esc(nameOf(duel.botB.id)) +
    ' won · grey = unfilled</div><div class="strip">' + cells + '</div>';
}

function orderCardHtml(event) {
  const verdict = event.winnerBotId === null
    ? 'UNFILLED — no valid bid'
    : esc(nameOf(event.winnerBotId)) + ' wins +' + event.profit;
  return '<section class="order-card">' +
    '<div class="order-title">PLAYING ' + event.playing + ' · ORDER ' + event.orderIndex + ' OF 30</div>' +
    '<div class="order-big">' + event.size + ' units</div>' +
    '<div class="order-sub">price ceiling ' + event.ceiling + ' pts · cost ' + event.cost +
    ' pts (3/unit)</div>' +
    '<div class="order-sub">valid bid: ' + (event.cost + 1) + '–' + event.ceiling + ' · lowest wins</div>' +
    '<div class="order-verdict">' + verdict + '</div></section>';
}

export function renderArenaLiveDuel() {
  const event = duel.events[state.step - 1];
  const finished = state.step === 60;
  app.innerHTML = duelControlsHtml() +
    '<div class="arena-grid">' + botPanelHtml('A', event) + orderCardHtml(event) + botPanelHtml('B', event) + '</div>' +
    '<div class="explain">Why: ' + esc(explainOrderOutcome(event, nameOf)) + '</div>' +
    (finished ? '<div class="final-banner">Final: ' + esc(nameOf(duel.botA.id)) + ' ' + duel.totalA +
      ' — ' + duel.totalB + ' ' + esc(nameOf(duel.botB.id)) + (duel.isDraw ? ' · DRAW' :
      ' · ' + esc(nameOf(duel.winnerBotId)) + ' wins the duel') + '</div>' : '') +
    '<div class="history">' + historyStripHtml(1) + historyStripHtml(2) + '</div>' +
    stepControlsHtml();
  wireDuelControls();
}

export function renderReplayWithWhy() {
  const event = duel.events[state.step - 1];
  const rows = duel.events.slice(Math.max(0, state.step - 2), state.step + 1).map((e) => {
    const mark = e === event ? ' style="background:#2a2108"' : '';
    return '<tr' + mark + '><td>P' + e.playing + ' #' + e.orderIndex + '</td><td>' + e.size +
      'u / ceil ' + e.ceiling + '</td><td>' + esc(nameOf(e.seatA.botId)) + ': ' +
      (e.seatA.bid ?? 'pass') + '</td><td>' + esc(nameOf(e.seatB.botId)) + ': ' + (e.seatB.bid ?? 'pass') +
      '</td><td>' + (e.winnerBotId ? esc(nameOf(e.winnerBotId)) + ' +' + e.profit : 'unfilled') +
      '</td><td>' + e.seatA.capacityLeft + ' / ' + e.seatB.capacityLeft + '</td></tr>';
  }).join('');
  app.innerHTML =
    '<div class="replay-head"><div><div class="lbl">Replay seed</div>' +
    '<div class="seedhash big">' + esc(duel.seed) + '</div></div>' +
    '<div><div class="lbl">Duel log hash (same seed + bots = same log)</div>' +
    '<div class="seedhash big">#' + hashDuelLog(duel) + '</div></div>' +
    '<div><div class="lbl">Final score</div><div class="seedhash big" style="color:#ffd98a">' +
    duel.totalA + ' — ' + duel.totalB + '</div></div></div>' +
    duelControlsHtml(false) +
    '<div class="arena-grid compact">' + botPanelHtml('A', event) + orderCardHtml(event) + botPanelHtml('B', event) + '</div>' +
    '<div class="explain">Order ' + event.orderIndex + ' (playing ' + event.playing + '): ' +
    esc(explainOrderOutcome(event, nameOf)) + '</div>' +
    '<table class="board compact" style="margin-top:10px"><tr><th>Order</th><th>Size / ceiling</th><th>Seat A bid</th>' +
    '<th>Seat B bid</th><th>Winner</th><th>Capacity A / B</th></tr>' + rows + '</table>' +
    stepControlsHtml();
  wireDuelControls();
}

export function renderRoundRobinLeaderboard() {
  leaderboardCache ??= runRoundRobinLeaderboard(referenceBots);
  const { table, headToHead, duelsPlayed } = leaderboardCache;
  const rows = table.map((row, i) =>
    '<tr' + (i === 0 ? ' class="first"' : '') + '><td>' + (i + 1) + '. <span class="dot" style="background:' +
    row.bot.color + '"></span><b>' + esc(botDisplayName(row.bot)) + '</b></td><td>' + row.played +
    '</td><td>' + row.wins + '</td><td>' + row.draws + '</td><td>' + row.losses + '</td><td><b>' +
    row.leaguePoints + '</b></td><td>' + row.avgScore.toFixed(1) + '</td><td>' +
    (row.scoreDiff >= 0 ? '+' : '') + row.scoreDiff + '</td></tr>').join('');
  const short = (bot) => bot.name.slice(0, 4) + (bot.version === 'v2' ? '2' : '');
  const matrixHead = '<tr><th>W–D–L vs</th>' + referenceBots.map((b) => '<th>' + short(b) + '</th>').join('') + '</tr>';
  const matrixRows = referenceBots.map((a) => '<tr><th style="color:' + a.color + '">' + short(a) + '</th>' +
    referenceBots.map((b) => {
      if (a.id === b.id) return '<td>—</td>';
      const cell = headToHead.get(a.id + '>' + b.id);
      return '<td>' + cell.wins + '–' + cell.draws + '–' + cell.losses + '</td>';
    }).join('') + '</tr>').join('');
  app.innerHTML = '<div class="two-col"><section><h2 style="margin:0 0 8px;font-size:26px">Leaderboard — round-robin, all built-in bots</h2>' +
    '<table class="board"><tr><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>' +
    '<th>League pts (3/1/0)</th><th>Avg score</th><th>Diff</th></tr>' + rows + '</table>' +
    '<p class="note">Each pair meets in both seat orders on ' + LEAGUE_SEEDS.length + ' seeds (' +
    LEAGUE_SEEDS.join(', ') + '); every duel plays its 30 orders twice with seats swapped. ' +
    duelsPlayed + ' duels computed live by the engine.</p></section>' +
    '<section class="panel"><h2>Head-to-head</h2><table class="matrix">' + matrixHead + matrixRows +
    '</table><p class="note">Read across: wins–draws–losses against each opponent.</p></section></div>';
}

export function renderVersionComparison() {
  compareCache ??= compareBotVersions(
    botById('taktik-v1'), botById('taktik-v2'),
    [botById('sprint'), botById('marge'), botById('zufall-fix')],
  );
  const c = compareCache;
  const rows = c.perOpponent.map((row) =>
    '<tr><td><span class="dot" style="background:' + row.opponent.color + '"></span><b>vs ' +
    esc(botDisplayName(row.opponent)) + '</b></td><td>' + row.scoreX + '</td><td>' + row.scoreY +
    '</td><td class="' + (row.delta >= 0 ? 'delta-pos' : 'delta-neg') + '">' +
    (row.delta >= 0 ? '+' : '') + row.delta + '</td><td>' + row.opponentScoreVsX + ' → ' +
    row.opponentScoreVsY + '</td></tr>').join('');
  const shownChanged = [];
  for (const opponent of c.opponents) {
    shownChanged.push(...c.changedOrders.filter((item) => item.opponent.id === opponent.id).slice(0, 2));
  }
  const changed = shownChanged.slice(0, 5).map((item) => {
    const fmt = (e) => (e.winnerBotId ? nameOf(e.winnerBotId) + ' +' + e.profit : 'unfilled');
    return '<li>vs ' + esc(botDisplayName(item.opponent)) + ', ' + esc(item.seed) + ', P' +
      item.before.playing + ' order ' + item.before.orderIndex + ' (' + item.before.size + 'u, ceiling ' +
      item.before.ceiling + '): with v1 ' + esc(fmt(item.before)) + ' → with v2 ' + esc(fmt(item.after)) + '</li>';
  }).join('');
  app.innerHTML = '<h2 style="margin:0 0 4px;font-size:26px">Version comparison — Taktik v1 vs Taktik v2, same 3 opponents, same seeds</h2>' +
    '<p class="note" style="margin:0 0 10px">Seeds: ' + COMPARE_SEEDS.join(', ') + ' · ' +
    (c.totalDelta >= 0 ? 'v2 scores <b class="delta-pos">+' + c.totalDelta + '</b> more than v1 overall'
      : 'v2 scores <b class="delta-neg">' + c.totalDelta + '</b> vs v1 overall') +
    ' (' + c.totalX + ' → ' + c.totalY + ' points) · ' + c.changedOrders.length +
    ' orders changed result between versions.</p>' +
    '<div class="two-col"><table class="board"><tr><th>Opponent</th><th>v1 score</th><th>v2 score</th>' +
    '<th>Delta</th><th>Opponent score</th></tr>' + rows + '</table>' +
    '<section class="panel"><h2>Orders where the result changed</h2><ul class="changed-list">' +
    changed + '</ul></section></div>' +
    '<div class="dev-strip"><div><div class="note">DEVELOPER</div><code>' + esc(botInterface.signature) +
    '</code><div class="note">state: ' + esc(botInterface.stateFields.join(' · ')) + '</div></div>' +
    '<button class="act" id="btn-export">Export duel log JSON</button>' +
    '<button class="act" id="btn-import">Import duel log JSON</button></div>';
  document.getElementById('btn-export').onclick = () => { state.screen = 'developer'; render(); };
  document.getElementById('btn-import').onclick = () => { state.screen = 'developer'; render(); };
}

export function renderDeveloperPage() {
  app.innerHTML = '<div class="two-col"><section class="panel"><h2>Developer — write a bot</h2>' +
    '<p class="note">A bot is a JavaScript function that receives the visible state and returns one ' +
    'hidden integer bid, or <code>null</code> to pass. Valid bid: ' + esc(botInterface.validBid) + '.</p>' +
    '<pre class="code">export const myBot = {\n  id: \'my-bot\', name: \'MyBot\', version: \'v1\',\n' +
    '  bid(state) {\n    // state.order.size, state.order.ceiling,\n' +
    '    // state.cost (= 3 x size), state.capacityLeft,\n' +
    '    // state.ordersLeft, state.random01 (seeded)\n' +
    '    if (state.capacityLeft &lt; state.order.size) return null;\n' +
    '    return state.cost + 2; // bid, or null to pass\n  },\n};</pre>' +
    '<p class="note">Add it to <code>referenceBots</code> in <code>game/src/reference-bots.js</code> and it ' +
    'appears in the arena, leaderboard and version comparison. Bots must be deterministic: use ' +
    '<code>state.random01</code>, never <code>Math.random()</code>.</p></section>' +
    '<section class="panel"><h2>Duel log — export / import JSON</h2>' +
    '<p class="note">Current duel: seed ' + esc(duel.seed) + ' · log #' + hashDuelLog(duel) + ' · ' +
    esc(nameOf(duel.botA.id)) + ' ' + duel.totalA + ' — ' + duel.totalB + ' ' + esc(nameOf(duel.botB.id)) + '</p>' +
    '<div class="controls"><button class="act primary" id="btn-export">Export duel log JSON</button>' +
    '<button class="act" id="btn-import">Import duel log JSON</button></div>' +
    '<textarea class="logbox" id="logbox" placeholder="Exported duel log JSON appears here; paste a log and press Import to replay it."></textarea>' +
    '<p class="note" id="dev-msg">' + esc(state.devMessage) + '</p></section></div>';
  const box = document.getElementById('logbox');
  document.getElementById('btn-export').onclick = () => {
    box.value = exportDuelLogJson(duel);
    state.devMessage = 'Exported ' + box.value.length + ' bytes; hash #' + hashDuelLog(duel) + ' verifies on import.';
    document.getElementById('dev-msg').textContent = state.devMessage;
  };
  document.getElementById('btn-import').onclick = () => {
    try {
      const imported = importDuelLogJson(box.value);
      duel = imported;
      state.seed = imported.seed;
      state.botAId = imported.botA.id;
      state.botBId = imported.botB.id;
      state.step = 1;
      state.screen = 'replay';
      render();
    } catch (err) {
      document.getElementById('dev-msg').textContent = 'Import failed: ' + err.message;
    }
  };
}

function stopPlaying() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

function wireDuelControls() {
  const run = document.getElementById('btn-run');
  if (run) run.onclick = () => {
    stopPlaying();
    state.botAId = document.getElementById('sel-a').value;
    state.botBId = document.getElementById('sel-b').value;
    state.seed = document.getElementById('inp-seed').value.trim() || 'arena-7';
    state.step = 1;
    rebuildDuel();
    render();
  };
  const back = document.getElementById('btn-back');
  if (back) back.onclick = () => { stopPlaying(); state.step = Math.max(1, state.step - 1); render(); };
  const fwd = document.getElementById('btn-fwd');
  if (fwd) fwd.onclick = () => { stopPlaying(); state.step = Math.min(60, state.step + 1); render(); };
  const reset = document.getElementById('btn-reset');
  if (reset) reset.onclick = () => { stopPlaying(); state.step = 1; render(); };
  const play = document.getElementById('btn-play');
  if (play) play.onclick = () => {
    if (state.playing) { stopPlaying(); render(); return; }
    state.playing = true;
    if (state.step >= 60) state.step = 1;
    render();
    state.timer = setInterval(() => {
      if (state.step >= 60) { stopPlaying(); render(); return; }
      state.step++;
      render();
    }, 900);
  };
}

const SCREENS = [
  ['arena', 'Arena', renderArenaLiveDuel],
  ['replay', 'Replay', renderReplayWithWhy],
  ['leaderboard', 'Leaderboard', renderRoundRobinLeaderboard],
  ['version', 'Version compare', renderVersionComparison],
  ['developer', 'Developer', renderDeveloperPage],
];

function render() {
  document.getElementById('tabs').innerHTML = SCREENS.map(([id, label]) =>
    '<button data-screen="' + id + '"' + (state.screen === id ? ' class="active"' : '') + '>' +
    label + '</button>').join('');
  for (const button of document.querySelectorAll('#tabs button')) {
    button.onclick = () => { stopPlaying(); state.screen = button.dataset.screen; render(); };
  }
  const screen = SCREENS.find(([id]) => id === state.screen) ?? SCREENS[0];
  screen[2]();
}

render();
