// Run with Node 24+: node --test scripts/test_judge.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { HitJudge, PitchGate } from '../src/services/highway/judge.ts';
import { PitchDetector } from '../src/services/audio/PitchDetector.ts';
import { frequencyForMidi } from '../src/services/audio/noteUtils.ts';

const lowE = { lane: 0, fret: 0, dead: false, midi: 40 };
const fifth = { lane: 1, fret: 2, dead: false, midi: 47 };
const group = (tick, notes = [lowE]) => ({ tick, notes });

test('timing and cents windows are inclusive in real milliseconds at different speeds', () => {
  for (const rate of [0.48, 0.96, 1.92]) {
    for (const sign of [-1, 1]) {
      for (const [ms, cents, grade] of [
        [120, 25, 'perfect'], [121, 25, 'good'], [120, 26, 'good'],
        [240, 40, 'good'], [241, 0, 'miss'], [0, 41, 'miss'],
      ]) {
        const results = [];
        const judge = new HitJudge([group(960)], event => results.push(event.grade));
        judge.advance(960 + ms * rate * sign, rate, 40 + cents * sign / 100);
        judge.advance(2000, rate);
        assert.deepEqual(results, [grade], JSON.stringify({ rate, sign, ms, cents }));
      }
    }
  }
});

test('calibration compensates input lag independently of detector age and playback rate', () => {
  for (const rate of [0.48, 0.96, 1.92]) {
    for (const latency of [-150, 0, 85, 250]) {
      for (const [offset, grade] of [[-241, 'miss'], [-240, 'good'], [-120, 'perfect'],
        [0, 'perfect'], [120, 'perfect'], [121, 'good'], [240, 'good'], [241, 'miss']]) {
        const results = [];
        const judge = new HitJudge([group(960)], result => results.push(result));
        const tick = 960 + (latency + offset + 42) * rate;
        judge.advanceFrame(tick, rate, 1000, [{ time: 958, midi: 40 }], latency);
        judge.expireBefore(2000);
        assert.deepEqual(results.map(result => result.grade), [grade], JSON.stringify({ rate, latency, offset }));
        if (grade !== 'miss') assert.ok(Math.abs(results[0].offsetMs - offset) < 1e-7);
      }
    }
  }
});

test('miss timeout uses the calibrated clock, while stale samples use actual age', () => {
  for (const latency of [-150, 0, 250]) {
    const judge = new HitJudge([group(0)], () => {});
    judge.advanceFrame(340 + latency, 1, 1000, [], latency);
    assert.equal(judge.stats.misses, 0);
    judge.advanceFrame(341 + latency, 1, 1001, [], latency);
    assert.equal(judge.stats.misses, 1);
    judge.advanceFrame(500 + latency, 1, 1200, [], latency);
    assert.equal(judge.stats.misses, 1);
  }
  const judge = new HitJudge([group(0)], () => {});
  judge.advanceFrame(31, 1, 1000, [{ time: 819, midi: 40 }], -150);
  assert.equal(judge.stats.hits, 0);
});

test('chords accept any one tone without counting a second tone or a second visit', () => {
  const results = [];
  const judge = new HitJudge([group(0, [lowE, fifth])], event => results.push(event));
  judge.advance(0, 1, 47);
  judge.advance(10, 1, 40);
  judge.seek(0);
  judge.advance(0, 1, 40);
  judge.expireBefore(500);
  assert.equal(results.length, 1);
  assert.equal(results[0].note, fifth);
  assert.equal(judge.stats.score, 100);
});

test('one attack chooses the nearest note and skipped or unpitched notes do not count', () => {
  const judge = new HitJudge([group(0), group(500), group(700), group(900, [{ ...lowE, dead: true }])], () => {});
  judge.seek(400);
  judge.advance(680, 1, 40);
  judge.expireBefore(1200);
  assert.deepEqual(judge.stats, { score: 100, hits: 1, misses: 1, accuracy: 50, combo: 0, maxCombo: 1, multiplier: 1 });
});

test('a sustained pitch needs a fresh attack before it can count again', () => {
  const gate = new PitchGate();
  assert.equal(gate.read(110, -12, 0), 45);
  for (let i = 1; i <= 30; i++) assert.equal(gate.read(110.1, -18, i * 45), null);
  assert.equal(gate.read(110, -10, 1395), 45);
  assert.equal(gate.read(220, -11, 1440), 57);
  assert.equal(gate.read(null, -60, 1485), null);
  assert.equal(gate.read(220, -11, 1530), 57);
  assert.equal(gate.read(220, -11, 2000), null);
});

test('YIN feeds the judge across the guitar range, including a nonstandard low string', () => {
  const detector = new PitchDetector(48000, 4096);
  for (const midi of [38, 40, 45, 50, 55, 59, 64, 84, 88]) {
    const hz = frequencyForMidi(midi);
    const tone = Float32Array.from({ length: 4096 }, (_, i) => 0.4 * Math.sin(2 * Math.PI * hz * i / 48000));
    const gate = new PitchGate();
    const judge = new HitJudge([group(0, [{ ...lowE, midi }])], () => {});
    judge.advance(0, 1, gate.read(detector.detect(tone), -12, 0));
    assert.equal(judge.stats.score, 100, 'MIDI ' + midi);
  }
});

test('combo multiplier, lower good score, misses, and the maximum streak', () => {
  const judge = new HitJudge(Array.from({ length: 17 }, (_, i) => group(i * 500)), () => {});
  for (let i = 0; i < 16; i++) judge.advance(i * 500, 1, i === 0 ? 40.35 : 40);
  assert.equal(judge.stats.multiplier, 4);
  assert.equal(judge.stats.score, 3650);
  judge.advance(8241, 1);
  assert.equal(judge.stats.accuracy, 94);
  assert.equal(judge.stats.combo, 0);
  assert.equal(judge.stats.maxCombo, 16);
  assert.equal(judge.stats.multiplier, 1);
});
