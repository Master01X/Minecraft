// Emberreach's hand-in: a Node 22 program with the standard library only, as the bounty asks. It
// copies the game (static files, no build step) and its screenshots from beside this file to the
// output directory, then writes dossier.json with make.fun's own library from vendor/, whose bytes
// must stay untouched. Run it locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// or serve the game with `node serve.ts` and play it at http://localhost:8080.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DossierError, buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the scorer holds an entry to; buildDossier refuses anything past them, and so do we before
// handing it in. Text is capped at 160 KiB, screenshots at four of 256 KiB, game/ at 993 entries.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(output, { recursive: true });
for (const folder of ['game', 'screenshots']) {
  const target = join(output, folder);
  rmSync(target, { recursive: true, force: true });
  cpSync(join(root, folder), target, { recursive: true });
}

try {
  const dossier = buildDossier(output, caps);
  writeFileSync(join(output, 'dossier.json'), dossier);
  console.log(`wrote ${join(output, 'dossier.json')} (${Buffer.byteLength(dossier)} bytes)`);
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`dossier refused: ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
