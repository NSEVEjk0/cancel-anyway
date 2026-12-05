import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type { ErrorResponse, InitResponse, SubmitResponse } from '../../shared/api';
import {
  readBest,
  readBoard,
  submitRun,
  todayKey,
  validScore,
} from '../../shared/leaderboard';
import type { BoardStore } from '../../shared/leaderboard';

export const api = new Hono();

// The Devvit Redis client satisfies the BoardStore surface the leaderboard needs.
const store = redis as unknown as BoardStore;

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
      readBoard(store, postId, day),
      readBest(store, postId, username),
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
  const score = { time: Math.round(body.time), hits: body.hits };

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const day = todayKey(new Date());
    const result = await submitRun(store, { postId, day, username, score });

    return c.json<SubmitResponse>({
      type: 'submit',
      postId,
      best: result.best,
      leaderboard: result.leaderboard,
      rank: result.rank,
    });
  } catch (error) {
    console.error(`API Submit Error for post ${postId}:`, error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Submit failed' }, 400);
  }
});