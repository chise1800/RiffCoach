import type { AlphaTabApi, midi, model } from '@coderline/alphatab';
import { standardTuning } from '../audio/noteUtils';

export interface HighwayNote {
  lane: number;
  fret: number;
  dead: boolean;
  midi: number;
}

export interface HighwayScore {
  division: number;
  end: number;
  measures: number[];
  beats: number[];
  groups: { tick: number; notes: HighwayNote[]; chord?: string }[];
  frets: number;
}

// alphaTab numbers the lowest string 1. The canvas uses lane 0 for low E.
function position(note: model.Note, used: Set<number>): HighwayNote | null {
  if (note.isTieDestination || note.isPercussion) return null;
  if (note.isStringed && Number.isInteger(note.string) && note.string >= 1 && note.string <= 6 &&
    Number.isInteger(note.fret) && note.fret >= 0 && note.fret <= 36) {
    return { lane: note.string - 1, fret: note.fret, dead: note.isDead, midi: note.realValue };
  }
  // Pitched MusicXML can omit technical/string and technical/fret entirely.
  for (let lane = 5; lane >= 0; lane--) {
    const fret = note.realValue - standardTuning[lane].midi;
    if (!used.has(lane) && fret >= 0 && fret <= 24) return { lane, fret, dead: note.isDead, midi: note.realValue };
  }
  return null;
}

export function buildHighwayScore(api: AlphaTabApi, file: midi.MidiFile): HighwayScore | null {
  const bars = api.tickCache?.masterBars;
  if (!bars?.length || !file.division || bars[bars.length - 1].end <= 0) return null;
  const visible = new Set(api.tracks.map(track => track.index));
  const attacks = new Map<number, model.Note[]>();
  const chordNames = new Map<number, string>();
  function collect(tick: number, beat: model.Beat) {
    if (beat.isRest || !beat.notes.length) return;
    const chord = beat.chord?.name?.trim();
    if (chord) chordNames.set(tick, chord);
    const notes = attacks.get(tick);
    if (notes) notes.push(...beat.notes);
    else attacks.set(tick, beat.notes.slice());
  }

  // The playback lookup includes repeated measures, alternate endings and swing.
  // A sustained beat may occur in multiple slices. Only collect its onset.
  for (const bar of bars) {
    for (let slice = bar.firstBeat; slice; slice = slice.nextBeat) {
      for (const { beat, playbackStart } of slice.highlightedBeats) {
        if (playbackStart !== slice.start || !visible.has(beat.voice.bar.staff.track.index)) continue;
        collect(bar.start + playbackStart, beat);
      }
    }
    // A simile sign places an empty beat in the lookup, but plays an earlier bar.
    for (const track of api.tracks) {
      for (const staff of track.staves) {
        let source = staff.bars[bar.masterBar.index];
        if (!source?.simileMark) continue;
        while (source?.simileMark) {
          source = staff.bars[source.index - (source.simileMark === 1 ? 1 : 2)];
        }
        for (const voice of source?.voices ?? []) {
          for (const beat of voice.beats) collect(bar.start + beat.playbackStart, beat);
        }
      }
    }
  }

  const groups: HighwayScore['groups'] = [];
  let frets = 8;
  for (const [tick, chord] of attacks) {
    const notes: HighwayNote[] = [];
    const used = new Set<number>();
    for (const note of chord) {
      const hit = position(note, used);
      if (!hit || used.has(hit.lane)) continue;
      used.add(hit.lane);
      notes.push(hit);
      frets = Math.max(frets, hit.fret);
    }
    if (notes.length) groups.push({ tick, notes, chord: chordNames.get(tick) });
  }
  if (!groups.length) return null;
  groups.sort((a, b) => a.tick - b.tick);
  const beats: number[] = [];
  for (const event of file.events) {
    if ('isMetronome' in event && event.isMetronome) beats.push(event.tick - file.tickShift);
  }
  return {
    division: file.division, end: bars[bars.length - 1].end,
    measures: bars.map(bar => bar.start), beats, groups, frets,
  };
}

// Index immediately after the current tick, also valid after backward seeks.
export function upperBound<T>(items: T[], tick: number, time: (item: T) => number) {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (time(items[mid]) <= tick) low = mid + 1;
    else high = mid;
  }
  return low;
}
