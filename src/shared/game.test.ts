import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STAGES,
  MAX_SCORE_MS,
  TOTAL_CHANCES,
  advance,
  betterScore,
  contains,
  activeWaves,
  createRun,
  effectiveStage,
  endlessWaves,
  waveAt,
  wavesAt,
} from './game.ts';
import type { Pointer, Stage } from './game.ts';

function aimAtTarget(stage: Stage = STAGES[0]!): Pointer {
  return {
    x: stage.target.x + stage.target.width / 2,
    y: stage.target.y + stage.target.height / 2,
    inside: true,
    held: true,
  };
}

test('only holding inside the real button fills the meter', () => {
  const run = createRun();
  const aim = aimAtTarget();
  advance(run, 100, { ...aim, held: false });
  advance(run, 100, { ...aim, x: 0 });
  advance(run, 100, { ...aim, inside: false });
  assert.equal(run.held, 0);
  advance(run, 150, aim);
  assert.equal(run.held, 150);
  advance(run, 100, { ...aim, held: false });
  assert.equal(run.held, 150);
});

test('stripes give you time to move before a pop-up costs a life', () => {
  const run = createRun();
  const aim = aimAtTarget();
  const stage = STAGES[0]!;
  advance(run, stage.lead + 50, aim);
  assert.equal(waveAt(stage, run.stageTime)!.kind, 'warning');
  assert.equal(run.hits, 0);
  assert.ok(run.held > 0);
  for (let step = 0; step < 110 && !run.hits; step++) advance(run, 16, aim);
  assert.equal(run.hits, 1);
  for (let step = 0; step < 40; step++) advance(run, 16, aim);
  assert.equal(run.hits, 1);
});

test('holding in one place costs all 3 lives', () => {
  const run = createRun();
  for (let step = 0; step < 70_000 && !run.result; step += 16) {
    advance(run, 16, aimAtTarget(STAGES[run.stage]!));
  }
  assert.equal(run.result, 'blocked');
  assert.equal(run.hits, TOTAL_CHANCES);
});

test('precise dodges can clear all five levels (fastest-time speedrun)', () => {
  const run = createRun();
  const splits: number[] = [];
  let started = 0;
  while (run.elapsed < MAX_SCORE_MS && !run.result) {
    const index = run.stage;
    const stage = STAGES[index]!;
    const aimed = aimAtTarget(stage);
    const danger = wavesAt(stage, run.stageTime + 16).some(
      (wave) => wave?.kind === 'attack' && contains(wave.rect, aimed.x, aimed.y)
    );
    advance(run, 16, danger ? { x: 35, y: 35, inside: true, held: false } : aimed);
    if (run.stage !== index || run.result) {
      splits.push(run.elapsed - started);
      started = run.elapsed;
    }
  }
  assert.equal(run.result, 'cancelled');
  assert.equal(run.hits, 0);
  assert.equal(splits.length, 5);
  assert.ok(splits[3]! > splits[2]! && splits[3]! - splits[2]! < 2_500, splits);
  assert.ok(splits[4]! > splits[3]! + 5_000, splits);
  assert.ok(run.elapsed < MAX_SCORE_MS);
});

test('a pop-up from the second direction can cost a life in Final Offer', () => {
  const stage = STAGES.at(-1)!;
  const aim = aimAtTarget(stage);
  const warning = wavesAt(stage, stage.secondary!.lead + 16)[1]!;
  assert.equal(warning.kind, 'warning');
  assert.equal(warning.axis, 'y');

  const run = { ...createRun(), stage: STAGES.length - 1 };
  for (let time = 16; time <= 2 * stage.waveTime; time += 16) {
    const [first, second] = wavesAt(stage, time);
    if (
      second?.kind === 'attack' &&
      contains(second.rect, aim.x, aim.y) &&
      first?.kind === 'attack' &&
      !contains(first.rect, aim.x, aim.y)
    ) {
      run.stageTime = time - 16;
      advance(run, 16, aim);
      break;
    }
  }
  assert.equal(run.hits, 1);
});

test('there is no time limit: a run only ends on a win or 3 hits', () => {
  const run = createRun();
  const aim = { ...aimAtTarget(), inside: false };
  advance(run, MAX_SCORE_MS + 25, aim);
  assert.equal(run.result, null, 'no expiry — still playing');
  assert.equal(run.elapsed, MAX_SCORE_MS + 25);
  advance(run, 100, aimAtTarget());
  assert.equal(run.held, 100, 'holding still fills after the old limit');
});

test('a faster run wins and ties go to the player with more lives left', () => {
  const saved = { time: 28_000, hits: 1 };
  assert.equal(betterScore({ time: 29_000, hits: 0 }, saved), false);
  assert.equal(betterScore({ time: 27_000, hits: 2 }, saved), true);
  assert.equal(betterScore({ time: 28_000, hits: 0 }, saved), true);
});
test('endless waves ramp 3 -> 4 -> 5 per cycle as depth grows', () => {
  const perCycle = (depth: number) => {
    const run = { ...createRun('endless'), depth };
    const seen = new Set<number>();
    for (let t = 0; t < 6000; t += 8) {
      run.stageTime = t;
      for (const w of endlessWaves(run)) seen.add(w.index);
    }
    return seen.size;
  };
  assert.equal(perCycle(5), 3, '3 waves per cycle just after level 5');
  assert.equal(perCycle(7), 4, '4 waves per cycle a bit deeper');
  assert.equal(perCycle(9), 5, '5 waves per cycle deeper still');
  assert.equal(perCycle(50), 5, 'capped at 5');
});

test('endless mode eventually kills even a frame-perfect player', () => {
  const run = createRun('endless');
  let steps = 0;
  while (!run.result && steps < 400_000) {
    const stage = effectiveStage(run);
    const aimed = aimAtTarget(stage);
    const probe = { ...run, stageTime: run.stageTime + 16 };
    const danger = activeWaves(probe).some(
      (wave) => wave?.kind === 'attack' && contains(wave.rect, aimed.x, aimed.y)
    );
    advance(run, 16, danger ? { x: 35, y: 35, inside: true, held: false } : aimed);
    steps += 1;
  }
  assert.equal(run.result, 'blocked', 'the endless climb is eventually lethal');
  assert.ok(run.depth > 5, 'the player cleared more than one full lap first');
});
