// Daily leaderboard logic — pure and Redis-agnostic so it can be unit-tested.
//
// Model: one sorted-set entry per player per day, keyed by the player's name
// (stable member) with score = best time. Hits (lives used) live in a parallel
// hash because a sorted-set member is just a string. Re-adding the same member
// with a lower score updates the player's standing in place — no duplicates.

import type { LeaderboardEntry, Score } from './api';

// No in-game limit (fastest-time speedrun); sanity cap for submitted scores.
export const MAX_SCORE_MS = 20 * 60_000;
export const TOTAL_CHANCES = 3;
export const BOARD_SIZE = 10;

/** Minimal Redis surface the leaderboard needs (subset of Devvit's client). */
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

export function boardKey(postId: string, day: string): string {
  return `ca:board:${postId}:${day}`;
}

export function hitsKey(postId: string, day: string): string {
  return `ca:hits:${postId}:${day}`;
}

export function bestKey(postId: string, username: string): string {
  return `ca:best:${postId}:${username.toLowerCase()}`;
}

export function validScore(input: unknown): input is Score {
  if (!input || typeof input !== 'object') return false;
  const s = input as Record<string, unknown>;
  return (
    typeof s.time === 'number' &&
    Number.isFinite(s.time) &&
    s.time > 0 &&
    s.time < MAX_SCORE_MS &&
    typeof s.hits === 'number' &&
    Number.isInteger(s.hits) &&
    s.hits >= 0 &&
    s.hits < TOTAL_CHANCES
  );
}

/** Top N of a day's board, lowest time first. */
export async function readBoard(
  store: BoardStore,
  postId: string,
  day: string,
  size = BOARD_SIZE
): Promise<LeaderboardEntry[]> {
  const rows = await store.zRange(boardKey(postId, day), 0, size - 1, { by: 'rank' });
  const hits = hitsKey(postId, day);
  return Promise.all(
    rows.map(async (row) => ({
      username: row.member,
      time: row.score,
      hits: Number(await store.hGet(hits, row.member)) || 0,
    }))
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

export interface SubmitResult {
  best: Score;
  leaderboard: LeaderboardEntry[];
  rank: number | null;
}

/** Record a finished run; keep each player's single best of the day. */
export async function submitRun(
  store: BoardStore,
  input: { postId: string; day: string; username: string; score: Score; size?: number }
): Promise<SubmitResult> {
  const { postId, day, username, score } = input;
  const size = input.size ?? BOARD_SIZE;
  const bKey = boardKey(postId, day);
  const hKey = hitsKey(postId, day);

  const existing = await store.zScore(bKey, username);
  const existingHits =
    existing === undefined ? undefined : Number(await store.hGet(hKey, username)) || 0;
  const improved =
    existing === undefined ||
    score.time < existing ||
    (score.time === existing && score.hits < existingHits!);

  if (improved) {
    await store.zAdd(bKey, { score: score.time, member: username });
    await store.hSet(hKey, { [username]: String(score.hits) });
    // Trim to the top N — but only when the set actually exceeds N, otherwise a
    // negative stop index would wrap and drop the fastest players.
    const count = await store.zCard(bKey);
    if (count > size) {
      // Drop everything from rank `size` up (the slowest), keeping the top N.
      await store.zRemRangeByRank(bKey, size, -1);
    }
  }

  const storedBest = await readBest(store, postId, username);
  const dayBest: Score = improved ? score : { time: existing!, hits: existingHits! };
  const allTimeBest =
    !storedBest ||
    dayBest.time < storedBest.time ||
    (dayBest.time === storedBest.time && dayBest.hits < storedBest.hits)
      ? dayBest
      : storedBest;
  await store.set(bestKey(postId, username), JSON.stringify(allTimeBest));

  const leaderboard = await readBoard(store, postId, day, size);
  const rank = await store.zRank(bKey, username);

  return { best: allTimeBest, leaderboard, rank: rank === undefined ? null : rank + 1 };
}