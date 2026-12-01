// Emberfall — the entry point the make.fun grader runs with `node main.ts`.
//
// It gathers everything the judge needs into one output folder: the game
// itself, its screenshots, and the dossier summary describing the entry.
// The output folder comes from MAKEFUN_OUTPUT_DIR and falls back to /output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// The folder this file lives in: game/ and screenshots/ sit beside it.
const sourceDir = fileURLToPath(new URL('.', import.meta.url));
const targetDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Stage the deliverable first, then let the dossier builder measure it.
mkdirSync(targetDir, { recursive: true });
cpSync(join(sourceDir, 'game'), join(targetDir, 'game'), { recursive: true });
const shotsDir = join(sourceDir, 'screenshots');
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(targetDir, 'screenshots'), { recursive: true });
}

// The judge's limits for one entry, in bytes and counts.
const entryLimits: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const summary = buildDossier(targetDir, entryLimits);
  const dossierPath = join(targetDir, 'dossier.json');
  writeFileSync(dossierPath, summary);
  console.log(`dossier written: ${dossierPath}`);
} catch (err) {
  if (err instanceof DossierError) {
    // A refusal is a verdict about the entry, not a crash: report it and
    // stop with a failing exit code so the problem is visible immediately.
    console.error(`dossier refused: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
