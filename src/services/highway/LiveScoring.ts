import { synth, type AlphaTabApi } from '@coderline/alphatab';
import type { SharedAudioInput } from '../audio/SharedAudioInput';
import type { PracticeStore } from '../PracticeStore';
import type { TrackItem } from '../../types/library';
import { emptyStats, HitJudge, PitchGate, type Judgment, type PitchSample, type ScoreStats } from './judge';
import type { HighwayScore } from './score';
import type { LoopRange } from './repeater';
import type { CoachSession } from '../coach/CoachSession';

export interface ScoreView {
  mode: 'off' | 'armed' | 'starting' | 'live';
  stats: ScoreStats;
  finished: boolean;
  newRecord: boolean;
  error: string;
}

export const initialView: ScoreView = { mode: 'off', stats: emptyStats, finished: false, newRecord: false, error: '' };
export type Feedback = Judgment & { time: number };

// One session per loaded score. Audio samples and animation frames never enter React state.
export class LiveScoring {
  private view = initialView;
  private judge?: HitJudge;
  private gate = new PitchGate();
  private readonly samples: PitchSample[] = [];
  private unsubscribe?: () => void;
  private pendingPlay = false;
  private loop: LoopRange | null = null;
  private awaitingSeek = false;
  private readonly detach: (() => void)[];
  feedback?: Feedback;

  constructor(
    private readonly api: AlphaTabApi,
    private readonly score: HighwayScore,
    private readonly input: SharedAudioInput,
    private readonly publish: (view: ScoreView) => void,
    private readonly practice: PracticeStore,
    private readonly track: TrackItem,
    private readonly onLoopComplete: (stats: ScoreStats, targets: number) => void,
    private readonly coach: CoachSession,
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
      api.playerPositionChanged.on(event => {
        if (event.isSeek) this.awaitingSeek = false;
      }),
      api.playerFinished.on(() => {
        if (!this.active || this.awaitingSeek) return;
        if (this.loop && this.judge) {
          // alphaTab sends finished immediately before the automatic seek.
          // Ignore frames from the previous pass until the audio clock rewinds.
          this.awaitingSeek = true;
          this.judge.expireBefore(this.loop.endTick);
          this.coach.endRun('loop');
          this.onLoopComplete(this.judge.stats, this.judge.targetCount);
          this.judge.restart();
          this.samples.length = 0;
          this.feedback = undefined;
          this.update({ stats: emptyStats });
          return;
        }
        if (this.loop || this.api.isLooping) return;
        // alphaTab emits finished before its automatic stop and rewind.
        this.judge?.expireBefore(this.api.playbackRange?.endTick ?? this.score.end);
        this.release();
        const newRecord = !this.api.playbackRange && this.practice.complete(this.track, this.view.stats);
        this.coach.endRun(this.api.playbackRange ? 'partial' : 'finished');
        this.update({ mode: 'armed', finished: true, newRecord });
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
    this.coach.endRun('partial');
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

  setLoop(range: LoopRange | null) {
    this.coach.endRun('partial');
    this.loop = range;
    this.samples.length = 0;
    this.feedback = undefined;
    this.judge = this.active ? this.createJudge() : undefined;
    this.update({ stats: emptyStats, finished: false, newRecord: false });
    this.awaitingSeek = true;
    this.api.isLooping = !!range;
    // Setting the range also positions alphaTab at its first tick. Leaving
    // practice starts a fresh full track, never a continuation of loop stats.
    this.api.playbackRange = range ? { startTick: range.startTick, endTick: range.endTick } : null;
    if (!range) this.api.tickPosition = 0;
  }

  private createJudge() {
    const range = this.loop;
    const groups = range
      ? this.score.groups.filter(group => group.tick >= range.startTick && group.tick < range.endTick)
      : this.score.groups;
    return new HitJudge(groups, (judgment, stats, target) => {
      this.coach.record(judgment, stats, target);
      this.feedback = { ...judgment, time: performance.now() };
      this.update({ stats });
    });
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
          this.judge = this.createJudge();
          this.seek(this.awaitingSeek ? this.loop?.startTick ?? 0 : this.api.tickPosition);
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
        if (!this.active || this.awaitingSeek || this.api.playerState !== synth.PlayerState.Playing) return;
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
    const start = this.loop?.startTick ?? 0;
    this.judge?.seek(tick <= start + 1 ? start : tick);
  }

  frame(tick: number, rate: number, now: number) {
    if (!this.active || this.awaitingSeek || !this.judge) return;
    this.judge.advanceFrame(tick, rate, now, this.samples, this.practice.latencyMs);
    this.samples.length = 0;
    if (this.feedback && now - this.feedback.time > 480) this.feedback = undefined;
  }

  dispose() {
    this.release();
    for (const off of this.detach) off();
  }
}
