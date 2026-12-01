// Emberfall entrypoint: hands the game and its screenshots to the grader.
//
// Running `node main.ts` gathers everything the scorer reads into one
// directory: the playable game/ folder, the screenshots/ folder, and a
// dossier.json built from them. The output directory comes from
// MAKEFUN_OUTPUT_DIR and falls back to /output, which is where the
// grader looks. Locally, `MAKEFUN_OUTPUT_DIR=out node main.ts` does
// the same thing into out/.
//
// Node 22 standard library only, no build step, no network.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

// The folder this file lives in, and where the grader's output goes.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The dossier's limits, matching the competition's gate: the text budget
// in bytes, at most four screenshots of at most 256 KiB each, and the
// game tree's file count, total bytes and longest path.
const limits: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
const shotsDir = join(repoRoot, 'screenshots');
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outputDir, limits);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`dossier written: ${join(outputDir, 'dossier.json')}`);
} catch (error) {
  if (error instanceof DossierError) {
    // The entry is not shippable as it stands: say why, plainly, and
    // fail the run so the refusal is seen before anything is submitted.
    console.error(`dossier refused: ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
