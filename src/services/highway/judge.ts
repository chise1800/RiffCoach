import type { HighwayNote, HighwayScore } from './score';

export interface ScoreStats {
  score: number;
  hits: number;
  misses: number;
  combo: number;
  maxCombo: number;
  multiplier: number;
  accuracy: number;
}

export interface Judgment {
  grade: 'perfect' | 'good' | 'miss';
  offsetMs: number;
  note: HighwayNote;
  detected?: { midi: number; offsetMs: number };
}

export const emptyStats: ScoreStats = {
  score: 0, hits: 0, misses: 0, combo: 0, maxCombo: 0, multiplier: 1, accuracy: 0,
};

const perfectMs = 120;
const goodMs = 240;
const perfectCents = 25;
const goodCents = 40;
// Fractional ticks and logarithmic pitch conversions can round just past a boundary.
const epsilon = 1e-7;

// A ringing note is one attack. A pitch change, silence or a renewed attack
// on the same string can produce the next one.
export class PitchGate {
  private held = -1;
  private level = -60;
  private lastSound = -Infinity;

  read(frequency: number | null, levelDb: number, time: number): number | null {
    const rise = levelDb - this.level;
    this.level = levelDb;
    if (frequency === null || !Number.isFinite(frequency) || frequency <= 0) {
      if (time - this.lastSound >= 80) this.held = -1;
      return null;
    }
    const midi = 69 + 12 * Math.log2(frequency / 440);
    const key = Math.round(midi);
    if (Math.abs(midi - key) * 100 > goodCents + epsilon) return null;
    const attack = key !== this.held || rise >= 6;
    this.lastSound = time;
    this.held = key;
    return attack ? midi : null;
  }
}

type Group = HighwayScore['groups'][number];
export type PitchSample = { time: number; midi: number | null };

export class HitJudge {
  private readonly groups: Group[];
  private readonly decided = new Set<number>();
  private cursor = 0;
  private readonly report: (result: Judgment, stats: ScoreStats, target: Group) => void;
  private readonly unmatched = new Map<number, NonNullable<Judgment['detected']>>();
  stats = emptyStats;

  constructor(groups: Group[], report: (result: Judgment, stats: ScoreStats, target: Group) => void) {
    // Muted percussive notes have no target pitch.
    this.groups = groups.filter(group => group.notes.some(note => !note.dead));
    this.report = report;
  }

  get targetCount() { return this.groups.length; }

  restart() {
    this.unmatched.clear();
    this.decided.clear();
    this.cursor = 0;
    this.stats = emptyStats;
  }

  seek(tick: number) {
    this.unmatched.clear();
    let low = 0;
    let high = this.groups.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.groups[mid].tick < tick) low = mid + 1;
      else high = mid;
    }
    this.cursor = low;
  }

  // Use the same calibrated clock for attacks and misses. A positive offset
  // compensates late input. The detector's own analysis delay is already in time.
  advanceFrame(tick: number, rate: number, now: number, samples: readonly PitchSample[], latencyMs: number) {
    const corrected = tick - latencyMs * rate;
    for (const { time, midi } of samples) {
      const age = Math.max(0, now - time);
      if (age <= 180) this.advance(corrected - age * rate, rate, midi);
    }
    // Allow the final analysis window to arrive before declaring a miss.
    this.advance(corrected - 100 * rate, rate);
  }

  // Tick is the position at the captured sample, not when the detector finished.
  advance(tick: number, ticksPerMs: number, midi: number | null = null) {
    this.expireBefore(tick - goodMs * ticksPerMs);
    if (midi === null) return;
    let best: { index: number; note: HighwayNote; offset: number; cents: number } | undefined;
    let nearest: { index: number; offset: number } | undefined;
    for (let i = this.cursor; i < this.groups.length; i++) {
      const group = this.groups[i];
      const offset = (tick - group.tick) / ticksPerMs;
      if (offset < -goodMs - epsilon) break;
      if (this.decided.has(i) || (best && Math.abs(offset) >= Math.abs(best.offset))) continue;
      if (!nearest || Math.abs(offset) < Math.abs(nearest.offset)) nearest = { index: i, offset };
      for (const note of group.notes) {
        const cents = Math.abs(note.midi - midi) * 100;
        if (note.dead || cents > goodCents + epsilon) continue;
        best = { index: i, note, offset, cents };
        break;
      }
    }
    if (!best) {
      // Keep only the nearest unmatched attack for diagnostics. It never
      // consumes a target or prevents a later correct attack from scoring.
      if (nearest && Math.abs(nearest.offset) < Math.abs(this.unmatched.get(nearest.index)?.offsetMs ?? Infinity)) {
        this.unmatched.set(nearest.index, { midi, offsetMs: nearest.offset });
      }
      return;
    }
    const perfect = Math.abs(best.offset) <= perfectMs + epsilon && best.cents <= perfectCents + epsilon;
    this.decide(best.index, { grade: perfect ? 'perfect' : 'good', offsetMs: best.offset, note: best.note,
      detected: { midi, offsetMs: best.offset } });
  }

  expireBefore(tick: number) {
    while (this.cursor < this.groups.length && this.groups[this.cursor].tick < tick - epsilon) {
      const i = this.cursor++;
      if (!this.decided.has(i)) {
        this.decide(i, { grade: 'miss', offsetMs: goodMs, note: this.groups[i].notes.find(n => !n.dead)!,
          detected: this.unmatched.get(i) });
      }
    }
  }

  private decide(index: number, result: Judgment) {
    this.unmatched.delete(index);
    this.decided.add(index);
    const { grade } = result;
    const hit = grade !== 'miss';
    const previous = this.stats;
    const hits = previous.hits + Number(hit);
    const misses = previous.misses + Number(!hit);
    const combo = hit ? previous.combo + 1 : 0;
    const multiplier = Math.min(4, 1 + Math.floor(combo / 5));
    const points = grade === 'perfect' ? 100 : hit ? 50 : 0;
    this.stats = {
      score: previous.score + points * multiplier, hits, misses, combo, multiplier,
      maxCombo: Math.max(previous.maxCombo, combo),
      accuracy: Math.round(hits * 100 / (hits + misses)),
    };
    this.report(result, this.stats, this.groups[index]);
  }
}
