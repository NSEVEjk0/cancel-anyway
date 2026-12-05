export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  best: Score | null;
  leaderboard: LeaderboardEntry[];
  today: string;
};

export type Score = {
  time: number;
  hits: number;
};

export type LeaderboardEntry = {
  username: string;
  time: number;
  hits: number;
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