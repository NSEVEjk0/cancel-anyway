import './index.css';

import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import {
  FIELD,
  STAGES,
  MAX_SCORE_MS,
  TOTAL_CHANCES,
  advance,
  betterScore,
  contains,
  activeWaves,
  createRun,
  effectiveStage,
  formatDuration,
  formatElapsed,
} from '../shared/game';
import type { GameMode, Pointer, Run, WaveInstance } from '../shared/game';
import type { LeaderboardEntry, Score, SubmitResponse } from '../shared/api';

type Mode = 'ready' | 'playing' | 'paused' | 'finished';

const BEST_KEY = 'ca.best.v1';

function loadBest(): Score | null {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const score = JSON.parse(raw) as Score;
    if (
      Number.isFinite(score.time) &&
      score.time > 0 &&
      score.time < MAX_SCORE_MS &&
      Number.isInteger(score.hits) &&
      score.hits >= 0 &&
      score.hits < TOTAL_CHANCES
    )
      return score;
  } catch {
    // A blocked or cleared store should not prevent play.
  }
  return null;
}

function pct(value: number, total: number): string {
  return (value / total) * 100 + '%';
}

function waveStyle(wave: WaveInstance): CSSProperties {
  return {
    left: pct(wave.rect.x, FIELD.width),
    top: pct(wave.rect.y, FIELD.height),
    width: pct(wave.rect.width, FIELD.width),
    height: pct(wave.rect.height, FIELD.height),
  };
}

