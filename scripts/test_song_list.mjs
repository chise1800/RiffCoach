import test from 'node:test';
import assert from 'node:assert/strict';
import { PracticeStore } from '../src/services/PracticeStore.ts';
import { songList } from '../src/services/songList.ts';

const local = { id: 'a', title: 'Хроматика', source: 'starter', techniques: ['Координация'], bpm: 80, difficulty: 'beginner' };
const remote = { ...local, title: 'Арпеджио', source: 'remote', techniques: [], bpm: 70, difficulty: 'advanced' };
const song = { id: 'import-1', title: 'Гамма.gp', source: 'import', techniques: [], contentHash: 'abc' };
const stats = { score: 90, accuracy: 90, hits: 9, misses: 1, maxCombo: 5 };

function storage() {
  const entries = new Map();
  return {
    get length() { return entries.size; },
    key: index => Array.from(entries.keys())[index],
    setItem: (key, value) => entries.set(key, value),
    getItem: key => entries.get(key) ?? null,
  };
}

test('favorites follow content, isolate sources and reject corrupted values', () => {
  const disk = storage();
  const practice = new PracticeStore(disk);
  practice.toggleFavorite(local);
  practice.toggleFavorite(song);
  const next = new PracticeStore(disk);
  assert.ok(next.isFavorite(local));
  assert.ok(!next.isFavorite(remote));
  assert.ok(next.isFavorite({ ...song, id: 'import-17' }));
  assert.ok(!next.isFavorite({ ...song, contentHash: 'new' }));
  next.toggleFavorite(song);
  assert.ok(!new PracticeStore(disk).isFavorite(song));
  for (const value of ['1', '"true"', '{']) {
    disk.setItem(disk.key(0), value);
    assert.ok(!new PracticeStore(disk).isFavorite(local));
  }
});

test('summary combines previous imports and new sessions, counting each file once', () => {
  const disk = storage();
  const old = new PracticeStore(disk);
  old.complete(song, stats);
  old.complete(local, stats);
  disk.setItem('riffcoach:v1:track:starter:invalid', '{"playCount":10}');
  const next = new PracticeStore(disk);
  next.complete(local, { ...stats, accuracy: 100 });
  const { songs, completions } = next.summary([local]);
  assert.equal(songs.length, 2);
  assert.equal(completions, 3);
  assert.equal(songs[0].bestAccuracy, 100);
  assert.equal(songs[1].title, 'Трек вне библиотеки');
  assert.equal(next.summary([song, { ...song, id: 'id2' }]).songs.length, 2);
});

test('favorites and progress also work when storage is blocked', () => {
  const blocked = () => { throw new Error('blocked'); };
  const practice = new PracticeStore({ getItem: blocked, setItem: blocked, get length() { return blocked(); } });
  practice.toggleFavorite(local);
  practice.complete(local, stats);
  assert.equal(practice.summary([local]).completions, 1);
  assert.ok(practice.isFavorite(local));
  const unhashed = { ...song, contentHash: undefined };
  practice.toggleFavorite(unhashed);
  assert.ok(practice.isFavorite(unhashed));
  assert.ok(!practice.isFavorite({ ...unhashed }));
});

test('song filters and sorting keep the original track and catalog order intact', () => {
  const practice = new PracticeStore(null);
  const tracks = Object.freeze([local, song, remote]);
  const list = (sort = 'title', filter = 'all', query = '') =>
    songList(tracks, practice, query, sort, filter).map(row => row.track);
  practice.toggleFavorite(song);
  practice.complete(local, stats);
  assert.deepEqual(list(), [remote, song, local]);
  assert.deepEqual(list('accuracy'), [local, remote, song]);
  assert.deepEqual(list('bpm'), [remote, local, song]);
  assert.deepEqual(list('difficulty'), [local, remote, song]);
  assert.deepEqual(list('title', 'favorite'), [song]);
  assert.deepEqual(list('title', 'import'), [song]);
  assert.deepEqual(list('title', 'starter'), [local]);
  assert.deepEqual(list('title', 'all', '  КООРД  '), [local]);
  assert.deepEqual(list('title', 'import', 'хроматика'), []);
  assert.equal(songList(tracks, practice, '', 'title', 'all')[0].number, 3);
});
