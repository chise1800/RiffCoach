import type { HighwayNote } from './score';

const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const qualities = new Map([
  ['0,7', '5'], ['0,4,7', ''], ['0,3,7', 'm'], ['0,2,7', 'sus2'], ['0,5,7', 'sus4'],
  ['0,3,6', 'dim'], ['0,4,8', 'aug'], ['0,4,7,10', '7'], ['0,4,7,11', 'maj7'],
  ['0,3,7,10', 'm7'], ['0,3,6,10', 'm7♭5'], ['0,3,6,9', 'dim7'],
]);

// Prefer the supplied chord symbol. Otherwise match pitch classes, trying the
// bass note first, so inversions and doubled guitar strings are handled too.
export function chordLabel(notes: readonly HighwayNote[], symbol?: string) {
  if (symbol?.trim()) return symbol.trim();
  const pitches = [...new Set(notes.filter(n => !n.dead).map(n => n.midi)
    .sort((a, b) => a - b).map(midi => midi % 12))];
  for (const root of pitches) {
    const intervals = pitches.map(p => (p - root + 12) % 12).sort((a, b) => a - b);
    const quality = qualities.get(intervals.join(','));
    if (quality !== undefined) return names[root] + quality;
  }
  return pitches.map(p => names[p]).join('·') || '×';
}

// Both the dotted path and the ball sample this curve in score ticks.
export function bounceY(from: number, to: number, lift: number, phase: number) {
  const t = Math.min(1, Math.max(0, phase));
  return from + (to - from) * t - 4 * lift * t * (1 - t);
}