const App = () => {
  const [mode, setMode] = useState<Mode>('ready');
  const [run, setRun] = useState<Run>(() => createRun());
  const [best, setBest] = useState<Score | null>(() => loadBest());
  const [username, setUsername] = useState<string>('you');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [boards, setBoards] = useState<{ speedrun: LeaderboardEntry[]; endless: LeaderboardEntry[] }>({
    speedrun: [],
    endless: [],
  });
  const [today, setToday] = useState<string>('');
  const [rank, setRank] = useState<number | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [selectedMode, setSelectedMode] = useState<GameMode>('speedrun');

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<Pointer>({ x: FIELD.width / 2, y: FIELD.height / 2, inside: false, held: false });
  const keysRef = useRef<Set<string>>(new Set());
  const keyboardRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const modeRef = useRef<Mode>('ready');
  const runRef = useRef<Run>(run);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef<number | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const soundRef = useRef(false);
  const submittedRef = useRef(false);

  modeRef.current = mode;
  runRef.current = run;
  soundRef.current = soundOn;

  /* ------------------------------ server sync ----------------------------- */

  const loadBoards = useCallback(async () => {
    try {
      const [s, e] = await Promise.all([
        fetch('/api/init?mode=speedrun').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/init?mode=endless').then((r) => (r.ok ? r.json() : null)),
      ]);
      const sb: LeaderboardEntry[] = s?.leaderboard ?? [];
      const eb: LeaderboardEntry[] = e?.leaderboard ?? [];
      setBoards({ speedrun: sb, endless: eb });
      setLeaderboard(selectedMode === 'endless' ? eb : sb);
      setToday(s?.today ?? e?.today ?? '');
      const b = selectedMode === 'endless' ? e?.best : s?.best;
      setBest(b ?? null);
      if (s?.username) setUsername(s.username);
    } catch {
      // Offline is fine — the game still plays.
    }
  }, [selectedMode]);

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  const submitScore = useCallback(
    async (score: Score) => {
      try {
        const res = await fetch('/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(score),
        });
        if (!res.ok) return;
        const data: SubmitResponse = await res.json();
        setLeaderboard(data.leaderboard ?? []);
        setBoards((prev) => ({ ...prev, [selectedMode]: data.leaderboard ?? [] }));
        setBest(data.best ?? score);
        setRank(data.rank ?? null);
      } catch {
        // Keep the local best even if the leaderboard is unreachable.
      }
    },
    [selectedMode]
  );

  /* -------------------------------- audio -------------------------------- */

  const tone = useCallback((type: keyof typeof FREQUENCIES) => {
    if (!soundRef.current) return;
    const audio = audioRef.current;
    if (!audio || audio.state !== 'running') return;
    const [first, last, length] = FREQUENCIES[type];
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.setValueAtTime(first, now);
    oscillator.frequency.exponentialRampToValueAtTime(last, now + length);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(now + length);
  }, []);

  const toggleSound = useCallback(async () => {
    if (!soundRef.current) {
      const Audio = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      audioRef.current ??= new Audio();
      try {
        await audioRef.current.resume();
      } catch {
        return;
      }
    }
    setSoundOn((v) => !v);
  }, []);

  /* ------------------------------ game loop ------------------------------ */

  const finish = useCallback(
    (finalRun: Run) => {
      const endless = finalRun.mode === 'endless';
      const won = finalRun.result === 'cancelled';
      const score: Score = endless
        ? { time: Math.round(finalRun.elapsed), hits: finalRun.hits, mode: 'endless', depth: finalRun.depth }
        : { time: Math.round(finalRun.elapsed), hits: finalRun.hits, mode: 'speedrun' };
      const isRecord = endless
        ? finalRun.depth > 0 && (!best || best.mode !== 'endless' || finalRun.depth > (best.depth ?? 0))
        : won && betterScore(score, best);
      if (isRecord) {
        setBest(score);
        try {
          localStorage.setItem(BEST_KEY, JSON.stringify(score));
        } catch {
          // Keep the best for this visit when storage is unavailable.
        }
      }
      setMode('finished');
      modeRef.current = 'finished';
      tone(won ? 'win' : 'lose');
      const title = endless ? 'Run over' : won ? 'Subscription cancelled' : 'Cancellation blocked';
      setAnnounce(title);
      if (!submittedRef.current && (endless || won)) {
        submittedRef.current = true;
        void submitScore(score);
      }
    },
    [best, submitScore, tone]
  );

  useEffect(() => {
    const frame = (now: number) => {
      if (modeRef.current === 'playing') {
        const current = runRef.current;
        const elapsed = lastRef.current === null ? 0 : now - lastRef.current;
        lastRef.current = now;
        const previousHits = current.hits;
        const previousStage = current.stage;
        let remaining = elapsed;
        while (remaining > 0 && !current.result) {
          const step = Math.min(remaining, 16);
          if (keyboardRef.current) moveWithKeyboard(step);
          advance(current, step, pointerRef.current);
          remaining -= step;
        }
        if (current.result) {
          setRun({ ...current });
          runRef.current = current;
          finish(current);
        } else {
          if (current.hits > previousHits) {
            tone('hit');
            setAnnounce((TOTAL_CHANCES - current.hits) + (TOTAL_CHANCES - current.hits === 1 ? ' life left.' : ' lives left.'));
          }
          if (current.stage !== previousStage) tone('phase');
          setRun({ ...current });
        }
      } else {
        lastRef.current = null;
      }
      rafRef.current = requestAnimationFrame(frame);
    };
    rafRef.current = requestAnimationFrame(frame);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [finish, tone]);

  function moveWithKeyboard(delta: number) {
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      KeyA: [-1, 0],
      KeyD: [1, 0],
      KeyW: [0, -1],
      KeyS: [0, 1],
    };
    let x = 0;
    let y = 0;
    for (const key of keysRef.current) {
      const dir = directions[key];
      if (!dir) continue;
      x += dir[0];
      y += dir[1];
    }
    const distance = Math.hypot(x, y);
    const p = pointerRef.current;
    if (distance) {
      const scale = (delta * 0.49) / distance;
      p.x = Math.min(FIELD.width - 12, Math.max(12, p.x + x * scale));
      p.y = Math.min(FIELD.height - 12, Math.max(12, p.y + y * scale));
    }
    p.held = keysRef.current.has('Space');
    p.inside = true;
  }

  /* ------------------------------- controls ------------------------------ */

  const releaseInput = useCallback((clearAim = false) => {
    const capture = pointerIdRef.current;
    pointerIdRef.current = null;
    keysRef.current.clear();
    pointerRef.current.held = false;
    if (clearAim) pointerRef.current.inside = false;
    if (capture !== null && arenaRef.current?.hasPointerCapture(capture)) {
      arenaRef.current.releasePointerCapture(capture);
    }
  }, []);

  const start = useCallback(
    (m: GameMode) => {
      releaseInput(true);
      keyboardRef.current = false;
      submittedRef.current = false;
      setSelectedMode(m);
      const first = STAGES[0]!;
      pointerRef.current = {
        x: first.target.x + first.target.width / 2,
        y: first.target.y + first.target.height + 35,
        inside: false,
        held: false,
      };
      const fresh = createRun(m);
      runRef.current = fresh;
      setRun(fresh);
      setRank(null);
      lastRef.current = null;
      modeRef.current = 'playing';
      setMode('playing');
      tone('start');
      arenaRef.current?.focus();
    },
    [releaseInput, tone]
  );

  const pause = useCallback(
    (focus = true) => {
      if (modeRef.current !== 'playing') return;
      releaseInput();
      modeRef.current = 'paused';
      setMode('paused');
      setAnnounce('Paused.');
      if (focus) arenaRef.current?.focus();
    },
    [releaseInput]
  );

  const resume = useCallback(() => {
    modeRef.current = 'playing';
    setMode('playing');
    lastRef.current = null;
    setAnnounce('Resumed.');
    arenaRef.current?.focus();
  }, []);

  const aim = useCallback((clientX: number, clientY: number) => {
    const el = arenaRef.current;
    if (!el) return;
    const bounds = el.getBoundingClientRect();
    const p = pointerRef.current;
    p.x = ((clientX - bounds.left) / bounds.width) * FIELD.width;
    p.y = ((clientY - bounds.top) / bounds.height) * FIELD.height;
    p.inside = contains({ x: 0, y: 0, ...FIELD }, p.x, p.y);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (helpOpen) return;
      if (event.code === 'Escape' && (modeRef.current === 'playing' || modeRef.current === 'paused')) {
        if (!event.repeat) {
          event.preventDefault();
          if (modeRef.current === 'paused') resume();
          else pause();
        }
        return;
      }
      const isDir = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(event.code);
      if (modeRef.current !== 'playing' || (!isDir && event.code !== 'Space')) return;
      if ((event.target as HTMLElement)?.closest?.('button, a, input, textarea, select')) return;
      event.preventDefault();
      if (!keyboardRef.current) {
        releaseInput();
        if (!pointerRef.current.inside) {
          const rect = STAGES[runRef.current.stage]!.target;
          pointerRef.current.x = rect.x + rect.width / 2;
          pointerRef.current.y = rect.y + rect.height / 2;
        }
      }
      keyboardRef.current = true;
      pointerRef.current.inside = true;
      keysRef.current.add(event.code);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keysRef.current.delete(event.code);
      if (keyboardRef.current && event.code === 'Space') pointerRef.current.held = false;
    };
    const onBlur = () => pause(false);
    const onVisibility = () => {
      if (document.hidden) pause(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [helpOpen, pause, releaseInput, resume]);

  /* -------------------------------- render ------------------------------- */

  const stage = effectiveStage(run);
  const progress = Math.round((run.held / stage.required) * 100);
  const onTarget = pointerRef.current.inside && contains(stage.target, pointerRef.current.x, pointerRef.current.y);
  const isFilling = mode === 'playing' && pointerRef.current.held && onTarget && run.elapsed >= run.protectedUntil;
  const remainingLives = TOTAL_CHANCES - run.hits;
  const waves: (WaveInstance | null)[] = mode === 'playing' ? activeWaves(run) : [];
  const won = run.result === 'cancelled';
  const myTodayIdx = leaderboard.findIndex((e) => e.username === username);
  const myToday = myTodayIdx >= 0 ? leaderboard[myTodayIdx]! : null;
  const myRank = myTodayIdx >= 0 ? myTodayIdx + 1 : rank;

  return (
    <div className="ca-shell">
      <header className="ca-masthead">
        <div>
          <h1>
            Cancel Anyway<span>.</span>
          </h1>
          <p>Cancel the subscription as fast as you can.</p>
        </div>
        <div className="ca-tools">
          <button className="ca-tool" type="button" aria-pressed={soundOn} onClick={() => void toggleSound()}>
            {soundOn ? 'Sound on' : 'Sound off'}
          </button>
          <button
            className="ca-tool"
            type="button"
            onClick={() => {
              pause(false);
              setHelpOpen(true);
            }}
          >
            How to play
          </button>
        </div>
      </header>

      <section className="ca-game" aria-label="Cancel Anyway game">
        <div className="ca-browser">
          <div className="ca-browser-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <div className="ca-address">
            billing.example / <span>{stage.path}</span>
          </div>
          <button className="ca-pause" type="button" disabled={mode !== 'playing'} onClick={() => pause()}>
            Pause
          </button>
        </div>

        <div className="ca-game-status">
          <ol className="ca-stages" aria-label="Levels">
            {STAGES.map((s, index) => (
              <li
                key={s.id}
                className={index < run.stage ? 'complete' : undefined}
                aria-current={index === run.stage ? 'step' : undefined}
              >
                <span className="ca-stage-number">{String(index + 1).padStart(2, '0')}</span>{' '}
                <span className="ca-stage-name">{s.label}</span>
              </li>
            ))}
          </ol>
          <div className="ca-clock">
            <span>Time</span>
            <output aria-label="Elapsed time" className="ca-elapsed">
              {formatElapsed(run.elapsed)}
            </output>
          </div>
        </div>

        <div
          ref={arenaRef}
          className="ca-arena"
          tabIndex={-1}
          aria-label="Game field"
          data-stage={stage.id}
          data-mode={mode}
          onPointerDown={(event) => {
            if (modeRef.current !== 'playing' || event.button !== 0 || pointerIdRef.current !== null) return;
            event.preventDefault();
            keyboardRef.current = false;
            keysRef.current.clear();
            aim(event.clientX, event.clientY);
            pointerRef.current.held = true;
            pointerIdRef.current = event.pointerId;
            arenaRef.current?.setPointerCapture(event.pointerId);
            arenaRef.current?.focus({ preventScroll: true });
          }}
          onPointerMove={(event) => {
            if (modeRef.current !== 'playing' || (pointerIdRef.current !== null && pointerIdRef.current !== event.pointerId)) return;
            if (keyboardRef.current) {
              keyboardRef.current = false;
              keysRef.current.clear();
              pointerRef.current.held = false;
            }
            aim(event.clientX, event.clientY);
          }}
          onPointerLeave={() => {
            if (!keyboardRef.current) pointerRef.current.inside = false;
          }}
          onPointerUp={(event) => {
            if (pointerIdRef.current !== event.pointerId) return;
            aim(event.clientX, event.clientY);
            releaseInput(event.pointerType !== 'mouse');
          }}
          onPointerCancel={(event) => {
            if (pointerIdRef.current === event.pointerId) releaseInput(true);
          }}
          onLostPointerCapture={(event) => {
            if (pointerIdRef.current === event.pointerId) releaseInput(true);
          }}
        >
          <div className="ca-arena-grid" aria-hidden="true" />
          <div className="ca-sheet" aria-hidden="true">
            <div className="ca-sheet-accent" />
            <p className="ca-sheet-section">{stage.section}</p>
            <h2>{stage.heading}</h2>
            <p>{stage.detail}</p>
            <div className="ca-sheet-rule" />
          </div>

          <div
            className={`ca-target${isFilling ? ' holding' : ''}`}
            aria-hidden="true"
            style={{
              left: pct(stage.target.x, FIELD.width),
              top: pct(stage.target.y, FIELD.height),
              width: pct(stage.target.width, FIELD.width),
              height: pct(stage.target.height, FIELD.height),
              ['--fill' as string]: progress + '%',
            }}
          >
            <div className="ca-target-fill" />
            <span>{stage.action}</span>
            <small>{isFilling ? progress + '%' : 'Hold here'}</small>
          </div>

          {waves.map((wave, slot) => {
            if (!wave) return null;
            if (wave.kind === 'warning') {
              return (
                <div
                  key={`w${slot}`}
                  className="ca-warning"
                  aria-hidden="true"
                  data-axis={wave.axis}
                  data-direction={wave.direction}
                  style={waveStyle(wave)}
                />
              );
            }
            return (
              <div key={`h${slot}`} className="ca-hazard" aria-hidden="true" style={waveStyle(wave)}>
                <span>{wave.label}</span>
              </div>
            );
          })}

          {mode === 'playing' && pointerRef.current.inside && (
            <div
              className={`ca-reticle${pointerRef.current.held ? ' held' : ''}${run.elapsed < run.protectedUntil ? ' safe' : ''}`}
              aria-hidden="true"
              style={{ left: pct(pointerRef.current.x, FIELD.width), top: pct(pointerRef.current.y, FIELD.height) }}
            />
          )}

          <div className="ca-overlay" hidden={mode === 'playing'}>
            <div className="ca-overlay-card">
              <div className="ca-overlay-mark" aria-hidden="true">
                ×
              </div>
              <h2>
                {mode === 'ready' && 'Choose your mode'}
                {mode === 'paused' && 'Paused'}
                {mode === 'finished' && (run.mode === 'endless' ? 'Run over' : won ? 'Subscription cancelled' : 'Cancellation blocked')}
              </h2>
              <p>
                {mode === 'ready' && 'Speedrun: clear all 5 levels as fast as you can. Endless: survive the escalating pop-ups until your 3 lives run out.'}
                {mode === 'paused' && 'Your time is stopped.'}
                {mode === 'finished' &&
                  (run.mode === 'endless'
                    ? `You reached depth ${run.depth} — ${formatDuration(run.elapsed)} survived.`
                    : won
                      ? rank
                        ? `Ranked #${rank} on today's board.`
                        : 'No renewal today.'
                      : `You reached level ${run.stage + 1} of ${STAGES.length}.`)}
              </p>

              {(mode === 'finished' || mode === 'paused') && (
                <dl className="ca-score">
                  <div>
                    <dt>Time</dt>
                    <dd>{formatDuration(run.elapsed)}</dd>
                  </div>
                  <div>
                    <dt>Lives left</dt>
                    <dd>{remainingLives}</dd>
                  </div>
                  {run.mode === 'endless' ? (
                    <div>
                      <dt>Best depth</dt>
                      <dd>{best && best.mode === 'endless' ? best.depth : '—'}</dd>
                    </div>
                  ) : (
                    <div>
                      <dt>Best</dt>
                      <dd>{best ? formatDuration(best.time) : '—'}</dd>
                    </div>
                  )}
                </dl>
              )}

              <div className="ca-overlay-actions">
                {mode === 'ready' && (
                  <>
                    <button className="ca-primary" type="button" onClick={() => start('speedrun')}>
                      Speedrun <span aria-hidden="true">↗</span>
                    </button>
                    <button className="ca-secondary" type="button" onClick={() => start('endless')}>
                      Endless ∞
                    </button>
                    <div className="ca-home-boards">
                      <div className="ca-home-col">
                        <h3>Speedrun</h3>
                        {boards.speedrun.length === 0 ? (
                          <p className="ca-home-empty">No runs yet</p>
                        ) : (
                          boards.speedrun.slice(0, 5).map((e, i) => (
                            <div key={`s${i}`} className="ca-home-row">
                              <span className="ca-home-rank">{i + 1}</span>
                              <span className="ca-home-name">{e.username}</span>
                              <span className="ca-home-val">{formatDuration(e.time)}</span>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="ca-home-col">
                        <h3>Endless</h3>
                        {boards.endless.length === 0 ? (
                          <p className="ca-home-empty">No runs yet</p>
                        ) : (
                          boards.endless.slice(0, 5).map((e, i) => (
                            <div key={`e${i}`} className="ca-home-row">
                              <span className="ca-home-rank">{i + 1}</span>
                              <span className="ca-home-name">{e.username}</span>
                              <span className="ca-home-val">d{e.depth ?? 0}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                )}
                {mode === 'paused' && (
                  <button className="ca-primary" type="button" onClick={() => resume()}>
                    Resume <span aria-hidden="true">↗</span>
                  </button>
                )}
                {mode === 'finished' && (
                  <>
                    <button className="ca-primary" type="button" onClick={() => start(selectedMode)}>
                      Play again <span aria-hidden="true">↗</span>
                    </button>
                    <button
                      className="ca-secondary"
                      type="button"
                      onClick={() => {
                        modeRef.current = 'ready';
                        setMode('ready');
                      }}
                    >
                      Change mode
                    </button>
                    {won && run.mode === 'speedrun' && (
                      <button
                        className="ca-secondary"
                        type="button"
                        onClick={() => {
                          const text = `Cancel Anyway · Beat all ${STAGES.length} levels in ${formatDuration(run.elapsed)}.`;
                          void navigator.clipboard?.writeText(text);
                        }}
                      >
                        Copy result
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <footer className="ca-game-footer">
          <div className="ca-hold">
            <span>Progress</span>
            <progress max={100} value={progress} aria-label="Level progress" />
          </div>
          <div className="ca-chances" aria-label={`${remainingLives} lives left`}>
            <span className="ca-chances-label">Lives</span>
            {[0, 1, 2].map((i) => (
              <i key={i} aria-hidden="true" className={i >= remainingLives ? 'spent' : undefined} />
            ))}
          </div>
          <div className="ca-best">
            {run.mode === 'endless' ? (
              <>
                Depth <strong>{run.depth}</strong>
              </>
            ) : (
              <>
                Best time <strong>{best ? formatDuration(best.time) : '—'}</strong>
              </>
            )}
          </div>
        </footer>
      </section>

      <div className="ca-below">
        <div className="ca-personal">
          <div className="ca-personal-head">
            <h2>Your personal best</h2>
            <span>{username && username !== 'you' ? username : 'you'}</span>
          </div>
          <div className="ca-personal-stats">
            <div>
              <span className="ca-personal-label">{selectedMode === 'endless' ? 'Best depth' : 'Best time'}</span>
              <strong className="ca-personal-value">
                {selectedMode === 'endless'
                  ? best && best.mode === 'endless'
                    ? best.depth
                    : '—'
                  : best
                    ? formatDuration(best.time)
                    : '—'}
              </strong>
            </div>
            <div>
              <span className="ca-personal-label">Lives left</span>
              <strong className="ca-personal-value">{best ? TOTAL_CHANCES - best.hits : '—'}</strong>
            </div>
            <div>
              <span className="ca-personal-label">Today’s rank</span>
              <strong className="ca-personal-value">{myRank ? `#${myRank}` : '—'}</strong>
            </div>
          </div>
          {myToday && (
            <p className="ca-personal-foot">
              Today:{' '}
              {selectedMode === 'endless' ? `depth ${myToday.depth}` : formatDuration(myToday.time)} ·{' '}
              {TOTAL_CHANCES - myToday.hits}{' '}
              {TOTAL_CHANCES - myToday.hits === 1 ? 'life' : 'lives'} left
            </p>
          )}
        </div>
        <div className="ca-board">
          <div className="ca-board-head">
            <h2>{selectedMode === 'endless' ? 'Today’s endless board' : 'Today’s leaderboard'}</h2>
            <span>
              {username && username !== 'you' ? `${username} · ` : ''}
              {today || 'daily'}
            </span>
          </div>
          {leaderboard.length === 0 ? (
            <p className="ca-board-empty">
              {selectedMode === 'endless' ? 'No runs yet today. Set the first depth.' : 'No runs yet today. Be the first to cancel.'}
            </p>
          ) : (
            <ol className="ca-board-list">
              {leaderboard.slice(0, 7).map((entry, i) => (
                <li key={`${entry.username}-${i}`}>
                  <span className="ca-board-rank">{i + 1}</span>
                  <span className="ca-board-name">{entry.username}</span>
                  <span className="ca-board-time">
                    {selectedMode === 'endless' ? `depth ${entry.depth ?? 0}` : formatDuration(entry.time)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <p className="ca-controls-note">
          Hold the button with a <span>mouse or touch</span>. On a keyboard, use the <span>arrow keys</span> and{' '}
          <span>Space</span>.
        </p>
      </div>

      <p className="ca-sr-only" role="status">
        {announce}
      </p>

      {helpOpen && (
        <div className="ca-dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="ca-help-title" onClick={() => setHelpOpen(false)}>
          <div className="ca-dialog" onClick={(e) => e.stopPropagation()}>
            <h2 id="ca-help-title">How to play</h2>
            <p>
              Hold the green button until it fills. When you see stripes, move out of the way or lift your finger if
              you’re on a touchscreen. Go back after the pop-up passes.
            </p>
            <p>On a keyboard, move with the arrow keys or WASD and hold Space. Press Escape to pause.</p>
            <p>You have 3 lives. Clear all 5 levels as fast as you can to set a best time.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setHelpOpen(false);
              }}
            >
              <button className="ca-primary" type="submit">
                Got it
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const FREQUENCIES = {
  start: [330, 495, 0.1],
  phase: [440, 660, 0.15],
  hit: [155, 82, 0.15],
  win: [523, 784, 0.26],
  lose: [210, 98, 0.23],
} as const;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);