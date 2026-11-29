// Keyboard and pointer-lock mouse. Held keys walk, sprint and jump; the mouse turns the head; the
// held buttons dig and place; digits and the wheel pick a belt slot. One-shot presses (start, pause,
// restart) are queued as flags and taken once by the loop, so nothing repeats while a key is down.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

export function createInput(canvas) {
  const held = new Set();
  let lookX = 0;
  let lookY = 0;
  let action = 0;
  let slot = -1;
  let wheel = 0;
  let digHeld = false;
  let placeHeld = false;
  let locked = false;
  let onLock = null;

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space' || event.code === 'Enter') {
      if (!event.repeat) action |= ACTION_CONFIRM;
      event.preventDefault();
    }
    if (event.code === 'Escape' && !event.repeat) action |= ACTION_PAUSE;
    if (event.code === 'KeyR' && !event.repeat) action |= ACTION_RESTART;
    if (/^Digit[1-4]$/.test(event.code)) slot = Number(event.code.slice(5)) - 1;
    held.add(event.code);
    if (event.code.startsWith('Arrow')) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => {
    held.clear();
    digHeld = false;
    placeHeld = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('mousedown', (event) => {
    if (!locked) return;
    if (event.button === 0) digHeld = true;
    if (event.button === 2) placeHeld = true;
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) digHeld = false;
    if (event.button === 2) placeHeld = false;
  });
  window.addEventListener('mousemove', (event) => {
    if (!locked) return;
    lookX += event.movementX;
    lookY += event.movementY;
  });
  window.addEventListener(
    'wheel',
    (event) => {
      if (!locked) return;
      wheel += event.deltaY > 0 ? 1 : -1;
      event.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) {
      digHeld = false;
      placeHeld = false;
    }
    if (onLock) onLock(locked);
  });

  /** Call from a real user gesture: the browser only grants pointer lock and audio from one. */
  function requestLock() {
    if (document.pointerLockElement === canvas || !canvas.requestPointerLock) return;
    // Chrome hands back a promise; a refused lock (no gesture) should not surface as a page error.
    const request = canvas.requestPointerLock();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  }

  function releaseLock() {
    if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
  }

  return {
    requestLock,
    releaseLock,
    isLocked: () => locked,
    onLockChange(handler) {
      onLock = handler;
    },
    /** Accumulated mouse motion since the last read, in pixels. */
    takeLook() {
      const taken = { x: lookX, y: lookY };
      lookX = 0;
      lookY = 0;
      return taken;
    },
    forward() {
      const ahead = held.has('KeyW') || held.has('ArrowUp') ? 1 : 0;
      const back = held.has('KeyS') || held.has('ArrowDown') ? 1 : 0;
      return ahead - back;
    },
    strafe() {
      const right = held.has('KeyD') || held.has('ArrowRight') ? 1 : 0;
      const left = held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0;
      return right - left;
    },
    jump() {
      return held.has('Space');
    },
    sprint() {
      return held.has('ShiftLeft') || held.has('ShiftRight');
    },
    digHeld: () => digHeld,
    placeHeld: () => placeHeld,
    takeSlot() {
      const taken = slot;
      slot = -1;
      return taken;
    },
    takeWheel() {
      const taken = wheel;
      wheel = 0;
      return taken;
    },
    takeAction() {
      const taken = action;
      action = 0;
      return taken;
    },
  };
}
