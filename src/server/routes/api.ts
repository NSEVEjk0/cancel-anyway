import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  ErrorResponse,
  InitResponse,
  LeaderboardEntry,
  Score,
  SubmitResponse,
} from '../../shared/api';

export const api = new Hono();

const TIME_LIMIT = 60_000;
const TOTAL_CHANCES = 3;
const BOARD_SIZE = 10;

function todayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function boardKey(postId: string, day: string): string {
  return `ca:board:${postId}:${day}`;
}

function bestKey(postId: string, username: string): string {
  return `ca:best:${postId}:${username.toLowerCase()}`;
}

/** Encode a player's best run as the sorted-set member (score = time). */
function memberOf(username: string, score: Score): string {
  return `${username}|${score.time}|${score.hits}`;
}

function parseMember(member: string): LeaderboardEntry {
  const [username, time, hits] = member.split('|');
  return {
    username: username ?? 'anon',
    time: Number(time ?? TIME_LIMIT),
    hits: Number(hits ?? TOTAL_CHANCES),
  };
}

/** Read the top N of a day's leaderboard (lowest time first). */
async function readBoard(postId: string, day: string): Promise<LeaderboardEntry[]> {
  const rows = await redis.zRange(boardKey(postId, day), 0, BOARD_SIZE - 1, {
    by: 'rank',
  });
  return rows.map((row) => parseMember(row.member));
}

function validScore(input: unknown): input is Score {
  if (!input || typeof input !== 'object') return false;
  const s = input as Record<string, unknown>;
  return (
    typeof s.time === 'number' &&
    Number.isFinite(s.time) &&
    s.time > 0 &&
    s.time < TIME_LIMIT &&
    typeof s.hits === 'number' &&
    Number.isInteger(s.hits) &&
    s.hits >= 0 &&
    s.hits < TOTAL_CHANCES
  );
}

async function readStoredBest(postId: string, username: string): Promise<Score | null> {
  const raw = await redis.get(bestKey(postId, username));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Score;
    return validScore(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required but missing from context' },
      400
    );
  }

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const day = todayKey(new Date());
    const [leaderboard, best] = await Promise.all([
      readBoard(postId, day),
      readStoredBest(postId, username),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId,
      username,
      best,
      leaderboard,
      today: day,
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Initialization failed' },
      400
    );
  }
});

api.post('/submit', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>({ status: 'error', message: 'invalid JSON' }, 400);
  }
  if (!validScore(body)) {
    return c.json<ErrorResponse>({ status: 'error', message: 'invalid score' }, 400);
  }
  const score: Score = { time: Math.round(body.time), hits: body.hits };

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const day = todayKey(new Date());
    const key = boardKey(postId, day);
    const member = memberOf(username, score);

    // Keep each player's single best run of the day. zAdd updates the score of
    // an existing member, so re-adding on a new best replaces the old run.
    const existing = await redis.zScore(key, member);
    if (existing === undefined || score.time < existing) {
      await redis.zAdd(key, { score: score.time, member });
      // Trim to the top N (lowest times).
      await redis.zRemRangeByRank(key, 0, -(BOARD_SIZE + 1));
    }

    // Persist the player's all-time best for this post.
    const storedBest = await readStoredBest(postId, username);
    const dayBest: Score = existing === undefined || score.time < existing ? score : { time: existing, hits: 0 };
    const allTimeBest = storedBest && storedBest.time <= dayBest.time ? storedBest : dayBest;
    await redis.set(bestKey(postId, username), JSON.stringify(allTimeBest));

    const leaderboard = await readBoard(postId, day);
    const rank = await redis.zRank(key, member);

    return c.json<SubmitResponse>({
      type: 'submit',
      postId,
      best: allTimeBest,
      leaderboard,
      rank: rank === undefined ? null : rank + 1,
    });
  } catch (error) {
    console.error(`API Submit Error for post ${postId}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Submit failed' }, 400);
  }
});