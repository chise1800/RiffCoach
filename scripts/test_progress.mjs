import test from 'node:test';
import assert from 'node:assert/strict';
import { PracticeStore } from '../src/services/PracticeStore.ts';
import { UserImportProvider } from '../src/services/songProviders/UserImportProvider.ts';

function memoryStorage() {
  const data = new Map();
  return {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
}

const song = { source: 'starter', id: 'warmup' };
const stats = { score: 450, accuracy: 80, hits: 8, misses: 2, maxCombo: 4 };

test('latency persists, resets, and rejects invalid or malformed values', () => {
  const storage = memoryStorage();
  const practice = new PracticeStore(storage);
  assert.equal(practice.latencyMs, 0);
  for (const ms of [-150, 250, -5, 0]) {
    practice.setLatency(ms);
    assert.equal(new PracticeStore(storage).latencyMs, ms);
  }
  const [key] = storage.data.keys();
  for (const value of ['-155', '255', '12', '"50"', 'null', '{}', '{']) {
    storage.setItem(key, value);
    assert.equal(new PracticeStore(storage).latencyMs, 0);
  }
});

test('only score or accuracy improvements beat an established record, with independent maxima', () => {
  const storage = memoryStorage();
  const practice = new PracticeStore(storage);
  assert.equal(practice.complete(song, { ...stats, hits: 0, misses: 0 }), false);
  assert.equal(practice.getProgress(song), undefined);
  const start = Date.now();
  assert.equal(practice.complete(song, stats), false);
  assert.equal(practice.complete(song, stats), false);
  assert.equal(practice.complete(song, { ...stats, maxCombo: 6 }), false);
  assert.equal(practice.complete(song, { ...stats, score: 500 }), true);
  const restored = new PracticeStore(storage);
  assert.equal(restored.complete(song, { ...stats, accuracy: 90, hits: 9, misses: 1 }), true);
  const best = new PracticeStore(storage).getProgress(song);
  assert.deepEqual(best, {
    bestScore: 500, bestAccuracy: 90, maxCombo: 6, playCount: 5, lastPlayed: best.lastPlayed,
  });
  assert.ok(best.lastPlayed >= start && best.lastPlayed <= Date.now());
  assert.equal(restored.getProgress({ ...song, source: 'remote' }), undefined);
  assert.equal(restored.getProgress({ ...song, id: 'another' }), undefined);
});

test('a completed run with zero hits counts, and a worse run never lowers a best', () => {
  const storage = memoryStorage();
  const practice = new PracticeStore(storage);
  const missed = { score: 0, accuracy: 0, maxCombo: 0, hits: 0, misses: 8 };
  assert.equal(practice.complete(song, missed), false);
  assert.equal(practice.getProgress(song).bestAccuracy, 0);
  assert.equal(practice.complete(song, stats), true);
  assert.equal(practice.complete(song, missed), false);
  const best = new PracticeStore(storage).getProgress(song);
  assert.equal(best.playCount, 3);
  assert.equal(best.bestAccuracy, stats.accuracy);
  assert.equal(best.bestScore, stats.score);
  assert.equal(best.maxCombo, stats.maxCombo);
});

test('corrupt progress is isolated to its track and can be replaced', () => {
  const storage = memoryStorage();
  const practice = new PracticeStore(storage);
  practice.complete(song, stats);
  const [key] = storage.data.keys();
  const value = practice.getProgress(song);
  const other = { ...song, id: 'other' };
  practice.complete(other, stats);
  for (const invalid of ['{', 'null', '[]', '{}', ...[
    { bestScore: -1 }, { bestAccuracy: 101 }, { maxCombo: 1.5 }, { playCount: 0 }, { lastPlayed: 'yesterday' },
  ].map(fields => JSON.stringify({ ...value, ...fields }))]) {
    storage.setItem(key, invalid);
    const restored = new PracticeStore(storage);
    assert.equal(restored.getProgress(song), undefined);
    assert.equal(restored.getProgress(other).bestScore, stats.score);
    assert.equal(restored.complete(song, stats), false);
    assert.equal(new PracticeStore(storage).getProgress(song).playCount, 1);
  }
});

test('blocked or full storage leaves settings and scores usable in memory', () => {
  const fail = () => { throw new Error('unavailable'); };
  for (const storage of [null, { getItem: fail, setItem: fail }, { ...memoryStorage(), setItem: fail }]) {
    const practice = new PracticeStore(storage);
    practice.setLatency(80);
    practice.complete(song, stats);
    assert.equal(practice.latencyMs, 80);
    assert.equal(practice.getProgress(song).bestAccuracy, 80);
  }
});

test('a temporary import ID alone cannot leak a result into the next session', () => {
  const storage = memoryStorage();
  const track = { source: 'import', id: 'import-1' };
  const practice = new PracticeStore(storage);
  practice.complete(track, stats);
  assert.equal(practice.getProgress(track).bestScore, stats.score);
  assert.equal(storage.data.size, 0);
  assert.equal(new PracticeStore(storage).getProgress(track), undefined);
});

test('imported scores follow file contents across renames and reordered imports', async () => {
  const storage = memoryStorage();
  const first = new UserImportProvider();
  const file = new File(['first'], 'personal.musicxml');
  const track = await first.addFile(file);
  new PracticeStore(storage).complete(track, stats);
  const second = new UserImportProvider();
  const other = await second.addFile(new File(['other'], file.name));
  const renamed = await second.addFile(new File([file], 'renamed.musicxml'));
  assert.equal(track.id, other.id);
  const restored = new PracticeStore(storage);
  assert.equal(restored.getProgress(other), undefined);
  assert.equal(restored.getProgress(renamed).bestScore, stats.score);
  assert.ok(!JSON.stringify([...storage.data]).includes(file.name));
  assert.deepEqual(await second.loadTrackFile(renamed), await file.arrayBuffer());
  await assert.rejects(second.addFile(new File(['x'], 'bad.txt')), /Неподдерживаемый/);
});
