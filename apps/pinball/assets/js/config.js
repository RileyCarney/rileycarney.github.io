export const TABLE_W = 400;
export const TABLE_H = 800;

export const BALL_RADIUS = 10;
export const BALL_MASS = 1.0;
export const BALL_RESTITUTION = 0.55;
export const WALL_FRICTION = 0.994;
export const MAX_SPEED = 1450;

export const FIXED_DT = 1 / 120;
export const MAX_SUBSTEPS = 4;

export const FLIPPER_LENGTH = 60;
export const FLIPPER_RADIUS = 7;
export const FLIPPER_SWING_TIME = 0.075;
export const FLIPPER_RESTITUTION = 0.45;

export const PLUNGER_MAX_SPEED = 1280;
export const PLUNGER_MIN_SPEED = 420;
export const PLUNGER_CHARGE_RATE = 1.15;

export const NUDGE_IMPULSE = 190;
export const TILT_LIMIT = 3;
export const TILT_WINDOW_MS = 5000;

export const BALLS_PER_GAME = 3;
export const MAX_MULTIPLIER = 5;
export const BASE_BONUS_PER_TARGET = 500;
export const ROLLOVER_COOLDOWN = 0.35;
export const RAMP_COOLDOWN = 0.7;
export const SPINNER_COOLDOWN = 0.14;
export const KICKER_COOLDOWN = 1.3;

export const STORAGE_KEYS = {
  TABLE: 'pinball.table',
  MUTE: 'pinball.mute',
  HIGH_PREFIX: 'pinball.high.'
};

export const GAME_STATES = {
  ATTRACT: 'ATTRACT',
  READY: 'READY',
  PLAYING: 'PLAYING',
  DRAIN: 'DRAIN',
  BONUS: 'BONUS',
  GAME_OVER: 'GAME_OVER'
};
