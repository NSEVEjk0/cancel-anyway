// Cancel Anyway — game engine (ported from the original vanilla-JS game.mjs).
// Pure, deterministic, DOM-free so it can be unit-tested and reused by the
// React client. All geometry is in a fixed 960x500 field; the client scales it.

export const FIELD = { width: 960, height: 500 };
// No in-game time limit — it's a fastest-time speedrun. This is only a sanity
// cap used to reject absurd submitted scores.
export const MAX_SCORE_MS = 20 * 60_000;
export const TOTAL_CHANCES = 3;

export type Axis = 'x' | 'y';

export interface WaveDef {
  label: string;
  axis: Axis;
  direction: 1 | -1;
  width: number;
  height: number;
  offset: number;
}

export interface StagePattern {
  lead: number;
  waveTime: number;
  warning: number;
  travel: number;
  waves: WaveDef[];
}

export interface Stage {
  id: string;
  label: string;
  path: string;
  section: string;
  heading: string;
  detail: string;
  action: string;
  target: { x: number; y: number; width: number; height: number };
  required: number;
  lead: number;
  waveTime: number;
  warning: number;
  travel: number;
  waves: WaveDef[];
  secondary?: StagePattern;
}

export const STAGES: Stage[] = [
  {
    id: 'cookies',
    label: 'Cookies',
    path: 'privacy/cookies',
    section: 'Privacy preferences',
    heading: 'Your cookie choices',
    detail: 'This site wants you to accept all cookies.',
    action: 'Reject all',
    target: { x: 298, y: 285, width: 364, height: 76 },
    required: 4_800,
    lead: 900,
    waveTime: 2_570,
    warning: 630,
    travel: 1_520,
    waves: [
      { label: 'ACCEPT ALL', axis: 'x', direction: 1, width: 300, height: 108, offset: 0 },
      { label: 'Reject…?', axis: 'x', direction: -1, width: 350, height: 106, offset: 0 },
      { label: 'YES, CONTINUE', axis: 'x', direction: 1, width: 340, height: 110, offset: 0 },
    ],
  },
  {
    id: 'renewal',
    label: 'Auto-renew',
    path: 'account/plan',
    section: 'Billing agreement',
    heading: 'Your plan renews soon',
    detail: 'Your plan will renew unless you turn it off.',
    action: 'Turn off auto-renew',
    target: { x: 356, y: 262, width: 376, height: 76 },
    required: 6_400,
    lead: 650,
    waveTime: 2_290,
    warning: 580,
    travel: 1_540,
    waves: [
      { label: 'AUTO-RENEW $99', axis: 'y', direction: 1, width: 438, height: 138, offset: 0 },
      { label: 'ARBITRATION', axis: 'x', direction: -1, width: 350, height: 105, offset: 0 },
      { label: 'EARLY EXIT FEE', axis: 'y', direction: -1, width: 428, height: 144, offset: 0 },
    ],
  },
  {
    id: 'support',
    label: 'Support',
    path: 'help/cancel',
    section: 'Support chat',
    heading: 'One last thing',
    detail: 'The support bot wants you to stay.',
    action: 'Confirm cancellation',
    target: { x: 256, y: 310, width: 400, height: 76 },
    required: 8_300,
    lead: 500,
    waveTime: 1_940,
    warning: 490,
    travel: 1_350,
    waves: [
      { label: 'Sorry to see you go!', axis: 'x', direction: -1, width: 416, height: 126, offset: 0 },
      { label: 'Can we ask why?', axis: 'y', direction: 1, width: 446, height: 138, offset: -5 },
      { label: 'Stay and save 5%', axis: 'x', direction: 1, width: 418, height: 130, offset: 0 },
      { label: 'Connecting you…', axis: 'y', direction: -1, width: 460, height: 140, offset: 8 },
    ],
  },
  {
    id: 'survey',
    label: 'Exit Survey',
    path: 'account/exit-survey',
    section: 'Exit Survey',
    heading: 'Before you go',
    detail: 'Tell us why you’re leaving, or skip the survey.',
    action: 'Skip survey',
    target: { x: 330, y: 273, width: 300, height: 76 },
    required: 9_200,
    lead: 400,
    waveTime: 1_700,
    warning: 420,
    travel: 1_160,
    waves: [
      { label: 'THIS FIELD IS REQUIRED', axis: 'x', direction: 1, width: 438, height: 134, offset: -8 },
      { label: 'CHOOSE A REASON', axis: 'y', direction: -1, width: 414, height: 148, offset: 14 },
      { label: 'SEND MY FEEDBACK', axis: 'x', direction: -1, width: 452, height: 132, offset: 8 },
      { label: 'JUST ONE MORE QUESTION', axis: 'y', direction: 1, width: 450, height: 142, offset: -14 },
    ],
  },
  {
    id: 'final',
    label: 'Final Offer',
    path: 'account/last-chance',
    section: 'Final Offer',
    heading: 'Your last chance to stay',
    detail: 'Watch for pop-ups from two directions at once.',
    action: 'Cancel anyway',
    target: { x: 370, y: 277, width: 220, height: 76 },
    required: 11_500,
    lead: 480,
    waveTime: 1_480,
    warning: 320,
    travel: 1_040,
    waves: [
      { label: 'KEEP MY PLAN', axis: 'x', direction: 1, width: 412, height: 118, offset: 0 },
      { label: 'RENEW NOW', axis: 'x', direction: -1, width: 425, height: 124, offset: 8 },
      { label: '3 MONTHS FREE', axis: 'x', direction: 1, width: 438, height: 120, offset: -8 },
    ],
    secondary: {
      lead: 880,
      waveTime: 1_480,
      warning: 320,
      travel: 1_000,
      waves: [
        { label: 'OFFER ENDS TODAY', axis: 'y', direction: 1, width: 306, height: 148, offset: 0 },
        { label: 'ARE YOU SURE?', axis: 'y', direction: -1, width: 320, height: 160, offset: 12 },
        { label: 'TAKE THE DEAL', axis: 'y', direction: -1, width: 310, height: 156, offset: -12 },
      ],
    },
  },
];

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function contains(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

export type WaveInstance =
  | {
      index: number;
      kind: 'warning';
      direction: 1 | -1;
      axis: Axis;
      rect: Rect;
    }
  | {
      index: number;
      kind: 'attack';
      axis: Axis;
      direction: 1 | -1;
      label: string;
      rect: Rect;
    };

export function waveAt(stage: Stage, stageTime: number, pattern: StagePattern = stage): WaveInstance | null {
  const elapsed = stageTime - pattern.lead;
  if (elapsed < 0) return null;

  const index = Math.floor(elapsed / pattern.waveTime);
  const wave = pattern.waves[index % pattern.waves.length]!;
  const age = elapsed % pattern.waveTime;
  const horizontal = wave.axis === 'x';
  const fieldEnd = horizontal ? FIELD.width : FIELD.height;
  const length = horizontal ? wave.width : wave.height;
  const cross = horizontal
    ? stage.target.y + (stage.target.height - wave.height) / 2 + wave.offset
    : stage.target.x + (stage.target.width - wave.width) / 2 + wave.offset;

  if (age < pattern.warning) {
    return {
      index,
      kind: 'warning',
      direction: wave.direction,
      axis: wave.axis,
      rect: horizontal
        ? { x: 0, y: cross, width: FIELD.width, height: wave.height }
        : { x: cross, y: 0, width: wave.width, height: FIELD.height },
    };
  }
  if (age >= pattern.warning + pattern.travel) return null;

  const fraction = (age - pattern.warning) / pattern.travel;
  const position =
    wave.direction === 1
      ? -length + fraction * (fieldEnd + length)
      : fieldEnd - fraction * (fieldEnd + length);
  return {
    index,
    kind: 'attack',
    axis: wave.axis,
    direction: wave.direction,
    label: wave.label,
    rect: {
      x: horizontal ? position : cross,
      y: horizontal ? cross : position,
      width: wave.width,
      height: wave.height,
    },
  };
}

export function wavesAt(stage: Stage, stageTime: number): (WaveInstance | null)[] {
  const primary = waveAt(stage, stageTime);
  return stage.secondary ? [primary, waveAt(stage, stageTime, stage.secondary)] : [primary];
}

export type RunResult = 'cancelled' | 'blocked' | null;
export type GameMode = 'speedrun' | 'endless';

export interface Run {
  stage: number;
  stageTime: number;
  elapsed: number;
  held: number;
  hits: number;
  protectedUntil: number;
  result: RunResult;
  mode: GameMode;
  /** Endless only: completed laps of the 5-stage cycle. */
  lap: number;
  /** Stages cleared this run (score for endless). */
  depth: number;
}

export interface Pointer {
  x: number;
  y: number;
  inside: boolean;
  held: boolean;
}

export function createRun(mode: GameMode = 'speedrun'): Run {
  return {
    stage: 0,
    stageTime: 0,
    elapsed: 0,
    held: 0,
    hits: 0,
    protectedUntil: 0,
    result: null,
    mode,
    lap: 0,
    depth: 0,
  };
}

function scalePattern(p: StagePattern, t: number, g: number): StagePattern {
  return {
    ...p,
    lead: Math.max(120, p.lead * t),
    waveTime: Math.max(150, p.waveTime * t),
    warning: Math.max(90, p.warning * t),
    travel: Math.max(140, p.travel * t),
    waves: p.waves.map((w) => ({
      ...w,
      width: Math.min(FIELD.width, w.width * g),
      height: Math.min(FIELD.height, w.height * g),
    })),
  };
}

/**
 * The stage in effect for the current run. In endless mode each completed lap
 * scales timing down (faster waves), grows the pop-up bands, and raises the
 * required hold — so difficulty climbs without bound and the field eventually
 * has no safe space, overwhelming even a perfect player.
 */
export function effectiveStage(run: Run): Stage {
  const base = STAGES[run.stage]!;
  if (run.mode !== 'endless' || run.lap === 0) return base;
  const t = Math.pow(0.82, run.lap);
  const g = 1 + 0.08 * run.lap;
  const s: Stage = {
    ...base,
    required: Math.round(base.required * (1 + 0.12 * run.lap)),
    lead: Math.max(120, base.lead * t),
    waveTime: Math.max(150, base.waveTime * t),
    warning: Math.max(90, base.warning * t),
    travel: Math.max(140, base.travel * t),
    waves: base.waves.map((w) => ({
      ...w,
      width: Math.min(FIELD.width, w.width * g),
      height: Math.min(FIELD.height, w.height * g),
    })),
  };
  if (base.secondary) s.secondary = scalePattern(base.secondary, t, g);
  return s;
}

export function advance(run: Run, delta: number, pointer: Pointer): void {
  if (run.result || !Number.isFinite(delta) || delta <= 0) return;

  const stage = effectiveStage(run);
  run.elapsed += delta;
  run.stageTime += delta;

  if (
    pointer.inside &&
    run.elapsed >= run.protectedUntil &&
    wavesAt(stage, run.stageTime).some(
      (wave) => wave?.kind === 'attack' && contains(wave.rect, pointer.x, pointer.y)
    )
  ) {
    run.hits += 1;
    run.held = Math.max(0, run.held - 550);
    run.protectedUntil = run.elapsed + 910;
    if (run.hits >= TOTAL_CHANCES) run.result = 'blocked';
    return;
  }
  if (
    !pointer.inside ||
    !pointer.held ||
    run.elapsed < run.protectedUntil ||
    !contains(stage.target, pointer.x, pointer.y)
  )
    return;

  run.held += delta;
  if (run.held < stage.required) return;

  // Stage cleared.
  run.depth += 1;
  if (run.mode === 'endless') {
    run.stage += 1;
    if (run.stage >= STAGES.length) {
      run.stage = 0;
      run.lap += 1;
    }
    run.stageTime = 0;
    run.held = 0;
    return;
  }
  if (run.stage === STAGES.length - 1) {
    run.held = stage.required;
    run.result = 'cancelled';
    return;
  }
  run.stage += 1;
  run.stageTime = 0;
  run.held = 0;
}

export function betterScore(candidate: { time: number; hits: number }, saved: { time: number; hits: number } | null): boolean {
  return !saved || candidate.time < saved.time || (candidate.time === saved.time && candidate.hits < saved.hits);
}

export function formatDuration(milliseconds: number): string {
  return (milliseconds / 1000).toFixed(2) + ' s';
}

// Elapsed-time clock for the speedrun HUD: m:ss.t (counts up, no limit).
export function formatElapsed(milliseconds: number): string {
  const tenths = Math.floor(milliseconds / 100);
  const mins = Math.floor(tenths / 600);
  const secs = Math.floor((tenths % 600) / 10);
  return mins + ':' + String(secs).padStart(2, '0') + '.' + (tenths % 10);
}

export function todayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}