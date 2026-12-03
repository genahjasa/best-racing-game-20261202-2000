// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, countdown, racing, paused and finished.
//
// ?seed=N fixes the rivals' wobble. ?shot=start|play|race|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRace, formatTime, playerPlace, SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_RACING, SCREEN_TITLE, startCountdown, stepRace } from './race.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  race.screen = scene.screen;
  let painted = 0;
  function paint() {
    renderer.draw(race, 1 / 60);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let best = readBest();
  if (best > 0) race.bestLapMs = best;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && (race.screen === SCREEN_RACING || race.screen === SCREEN_FINISHED || race.screen === SCREEN_PAUSED)) {
      startCountdown(race);
      announce('Race restarted. Lights in 3, 2, 1.');
    } else if (actions & ACTION_CONFIRM && race.screen === SCREEN_TITLE) {
      startCountdown(race);
      announce('Lights out in 3, 2, 1.');
    } else if (actions & ACTION_CONFIRM && race.screen === SCREEN_FINISHED) {
      startCountdown(race);
      announce('Lights out in 3, 2, 1.');
    } else if (actions & ACTION_PAUSE && race.screen === SCREEN_RACING) {
      race.screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && race.screen === SCREEN_PAUSED) {
      race.screen = SCREEN_RACING;
      announce('Racing.');
    }
  }

  function step() {
    if (race.screen === SCREEN_RACING) {
      const finished = stepRace(race, {
        steer: input.steer(),
        throttle: input.throttle(),
        brake: input.brake(),
      }, STEP);
      if (finished) {
        if (race.bestLapMs !== null && (best === 0 || race.bestLapMs < best)) {
          best = race.bestLapMs;
          saveBest(best);
        }
        announce(`Finished ${playerPlace(race) === 1 ? 'first' : `in place ${playerPlace(race)}`}. Best lap ${formatTime(race.bestLapMs)}.`);
      }
    } else if (race.screen === SCREEN_COUNTDOWN) {
      stepRace(race, { steer: 0, throttle: false, brake: false }, STEP);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (race.screen === SCREEN_RACING || race.screen === SCREEN_COUNTDOWN)) {
      step();
      accumulator -= STEP;
    }
    if (race.screen === SCREEN_TITLE || race.screen === SCREEN_PAUSED || race.screen === SCREEN_FINISHED) accumulator = 0;
    renderer.draw(race, Math.min(0.05, accumulator + STEP));
  }

  // Leaving the tab pauses a running race rather than letting rivals drive off unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && race.screen === SCREEN_RACING) {
      race.screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sunset Ridge GP. Press Enter or click to race. Arrow keys or WASD to drive.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
