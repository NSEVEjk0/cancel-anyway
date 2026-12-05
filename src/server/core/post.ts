import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Cancel Anyway — 60 seconds to cancel',
  });
};