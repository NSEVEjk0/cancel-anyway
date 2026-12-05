import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOARD_SIZE,
  MAX_SCORE_MS,
  bestKey,
  boardKey,
  readBest,
  readBoard,
  submitRun,
  todayKey,
  validScore,
} from './leaderboard.ts';
import type { BoardStore } from './leaderboard.ts';

/** In-memory implementation of the BoardStore surface, for tests. */
class FakeRedis implements BoardStore {
  zsets = new Map<string, { member: string; score: number }[]>();
  hashes = new Map<string, Map<string, string>>();
  kv = new Map<string, string>();

  private zs(key: string) {
    let z = this.zsets.get(key);
    if (!z) {
      z = [];
      this.zsets.set(key, z);
    }
    return z;
  }
  private sorted(key: string) {
    return [...this.zs(key)].sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : 1));
  }
  async zAdd(key: string, m: { score: number; member: string }) {
    const z = this.zs(key);
    const i = z.findIndex((e) => e.member === m.member);
    if (i >= 0) z[i] = m;
    else z.push(m);
    return 1;
  }
  async zScore(key: string, member: string) {
    return this.zs(key).find((e) => e.member === member)?.score;
  }
  async zRank(key: string, member: string) {
    const idx = this.sorted(key).findIndex((e) => e.member === member);
    return idx < 0 ? undefined : idx;
  }
  async zRange(key: string, start: number, stop: number) {
    const s = this.sorted(key);
    const end = stop < 0 ? s.length + stop + 1 : stop + 1;
    return s.slice(start, end).map((e) => ({ member: e.member, score: e.score }));
  }
  async zRemRangeByRank(key: string, start: number, stop: number) {
    const s = this.sorted(key);
    const end = stop < 0 ? s.length + stop + 1 : stop + 1;
    const remove = new Set(s.slice(start, end).map((e) => e.member));
    this.zsets.set(
      key,
      this.zs(key).filter((e) => !remove.has(e.member))
    );
    return remove.size;
  }
  async zCard(key: string) {
    return this.zs(key).length;
  }
  async hSet(key: string, fieldValues: { [field: string]: string }) {
    let h = this.hashes.get(key);
    if (!h) {
      h = new Map();
      this.hashes.set(key, h);
    }
    for (const [f, v] of Object.entries(fieldValues)) h.set(f, v);
    return 1;
  }
  async hGet(key: string, field: string) {
    return this.hashes.get(key)?.get(field);
  }
  async get(key: string) {
    return this.kv.get(key);
  }
  async set(key: string, value: string) {
    this.kv.set(key, value);
    return 'OK';
  }
}

const DAY = todayKey(new Date('2026-12-05T12:00:00Z'));
const POST = 't1';

test('validScore accepts good runs and rejects junk', () => {
  assert.equal(validScore({ time: 30000, hits: 1 }), true);
  assert.equal(validScore({ time: 0, hits: 0 }), false);
  assert.equal(validScore({ time: 60000, hits: 0 }), true);
  assert.equal(validScore({ time: MAX_SCORE_MS + 1, hits: 0 }), false);
  assert.equal(validScore({ time: 30000, hits: 3 }), false);
  assert.equal(validScore({ time: 30000, hits: 1.5 }), false);
  assert.equal(validScore(null), false);
});

test('a player only ever occupies one board slot (new best updates in place)', async () => {
  const r = new FakeRedis();
  await submitRun(r, { postId: POST, day: DAY, username: 'alice', score: { time: 40000, hits: 2 } });
  await submitRun(r, { postId: POST, day: DAY, username: 'alice', score: { time: 30000, hits: 0 } });
  await submitRun(r, { postId: POST, day: DAY, username: 'alice', score: { time: 50000, hits: 1 } });
  const board = await readBoard(r, POST, DAY);
  assert.equal(board.length, 1, 'alice must have exactly one entry');
  assert.equal(board[0]!.username, 'alice');
  assert.equal(board[0]!.time, 30000, 'keeps the lowest time');
  assert.equal(board[0]!.hits, 0, 'hits track the best run');
});

test('board is sorted by time and trimmed to the top N', async () => {
  const r = new FakeRedis();
  for (let i = 0; i < BOARD_SIZE + 5; i++) {
    await submitRun(r, {
      postId: POST,
      day: DAY,
      username: `p${String(i).padStart(2, '0')}`,
      score: { time: (i + 1) * 1000, hits: 0 },
    });
  }
  const board = await readBoard(r, POST, DAY);
  assert.equal(board.length, BOARD_SIZE, 'only top N kept');
  assert.equal(board[0]!.time, 1000, 'fastest first');
  for (let i = 1; i < board.length; i++) {
    assert.ok(board[i]!.time >= board[i - 1]!.time, 'ascending by time');
  }
});

test('rank reflects position after submit', async () => {
  const r = new FakeRedis();
  await submitRun(r, { postId: POST, day: DAY, username: 'slow', score: { time: 50000, hits: 0 } });
  const res = await submitRun(r, { postId: POST, day: DAY, username: 'fast', score: { time: 20000, hits: 0 } });
  assert.equal(res.rank, 1, 'fast is rank 1');
  const board = await readBoard(r, POST, DAY);
  assert.equal(board[0]!.username, 'fast');
});

test('each day has its own board', async () => {
  const r = new FakeRedis();
  const day1 = todayKey(new Date('2026-12-05T00:00:00Z'));
  const day2 = todayKey(new Date('2026-12-06T00:00:00Z'));
  await submitRun(r, { postId: POST, day: day1, username: 'bob', score: { time: 30000, hits: 0 } });
  await submitRun(r, { postId: POST, day: day2, username: 'bob', score: { time: 25000, hits: 0 } });
  assert.equal((await readBoard(r, POST, day1)).length, 1);
  assert.equal((await readBoard(r, POST, day1))[0]!.time, 30000);
  assert.equal((await readBoard(r, POST, day2))[0]!.time, 25000);
  assert.notEqual(boardKey(POST, day1), boardKey(POST, day2));
});

test('all-time personal best persists across days', async () => {
  const r = new FakeRedis();
  const day1 = todayKey(new Date('2026-12-05T00:00:00Z'));
  const day2 = todayKey(new Date('2026-12-06T00:00:00Z'));
  await submitRun(r, { postId: POST, day: day1, username: 'carol', score: { time: 30000, hits: 0 } });
  const res = await submitRun(r, { postId: POST, day: day2, username: 'carol', score: { time: 45000, hits: 0 } });
  assert.equal(res.best.time, 30000, 'slower run does not beat all-time best');
  const stored = await readBest(r, POST, 'carol');
  assert.equal(stored!.time, 30000);
  assert.equal(bestKey(POST, 'carol'), bestKey(POST, 'CAROL'), 'best key is case-insensitive');
});

test('equal time breaks ties by fewer hits', async () => {
  const r = new FakeRedis();
  await submitRun(r, { postId: POST, day: DAY, username: 'd', score: { time: 30000, hits: 2 } });
  const res = await submitRun(r, { postId: POST, day: DAY, username: 'd', score: { time: 30000, hits: 0 } });
  const board = await readBoard(r, POST, DAY);
  assert.equal(board.length, 1);
  assert.equal(board[0]!.hits, 0, 'fewer hits wins the tie');
  assert.equal(res.best.hits, 0);
});