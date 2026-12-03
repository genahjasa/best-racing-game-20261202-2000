// The painter: the track, the cars, the HUD and every screen, all drawn on one canvas.
// The camera follows the player while racing and pulls back to show the whole circuit
// on the title screen, so the track reads at a glance in a single screenshot.

import { CAR, FONT, LAPS, PALETTE, VIEW } from './config.js';
import { pointAt } from './track.js';
import { createRandom } from './random.js';
import { currentLapMs, formatTime, ordinal, playerPlace, SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_RACING, SCREEN_TITLE } from './race.js';

/** How close the race camera sits: 1 shows 1280 world units across the screen. */
const RACE_ZOOM = 0.72;

/** Screen shake while the player is off the asphalt. */
const SHAKE_MAX = 7;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const devicePixelRatio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = VIEW.width * devicePixelRatio;
  canvas.height = VIEW.height * devicePixelRatio;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const grass = seedGrassPatches();
  let camera = { x: 0, y: 0, zoom: RACE_ZOOM };

  /** Deterministic grass mottling, so every visit paints the same field. */
  function seedGrassPatches() {
    const random = createRandom(20261202);
    const patches = [];
    for (let i = 0; i < 260; i += 1) {
      patches.push({
        x: 180 + random() * 2200,
        y: 80 + random() * 1560,
        rx: 30 + random() * 90,
        ry: 18 + random() * 50,
        light: random() > 0.5,
      });
    }
    return patches;
  }

  function fitOverview(track) {
    const bounds = track.bounds;
    const pad = 110;
    const zoom = Math.min(
      (VIEW.width - pad * 2) / (bounds.maxX - bounds.minX),
      (VIEW.height - pad * 2) / (bounds.maxY - bounds.minY),
    );
    return {
      x: (bounds.minX + bounds.maxX) / 2,
      y: (bounds.minY + bounds.maxY) / 2,
      zoom,
    };
  }

  function followCamera(race, dt) {
    const player = race.cars[0];
    const target = { x: player.x, y: player.y, zoom: RACE_ZOOM };
    // Snap when far away (a fresh load, a screenshot scene): easing across the whole
    // circuit would leave the player off-screen for seconds.
    if (Math.hypot(target.x - camera.x, target.y - camera.y) > 600) {
      camera.x = target.x;
      camera.y = target.y;
      camera.zoom = target.zoom;
      return;
    }
    const ease = 1 - Math.exp(-dt * 4);
    camera.x += (target.x - camera.x) * ease;
    camera.y += (target.y - camera.y) * ease;
    camera.zoom += (target.zoom - camera.zoom) * ease;
  }

  function applyCamera(race) {
    const shake = race.cameraShake > 0 ? (Math.random() - 0.5) * SHAKE_MAX * (race.cameraShake / 6) : 0;
    const shakeY = race.cameraShake > 0 ? (Math.random() - 0.5) * SHAKE_MAX * (race.cameraShake / 6) : 0;
    ctx.save();
    ctx.translate(VIEW.width / 2, VIEW.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x + shake, -camera.y + shakeY);
  }

  function drawGrass(track) {
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(
      camera.x - VIEW.width / camera.zoom / 2 - 80,
      camera.y - VIEW.height / camera.zoom / 2 - 80,
      VIEW.width / camera.zoom + 160,
      VIEW.height / camera.zoom + 160,
    );
    for (const patch of grass) {
      ctx.fillStyle = patch.light ? PALETTE.grassLight : PALETTE.grassDark;
      ctx.beginPath();
      ctx.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** The centreline as one path, reused for the gravel, asphalt and kerbs. */
  function traceCentreline(track) {
    ctx.beginPath();
    const points = track.points;
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath();
  }

  function drawTrack(track) {
    // Gravel run-off ring, then the asphalt, then the kerbs on both edges.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    traceCentreline(track);
    ctx.strokeStyle = PALETTE.gravel;
    ctx.lineWidth = (track.halfWidth + track.runOff) * 2;
    ctx.stroke();
    traceCentreline(track);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke();
    // Centre dashes, faint, so the driving line reads.
    traceCentreline(track);
    ctx.strokeStyle = 'rgba(245, 242, 232, 0.28)';
    ctx.lineWidth = 4;
    ctx.setLineDash([34, 46]);
    ctx.stroke();
    ctx.setLineDash([]);
    drawKerb(track, 1);
    drawKerb(track, -1);
    drawStartLine(track);
  }

  /** Red-and-white dashes along one edge of the asphalt. */
  function drawKerb(track, side) {
    const points = track.points;
    const n = points.length;
    const edge = [];
    for (let i = 0; i < n; i += 4) {
      const a = points[(i - 1 + n) % n];
      const b = points[(i + 1) % n];
      const tx = b[0] - a[0];
      const ty = b[1] - a[1];
      const len = Math.hypot(tx, ty) || 1;
      const nx = (-ty / len) * side;
      const ny = (tx / len) * side;
      edge.push([points[i][0] + nx * track.halfWidth, points[i][1] + ny * track.halfWidth]);
    }
    ctx.beginPath();
    ctx.moveTo(edge[0][0], edge[0][1]);
    for (let i = 1; i < edge.length; i += 1) ctx.lineTo(edge[i][0], edge[i][1]);
    ctx.closePath();
    ctx.strokeStyle = PALETTE.kerbRed;
    ctx.lineWidth = 7;
    ctx.setLineDash([26, 26]);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.kerbWhite;
    ctx.setLineDash([26, 26]);
    ctx.lineDashOffset = 26;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }

  /** The chequered start/finish line across the asphalt at the loop's zero point. */
  function drawStartLine(track) {
    const spot = pointAt(track, 0);
    const nx = -Math.sin(spot.angle);
    const ny = Math.cos(spot.angle);
    const across = 8;
    const rows = 2;
    const cell = (track.halfWidth * 2) / across;
    for (let i = 0; i < across; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const dark = (i + j) % 2 === 0;
        ctx.fillStyle = dark ? '#15181d' : PALETTE.startLine;
        const along = (j - rows / 2) * 9;
        const side = -track.halfWidth + i * cell;
        const cx = spot.x + Math.cos(spot.angle) * along + nx * side;
        const cy = spot.y + Math.sin(spot.angle) * along + ny * side;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(spot.angle);
        ctx.fillRect(0, 0, 9, cell + 1);
        ctx.restore();
      }
    }
  }

  /** One car: a rounded body, a nose stripe, a windshield, a number and a white ring on the player. */
  function drawCar(car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    roundRect(-CAR.length / 2 + 3, -CAR.width / 2 + 4, CAR.length, CAR.width, 7);
    ctx.fill();
    ctx.fillStyle = car.dark;
    roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    ctx.fill();
    ctx.fillStyle = car.color;
    roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length - 4, CAR.width - 2, 6);
    ctx.fill();
    // Nose stripe and windshield.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(CAR.length / 2 - 12, -3, 8, 6);
    ctx.fillStyle = '#1b2430';
    roundRect(-4, -CAR.width / 2 + 4, 14, CAR.width - 8, 3);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = car.dark;
    ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Driver number on the roof.
    ctx.fillStyle = '#10151c';
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.index + 1), 2, 0);
    ctx.restore();
    if (isPlayer) {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(car.x, car.y, CAR.length * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      // A small arrow above the player so the eye finds its car at once.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(car.x, car.y - CAR.length * 0.95);
      ctx.lineTo(car.x - 8, car.y - CAR.length * 0.95 - 12);
      ctx.lineTo(car.x + 8, car.y - CAR.length * 0.95 - 12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function roundRect(x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  function panel(x, y, width, height) {
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    roundRect(x, y, width, height, 10);
    ctx.fill();
    ctx.stroke();
  }

  function hudText(text, x, y, size, color, align = 'left', bold = false) {
    ctx.fillStyle = color;
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, y);
  }

  /** The race HUD: lap, position, speed, lap times and the minimap. */
  function drawHud(race) {
    const player = race.cars[0];
    const place = playerPlace(race);
    const kmh = Math.round(Math.abs(player.speed) * 0.55);
    // Top-left: lap and position.
    panel(18, 16, 250, 84);
    hudText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 36, 50, 26, PALETTE.hudText, 'left', true);
    hudText(ordinal(place), 250, 50, 26, PALETTE.hudGold, 'right', true);
    hudText('RIDGE CIRCUIT  ·  3 LAPS', 36, 76, 13, PALETTE.hudMuted);
    // Top-right: speed and times.
    panel(VIEW.width - 268, 16, 250, 84);
    hudText(`${kmh}`, VIEW.width - 92, 58, 44, PALETTE.hudText, 'right', true);
    hudText('km/h', VIEW.width - 36, 58, 16, PALETTE.hudMuted, 'right');
    hudText(`LAP ${formatTime(currentLapMs(race))}`, VIEW.width - 250, 76, 13, PALETTE.hudMuted);
    hudText(`BEST ${formatTime(race.bestLapMs)}`, VIEW.width - 36, 76, 13, PALETTE.hudGold, 'right');
    // Bottom-left: race time and the off-track warning.
    panel(18, VIEW.height - 64, 250, 46);
    hudText('TIME', 36, VIEW.height - 34, 13, PALETTE.hudMuted);
    hudText(formatTime(race.raceTime * 1000), 92, VIEW.height - 34, 16, PALETTE.hudText, 'left', true);
    if (player.offTrack) {
      hudText('OFF TRACK — SLOW!', VIEW.width / 2, VIEW.height - 96, 20, '#ffb020', 'center', true);
    }
    drawMinimap(race);
  }

  /** The whole circuit, shrunk into the bottom-right corner, with a dot per car. */
  function drawMinimap(race) {
    const track = race.track;
    const bounds = track.bounds;
    const box = { x: VIEW.width - 248, y: VIEW.height - 178, width: 230, height: 160 };
    panel(box.x, box.y, box.width, box.height);
    const zoom = Math.min((box.width - 24) / (bounds.maxX - bounds.minX), (box.height - 24) / (bounds.maxY - bounds.minY));
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const mapX = (x) => cx + (x - (bounds.minX + bounds.maxX) / 2) * zoom;
    const mapY = (y) => cy + (y - (bounds.minY + bounds.maxY) / 2) * zoom;
    ctx.beginPath();
    const points = track.points;
    ctx.moveTo(mapX(points[0][0]), mapY(points[0][1]));
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(mapX(points[i][0]), mapY(points[i][1]));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.strokeStyle = '#10151c';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mapX(car.x), mapY(car.y), car.index === 0 ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  function dimScreen(alpha) {
    ctx.fillStyle = `rgba(8, 11, 16, ${alpha})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  function centred(text, y, size, color, bold = true) {
    hudText(text, VIEW.width / 2, y, size, color, 'center', bold);
  }

  function drawTitle(race) {
    dimScreen(0.45);
    centred('SUNSET RIDGE GP', 150, 64, PALETTE.title);
    centred('A 3-lap sprint around the Ridge Circuit — four cars, one chequered flag.', 196, 19, PALETTE.hudText, false);
    panel(VIEW.width / 2 - 260, 240, 520, 190);
    centred('HOW TO DRIVE', 282, 20, PALETTE.hudGold);
    hudText('↑ / W  accelerate          ↓ / S  brake & reverse', VIEW.width / 2, 322, 18, PALETTE.hudText, 'center');
    hudText('← → / A D  steer               R  restart race', VIEW.width / 2, 352, 18, PALETTE.hudText, 'center');
    hudText('P  pause                        Enter  start', VIEW.width / 2, 382, 18, PALETTE.hudText, 'center');
    centred('Gravel slows you down. Cut the infield and the wall pushes you back.', 462, 16, PALETTE.hudMuted, false);
    centred('Press ENTER or click to race', 540, 26, '#ffffff');
    const best = race.bestLapMs;
    if (best !== null && best !== undefined) centred(`Your best lap here: ${formatTime(best)}`, 580, 16, PALETTE.hudGold, false);
  }

  function drawCountdown(race) {
    const secondsLeft = Math.max(0, race.countdown);
    const number = Math.ceil(secondsLeft);
    const label = number >= 1 && number <= 3 ? String(number) : 'GO!';
    dimScreen(0.25);
    // The start lights: three red lamps that go out one by one, then green.
    const lampY = 250;
    for (let i = 0; i < 3; i += 1) {
      const lit = secondsLeft <= COUNTDOWN_SECONDS - i * 1.0 && secondsLeft > 0;
      ctx.fillStyle = lit ? '#ff3b30' : '#3a1512';
      ctx.strokeStyle = '#10151c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(VIEW.width / 2 - 70 + i * 70, lampY, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    centred(label, 420, 110, label === 'GO!' ? '#7ee787' : '#ffffff');
    centred('Get ready…', 480, 20, PALETTE.hudMuted, false);
  }

  function drawPaused() {
    dimScreen(0.55);
    centred('PAUSED', 330, 56, PALETTE.hudText);
    centred('Press P or Enter to keep racing', 390, 20, PALETTE.hudMuted, false);
  }

  function drawResults(race) {
    dimScreen(0.55);
    const player = race.cars[0];
    const place = playerPlace(race);
    centred(place === 1 ? 'YOU WIN THE RIDGE!' : `FINISHED — ${ordinal(place)}`, 120, 52, place === 1 ? PALETTE.hudGold : PALETTE.hudText);
    centred(`Total time ${formatTime(player.finishTimeMs)}   ·   Best lap ${formatTime(race.bestLapMs)}`, 164, 19, PALETTE.hudMuted, false);
    const tableX = VIEW.width / 2 - 290;
    panel(tableX, 200, 580, 60 + race.results.length * 44);
    hudText('POS', tableX + 28, 240, 15, PALETTE.hudMuted, 'left', true);
    hudText('DRIVER', tableX + 110, 240, 15, PALETTE.hudMuted, 'left', true);
    hudText('TIME / GAP', tableX + 552, 240, 15, PALETTE.hudMuted, 'right', true);
    race.results.forEach((row, i) => {
      const y = 240 + (i + 1) * 44;
      ctx.fillStyle = row.name === 'YOU' ? 'rgba(255, 207, 63, 0.14)' : 'transparent';
      roundRect(tableX + 10, y - 26, 560, 40, 8);
      ctx.fill();
      hudText(ordinal(row.place), tableX + 28, y, 20, row.place === 1 ? PALETTE.hudGold : PALETTE.hudText, 'left', true);
      ctx.fillStyle = row.color;
      ctx.beginPath();
      ctx.arc(tableX + 92, y - 7, 8, 0, Math.PI * 2);
      ctx.fill();
      hudText(row.name, tableX + 110, y, 20, PALETTE.hudText, 'left', true);
      const timeText = row.place === 1 ? formatTime(row.timeMs) : `+${formatTime(row.gapMs)}`;
      hudText(timeText, tableX + 552, y, 20, PALETTE.hudText, 'right', true);
    });
    centred('Press R to race again', 620, 22, '#ffffff');
  }

  /**
   * Paint the race. `dt` eases the race camera toward the player; the title screen
   * shows the whole circuit instead, and the results screen keeps the last view.
   */
  function draw(race, dt) {
    const screen = race.screen;
    if (screen === SCREEN_TITLE) camera = fitOverview(race.track);
    else if (screen === SCREEN_RACING || screen === SCREEN_COUNTDOWN || screen === SCREEN_PAUSED) followCamera(race, dt);
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    applyCamera(race);
    drawGrass(race.track);
    drawTrack(race.track);
    for (const car of race.cars) drawCar(car, car.index === 0);
    ctx.restore();
    if (screen === SCREEN_TITLE) drawTitle(race);
    else if (screen === SCREEN_COUNTDOWN) {
      drawHud(race);
      drawCountdown(race);
    } else if (screen === SCREEN_RACING) drawHud(race);
    else if (screen === SCREEN_PAUSED) {
      drawHud(race);
      drawPaused();
    } else if (screen === SCREEN_FINISHED) {
      drawHud(race);
      drawResults(race);
    }
  }

  return { draw };
}

export { SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_RACING, SCREEN_TITLE };
