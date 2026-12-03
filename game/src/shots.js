// The screenshot scenes behind ?shot=start|play|race|end. Each one plays the real rules
// forward from a fresh grid for a fixed number of seconds, the player driven by the same
// autopilot the rivals use, so every frame is what a short race really looks like and the
// same seed always gives the same frame.

import { driveAutopilot, resetGrid, SCREEN_FINISHED, SCREEN_RACING, SCREEN_TITLE, startCountdown } from './race.js';

/** Seconds of racing the play scene shows: the pack still bunched off the line. */
const PLAY_SECONDS = 7;
/** Seconds of racing the race scene shows: mid-race, the field spread around lap 2. */
const RACE_SECONDS = 34;
/** The end scene drives until the player finishes (or this cap, in seconds). */
const END_LIMIT_SECONDS = 240;

/**
 * Set `race` to the named scene (start, play, race or end; any other name is start)
 * and return the screen to draw over it.
 */
export function stageShot(name, race) {
  if (name === 'play' || name === 'race' || name === 'end') {
    resetGrid(race, null);
    startCountdown(race);
    if (name === 'play') {
      driveAutopilot(race, PLAY_SECONDS);
      return { screen: SCREEN_RACING };
    }
    if (name === 'race') {
      driveAutopilot(race, RACE_SECONDS);
      return { screen: SCREEN_RACING };
    }
    driveAutopilot(race, END_LIMIT_SECONDS);
    return { screen: race.screen === SCREEN_FINISHED ? SCREEN_FINISHED : SCREEN_RACING };
  }
  resetGrid(race, null);
  return { screen: SCREEN_TITLE };
}
