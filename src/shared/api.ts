export type GameMode = 'speedrun' | 'endless';

export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  mode: GameMode;
  best: Score | null;
  leaderboard: LeaderboardEntry[];
  today: string;
};

export type Score = {
  time: number;
  hits: number;
  mode?: GameMode;
  /** Endless only: stages cleared. */
  depth?: number;
};

export type LeaderboardEntry = {
  username: string;
  time: number;
  hits: number;
  /** Endless only. */
  depth?: number;
};

export type SubmitResponse = {
  type: 'submit';
  postId: string;
  best: Score | null;
  leaderboard: LeaderboardEntry[];
  rank: number | null;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};