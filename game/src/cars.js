// The cars: one physics step for a driven car, the rivals' racing line, and the
// autopilot that drives the player in the screenshot scenes.

import { CAR, DRIVERS, STEP } from './config.js';
import { nearestOnTrack, pointAt, wrapDistance, maxCurvatureAhead } from './track.js';

/** Normalise an angle to (-PI, PI]. */
export function angleDifference(from, to) {
  let diff = to - from;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff <= -Math.PI) diff += 2 * Math.PI;
  return diff;
}

/**
 * A car on the grid: where it is, how fast, which lap it is on, and how far around
 * the lap its nearest centreline point sits.
 */
export function createCar(index, track, startProgress, lateralOffset) {
  const spot = pointAt(track, startProgress);
  const nx = -Math.sin(spot.angle);
  const ny = Math.cos(spot.angle);
  return {
    index,
    name: DRIVERS[index].name,
    color: DRIVERS[index].color,
    dark: DRIVERS[index].dark,
    skill: DRIVERS[index].skill,
    x: spot.x + nx * lateralOffset,
    y: spot.y + ny * lateralOffset,
    angle: spot.angle,
    speed: 0,
    lap: 1,
    progress: startProgress,
    prevProgress: startProgress,
    lateral: lateralOffset,
    trackIndex: 0,
    offTrack: false,
    finished: false,
    finishTimeMs: null,
    // Each rival wobbles around its own racing line so the pack never looks parked.
    lineOffset: lateralOffset,
    wobblePhase: index * 1.7,
    wobbleSpeed: 0.35 + index * 0.07,
  };
}

/**
 * Drive one car one fixed step. `drive` is { steer (-1..1), throttle, brake }.
 * Steering bites harder the slower the car goes; off the asphalt the tyres lose grip,
 * the top speed drops, and the run-off wall pushes a car that strays too far back
 * toward the track so nobody can cut the infield.
 */
export function stepCar(car, drive, track, dt) {
  const onAsphalt = Math.abs(car.lateral) <= track.halfWidth;
  car.offTrack = !onAsphalt;
  const grip = onAsphalt ? 1 : CAR.offTrackGrip;
  const topSpeed = onAsphalt ? CAR.topSpeed : CAR.offTrackTop;

  if (drive.throttle) car.speed += CAR.accel * grip * dt;
  if (drive.brake) {
    car.speed -= (car.speed > 0 ? CAR.brake : CAR.accel * 0.6) * dt;
  }
  // Rolling drag, stronger off the asphalt; the car never quite stops on its own.
  const drag = onAsphalt ? 0.22 : 0.85;
  car.speed -= car.speed * drag * dt;
  if (!drive.throttle && !drive.brake && Math.abs(car.speed) < 6) car.speed = 0;
  if (car.speed > topSpeed) car.speed = Math.max(topSpeed, car.speed - 900 * dt);
  if (car.speed < -CAR.reverseTop) car.speed = -CAR.reverseTop;

  const speedFactor = Math.min(1, Math.abs(car.speed) / 160);
  const steerAuthority = 0.35 + 0.65 * (1 - Math.min(1, Math.abs(car.speed) / CAR.topSpeed));
  car.angle += drive.steer * CAR.steerRate * steerAuthority * speedFactor * Math.sign(car.speed || 1) * grip * dt;

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.progress = near.progress;
  car.lateral = near.lateral;

  // The run-off wall: past the gravel the car is pushed back onto the corridor and
  // loses speed, so cutting across the infield never pays.
  const limit = track.halfWidth + track.runOff;
  if (Math.abs(car.lateral) > limit) {
    const spot = pointAt(track, car.progress);
    const nx = -Math.sin(spot.angle);
    const ny = Math.cos(spot.angle);
    const clamped = Math.sign(car.lateral) * limit;
    car.x = spot.x + nx * clamped;
    car.y = spot.y + ny * clamped;
    car.speed *= 0.55;
    const after = nearestOnTrack(track, car.x, car.y, car.trackIndex);
    car.trackIndex = after.index;
    car.lateral = after.lateral;
  }
}

/**
 * The racing line a rival (or the screenshot autopilot) aims for: a point ahead on the
 * centreline, pulled toward the inside of the next corner, with a slow wobble so the
 * cars do not drive in a single file. In a tight section the look-ahead shortens and
 * the line moves to the middle of the road, so the car tracks an S-bend instead of
 * cutting across it. Returns a drive command.
 */
export function aiDrive(car, track, raceTime, rubberBand) {
  const speed = Math.abs(car.speed);
  const lookAhead = 70 + speed * 0.55;
  const ahead = pointAt(track, car.progress + lookAhead);
  // Brake for the sharpest corner in the window ahead, not for the one under the nose:
  // a single sample past the corner would let the car floor it while still turning.
  const worstCurvature = maxCurvatureAhead(track, car.progress + 60, car.progress + lookAhead + 170);
  const cornerSpeed = Math.max(230, CAR.topSpeed - worstCurvature * 60000);
  const pace = car.skill * rubberBand;
  const targetSpeed = Math.min(CAR.topSpeed, cornerSpeed) * pace;
  const wobble = Math.sin(raceTime * car.wobbleSpeed + car.wobblePhase) * 22;
  const targetLateral = Math.max(-52, Math.min(52, car.lineOffset + wobble));
  const nx = -Math.sin(ahead.angle);
  const ny = Math.cos(ahead.angle);
  const targetX = ahead.x + nx * targetLateral;
  const targetY = ahead.y + ny * targetLateral;
  const wanted = Math.atan2(targetY - car.y, targetX - car.x);
  const diff = angleDifference(car.angle, wanted);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  return {
    steer,
    throttle: car.speed < targetSpeed,
    brake: car.speed > targetSpeed * 1.12,
  };
}

/** The autopilot that drives the player car in the screenshot scenes: the same line as
 *  the rivals, a touch quicker so it races near the front, not last. */
export function autopilotDrive(car, track, raceTime) {
  return aiDrive(car, track, raceTime, 1.03);
}

/**
 * Push overlapping cars apart (a soft circle bump) and trade a little speed, so the
 * pack jostles instead of driving through each other.
 */
export function resolveCarCollisions(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = CAR.length * 0.82;
      if (dist === 0 || dist >= min) continue;
      const push = (min - dist) / 2;
      const ux = dx / dist;
      const uy = dy / dist;
      a.x -= ux * push;
      a.y -= uy * push;
      b.x += ux * push;
      b.y += uy * push;
      const exchange = (a.speed - b.speed) * 0.18;
      a.speed -= exchange;
      b.speed += exchange;
    }
  }
}

/** How far around the race a car is, laps included, for ranking the field. */
export function raceDistance(car, track) {
  return (car.lap - 1) * track.totalLength + car.progress;
}

/** The field sorted first to last. */
export function rankCars(cars, track) {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return raceDistance(b, track) - raceDistance(a, track);
  });
}

/** The step size, re-exported for the race loop. */
export { STEP };
export { wrapDistance };
