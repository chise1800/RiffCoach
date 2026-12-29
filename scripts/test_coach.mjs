import test from 'node:test';
import assert from 'node:assert/strict';
import { HitJudge } from '../src/services/highway/judge.ts';
import { CoachSession } from '../src/services/coach/CoachSession.ts';
import { localAdvice, practicePlan } from '../src/services/coach/advice.ts';
import { PracticeStore } from '../src/services/PracticeStore.ts';

const lowE = { lane: 0, fret: 0, midi: 40, dead: false };
const fifth = { lane: 1, fret: 2, midi: 47, dead: false };
const track = { id: 'local-id', title: 'Ритм', source: 'import', contentHash: 'private-hash',
  techniques: ['Квинты'], bpm: 100, coachTip: 'Глуши соседние струны.' };
function setup(count = 4) {
  const coach = new CoachSession();
  const store = new PracticeStore(null);
  const groups = Array.from({ length: count }, (_, i) => ({
    tick: i * 1000, notes: i === 1 ? [lowE, fifth] : [lowE],
  }));
  coach.attach({ measures: [0, 2000, 4000], groups }, 'Lead');
  coach.transport(100, 75, null, true);
  const judge = new HitJudge(groups, (result, stats, target) => coach.record(result, stats, target));
  return { coach, judge, store, read: () => coach.context(track, store) };
}

test('coach uses chart position without claiming a hit or exposing import identifiers', () => {
  const { coach, read } = setup();
  let count = 0;
  const off = coach.subscribe(() => count++);
  coach.position(900);
  coach.position(1200);
  assert.equal(count, 0);
  const state = read();
  assert.equal(state.bpm, 75);
  assert.equal(state.current, null);
  assert.equal(state.part, 'Lead');
  assert.equal(state.target.positions[1].string, 5);
  assert.match(localAdvice('Какой лад?', state), /лад 2/);
  assert.match(localAdvice('Разбери ошибки', state), /Пока нет/);
  assert.doesNotMatch(JSON.stringify(state), /private-hash|local-id/);
  coach.position(2000);
  assert.equal(count, 1);
  assert.equal(read().measure, 2);
  off();
  coach.position(0);
  assert.equal(count, 1);
});

test('distinguishes wrong pitch, missing attack, chord match and calibrated timing', () => {
  const { judge, read, store } = setup();
  store.setLatency(50);
  judge.advanceFrame(50, 1, 0, [{ time: 0, midi: 40.1 }], store.latencyMs);
  judge.advance(1140, 1, 47);
  judge.advance(1990, 1, 45);
  judge.expireBefore(4000);
  const state = read();
  const run = state.current;
  assert.equal(run.stats.hits, 2);
  assert.equal(run.stats.misses, 2);
  assert.equal(run.perfect, 1);
  assert.equal(run.good, 1);
  assert.equal(run.late, 1);
  assert.equal(run.wrongPitch, 1);
  assert.equal(run.noAttack, 1);
  assert.equal(run.recent[0].offsetMs, 0);
  assert.equal(run.recent[0].cents, 10);
  assert.equal(run.recent[1].heard, 'B2');
  assert.deepEqual(run.recent[1].expected, ['E2', 'B2']);
  assert.equal(run.recent[2].heard, 'A2');
  assert.equal(run.recent[2].offsetMs, -10);
  assert.equal(run.recent[3].heard, undefined);
  assert.equal(run.recent[3].offsetMs, undefined);
  assert.deepEqual(practicePlan(state), { bar: 2, speed: 65 });
  assert.match(localAdvice('Что я сыграл?', state), /распознано A2/);
});

test('unmatched attacks never block corrections or move into the next pass', () => {
  const { coach, judge, read } = setup();
  coach.transport(100, 95, { startMeasure: 1, endMeasure: 2, startTick: 0, endTick: 4000 }, true);
  judge.advance(0, 1, 45);
  judge.advance(20, 1, 40);
  judge.advance(940, 1, 42);
  coach.endRun('loop');
  judge.restart();
  coach.transport(100, 100, null, false);
  judge.expireBefore(2000);
  const { current, previous } = read();
  assert.equal(previous.perfect, 1);
  assert.equal(previous.speed, 95);
  assert.equal(previous.wrongPitch, 0);
  assert.deepEqual(previous.range, { startMeasure: 1, endMeasure: 2 });
  assert.equal(current.noAttack, 2);
  assert.equal(current.wrongPitch, 0);
  assert.equal(current.range, null);
  assert.equal(read().personalBest, undefined);
});

test('completed and interrupted runs retain bounded evidence independent of records', () => {
  const { judge, read, coach, store } = setup(2000);
  judge.advance(0, 1, 40);
  judge.expireBefore(2000000);
  const snapshot = read();
  assert.equal(snapshot.current.recent.length, 8);
  assert.equal(snapshot.current.mistakes.length, 4);
  assert.equal(snapshot.current.stats.misses, 1999);
  store.complete(track, judge.stats);
  coach.endRun('finished');
  coach.endRun('partial');
  assert.equal(read().previous.status, 'finished');
  assert.equal(read().personalBest.playCount, 1);
  assert.equal(snapshot.current.status, 'current');
  assert.match(localAdvice('Мой прогресс', read()), /Прохождений 1/);
  assert.ok(JSON.stringify(read()).length < 5000);
  coach.attach(null, '');
  assert.equal(read().previous, null);
});
