// duel-log.js — deterministic duel-log hash plus JSON export and import.
// Same seed and same two bots always produce the same log and the same hash;
// the hash is shown on the arena and replay screens so anyone can verify it.
export function canonicalDuelLogText(duel) {
  const lines = [
    'botarena-duel/1',
    'seed=' + duel.seed,
    'botA=' + duel.botA.id,
    'botB=' + duel.botB.id,
    'orders=' + duel.orders.map((o) => o.size + '@' + o.ceiling).join(','),
  ];
  for (const event of duel.events) {
    lines.push([
      event.playing, event.orderIndex, event.size, event.ceiling,
      event.seatA.botId, event.seatA.bid ?? 'pass', event.seatA.capacityLeft, event.seatA.score,
      event.seatB.botId, event.seatB.bid ?? 'pass', event.seatB.capacityLeft, event.seatB.score,
      event.winnerBotId ?? 'nobody', event.profit,
    ].join('|'));
  }
  lines.push('totalA=' + duel.totalA, 'totalB=' + duel.totalB);
  return lines.join('\n');
}

export function hashDuelLog(duel) {
  const text = canonicalDuelLogText(duel);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619);
    h2 = Math.imul(h2 + code, 31) ^ (h1 >>> 13);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return (hex(h1) + hex(h2)).slice(0, 12);
}

export function exportDuelLogJson(duel) {
  return JSON.stringify({ ...duel, logHash: hashDuelLog(duel) }, null, 2);
}

export function importDuelLogJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || parsed.format !== 'botarena-duel/1') {
    throw new Error('Not a BotArena duel log (format must be botarena-duel/1).');
  }
  if (!Array.isArray(parsed.orders) || parsed.orders.length !== 30) {
    throw new Error('Duel log must hold exactly 30 orders.');
  }
  if (!Array.isArray(parsed.events) || parsed.events.length !== 60) {
    throw new Error('Duel log must hold 60 order events (30 orders, played twice).');
  }
  if (typeof parsed.seed !== 'string' || !parsed.botA?.id || !parsed.botB?.id) {
    throw new Error('Duel log is missing its seed or bot ids.');
  }
  const recomputed = hashDuelLog(parsed);
  if (parsed.logHash && parsed.logHash !== recomputed) {
    throw new Error('Log hash mismatch: file says ' + parsed.logHash + ', log hashes to ' + recomputed + '.');
  }
  return { ...parsed, logHash: recomputed };
}
