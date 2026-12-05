import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => {
  return (
    <div className="ca-splash">
      <div className="ca-splash-inner">
        <div className="ca-mark" aria-hidden="true">
          ×
        </div>
        <h1>
          Cancel Anyway<span>.</span>
        </h1>
        <p className="ca-tag">You have 60 seconds to cancel a subscription.</p>
        <p className="ca-sub">
          Hold the green button. Dodge the pop-ups. Five levels of dark
          patterns stand between you and a cancelled plan.
        </p>
        <button
          className="ca-primary ca-start"
          type="button"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          Start run <span aria-hidden="true">↗</span>
        </button>
        <p className="ca-hint">
          Hold with mouse or touch · Arrow keys + Space on a keyboard
        </p>
      </div>
      <div className="ca-daily">
        <span className="ca-daily-dot" aria-hidden="true" />
        A new daily leaderboard every day
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);