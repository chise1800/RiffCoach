import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { importer, midi, Settings } from '@coderline/alphatab';
import { bounceY, chordLabel } from '../src/services/highway/ribbon.ts';
import { loopPreview, measureRange } from '../src/services/highway/repeater.ts';
import { voiceStarterGuitar } from '../src/services/audio/playbackTone.ts';
import { PracticeStore } from '../src/services/PracticeStore.ts';

const notes = (...values) => values.map(midi => ({ midi, dead: false }));

test('chords prefer written symbols and handle fifths, inversions, muted and doubled strings', () => {
  assert.equal(chordLabel(notes(40, 47, 52)), 'E5');
  assert.equal(chordLabel(notes(47, 52, 55)), 'Em');
  assert.equal(chordLabel(notes(50, 57, 62, 66)), 'D');
  assert.equal(chordLabel([...notes(45, 52, 57, 61), { dead: true, midi: 65 }]), 'A');
  assert.equal(chordLabel(notes(45, 52), ' A7sus4 '), 'A7sus4');
  assert.equal(chordLabel(notes(0, 1)), 'C·C♯');
});

test('ball is tangent at both onsets and follows the same parabola at any tempo', () => {
  assert.equal(bounceY(160, 120, 60, 0), 160);
  assert.equal(bounceY(160, 120, 60, 1), 120);
  for (const rate of [0.48, 0.96, 1.92]) {
    const elapsedMs = 480 / rate;
    assert.equal(bounceY(160, 120, 60, elapsedMs * rate / 960), 80);
  }
});

test('loop keeps the previous and next arc, original labels and judgment identities', () => {
  const hit = { tick: 1100, notes: notes(40, 47), chord: 'E5' };
  const score = { measures: [0, 960, 1920], beats: [0, 960, 1920], end: 2880,
    groups: [{ tick: 900, notes: notes(45) }, hit, { tick: 1920, notes: notes(47) }] };
  const preview = loopPreview(score, measureRange(score, 2, 2), 900, 900);
  assert.deepEqual(preview.groups.map(g => g.tick), [140, 1100, 2060]);
  assert.ok(preview.groups.every(g => g.notes === hit.notes && g.chord === 'E5'));
  assert.equal(score.groups[1].tick, 1100);
});

test('starter MIDI uses clean guitar without changing timing, percussion or explicit patches', () => {
  const score = importer.ScoreLoader.loadScoreFromBytes(readFileSync('assets/starter_songs/open-low-e.musicxml'));
  const file = new midi.MidiFile();
  new midi.MidiFileGenerator(score, new Settings(), new midi.AlphaSynthMidiFileHandler(file)).generate();
  const programs = file.events.filter(e => e instanceof midi.ProgramChangeEvent);
  assert.ok(programs.length);
  const ticks = file.events.map(e => e.tick);
  voiceStarterGuitar(file);
  assert.ok(programs.every(e => e.program === 27));
  assert.deepEqual(file.events.map(e => e.tick), ticks);
  const events = [new midi.ProgramChangeEvent(0, 0, 9, 0), new midi.ProgramChangeEvent(0, 10, 1, 24)];
  voiceStarterGuitar({ events });
  assert.deepEqual(events.map(e => e.program), [0, 24]);
});

test('tone persists independently of latency and falls back safely on corrupt or blocked storage', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const practice = new PracticeStore(storage);
  assert.equal(practice.tone, 'warm');
  practice.setTone('clean');
  practice.setLatency(75);
  const restored = new PracticeStore(storage);
  restored.setTone('nonsense');
  assert.equal(restored.tone, 'clean');
  assert.equal(restored.latencyMs, 75);
  const [toneKey] = data.keys();
  for (const bad of ['{', '{}', 'true', '"nonsense"']) {
    data.set(toneKey, bad);
    assert.equal(new PracticeStore(storage).tone, 'warm');
  }
  const blocked = new PracticeStore(null);
  blocked.setTone('clean');
  assert.equal(blocked.tone, 'clean');
});
