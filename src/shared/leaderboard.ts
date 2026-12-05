// Daily leaderboard logic — pure and Redis-agnostic so it can be unit-tested.
//
// Two modes share one store:
//  - speedrun: score = clear time (lower is better).
//  - endless:  score = stages cleared / depth (higher is better); stored as a
//              negative so ascending rank still means "best first".
// One sorted-set entry per player per day per mode (stable member = username);
// hits live in a parallel hash. Re-adding the same member with a better score
// updates the player in place — no duplicates.

import type { GameMode, LeaderboardEntry, Score } from './api';

export const MAX_SCORE_MS = 20 * 60_000;
export const BOARD_SIZE = 10;

export interface BoardStore {
  zAdd(key: string, member: { score: number; member: string }): Promise<unknown>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zRange(
    key: string,
    start: number,
    stop: number,
    options: { by: 'rank' }
  ): Promise<{ member: string; score: number }[]>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<unknown>;
  zCard(key: string): Promise<number>;
  hSet(key: string, fieldValues: { [field: string]: string }): Promise<unknown>;
  hGet(key: string, field: string): Promise<string | undefined>;
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<unknown>;
}

export function todayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function boardKey(postId: string, day: string, mode: GameMode): string {
  return `ca:board:${postId}:${day}:${mode}`;
}

export function entryKey(
  postId: string,
  day: string,
  mode: GameMode,
  username: string
): string {
  return `ca:entry:${postId}:${day}:${mode}:${username}`;
}

export function bestKey(postId: string, username: string): string {
  return `ca:best:${postId}:${username.toLowerCase()}`;
}

export function validScore(input: unknown): input is Score {
  if (!input || typeof input !== 'object') return false;
  const s = input as Record<string, unknown>;
  const base =
    typeof s.time === 'number' &&
    Number.isFinite(s.time) &&
    s.time > 0 &&
    s.time < MAX_SCORE_MS &&
    typeof s.hits === 'number' &&
    Number.isInteger(s.hits) &&
    s.hits >= 0 &&
    s.hits < 3;
  if (!base) return false;
  if (s.mode === 'endless') {
    return typeof s.depth === 'number' && Number.isInteger(s.depth) && s.depth > 0;
  }
  return s.mode === undefined || s.mode === 'speedrun';
}

/** The value stored in the sorted set — lower always means better. */
function sortScore(score: Score): number {
  if (score.mode === 'endless') return -(score.depth ?? 0);
  // Speedrun: time, with fewer hits as a fractional tiebreak.
  return score.time + score.hits / 1000;
}

/** Top N of a day's board for a mode, best first. */
export async function readBoard(
  store: BoardStore,
  postId: string,
  day: string,
  mode: GameMode,
  size = BOARD_SIZE
): Promise<LeaderboardEntry[]> {
  const rows = await store.zRange(boardKey(postId, day, mode), 0, size - 1, { by: 'rank' });
  return Promise.all(
    rows.map(async (row) => {
      const raw = await store.get(entryKey(postId, day, mode, row.member));
      if (!raw) return { username: row.member, time: MAX_SCORE_MS, hits: 0 } as LeaderboardEntry;
      try {
        return JSON.parse(raw) as LeaderboardEntry;
      } catch {
        return { username: row.member, time: MAX_SCORE_MS, hits: 0 } as LeaderboardEntry;
      }
    })
  );
}

export async function readBest(
  store: BoardStore,
  postId: string,
  username: string
): Promise<Score | null> {
  const raw = await store.get(bestKey(postId, username));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Score;
    return validScore(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Is `a` a better all-time run than `b` for the same mode? */
function betterAllTime(a: Score, b: Score | null): boolean {
  if (!b) return true;
  if (a.mode === 'endless' || b.mode === 'endless') {
    return (a.depth ?? 0) > (b.depth ?? 0);
  }
  return a.time < b.time || (a.time === b.time && a.hits < b.hits);
}

export interface SubmitResult {
  best: Score;
  leaderboard: LeaderboardEntry[];
  rank: number | null;
}

/** Record a finished run; keep each player's single best of the day for the mode. */
export async function submitRun(
  store: BoardStore,
  input: { postId: string; day: string; mode: GameMode; username: string; score: Score; size?: number }
): Promise<SubmitResult> {
  const { postId, day, mode, username, score } = input;
  const size = input.size ?? BOARD_SIZE;
  const bKey = boardKey(postId, day, mode);
  const eKey = entryKey(postId, day, mode, username);

  const existing = await store.zScore(bKey, username);
  const cand = sortScore(score);
  const improved = existing === undefined || cand < existing;

  if (improved) {
    const entry: LeaderboardEntry = {
      username,
      time: Math.round(score.time),
      hits: score.hits,
    };
    if (mode === 'endless') entry.depth = score.depth ?? 0;
    await store.zAdd(bKey, { score: cand, member: username });
    await store.set(eKey, JSON.stringify(entry));
    const count = await store.zCard(bKey);
    if (count > size) {
      await store.zRemRangeByRank(bKey, size, -1);
    }
  }

  const storedBest = await readBest(store, postId, username);
  const dayBest: Score =
    improved || !storedBest || storedBest.mode !== mode
      ? score
      : storedBest.mode === mode && betterAllTime(score, storedBest)
        ? score
        : storedBest;
  const allTimeBest = betterAllTime(dayBest, storedBest) ? dayBest : storedBest!;
  await store.set(bestKey(postId, username), JSON.stringify(allTimeBest));

  const leaderboard = await readBoard(store, postId, day, mode, size);
  const rank = await store.zRank(bKey, username);

  return { best: allTimeBest, leaderboard, rank: rank === undefined ? null : rank + 1 };
}