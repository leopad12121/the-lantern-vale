// The Lantern Vale hand-in (Node 22, standard library only). The game is
// the game/ folder beside this file: plain static files a desktop browser
// loads offline, no library and no network request. This program copies
// game/ and screenshots/ to /output and writes /output/dossier.json with
// the vendored make.fun library, exactly as the bounty asks.
//
// Serve the game locally with `node serve.ts`, then open
// http://localhost:8080. Outside the grader's container,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The gate's own caps, so a local run refuses what the scorer would refuse:
// at most 4 screenshots of 256 KiB, game/ within 993 entries and 48 MiB,
// paths within 1000 bytes, dossier text within 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots')).filter((name) => !name.startsWith('.'));
  console.log(`The Lantern Vale: game/, ${shots.length} screenshots and dossier.json (${dossier.length} bytes) written to ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`dossier refused: ${err.message}`);
  console.error(refusalHints(out));
  process.exit(1);
}

// Name the usual culprits when the dossier builder refuses: an oversized
// screenshot, a missing index.html, a game tree past its caps.
function refusalHints(root: string): string {
  const lines: string[] = [];
  const shotsDir = join(root, 'screenshots');
  if (existsSync(shotsDir)) {
    for (const name of readdirSync(shotsDir)) {
      const path = join(shotsDir, name);
      const stat = lstatSync(path);
      if (stat.isFile() && stat.size > caps.screenshots.max_bytes) {
        lines.push(`  screenshots/${name} is ${stat.size} bytes, over the ${caps.screenshots.max_bytes} cap`);
      }
    }
  }
  if (!existsSync(join(root, 'game', 'index.html'))) {
    lines.push('  game/index.html is missing');
  }
  const dossierPath = join(root, 'dossier.json');
  if (existsSync(dossierPath)) {
    const fd = openSync(dossierPath, 'r');
    const head = Buffer.alloc(64);
    readSync(fd, head, 0, 64, 0);
    closeSync(fd);
    if (head.length > DOSSIER_MAX_BYTES) lines.push('  dossier.json is over its byte cap');
  }
  return lines.length ? `Likely causes:\n${lines.join('\n')}` : 'No local hint; check the caps in main.ts.';
}
