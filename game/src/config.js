// Emberfall — Survive the Night: every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Seconds of daylight, then seconds of night, in one full cycle. */
export const DAY_SECONDS = 75;
export const NIGHT_SECONDS = 45;
export const CYCLE_SECONDS = DAY_SECONDS + NIGHT_SECONDS;

/** Survive this many nights and the sun rises on victory. */
export const NIGHTS_TO_WIN = 3;

export const PLAYER = {
  radius: 14,
  speed: 205,
  maxHp: 100,
  maxHunger: 100,
  /** Hunger points lost per second (halved while warm by the campfire). */
  hungerDrain: 0.55,
  /** Health lost per second while starving (hunger at zero). */
  starveDps: 2,
  /** Health regained per second while well fed and unhurt for a while. */
  regenPerSecond: 1.5,
  /** Seconds after taking a hit during which no wolf can hurt the player again. */
  invulnerable: 0.6,
  /** Seconds after the last hit before slow healing resumes. */
  regenDelay: 3,
};

export const GATHER = {
  /** Seconds per chop/mining/pick swing with the plain axe. */
  hitSeconds: 0.38,
  /** Seconds per swing with the stone axe. */
  hitSecondsUpgraded: 0.2,
  /** How close the player must stand to work a resource. */
  range: 52,
};

export const RESOURCE = {
  tree: { hits: 3, yield: 1, kind: 'wood' },
  rock: { hits: 4, yield: 1, kind: 'stone' },
  bush: { hits: 2, yield: 1, kind: 'berry' },
};

export const ATTACK = {
  range: 58,
  /** Half-angle of the swing arc, in radians. */
  arc: 1.15,
  damage: 25,
  damageUpgraded: 45,
  swingSeconds: 0.35,
  cooldownSeconds: 0.45,
};

export const WOLF = {
  radius: 15,
  hp: 40,
  speed: 96,
  speedPerNight: 12,
  damage: 12,
  /** Seconds between one wolf's bites. */
  biteCooldown: 1.0,
  /** Wolves per night: night 1, 2, 3, then this many every night after. */
  perNight: [2, 3, 5],
  afterNight: 5,
  wallDps: 12,
  spikeDps: 14,
};

export const BUILD = {
  wall: { cost: { wood: 4 }, hp: 40, size: 46 },
  torch: { cost: { wood: 2 }, hp: 9999, size: 40, light: 135 },
  spike: { cost: { wood: 3, stone: 2 }, hp: 9999, size: 42 },
  axe: { cost: { wood: 2, stone: 3 } },
};

export const CAMPFIRE = { x: 640, y: 356, light: 175, warmRadius: 130, healPerSecond: 2 };

export const PALETTE = {
  grassDay: '#7fae5a',
  grassDay2: '#74a24f',
  grassNight: '#2c3d33',
  grassNight2: '#26382e',
  dirt: '#8a6f4d',
  treeTrunk: '#6b4a2b',
  treeLeaf: '#3f7d33',
  treeLeaf2: '#2f6b28',
  rock: '#8d9299',
  rockDark: '#6f747b',
  bush: '#2e6b2a',
  berry: '#e5484d',
  wall: '#8a5a33',
  wallDark: '#6e4525',
  spike: '#b9bec6',
  player: '#3f6fb5',
  playerDark: '#2c4f85',
  skin: '#f0c8a0',
  wolf: '#4a4a55',
  wolfDark: '#33333d',
  wolfEye: '#ff5a4d',
  fireCore: '#ffd23f',
  fireMid: '#ff8c2f',
  fireEdge: '#ff5a2f',
  hudPanel: 'rgba(12, 16, 24, 0.72)',
  hudText: '#f2f4f6',
  hudMuted: '#9aa3b0',
  heart: '#ff5a6e',
  hunger: '#ffb02f',
  nightShade: 'rgba(5, 8, 22, 0.82)',
  title: '#ffd23f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result (nights survived) is kept between visits (this browser only). */
export const BEST_KEY = 'emberfall.best';

/** How often a missing resource regrows somewhere new, in seconds. */
export const REGROW_SECONDS = 25;
