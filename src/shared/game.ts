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

const BASE_STAGES: Stage[] = [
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

export const STAGES: Stage[] = BASE_STAGES;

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

/** The button/target stage in effect (endless uses the normal stage). */
export function effectiveStage(run: Run): Stage {
  return STAGES[run.stage]!;
}

/** Deterministic pseudo-random in [0,1) from an integer seed (no Math.random). */
function hash01(n: number): number {
  let x = (n | 0) + 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  x = (x ^ (x >>> 15)) >>> 0;
  return x / 4294967296;
}

/**
 * Endless waves (after the 5 base levels): up to 5 concurrent pop-ups from
 * different edges at staggered times, each cycle faster without bound. The
 * count ramps 3 -> 4 -> 5; travel shrinks geometrically toward a floor.
 */
export function endlessWaves(run: Run): WaveInstance[] {
  const cycle = Math.max(0, run.depth - STAGES.length); // 0 just after clearing 5
  const count = Math.min(5, 3 + Math.floor(cycle / 2)); // 3,3,4,4,5,5,...
  const speed = Math.pow(0.8, cycle);
  const warn = Math.max(60, 480 * speed);
  const travel = Math.max(55, 820 * speed);
  const stagger = Math.max(70, 600 * speed);
  const gap = Math.max(50, 260 * speed);
  const period = warn + travel + gap; // each slot repeats continuously
  // Bands grow with depth until they blanket the field — no safe spot remains.
  const band = Math.min(FIELD.height, 120 * (1 + 0.12 * cycle));
  const len = Math.min(FIELD.width, 200 * (1 + 0.1 * cycle));
  const out: WaveInstance[] = [];
  const t = run.stageTime;
  for (let i = 0; i < count; i++) {
    const shifted = t - i * stagger;
    if (shifted < 0) continue;
    const occ = Math.floor(shifted / period); // which repetition (varies position)
    const local = shifted - occ * period;
    const edge = (i + occ) % 4; // 0 top, 1 right, 2 bottom, 3 left
    const horizontal = edge === 1 || edge === 3;
    const dir: 1 | -1 = edge === 0 || edge === 3 ? 1 : -1;
    const crossMax = (horizontal ? FIELD.height : FIELD.width) - band;
    const cross = band / 2 + hash01(i * 131 + occ * 977 + cycle * 53) * crossMax;
    if (local < warn) {
      out.push({
        index: i,
        kind: 'warning',
        direction: dir,
        axis: horizontal ? 'x' : 'y',
        rect: horizontal
          ? { x: 0, y: cross - band / 2, width: FIELD.width, height: band }
          : { x: cross - band / 2, y: 0, width: band, height: FIELD.height },
      });
    } else if (local < warn + travel) {
      const f = (local - warn) / travel;
      const end = horizontal ? FIELD.width : FIELD.height;
      const pos = dir === 1 ? -len + f * (end + len) : end - f * (end + len);
      out.push({
        index: i,
        kind: 'attack',
        axis: horizontal ? 'x' : 'y',
        direction: dir,
        label: 'POP-UP',
        rect: horizontal
          ? { x: pos, y: cross - band / 2, width: len, height: band }
          : { x: cross - band / 2, y: pos, width: band, height: len },
      });
    }
  }
  return out;
}

/** All active waves for the run: endless spawner past level 5, else stage waves. */
export function activeWaves(run: Run): (WaveInstance | null)[] {
  if (run.mode === 'endless' && run.depth >= STAGES.length) {
    return endlessWaves(run);
  }
  return wavesAt(effectiveStage(run), run.stageTime);
}

export function advance(run: Run, delta: number, pointer: Pointer): void {
  if (run.result || !Number.isFinite(delta) || delta <= 0) return;

  const stage = effectiveStage(run);
  run.elapsed += delta;
  run.stageTime += delta;

  if (
    pointer.inside &&
    run.elapsed >= run.protectedUntil &&
    activeWaves(run).some(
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