import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type { ErrorResponse, GameMode, InitResponse, SubmitResponse } from '../../shared/api';
import {
  readBest,
  readBoard,
  submitRun,
  todayKey,
  validScore,
} from '../../shared/leaderboard';
import type { BoardStore } from '../../shared/leaderboard';

export const api = new Hono();

const store = redis as unknown as BoardStore;

function parseMode(input: string | undefined): GameMode {
  return input === 'endless' ? 'endless' : 'speedrun';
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
    const mode = parseMode(c.req.query('mode'));
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const day = todayKey(new Date());
    const [leaderboard, best] = await Promise.all([
      readBoard(store, postId, day, mode),
      readBest(store, postId, username),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId,
      username,
      mode,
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
  const mode: GameMode = body.mode === 'endless' ? 'endless' : 'speedrun';
  const score = {
    time: Math.round(body.time),
    hits: body.hits,
    mode,
    ...(mode === 'endless' ? { depth: body.depth } : {}),
  };

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const day = todayKey(new Date());
    const result = await submitRun(store, { postId, day, mode, username, score });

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