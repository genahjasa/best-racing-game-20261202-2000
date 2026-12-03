// The Ridge Circuit: a closed Catmull-Rom loop through the control points in config.js,
// sampled into a dense centreline with a distance along it, so every car can ask "where
// am I on the track, how far off the asphalt, and how far around the lap".

import { TRACK } from './config.js';

/** How many samples the centreline holds: one about every 3 world units. */
const SAMPLES = 1400;

/** Catmull-Rom interpolation of four control points at t in [0, 1]. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Wrap a distance into [0, length). */
export function wrapDistance(distance, length) {
  const wrapped = distance % length;
  return wrapped < 0 ? wrapped + length : wrapped;
}

/**
 * Build the track once: the centreline points, the distance along the loop at each one,
 * the total lap length, the bounds, and the curvature at each sample (for braking).
 */
export function buildTrack() {
  const controls = TRACK.points;
  const count = controls.length;
  const points = [];
  const perSegment = Math.max(4, Math.floor(SAMPLES / count));
  for (let i = 0; i < count; i += 1) {
    const p0 = controls[(i - 1 + count) % count];
    const p1 = controls[i];
    const p2 = controls[(i + 1) % count];
    const p3 = controls[(i + 2) % count];
    for (let step = 0; step < perSegment; step += 1) {
      points.push(catmullRom(p0, p1, p2, p3, step / perSegment));
    }
  }
  const n = points.length;
  const cumLength = new Float64Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    const next = points[(i + 1) % n];
    cumLength[i + 1] = cumLength[i] + Math.hypot(next[0] - points[i][0], next[1] - points[i][1]);
  }
  const totalLength = cumLength[n];
  // Curvature at each sample, from the angle change over the neighbouring samples.
  const curvature = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = points[(i - 6 + n) % n];
    const b = points[i];
    const c = points[(i + 6) % n];
    const angleA = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const angleB = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let turn = angleB - angleA;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const span = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    curvature[i] = Math.abs(turn) / span;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point[0]);
    minY = Math.min(minY, point[1]);
    maxX = Math.max(maxX, point[0]);
    maxY = Math.max(maxY, point[1]);
  }
  return {
    points,
    cumLength,
    totalLength,
    curvature,
    halfWidth: TRACK.halfWidth,
    runOff: TRACK.runOff,
    bounds: { minX, minY, maxX, maxY },
  };
}

/** The centreline sample index for a distance along the loop. */
function sampleIndex(track, distance) {
  const target = wrapDistance(distance, track.totalLength);
  let low = 0;
  let high = track.points.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (track.cumLength[mid] < target) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}

/**
 * The centreline point, tangent angle and curvature at a distance along the loop,
 * interpolated between samples.
 */
export function pointAt(track, distance) {
  const index = sampleIndex(track, distance);
  const n = track.points.length;
  const next = (index + 1) % n;
  const span = track.cumLength[index + 1] - track.cumLength[index] || 1;
  const f = Math.min(1, Math.max(0, (wrapDistance(distance, track.totalLength) - track.cumLength[index]) / span));
  const a = track.points[index];
  const b = track.points[next];
  const x = a[0] + (b[0] - a[0]) * f;
  const y = a[1] + (b[1] - a[1]) * f;
  return {
    x,
    y,
    angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
    curvature: track.curvature[index],
  };
}

/**
 * The sharpest bend in the window ahead of a distance along the loop: the braking
 * decision must see the worst corner coming, not just one sample that may already sit
 * past it on the next straight.
 */
export function maxCurvatureAhead(track, fromDistance, toDistance) {
  const n = track.points.length;
  let worst = 0;
  const from = sampleIndex(track, fromDistance);
  const steps = Math.max(1, Math.ceil((toDistance - fromDistance) / 3));
  for (let i = 0; i <= steps; i += 1) {
    const index = (from + i) % n;
    if (track.curvature[index] > worst) worst = track.curvature[index];
  }
  return worst;
}

/**
 * Where a world point sits against the track: the distance along the loop of the nearest
 * centreline sample, the signed lateral offset (positive is to the left of travel), and
 * the distance to the centreline. `hint` is the sample index found last step, so the
 * search starts near the car and only falls back to a full scan when it must.
 */
export function nearestOnTrack(track, x, y, hint) {
  const n = track.points.length;
  const points = track.points;
  let best = hint >= 0 && hint < n ? hint : 0;
  let bestDist2 = Infinity;
  const window = 48;
  const scan = (from, to) => {
    for (let i = from; i < to; i += 1) {
      const index = ((i % n) + n) % n;
      const dx = points[index][0] - x;
      const dy = points[index][1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist2) {
        bestDist2 = d2;
        best = index;
      }
    }
  };
  if (hint >= 0 && hint < n) {
    scan(hint - window, hint + window);
    // The window only trusts the hint when the car is near the track; a car flung far
    // off it falls back to a full scan so it never snaps to the wrong straight.
    if (bestDist2 > (track.halfWidth + track.runOff + 40) ** 2) {
      bestDist2 = Infinity;
      scan(0, n);
    }
  } else {
    scan(0, n);
  }
  const next = points[(best + 1) % n];
  const prev = points[(best - 1 + n) % n];
  const tx = next[0] - prev[0];
  const ty = next[1] - prev[1];
  const len = Math.hypot(tx, ty) || 1;
  const nx = -ty / len;
  const ny = tx / len;
  const lateral = (x - points[best][0]) * nx + (y - points[best][1]) * ny;
  return {
    index: best,
    progress: track.cumLength[best],
    lateral,
    distance: Math.sqrt(bestDist2),
  };
}
