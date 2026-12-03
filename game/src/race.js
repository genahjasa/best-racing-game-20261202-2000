// The race itself: the screens (title, countdown, racing, finished), the 3-2-1-GO,
// lap timing, the live positions, and the results table. The physics lives in cars.js;
// this file decides what a lap, a finish and a place mean.

import { COUNTDOWN_SECONDS, LAPS, STEP } from './config.js';
import { buildTrack } from './track.js';
import { aiDrive, autopilotDrive, createCar, raceDistance, rankCars, resolveCarCollisions, stepCar } from './cars.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACING = 'racing';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISHED = 'finished';

/** Where each car lines up on the grid, just past the start line, two by two. The front
 *  row sits further along the track than the back row; the player starts on pole. */
const GRID = [
  { ahead: 78, side: -34 },
  { ahead: 78, side: 34 },
  { ahead: 26, side: -34 },
  { ahead: 26, side: 34 },
];

/** A lap or race time in milliseconds, as m:ss.mmm. Never negative. */
export function formatTime(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '--:--.---';
  const clamped = Math.max(0, ms);
  const totalSeconds = clamped / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const millis = Math.floor(clamped % 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** 1st, 2nd, 3rd, 4th. */
export function ordinal(place) {
  return ['1st', '2nd', '3rd', '4th'][place - 1] ?? `${place}th`;
}

export function createRace(seedRandom) {
  const track = buildTrack();
  const random = seedRandom;
  const race = {
    track,
    screen: SCREEN_TITLE,
    cars: [],
    countdown: COUNTDOWN_SECONDS,
    raceTime: 0,
    lapStartMs: 0,
    lapTimesMs: [],
    bestLapMs: null,
    results: null,
    cameraShake: 0,
    message: '',
  };
  resetGrid(race, random);
  return race;
}

/** Put all four cars on the grid, facing up the start straight. */
export function resetGrid(race, random) {
  const { track } = race;
  race.cars = GRID.map((slot, index) => {
    const car = createCar(index, track, slot.ahead, slot.side);
    // Stagger the rivals' racing lines a little so the pack spreads from the start.
    car.lineOffset = [-30, 28, -8, 44][index] ?? 0;
    if (random) car.wobblePhase = random() * Math.PI * 2;
    return car;
  });
  race.countdown = COUNTDOWN_SECONDS;
  race.raceTime = 0;
  race.lapStartMs = 0;
  race.lapTimesMs = [];
  // The best lap is not cleared: it is the best over every race in this visit, and the
  // HUD keeps showing it until a faster lap beats it.
  race.results = null;
  race.message = '';
}

/** The player's car. */
export function playerCar(race) {
  return race.cars[0];
}

/** The live positions, first to last. */
export function positions(race) {
  return rankCars(race.cars, race.track);
}

/** The player's current place, 1 to 4. */
export function playerPlace(race) {
  return positions(race).indexOf(race.cars[0]) + 1;
}

/** The player's current lap time, in milliseconds. */
export function currentLapMs(race) {
  return race.raceTime * 1000 - race.lapStartMs;
}

/**
 * Watch a car cross the start line: progress wrapping from near the lap's end to near
 * its start, moving forward, is a lap. The first crossing after the lights is lap 2.
 */
function watchLapCrossing(race, car) {
  const total = race.track.totalLength;
  const crossed = car.prevProgress > total * 0.75 && car.progress < total * 0.25;
  const crossedBack = car.prevProgress < total * 0.25 && car.progress > total * 0.75;
  car.prevProgress = car.progress;
  if (!crossed && !crossedBack) return;
  if (crossedBack) {
    // Drove backwards over the line: undo the lap, never below lap 1.
    car.lap = Math.max(1, car.lap - 1);
    return;
  }
  car.lap += 1;
  if (car.index === 0) {
    const lapMs = race.raceTime * 1000 - race.lapStartMs;
    race.lapTimesMs.push(lapMs);
    if (race.bestLapMs === null || lapMs < race.bestLapMs) race.bestLapMs = lapMs;
    race.lapStartMs = race.raceTime * 1000;
    if (car.lap > LAPS) {
      car.finished = true;
      car.finishTimeMs = race.raceTime * 1000;
    }
  } else if (car.lap > LAPS && !car.finished) {
    car.finished = true;
    car.finishTimeMs = race.raceTime * 1000;
  }
}

/** A rubber band that keeps the field close: rivals gain a little when behind, lose a little when ahead. */
function rubberBand(race, car) {
  const gap = raceDistance(race.cars[0], race.track) - raceDistance(car, race.track);
  if (gap > 500) return 1.04;
  if (gap < -500) return 0.96;
  return 1.0;
}

/**
 * Advance the race one fixed step. `drive` is the player's input; during the countdown
 * and after the finish the cars hold still. Returns true when the race just finished.
 */
export function stepRace(race, drive, dt) {
  if (race.screen === SCREEN_COUNTDOWN) {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.screen = SCREEN_RACING;
      race.lapStartMs = 0;
      race.raceTime = 0;
    }
    return false;
  }
  if (race.screen !== SCREEN_RACING) return false;

  race.raceTime += dt;
  const player = race.cars[0];
  stepCar(player, drive, race.track, dt);
  for (let i = 1; i < race.cars.length; i += 1) {
    const rival = race.cars[i];
    stepCar(rival, aiDrive(rival, race.track, race.raceTime, rubberBand(race, rival)), race.track, dt);
  }
  resolveCarCollisions(race.cars);
  for (const car of race.cars) watchLapCrossing(race, car);
  if (player.offTrack) race.cameraShake = Math.min(6, race.cameraShake + 1);
  else race.cameraShake = Math.max(0, race.cameraShake - 0.4);

  if (player.finished) {
    finishRace(race);
    return true;
  }
  return false;
}

/** Build the results table once the player crosses the line. Gaps are behind the winner. */
export function finishRace(race) {
  const order = positions(race);
  const playerTime = race.cars[0].finishTimeMs ?? race.raceTime * 1000;
  // The winner is the first finisher; every gap counts back from its time.
  const winnerTime = order[0].finishTimeMs ?? playerTime;
  race.results = order.map((car, index) => {
    let gap = null;
    if (index > 0) {
      if (car.finished && car.finishTimeMs !== null) gap = car.finishTimeMs - winnerTime;
      else {
        // Still on track: its finish is the player's finish plus the time left to cover.
        const remaining = (LAPS - car.lap + 1) * race.track.totalLength - car.progress;
        gap = (playerTime + (Math.max(0, remaining) / Math.max(120, car.speed)) * 1000) - winnerTime;
      }
    }
    return {
      place: index + 1,
      name: car.name,
      color: car.color,
      timeMs: car.finished ? car.finishTimeMs : null,
      gapMs: gap,
      bestLapMs: car.index === 0 ? race.bestLapMs : null,
    };
  });
  race.screen = SCREEN_FINISHED;
}

/** Start the countdown from the title or results screen. */
export function startCountdown(race) {
  resetGrid(race, null);
  race.screen = SCREEN_COUNTDOWN;
}

/** The race state the screenshots stage from: run the countdown, then drive with the autopilot. */
export function driveAutopilot(race, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (race.screen === SCREEN_FINISHED) break;
    const player = race.cars[0];
    stepRace(race, autopilotDrive(player, race.track, race.raceTime), STEP);
  }
}
