import test from 'node:test';
import assert from 'node:assert/strict';
import { loopPreview, measureRange, nextLoopSpeed } from '../src/services/highway/repeater.ts';
import { HitJudge } from '../src/services/highway/judge.ts';

const timeline = { measures: [0, 960, 3840, 7680], end: 9600 };

test('inclusive measure numbers map to the actual ticks, including pickup and last bar', () => {
  assert.deepEqual(measureRange(timeline, 1, 1),
    { startMeasure: 1, endMeasure: 1, startTick: 0, endTick: 960 });
  assert.deepEqual(measureRange(timeline, 2, 3),
    { startMeasure: 2, endMeasure: 3, startTick: 960, endTick: 7680 });
  assert.deepEqual(measureRange(timeline, 4, 4),
    { startMeasure: 4, endMeasure: 4, startTick: 7680, endTick: 9600 });
});

test('invalid bounds are clamped and empty or zero duration timelines rejected', () => {
  const full = measureRange(timeline, 1, 4);
  assert.deepEqual(measureRange(timeline, -3, 70), full);
  assert.deepEqual(measureRange(timeline, NaN, Infinity), full);
  assert.deepEqual(measureRange(timeline, 3.9, 1), measureRange(timeline, 3, 3));
  assert.deepEqual(measureRange(timeline, 30, 40), measureRange(timeline, 4, 4));
  assert.equal(measureRange({ measures: [], end: 0 }, 1, 1), null);
  assert.equal(measureRange({ measures: [0, 90], end: 90 }, 2, 2), null);
});

test('auto speed requires a complete judged pass and unrounded accuracy of at least 90%', () => {
  const clean = { hits: 9, misses: 1 };
  assert.equal(nextLoopSpeed(75, true, clean, 10), 80);
  assert.equal(nextLoopSpeed(98, true, clean, 10), 100);
  assert.equal(nextLoopSpeed(100, true, clean, 10), 100);
  assert.equal(nextLoopSpeed(75, false, clean, 10), 75);
  assert.equal(nextLoopSpeed(75, true, { hits: 89, misses: 11 }, 100), 75);
  assert.equal(nextLoopSpeed(75, true, { hits: 179, misses: 21 }, 200), 75);
  assert.equal(nextLoopSpeed(75, true, { hits: 0, misses: 0 }, 0), 75);
  assert.equal(nextLoopSpeed(75, true, { hits: 3, misses: 0 }, 4), 75);
});

test('canvas previews only the selected music across the seam without modifying the score', () => {
  const note = { midi: 40 };
  const score = {
    ...timeline,
    beats: [0, 960, 1920, 2880, 3840],
    groups: [0, 960, 2880, 3840].map(tick => ({ tick, notes: [note] })),
  };
  const preview = loopPreview(score, measureRange(score, 2, 2), 4000);
  assert.deepEqual(preview.measures, [960, 3840, 6720]);
  assert.deepEqual(preview.beats, [960, 1920, 2880, 3840, 4800, 5760, 6720, 7680]);
  assert.deepEqual(preview.groups.map(group => group.tick), [960, 2880, 3840, 5760, 6720]);
  assert.deepEqual(score.groups.map(group => group.tick), [0, 960, 2880, 3840]);
});

test('restarting the judge clears decisions and streaks and counts trailing misses', () => {
  const judge = new HitJudge([
    { tick: 960, notes: [{ midi: 40 }, { midi: 47 }] },
    { tick: 1200, notes: [{ midi: 40, dead: true }] },
    { tick: 1500, notes: [{ midi: 45 }] },
  ], () => {});
  assert.equal(judge.targetCount, 2);
  judge.advance(960, 1, 47);
  judge.expireBefore(1600);
  assert.equal(judge.stats.accuracy, 50);
  judge.restart();
  assert.equal(judge.stats.score, 0);
  assert.equal(judge.stats.maxCombo, 0);
  judge.advanceFrame(1230, 1, 1000, [{ time: 980, midi: 40 }], 250);
  judge.advance(1500, 1, 45);
  assert.equal(judge.stats.combo, 2);
  assert.equal(judge.stats.accuracy, 100);
  assert.equal(nextLoopSpeed(50, true, judge.stats, judge.targetCount), 55);
});
