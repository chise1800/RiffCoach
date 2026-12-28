const noteNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const concertA = 440;

export function frequencyForMidi(midi: number): number {
  return concertA * 2 ** ((midi - 69) / 12);
}

export function centsBetween(frequency: number, reference: number): number {
  return 1200 * Math.log2(frequency / reference);
}

export function nearestNote(frequency: number) {
  if (!Number.isFinite(frequency) || frequency <= 0) return null;
  const midi = Math.round(69 + 12 * Math.log2(frequency / concertA));
  const name = noteNames[((midi % 12) + 12) % 12];
  return {
    name: `${name}${Math.floor(midi / 12) - 1}`,
    cents: centsBetween(frequency, frequencyForMidi(midi)),
  };
}

export const standardTuning = [
  { label: 'E', note: 'E2', midi: 40 },
  { label: 'A', note: 'A2', midi: 45 },
  { label: 'D', note: 'D3', midi: 50 },
  { label: 'G', note: 'G3', midi: 55 },
  { label: 'B', note: 'B3', midi: 59 },
  { label: 'e', note: 'E4', midi: 64 },
] as const;
