import { synth, type AlphaTabApi } from '@coderline/alphatab';
import type { SharedAudioInput } from '../audio/SharedAudioInput';
import { emptyStats, HitJudge, PitchGate, type Judgment, type ScoreStats } from './judge';
import type { HighwayScore } from './score';

export interface ScoreView {
  mode: 'off' | 'armed' | 'starting' | 'live';
  stats: ScoreStats;
  finished: boolean;
  error: string;
}

export const initialView: ScoreView = { mode: 'off', stats: emptyStats, finished: false, error: '' };
export type Feedback = Judgment & { time: number };

// One session per loaded score. Audio samples and animation frames never enter React state.
export class LiveScoring {
  private view = initialView;
  private judge?: HitJudge;
  private gate = new PitchGate();
  private readonly samples: { time: number; midi: number | null }[] = [];
  private unsubscribe?: () => void;
  private pendingPlay = false;
  private readonly detach: (() => void)[];
  feedback?: Feedback;

  constructor(
    private readonly api: AlphaTabApi,
    private readonly score: HighwayScore,
    private readonly input: SharedAudioInput,
    private readonly publish: (view: ScoreView) => void,
  ) {
    this.detach = [
      api.playerStateChanged.on(({ state, stopped }) => {
        if (state === synth.PlayerState.Playing || this.view.mode === 'off' || this.view.finished) return;
        if (stopped) this.reset('armed');
        else {
          this.release();
          this.update({ mode: 'armed' });
        }
      }),
      api.playerFinished.on(() => {
        if (!this.active || this.api.isLooping) return;
        // alphaTab emits finished before its automatic stop and rewind.
        this.judge?.expireBefore(this.api.playbackRange?.endTick ?? this.score.end);
        this.release();
        this.update({ mode: 'armed', finished: true });
      }),
    ];
  }

  get active() { return this.view.mode === 'live'; }

  private update(changes: Partial<ScoreView>) {
    this.view = { ...this.view, ...changes };
    this.publish(this.view);
  }

  private release() {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.pendingPlay = false;
    this.samples.length = 0;
    this.feedback = undefined;
  }

  private reset(mode: 'off' | 'armed', error = '') {
    this.release();
    this.judge = undefined;
    this.update({ ...initialView, mode, error });
  }

  disable() { this.reset('off'); }

  toggle() {
    if (this.view.mode !== 'off') this.disable();
    else if (this.api.playerState === synth.PlayerState.Playing) this.listen(false);
    else this.reset('armed');
  }

  playPause() {
    if (this.api.playerState === synth.PlayerState.Playing || this.view.mode === 'off') {
      this.api.playPause();
      return;
    }
    if (this.unsubscribe) return;
    if (this.view.finished) this.reset('armed');
    this.listen(true);
  }

  stop() {
    this.reset(this.view.mode === 'off' ? 'off' : 'armed');
    this.api.stop();
  }

  private listen(startPlayback: boolean) {
    this.pendingPlay = startPlayback;
    const unsubscribe = this.input.listen({
      status: state => {
        if (state === 'starting') {
          this.samples.length = 0;
          this.feedback = undefined;
          this.update({ mode: 'starting', error: '' });
          return;
        }
        this.gate = new PitchGate();
        if (!this.judge) {
          this.judge = new HitJudge(this.score.groups, (judgment, stats) => {
            this.feedback = { ...judgment, time: performance.now() };
            this.update({ stats });
          });
          this.seek(this.api.tickPosition);
        } else if (!this.pendingPlay) {
          // Device switch: skip notes that passed while awaiting the new stream.
          this.seek(this.api.tickPosition);
        }
        this.update({ mode: 'live', error: '' });
        if (this.pendingPlay) {
          this.pendingPlay = false;
          if (!this.api.play()) this.reset('off', 'Не удалось запустить воспроизведение.');
        }
      },
      reading: ({ frequency, levelDb }, time) => {
        if (!this.active || this.api.playerState !== synth.PlayerState.Playing) return;
        // Keep a small bounded queue if the window is minimized or the UI stalls.
        if (this.samples.length === 12) this.samples.shift();
        this.samples.push({ time, midi: this.gate.read(frequency, levelDb, time) });
      },
      error: message => {
        const preview = this.pendingPlay;
        this.reset('off', message);
        if (preview) this.api.play();
      },
    });
    // An already running tuner can provide the stream synchronously.
    if (this.view.mode === 'off') unsubscribe();
    else this.unsubscribe = unsubscribe;
  }

  seek(tick: number) {
    this.samples.length = 0;
    this.feedback = undefined;
    this.judge?.seek(tick <= 1 ? 0 : tick);
  }

  frame(tick: number, rate: number, now: number) {
    if (!this.active || !this.judge) return;
    for (const { time, midi } of this.samples) {
      const age = Math.max(0, now - time);
      if (age <= 180) this.judge.advance(tick - age * rate, rate, midi);
    }
    this.samples.length = 0;
    // Allow the final analysis window to arrive before declaring a miss.
    this.judge.advance(tick - 100 * rate, rate);
    if (this.feedback && now - this.feedback.time > 480) this.feedback = undefined;
  }

  dispose() {
    this.release();
    for (const off of this.detach) off();
  }
}
