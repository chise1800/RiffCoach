import type { ScoreStats } from './judge';
import type { HighwayScore } from './score';

export interface LoopRange {
  startMeasure: number;
  endMeasure: number;
  startTick: number;
  endTick: number;
}

// The controls use inclusive, one-based measures. The next measure's first
// tick is excluded, including when a written repeat occurs in the tick cache.
export function measureRange(
  score: Pick<HighwayScore, 'measures' | 'end'>, start: number, end: number,
): LoopRange | null {
  const { measures } = score;
  if (!measures.length) return null;
  const clamp = (value: number, fallback: number) => Number.isFinite(value)
    ? Math.min(measures.length, Math.max(1, Math.trunc(value))) : fallback;
  const startMeasure = clamp(start, 1);
  const endMeasure = Math.max(startMeasure, clamp(end, measures.length));
  const startTick = measures[startMeasure - 1];
  const endTick = measures[endMeasure] ?? score.end;
  if (!Number.isFinite(endTick) || !(startTick >= 0 && startTick < endTick && endTick <= score.end)) return null;
  return { startMeasure, endMeasure, startTick, endTick };
}

export function nextLoopSpeed(
  speed: number, enabled: boolean, run: Pick<ScoreStats, 'hits' | 'misses'>, targets: number,
) {
  // A seek or enabling the microphone midway can leave part of the loop unjudged.
  if (!enabled || !targets || run.hits + run.misses !== targets || run.hits * 10 < targets * 9) return speed;
  return Math.min(100, speed + 5);
}

// Extend the drawing timeline just past the seam so the next pass approaches
// the hit line in advance. These extra onsets never enter the judge.
export function loopPreview(score: HighwayScore, loop: LoopRange, lookahead: number, lookbehind = 0): HighwayScore {
  const { startTick, endTick } = loop;
  const duration = endTick - startTick;
  if (duration <= 0) return score;
  const inside = (tick: number) => tick >= startTick && tick < endTick;
  const groups = score.groups.filter(group => inside(group.tick));
  const beats = score.beats.filter(inside);
  const measures = score.measures.filter(inside);
  const preview: HighwayScore = { ...score, groups: [], beats: [], measures: [] };
  // The horizontal view also needs the previous attack for the incoming arc.
  for (let shift = -Math.ceil(lookbehind / duration) * duration; shift < duration + lookahead; shift += duration) {
    const from = startTick - lookbehind - shift;
    const limit = endTick + lookahead - shift;
    for (const group of groups) {
      if (group.tick >= limit) break;
      if (group.tick >= from) preview.groups.push(shift ? { ...group, tick: group.tick + shift } : group);
    }
    for (const tick of beats) {
      if (tick >= limit) break;
      if (tick >= from) preview.beats.push(tick + shift);
    }
    for (const tick of measures) {
      if (tick >= limit) break;
      if (tick >= from) preview.measures.push(tick + shift);
    }
  }
  return preview;
}
