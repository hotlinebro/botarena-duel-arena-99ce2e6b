// BotArena entrypoint (Node 22, standard library only).
// Copies game/ and screenshots/ beside this file into /output and writes
// /output/dossier.json with the vendored make.fun library, unchanged.
// Local run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Self-check gate: refuse to hand in a broken entry. The arena page and its
// engine modules must exist beside this file, and exactly 4 screenshots
// (arena cover, replay, leaderboard, version comparison) must be present.
for (const required of [
  'game/index.html',
  'game/src/duel-engine.js',
  'game/src/reference-bots.js',
  'game/src/duel-log.js',
  'game/src/league.js',
  'game/src/arena-app.js',
]) {
  if (!existsSync(join(here, required))) {
    throw new Error('BotArena self-check failed: missing ' + required);
  }
}
const shotNames = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((name) => !name.startsWith('.')).sort()
  : [];
if (shotNames.length !== 4) {
  throw new Error('BotArena self-check failed: expected 4 screenshots, found ' + shotNames.length);
}

mkdirSync(out, { recursive: true });
// Clear the contents of /output, never the directory itself: the grader owns
// the directory and removing it can fail with EACCES on the second run.
for (const name of readdirSync(out)) {
  rmSync(join(out, name), { recursive: true, force: true });
}
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
console.log('BotArena: game/, screenshots/ (' + shotNames.join(', ') + ') and dossier.json written to ' + out);
