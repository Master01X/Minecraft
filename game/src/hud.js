// The interface: the run's numbers in the corners, the block belt, the aimed crosshair, a line of
// news, and the title, pause, win and lose cards. It reads the game state and touches the DOM;
// every rule lives in game.js.
import { BLOCKS, HOTBAR, HEARTH } from './blocks.js';
import { SIGNALS } from './config.js';
import { MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';

const SLOT_STYLE = { 4: 'ember', 5: 'brick', 6: 'lumen', 7: 'hearth' };
const TOAST_LINGER = 0.25;

export function formatClock(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function createHud(game, handlers) {
  const hud = document.getElementById('hud');
  const pips = [...document.querySelectorAll('#pips i')];
  const tideText = document.getElementById('tide');
  const tideValue = document.getElementById('tideValue');
  const hearthText = document.getElementById('hearths');
  const clockText = document.getElementById('clock');
  const bestText = document.getElementById('best');
  const toast = document.getElementById('toast');
  const warnTint = document.getElementById('warnTint');
  const titleBest = document.getElementById('titleBest');
  const objectiveText = document.getElementById('objectiveText');
  const screens = {
    title: document.getElementById('screen-title'),
    pause: document.getElementById('screen-pause'),
    won: document.getElementById('screen-won'),
    lost: document.getElementById('screen-lost'),
  };
  const wonLine = document.getElementById('wonLine');
  const wonStats = document.getElementById('wonStats');
  const lostTitle = document.getElementById('lostTitle');
  const lostLine = document.getElementById('lostLine');
  const lostStats = document.getElementById('lostStats');

  // Build the four slots of the belt.
  const belt = document.getElementById('belt');
  const slots = HOTBAR.map((id, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.innerHTML = `<span class="key">${index + 1}</span><span class="swatch ${SLOT_STYLE[id]}"></span><span class="name">${BLOCKS[id].name}</span><span class="count"></span>`;
    belt.appendChild(slot);
    return { element: slot, count: slot.querySelector('.count') };
  });

  document.getElementById('startButton').addEventListener('click', () => handlers.onStart());
  document.getElementById('resumeButton').addEventListener('click', () => handlers.onResume());
  document.getElementById('wonRestart').addEventListener('click', () => handlers.onRestart());
  document.getElementById('lostRestart').addEventListener('click', () => handlers.onRestart());
  screens.pause.addEventListener('click', (event) => {
    if (event.target === screens.pause || event.target.classList.contains('scrim') || event.target.classList.contains('card')) {
      handlers.onResume();
    }
  });

  let lastMode = null;
  const cache = {};

  function show(name) {
    for (const [key, element] of Object.entries(screens)) element.classList.toggle('is-hidden', key !== name);
  }

  function write(element, key, text) {
    if (cache[key] === text) return;
    cache[key] = text;
    element.textContent = text;
  }

  /** Paint one frame of interface from the game's state; `best` is the stored best climb in seconds. */
  function update({ best }) {
    const { run } = game;
    const mode = run.mode;
    hud.classList.toggle('is-hidden', mode !== MODE_PLAY && mode !== MODE_PAUSED);

    if (mode !== lastMode) {
      lastMode = mode;
      if (mode === MODE_PLAY) show(null);
      else if (mode === MODE_TITLE) show('title');
      else if (mode === MODE_PAUSED) show('pause');
      else if (mode === MODE_WON) {
        show('won');
        wonLine.textContent = `All three signals burn. The reach is yours in ${formatClock(run.time)}.`;
        wonStats.textContent = `${run.placed} blocks set · ${run.lit}/${SIGNALS} signals lit · ${run.crumbled} cold builds lost`;
      } else if (mode === MODE_LOST) {
        show('lost');
        lostTitle.textContent = run.ending || 'The climb ends';
        lostLine.textContent =
          run.ending === 'You fell into the dark'
            ? 'You stepped off the reach. The void keeps what it catches.'
            : 'The dark rose past your feet. What you built is still cooling below.';
        lostStats.textContent = `${formatClock(run.time)} survived · ${run.lit}/${SIGNALS} signals lit · ${run.placed} blocks set`;
      }
    }

    pips.forEach((pip, index) => pip.classList.toggle('lit', index < run.lit));

    const gap = game.player.y - run.tide;
    const tideDanger = gap < 7;
    write(tideValue, 'tide', run.tide.toFixed(1));
    tideText.classList.toggle('danger', tideDanger);
    warnTint.style.opacity = tideDanger ? String(Math.min(1, (7 - gap) / 7) * 0.8) : '0';

    write(hearthText, 'hearths', String(run.hearths));
    write(clockText, 'clock', formatClock(run.time));
    write(bestText, 'best', best > 0 ? formatClock(best) : '—');
    write(titleBest, 'titleBest', best > 0 ? `Best climb ${formatClock(best)}` : 'No climb recorded yet');
    write(objectiveText, 'objective', run.objective);

    slots.forEach((slot, index) => {
      const id = HOTBAR[index];
      slot.element.classList.toggle('selected', index === run.slot);
      slot.element.classList.toggle('empty', id === HEARTH && run.hearths <= 0);
      slot.count.textContent = id === HEARTH ? String(run.hearths) : '';
    });

    write(toast, 'toast', run.toast);
    toast.classList.toggle('on', run.toastLeft > TOAST_LINGER && run.toast.length > 0);
  }

  return { update };
}
