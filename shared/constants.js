// Tuning numbers shared by the browser and the server.
// Units: metres, seconds, radians.

export const TICK_RATE = 30; // server simulation/broadcast rate (Hz)

// Player body
export const PLAYER_RADIUS = 0.35;
export const PLAYER_HEIGHT = 1.75;
export const EYE_HEIGHT = 1.55;
export const HEAD_HEIGHT = 1.4; // hits above this (from feet) count as headshots

// Movement
export const MOVE_SPEED = 7;
export const AIR_CONTROL = 0.35; // fraction of ground acceleration while airborne
export const GROUND_ACCEL = 60;
export const GRAVITY = 22;
export const JUMP_SPEED = 8; // reaches about 1.45 m, enough to hop onto 1 m crates
export const STEP_HEIGHT = 0.55; // stairs taller than this block you

// Weapon: one good hitscan blaster
export const FIRE_INTERVAL = 0.22;
export const BODY_DAMAGE = 25;
export const HEAD_DAMAGE = 50;
export const WEAPON_RANGE = 120;

// Rules
export const MAX_HEALTH = 100;
export const LIVES = 3; // default; the host can give individual players more
export const MAX_LIVES = 99;
export const RESPAWN_DELAY = 3;
export const SPAWN_PROTECTION = 1.5;
export const COUNTDOWN = 3;
export const END_SCREEN_TIME = 8;
export const MAX_PLAYERS = 8;

export const PLAYER_COLORS = [
  '#e6492d', '#2d8ae6', '#2db84c', '#e6b82d',
  '#a64de6', '#e67a2d', '#2dd6d6', '#e62d9a',
];

export const BOT_NAMES = ['Comet', 'Blitzen', 'Vixen', 'Dasher', 'Cupid', 'Prancer', 'Donner', 'Dancer'];

// Bot skill levels, weakest first. reaction: seconds before a bot opens fire
// on someone it has just spotted; aimError: max radians off per shot;
// turnRate: radians/s; fireDelay: multiple of FIRE_INTERVAL between shots;
// moveScale: fraction of full running speed.
export const BOT_DIFFICULTY = {
  beginner: { reaction: 1.2, aimError: 0.15, turnRate: 2, fireDelay: 4, moveScale: 0.55 },
  easy: { reaction: 0.8, aimError: 0.1, turnRate: 3.2, fireDelay: 2.2, moveScale: 0.8 },
  normal: { reaction: 0.45, aimError: 0.055, turnRate: 6, fireDelay: 1.3, moveScale: 1 },
  hard: { reaction: 0.22, aimError: 0.028, turnRate: 10, fireDelay: 1, moveScale: 1 },
};
