import { synth, type AlphaTabApi } from '@coderline/alphatab';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { LiveScoring } from '../services/highway/LiveScoring';
import { upperBound, type HighwayScore } from '../services/highway/score';
import type { LoopRange } from '../services/highway/repeater';
import { createScene } from './highway/scene';
import { createRibbon } from './highway/yousicianScene';

export type PlayerView = 'highway' | 'ribbon' | 'tabs';

interface HighwayProps {
  api: AlphaTabApi;
  score: HighwayScore;
  scoring: LiveScoring;
  loop: LoopRange | null;
  visual: PlayerView;
  toggle: ReactNode;
  children: ReactNode;
}

export function HighwayCanvas({ api, score, scoring, loop, visual, toggle, children }: HighwayProps) {
  const surface = useRef<HTMLCanvasElement>(null);
  const progress = useRef<HTMLInputElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const draw = useRef<ReturnType<typeof createScene> | null>(null);
  const requestDraw = useRef<(() => void) | null>(null);

  // One audio clock and one scoring loop stay mounted even in the TAB view.
  useLayoutEffect(() => {
    const slider = progress.current!;
    const label = counter.current!;
    let playing = api.playerState === synth.PlayerState.Playing;
    let tick = loop?.startTick ?? api.tickPosition;
    let rate = score.division * (api.player?.currentPosition.modifiedTempo || 120) / 60000;
    let sampleTime = performance.now();
    let lastMeasure = -1;
    let frame = 0;

    // Interpolate only between audio reports. Never run a separate song clock:
    // a delayed or suspended audio device must not let the scene run ahead.
    function position(now: number) {
      // The sequencer can report tick 1 for time zero after loading a track.
      if (!playing && tick === 1 && !loop?.startTick) return 0;
      const elapsed = playing ? Math.max(0, Math.min(120, now - sampleTime)) : 0;
      const current = tick + elapsed * rate;
      return loop ? Math.max(loop.startTick, Math.min(loop.endTick - 1, current)) : Math.min(score.end, current);
    }

    function render() {
      frame = 0;
      const now = performance.now();
      const current = position(now);
      if (playing) scoring.frame(current, rate, now);
      draw.current?.(current, rate, playing, scoring.active, scoring.feedback);
      const measure = Math.max(1, upperBound(score.measures, current, start => start));
      if (measure !== lastMeasure) {
        lastMeasure = measure;
        label.textContent = `Такт ${measure} / ${score.measures.length}`;
        slider.setAttribute('aria-valuetext', label.textContent);
      }
      slider.valueAsNumber = current;
      slider.style.setProperty('--fill', current / score.end * 100 + '%');
      if (playing) frame = requestAnimationFrame(render);
    }

    function invalidate() {
      if (!frame) frame = requestAnimationFrame(render);
    }

    const offPosition = api.playerPositionChanged.on(event => {
      // A queued audio buffer can report its position after Stop. Only an
      // explicit seek (including a TAB click) may move a stationary playhead.
      if (!playing && !event.isSeek) return;
      const now = performance.now();
      const drift = position(now) - event.currentTick;
      const tempo = event.modifiedTempo || event.originalTempo * api.playbackSpeed;
      if (tempo > 0) rate = score.division * tempo / 60000;
      // Smooth small delivery jitter, snap immediately to seeks and loop boundaries.
      tick = event.currentTick;
      if (playing && !event.isSeek && Math.abs(drift) < rate * 40) tick += drift * 0.65;
      sampleTime = now;
      invalidate();
    });
    const offState = api.playerStateChanged.on(event => {
      playing = event.state === synth.PlayerState.Playing;
      tick = event.stopped ? loop?.startTick ?? 0 : api.tickPosition;
      sampleTime = performance.now();
      invalidate();
    });

    const offBeat = api.beatMouseUp.on(() => scoring.seek(api.tickPosition));
    requestDraw.current = invalidate;
    invalidate();
    return () => {
      requestDraw.current = null;
      offBeat();
      offPosition();
      offState();
      cancelAnimationFrame(frame);
    };
  }, [api, score, scoring, loop]);

  useLayoutEffect(() => {
    if (visual === 'tabs') return;
    const canvas = surface.current!;
    let disposed = false;
    const create = visual === 'ribbon' ? createRibbon : createScene;
    function resize() {
      if (disposed || !canvas.clientWidth || !canvas.clientHeight) return;
      draw.current = create(canvas, score, loop);
      requestDraw.current?.();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    void document.fonts.ready.then(resize);
    return () => {
      disposed = true;
      draw.current = null;
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [score, loop, visual]);

  return (
    <div className="highway" data-view={visual}>
      <div className="highway-progress">
        <span ref={counter} />
        <div className="measure-track">
          <input type="range" ref={progress} aria-label="Позиция в треке" min={0} max={score.end}
            defaultValue={0} onChange={event => {
              const requested = event.currentTarget.valueAsNumber;
              const tick = loop ? Math.max(loop.startTick, Math.min(loop.endTick - 1, requested)) : requested;
              event.currentTarget.valueAsNumber = tick;
              scoring.seek(tick);
              api.tickPosition = tick;
            }} />
          {loop && <span className="loop-region" aria-hidden="true" style={{
            left: `${loop.startTick * 100 / score.end}%`,
            width: `${(loop.endTick - loop.startTick) * 100 / score.end}%`,
          }} />}
          <svg aria-hidden="true" viewBox={`0 0 ${score.end} 1`} preserveAspectRatio="none">
            <path d={score.measures.filter((_, i) => i && i % Math.ceil(score.measures.length / 80) === 0)
              .map(tick => `M${tick} 0V1`).join(' ')}
              stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        {toggle}
      </div>
      {children}
      <canvas ref={surface} hidden={visual === 'tabs'} aria-label={visual === 'ribbon'
        ? 'Лента с нотами на шести струнах, ритмическим мячом и обзором трека'
        : 'Игровая дорожка с нотами на шести струнах. Для чтения партитуры выберите Табы.'} />
    </div>
  );
}
