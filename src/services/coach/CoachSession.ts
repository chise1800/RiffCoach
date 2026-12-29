import type { TrackItem } from '../../types/library';
import type { PracticeStore } from '../PracticeStore';
import type { HighwayScore } from '../highway/score';
import type { Judgment, ScoreStats } from '../highway/judge';
import type { LoopRange } from '../highway/repeater';

type Target = HighwayScore['groups'][number];
type Completion = 'finished' | 'loop' | 'partial';
type Range = Pick<LoopRange, 'startMeasure' | 'endMeasure'>;
type Example = {
  measure: number;
  grade: Judgment['grade'];
  expected: string[];
  string: number;
  fret: number;
  heard?: string;
  offsetMs?: number;
  cents?: number;
};

interface Run {
  status: Completion | 'current';
  range: Range | null;
  speed: number;
  stats: ScoreStats;
  perfect: number;
  good: number;
  early: number;
  late: number;
  wrongPitch: number;
  noAttack: number;
  recent: Example[];
  mistakes: Example[];
  bars: Map<number, { measure: number; misses: number; good: number }>;
}

function pitch(midi: number) {
  const key = Math.round(midi);
  return ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][key % 12] + (Math.floor(key / 12) - 1);
}

function summary(run?: Run) {
  if (!run) return null;
  const { bars, ...rest } = run;
  const difficult = [...bars.values()].sort((a, b) => b.misses - a.misses || b.good - a.good).slice(0, 3);
  return { ...rest, difficult, recent: run.recent.slice(), mistakes: run.mistakes.slice() };
}

// A session belongs to one loaded score. Store only matched diagnostics, never
// PCM, a microphone stream or the raw detector queue. React observes revisions.
export class CoachSession {
  private listeners = new Set<() => void>();
  private version = 0;
  private measures: number[] = [];
  private groups: Target[] = [];
  private tick = 0;
  private current?: Run;
  private previous?: Run;
  private part = '';
  measure = 1;
  speed = 100;
  tempo?: number;
  loop: Range | null = null;
  playing = false;
  drill?: (measure: number, speed: number) => void;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = () => this.version;
  private notify() {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  attach(score: HighwayScore | null, part: string) {
    this.measures = score?.measures ?? [];
    this.groups = score?.groups ?? [];
    this.tick = 0;
    this.part = part.slice(0, 80);
    this.measure = 1;
    this.current = this.previous = undefined;
    this.notify();
  }

  private barAt(tick: number) {
    let left = 0;
    let right = this.measures.length;
    while (left < right) {
      const mid = (left + right) >>> 1;
      if (this.measures[mid] <= tick) left = mid + 1;
      else right = mid;
    }
    return Math.max(1, left);
  }

  position(tick: number) {
    this.tick = tick;
    const next = this.barAt(tick);
    if (next === this.measure) return;
    this.measure = next;
    this.notify();
  }

  transport(tempo: number | undefined, speed: number, loop: Range | null, playing: boolean) {
    this.tempo = tempo;
    this.speed = speed;
    this.loop = loop && { startMeasure: loop.startMeasure, endMeasure: loop.endMeasure };
    this.playing = playing;
    this.notify();
  }

  record(result: Judgment, stats: ScoreStats, target: Target) {
    const { grade, note, detected } = result;
    const measure = this.barAt(target.tick);
    const run: Run = this.current ?? {
      status: 'current', range: this.loop, speed: this.speed, stats, perfect: 0, good: 0, early: 0, late: 0,
      wrongPitch: 0, noAttack: 0, recent: [], mistakes: [], bars: new Map(),
    };
    this.current = run;
    run.stats = stats;
    run.speed = this.speed;
    const example: Example = {
      measure, grade, expected: target.notes.filter(n => !n.dead).map(n => pitch(n.midi)),
      string: 6 - note.lane, fret: note.fret,
    };
    if (detected) {
      example.heard = pitch(detected.midi);
      example.offsetMs = Math.round(detected.offsetMs);
      example.cents = Math.round((detected.midi - Math.round(detected.midi)) * 100);
    }
    run.recent.push(example);
    if (run.recent.length > 8) run.recent.shift();
    if (grade === 'perfect') run.perfect++;
    else {
      const bar = run.bars.get(measure) ?? { measure, misses: 0, good: 0 };
      if (grade === 'miss') {
        bar.misses++;
        if (detected) run.wrongPitch++;
        else run.noAttack++;
      } else {
        bar.good++;
        run.good++;
        if (result.offsetMs < -120) run.early++;
        if (result.offsetMs > 120) run.late++;
      }
      run.bars.set(measure, bar);
      run.mistakes.push(example);
      if (run.mistakes.length > 4) run.mistakes.shift();
    }
    this.notify();
  }

  endRun(status: Completion) {
    if (!this.current) return;
    this.current.status = status;
    this.previous = this.current;
    this.current = undefined;
    this.notify();
  }

  // The closest target in this measure helps with fingering questions before
  // audio capture. Only this shape is included, never the full score.
  private target() {
    let low = 0;
    let high = this.groups.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.groups[mid].tick <= this.tick) low = mid + 1;
      else high = mid;
    }
    const group = [this.groups[low - 1], this.groups[low]]
      .filter(g => g && this.barAt(g.tick) === this.measure)
      .sort((a, b) => Math.abs(this.tick - a.tick) - Math.abs(this.tick - b.tick))[0];
    if (!group) return undefined;
    return {
      chord: group.chord?.slice(0, 40),
      positions: group.notes.map(note => ({
        note: note.dead ? '×' : pitch(note.midi), string: 6 - note.lane, fret: note.fret,
      })),
    };
  }

  context(track: TrackItem, practice: PracticeStore) {
    const best = practice.getProgress(track);
    const bpm = this.tempo ?? track.bpm;
    return {
      title: track.title.slice(0, 120), difficulty: track.difficulty,
      techniques: track.techniques.slice(0, 6).map(tag => tag.slice(0, 60)),
      tip: track.coachTip?.slice(0, 320), part: this.part,
      measure: this.measure, measures: this.measures.length, target: this.target(),
      loop: this.loop, speed: this.speed, playing: this.playing,
      bpm: bpm ? Math.round(bpm * this.speed / 100) : undefined, latencyMs: practice.latencyMs,
      current: summary(this.current), previous: summary(this.previous),
      personalBest: best && { bestScore: best.bestScore, bestAccuracy: best.bestAccuracy,
        maxCombo: best.maxCombo, playCount: best.playCount },
    };
  }
}

export type CoachContext = ReturnType<CoachSession['context']>;
