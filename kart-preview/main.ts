// main.ts — hand the game in: copy game/ and screenshots/ to the output
// directory and write dossier.json with the kit's buildDossier, byte for byte
// reproducible across runs (sorted paths, no clocks, no randomness).
import { cpSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(output, { recursive: true });

for (const part of ['game', 'screenshots']) {
  const from = join(here, part);
  if (!existsSync(from)) throw new Error('missing ' + part + '/ in the entry');
  cpSync(from, join(output, part), { recursive: true, dereference: false });
}

const dossier = buildDossier(output, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(output, 'dossier.json'), dossier);
console.log('Snowfield Ice GP: game, screenshots and dossier.json written to ' + output);
