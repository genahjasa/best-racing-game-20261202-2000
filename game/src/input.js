// Keyboard and pointer input: which way the player steers and pedals, and the one-shot
// actions (confirm, restart, pause) the screens listen for.
export const ACTION_CONFIRM = 1;
export const ACTION_RESTART = 2;
export const ACTION_PAUSE = 4;

/**
 * Read the keyboard into a live input object. Arrow keys and WASD drive; Enter or Space
 * confirms; R restarts; P or Escape pauses; a click or tap on the canvas confirms too.
 */
export function createInput(canvas) {
  const held = new Set();
  let actions = 0;

  function keyOf(event) {
    return event.key.length === 1 ? event.key.toLowerCase() : event.key;
  }

  function onKeyDown(event) {
    const key = keyOf(event);
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (event.repeat) return;
    held.add(key);
    if (key === 'enter' || key === ' ') actions |= ACTION_CONFIRM;
    if (key === 'r') actions |= ACTION_RESTART;
    if (key === 'p' || key === 'escape') actions |= ACTION_PAUSE;
  }

  function onKeyUp(event) {
    held.delete(keyOf(event));
  }

  function onPointerDown() {
    actions |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  return {
    /** -1 (left) .. 1 (right) from the keys held now. */
    steer() {
      const left = held.has('arrowleft') || held.has('a') ? 1 : 0;
      const right = held.has('arrowright') || held.has('d') ? 1 : 0;
      return right - left;
    },
    /** True while the player holds the accelerator. */
    throttle() {
      return held.has('arrowup') || held.has('w');
    },
    /** True while the player holds the brake. */
    brake() {
      return held.has('arrowdown') || held.has('s');
    },
    /** The actions pressed since the last call; reading them clears them. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
