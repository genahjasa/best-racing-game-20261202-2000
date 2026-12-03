// Sunset Ridge GP: every tuning number, colour and track control point in one place.
// The world is a big open-air circuit (about 2600 x 1700 units); the renderer scales a
// 1280x720 view of it, so no rule below depends on the screen size.

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The view the renderer paints into: a fixed 1280x720 logical area. */
export const VIEW = { width: 1280, height: 720 };

/** A race is this many laps of the Ridge Circuit. */
export const LAPS = 3;

/** The four cars on the grid: the player first, then the three rivals. */
export const DRIVERS = [
  { name: 'YOU', color: '#ffcf3f', dark: '#c79a12', skill: 1.0 },
  { name: 'MAYA', color: '#e5534b', dark: '#a8322b', skill: 0.97 },
  { name: 'OTTO', color: '#4fc3f7', dark: '#2b7fb0', skill: 0.94 },
  { name: 'JUNO', color: '#7ee787', dark: '#3f9e4d', skill: 0.91 },
];

/** Car body size, in world units. */
export const CAR = {
  length: 46,
  width: 24,
  /** Top speed on asphalt, world units per second. */
  topSpeed: 540,
  /** Acceleration on asphalt, units per second squared. */
  accel: 420,
  /** Braking, units per second squared. */
  brake: 760,
  /** Top speed in reverse. */
  reverseTop: 140,
  /** Steering rate at full lock, radians per second at low speed. */
  steerRate: 2.9,
  /** How much grip the tyres keep off the asphalt (gravel / grass). */
  offTrackGrip: 0.45,
  /** Top speed while off the asphalt. */
  offTrackTop: 190,
};

/** The track: half the asphalt width, and how far past the edge a car may run before the wall pushes it back. */
export const TRACK = {
  halfWidth: 78,
  runOff: 58,
  /** Control points of the closed loop, in world coordinates. The loop runs clockwise
   *  from the start/finish straight at the bottom left, up the left side, around the top,
   *  down the right side, and back along the bottom through a chicane. */
  points: [
    [420, 1240],
    [380, 700],
    [520, 340],
    [1000, 200],
    [1600, 220],
    [2050, 420],
    [2220, 850],
    [2080, 1250],
    [1650, 1420],
    [1300, 1330],
    [1080, 1240],
    [950, 1330],
    [700, 1440],
  ],
};

/** Seconds of countdown before the lights go out. */
export const COUNTDOWN_SECONDS = 3.2;

export const PALETTE = {
  grass: '#4d8a3f',
  grassDark: '#437a37',
  grassLight: '#569448',
  gravel: '#b09a72',
  asphalt: '#3c4148',
  asphaltEdge: '#2e3238',
  kerbRed: '#d8443a',
  kerbWhite: '#f2ede2',
  startLine: '#f5f2e8',
  line: '#f5f2e8',
  hudPanel: 'rgba(12, 16, 22, 0.78)',
  hudText: '#f2f4f6',
  hudMuted: '#9aa5b1',
  hudGold: '#ffcf3f',
  title: '#ffd94d',
  panel: '#161c26',
  panelEdge: '#2c3542',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-ridge-gp.best-lap-ms';
