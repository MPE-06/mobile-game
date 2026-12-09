// Core tuning values for Sky Rush.

// The flight area is a 3x3 grid of cells.
// Row centres (y), top -> bottom. Index 1 is the neutral middle row.
export const LANES = [2.5, 0, -2.5];
// Column centres (x), left -> right. Index 1 is the neutral centre column.
export const COLS = [-2.1, 0, 2.1];
// Half-height / half-width of an obstacle that blocks one cell.
export const BAND = 1.05;
export const BAND_X = 1.0;
// Half extents of the player's hit box (forgiving vs. the visual model).
export const PLAYER_HALF_X = 0.42;
export const PLAYER_HALF_Y = 0.42;
export const PLAYER_HALF_Z = 0.45;

// How far ahead of the player the track is generated.
export const SPAWN_AHEAD = 175;
// Things further behind the player than this are recycled.
export const DESPAWN_BEHIND = 12;

export const BASE_SPEED = 20;
export const MAX_SPEED = 55;
export const BOOST_MULT = 1.8;

// Shields have no timer: they last until they absorb a hit. Up to two can stack.
export const POWER_TIME = { magnet: 10, boost: 5 };
export const MAX_SHIELDS = 2;

// Forward speed grows quickly at first, then levels off.
export function speedAt(dist) {
  return BASE_SPEED + (MAX_SPEED - BASE_SPEED) * (1 - Math.exp(-dist / 2600));
}

// 0 -> 1 difficulty ramp used by the track generator.
export function difficultyAt(dist) {
  return Math.min(1, dist / 5000);
}

// ---------- Flight path shape ----------
// The route gently rises, falls and curves. pathAt(s) gives the path centre's
// offset at distance s: x (sideways) and y (height). Slopes stay below ~6
// degrees, and the shape fades in over the first few hundred metres.
const RAMP_START = 120;
const RAMP_LEN = 380;
function ramp(s) {
  const t = Math.min(1, Math.max(0, (s - RAMP_START) / RAMP_LEN));
  return t * t * (3 - 2 * t);
}
function rawY(s) {
  return 9 * Math.sin(s / 190) + 4 * Math.sin(s / 83 + 1.3);
}
function rawX(s) {
  return 7 * Math.sin(s / 230 + 0.7) + 3 * Math.sin(s / 97);
}
export function pathAt(s, out = { x: 0, y: 0 }) {
  const k = ramp(s);
  out.x = rawX(s) * k;
  out.y = rawY(s) * k;
  return out;
}
// Slope (dx/ds, dy/ds) of the path at s.
export function pathSlope(s, out = { x: 0, y: 0 }) {
  const h = 0.5;
  const a = pathAt(s - h, {});
  const b = pathAt(s + h, {});
  out.x = (b.x - a.x) / (2 * h);
  out.y = (b.y - a.y) / (2 * h);
  return out;
}

// How far the player can roam from the path centre (a little past the outer
// cell centres, never past the obstacle grid's edges).
export const ROAM_X = 2.35;
export const ROAM_Y = 2.75;
