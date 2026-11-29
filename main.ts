// Tumble Yard's hand-in: copy game/ and screenshots/ next to this file
// into /output, and write /output/dossier.json with the kit's library.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Outside the grader MAKEFUN_OUTPUT_DIR stands in for /output. Node 22,
// standard library only, nothing installed, runs in under a second.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The caps the gate scores against (from the kit's RULES.txt): the
// dossier text is capped at 160 KiB, at most 4 screenshots of 256 KiB
// each, game/ at most 993 entries and 48 MiB. buildDossier enforces them
// and refuses with a DossierError naming the first thing over its cap.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: DOSSIER_MAX_IMAGES, max_bytes: DOSSIER_MAX_BYTES },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written:\n${refusalLines(out).join('\n')}`);
  console.error(`(buildDossier stopped at: ${err.message})`);
  process.exitCode = 1;
}

// Every refusal buildDossier would make, one line each: a cap with the
// path over it, or a rule a file breaks. Only the counts and the first
// bytes of each screenshot are read, so this stays fast.
function refusalLines(dir) {
  const lines = [];
  const n = (v) => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');

  let entries = 0;
  let bytes = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      entries++;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) bytes += lstatSync(p).size;
      else lines.push(`dossier: game/${e.name} is not a plain file`);
    }
  };
  try {
    walk(gameDir);
  } catch {
    lines.push('dossier: game/ is missing or not a directory');
  }
  if (entries > caps.game_max_files) {
    lines.push(`dossier cap: game/ has ${n(entries)} entries (max ${n(caps.game_max_files)})`);
  }
  if (bytes > caps.game_max_bytes) {
    lines.push(`dossier cap: game/ is ${n(bytes)} bytes (max ${n(caps.game_max_bytes)})`);
  }
  if (!existsSync(join(gameDir, 'index.html'))) {
    lines.push('dossier: game/index.html is missing');
  }

  try {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) lines.push('dossier: screenshots/ holds no image');
    if (shots.length > caps.screenshots.max) {
      lines.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(caps.screenshots.max)})`);
    }
    for (const name of shots) {
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > caps.screenshots.max_bytes) {
        lines.push(`dossier cap: screenshots/${name} is ${n(size)} bytes (max ${n(caps.screenshots.max_bytes)})`);
      }
    }
  } catch {
    lines.push('dossier: screenshots/ is missing or not a directory');
  }
  return lines.length ? lines : ['main.ts: buildDossier refused, but no refusal was found by this check'];
}
