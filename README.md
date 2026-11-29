# Emberreach

Emberreach is a first-person voxel ascent built as a static browser game. Climb
the reach, mine cinder for hearthstones, build warm chains to the signal spires,
and light all three before the Gloam reaches you.

## Play

With Node 22 or newer, serve the game locally:

```sh
node serve.ts
```

Open `http://127.0.0.1:8080/`.

**Controls:** WASD to walk, Space to jump, Shift to run, left click to mine,
right click to place, 1-4 or the mouse wheel to change block, Escape to pause,
and R to restart.

## Submission build

The game has no build step. Generate the submission dossier with:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

On Windows PowerShell, set the output directory with:

```powershell
$env:MAKEFUN_OUTPUT_DIR='out'
node main.ts
```