// Boot and the one loop. The page fixes a random reach for the title, then the loop turns mouse
// motion into looking, reads the held controls, advances the game in fixed 1/60 s steps, and paints
// the result. Modes are routed here: title, play, paused, won, lost, with pointer lock taken and
// released at the edges.
//
// ?seed=N fixes the reach. ?shot=title|ascent|warmth|gloam (with &seed=N) stages that scene instead
// of running the loop, paints it twice, and sets window.__shotReady for the screenshot tool.
import { BEST_KEY, SIGNALS, STEP } from './config.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createGame, MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { createHud } from './hud.js';
import { createRenderer } from './gl.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.12;
const clamp01 = (value) => Math.max(0, Math.min(1, value));
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 2 ** 31);

const canvas = document.getElementById('game');
const audio = createAudio();
const game = createGame({ seed, audio });
let renderer = null;
try {
  renderer = createRenderer(canvas);
} catch (error) {
  canvas.classList.add('is-hidden');
  document.getElementById('unsupported').classList.remove('is-hidden');
  console.error(error);
}
const input = createInput(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

let best = readBest();
let winRecorded = false;
let pausedAt = 0;

const hud = createHud(game, {
  onStart: () => beginRun(),
  onResume: () => resumeRun(),
  onRestart: () => beginRun(true),
});

function beginRun(forceNew = false) {
  audio.unlock();
  audio.start();
  if (forceNew || game.run.mode !== MODE_TITLE) game.restart();
  else game.start();
  winRecorded = false;
  input.requestLock();
  canvas.focus();
}

function resumeRun() {
  if (game.run.mode !== MODE_PAUSED) return;
  audio.unlock();
  audio.ui();
  game.resume();
  input.requestLock();
}

input.onLockChange((locked) => {
  if (!locked && game.run.mode === MODE_PLAY) {
    game.pause();
    pausedAt = performance.now();
  }
});

if (renderer && shotName) {
  stageShot(shotName, game, seed);
  hud.update({ best });
  let painted = 0;
  function paint() {
    renderer.draw(game, game.consumeDirty(), performance.now() / 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
} else if (renderer) {
  let last = performance.now();
  let accumulator = 0;
  let endingHandled = false;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    accumulator += dt;

    const action = input.takeAction();
    const mode = game.run.mode;

    if (action & ACTION_RESTART) {
      if (mode !== MODE_TITLE) beginRun(true);
      else beginRun();
    }
    if (action & ACTION_PAUSE) {
      if (mode === MODE_PLAY) {
        game.pause();
        input.releaseLock();
        pausedAt = now;
      } else if (mode === MODE_PAUSED && now - pausedAt > 350) {
        // Escape both leaves pointer lock and arrives as this action; do not unpause on the same press.
        resumeRun();
      }
    }
    if (action & ACTION_CONFIRM) {
      if (mode === MODE_TITLE) beginRun();
      else if (mode === MODE_WON || mode === MODE_LOST) beginRun(true);
      else if (mode === MODE_PAUSED) resumeRun();
    }

    if (game.run.mode === MODE_PLAY) {
      const look = input.takeLook();
      if (look.x !== 0 || look.y !== 0) game.look(look.x, look.y);
      const wheel = input.takeWheel();
      if (wheel !== 0) game.run.slot = (game.run.slot + wheel + 4) % 4;
      const slot = input.takeSlot();
      if (slot >= 0) game.run.slot = slot;
    } else if (game.run.mode === MODE_TITLE && !shotName) {
      // A slow drift of the head keeps the title vista alive without taking control away.
      game.player.yaw = 0.58 + Math.sin(now / 9000) * 0.06;
      input.takeLook();
    } else {
      input.takeLook();
    }

    while (accumulator >= STEP) {
      game.step(STEP, {
        forward: game.run.mode === MODE_PLAY ? input.forward() : 0,
        strafe: game.run.mode === MODE_PLAY ? input.strafe() : 0,
        jump: game.run.mode === MODE_PLAY ? input.jump() : false,
        sprint: game.run.mode === MODE_PLAY ? input.sprint() : false,
        dig: game.run.mode === MODE_PLAY ? input.digHeld() : false,
        place: game.run.mode === MODE_PLAY ? input.placeHeld() : false,
      });
      accumulator -= STEP;
    }

    if ((game.run.mode === MODE_WON || game.run.mode === MODE_LOST) && !endingHandled) {
      endingHandled = true;
      input.releaseLock();
      if (game.run.mode === MODE_WON && !winRecorded) {
        winRecorded = true;
        if (best === 0 || game.run.time < best) {
          best = Math.floor(game.run.time);
          try {
            window.localStorage.setItem(BEST_KEY, String(best));
          } catch {
            // Storage can be off: this climb's best then lasts the visit.
          }
        }
      }
    }
    if (game.run.mode === MODE_PLAY) endingHandled = false;

    // The score follows the run: ducked when paused, silent on the end cards, tighter as the
    // Gloam closes in or another signal takes light.
    audio.setScene(game.run.mode);
    const gap = game.player.y - game.run.tide;
    audio.setTension(Math.max(game.run.lit / SIGNALS, clamp01((10 - gap) / 9)));

    renderer.draw(game, game.consumeDirty(), now / 1000);
    hud.update({ best });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.run.mode === MODE_PLAY) {
      game.pause();
      input.releaseLock();
    }
  });

  hud.update({ best });
  requestAnimationFrame(frame);
}

// A small handle for the shots tool and for looking at a run while building it.
window.__emberreach = { game, renderer, input, audio };
