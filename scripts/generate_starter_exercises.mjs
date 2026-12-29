import { mkdir, readFile, writeFile } from 'node:fs/promises';

const destination = new URL('../assets/starter_songs/', import.meta.url);
const tuning = [64, 59, 55, 50, 45, 40];
const pitchNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const durations = { eighth: 1, quarter: 2, half: 4 };

const beat = (type, ...positions) => ({ type, positions });
const line = (positions, type = 'eighth') => positions.map((position) => beat(type, position));

function powerChord([string, fret]) {
  const chord = (type) => beat(type, [string, fret], [string - 1, fret + 2]);
  return [chord('eighth'), chord('eighth'), chord('quarter'), chord('half')];
}

const pentatonic = [
  [6, 5], [6, 8], [5, 5], [5, 7], [4, 5], [4, 7], [3, 5], [3, 7],
  [2, 5], [2, 8], [1, 5], [1, 8], [1, 5], [2, 8], [2, 5], [3, 7],
  [3, 5], [4, 7], [4, 5], [5, 7], [5, 5], [6, 8], [6, 5], [6, 5],
];

const exercises = [
  {
    id: 'spider_walk',
    title: 'Хроматика 1–2–3–4',
    bpm: 70,
    difficulty: 'beginner',
    techniques: ['Хроматика', 'Координация'],
    coachTip: 'Используйте по одному пальцу на лад. Переносите руку на соседнюю струну, сохраняя ровные четверти.',
    measures: [6, 5, 4, 3, 2, 1].map((string) =>
      line([1, 2, 3, 4].map((fret) => [string, fret]), 'quarter')),
  },
  {
    id: 'power_chords_e5',
    title: 'Квинты E5–G5–A5–C5',
    bpm: 95,
    difficulty: 'beginner',
    techniques: ['Квинты', 'Ритм'],
    coachTip: 'Ударяйте по двум струнам вместе и глушите соседние. Держите последний аккорд каждого такта две доли.',
    measures: [[6, 0], [6, 3], [5, 0], [5, 3]].map(powerChord),
  },
  {
    id: 'alternate_picking_scale',
    title: 'Ля-минорная пентатоника',
    bpm: 85,
    difficulty: 'intermediate',
    techniques: ['Переменный штрих', 'Пентатоника'],
    coachTip: 'Чередуйте удары вниз и вверх на каждой восьмой, в том числе при смене струны.',
    measures: [0, 8, 16].map((start) => line(pentatonic.slice(start, start + 8))),
  },
  {
    id: 'string_crossing',
    title: 'Переходы между струнами',
    bpm: 80,
    difficulty: 'beginner',
    techniques: ['Смена струн', 'Переменный штрих'],
    coachTip: 'Держите медиатор близко к струнам. Смотрите на следующую струну заранее, особенно при переходе через одну.',
    measures: [
      line([[6, 0], [5, 2], [6, 3], [5, 2], [5, 0], [4, 2], [5, 3], [4, 2]]),
      line([[4, 2], [2, 0], [4, 2], [2, 3], [3, 0], [1, 0], [3, 2], [1, 0]]),
      line([[1, 0], [3, 2], [2, 3], [4, 2], [3, 0], [5, 2], [4, 2], [6, 0]]),
    ],
  },
];

function xmlText(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function pitchFields(midi, prefix = '') {
  const [step, accidental] = pitchNames[midi % 12];
  return `<${prefix}step>${step}</${prefix}step>` +
    (accidental ? `<${prefix}alter>1</${prefix}alter>` : '') +
    `<${prefix}octave>${Math.floor(midi / 12) - 1}</${prefix}octave>`;
}

function renderNote([string, fret], type, chordTone) {
  return `      <note>
${chordTone ? '        <chord/>\n' : ''}        <pitch>${pitchFields(tuning[string - 1] + fret)}</pitch>
        <duration>${durations[type]}</duration><type>${type}</type>
        <notations><technical><string>${string}</string><fret>${fret}</fret></technical></notations>
      </note>`;
}

function renderScore({ title, bpm, measures }) {
  const staffTuning = tuning.slice().reverse().map((midi, index) =>
    `          <staff-tuning line="${index + 1}">${pitchFields(midi, 'tuning-')}</staff-tuning>`).join('\n');
  const setup = `      <attributes>
        <divisions>2</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>TAB</sign><line>5</line></clef>
        <staff-details>
          <staff-lines>6</staff-lines>
${staffTuning}
        </staff-details>
      </attributes>
      <direction placement="above">
        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type>
        <sound tempo="${bpm}"/>
      </direction>\n`;
  const bars = measures.map((beats, index) => {
    if (beats.reduce((total, { type }) => total + durations[type], 0) !== 8) {
      throw new Error(`${title}: неверная длительность такта ${index + 1}`);
    }
    const notes = beats.flatMap(({ type, positions }) =>
      positions.map((position, tone) => renderNote(position, type, tone > 0)));
    return `    <measure number="${index + 1}">\n${index === 0 ? setup : ''}${notes.join('\n')}\n    </measure>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>${xmlText(title)}</work-title></work>
  <part-list><score-part id="P1"><part-name>Electric Guitar</part-name></score-part></part-list>
  <part id="P1">
${bars.join('\n')}
  </part>
</score-partwise>
`;
}

await mkdir(destination, { recursive: true });
const catalogUrl = new URL('catalog.json', destination);
const catalog = JSON.parse(await readFile(catalogUrl, 'utf8'));
const songs = new Map(catalog.songs.map((song) => [song.id, song]));
for (const { measures, ...exercise } of exercises) {
  const file = `${exercise.id}.musicxml`;
  const score = renderScore({ ...exercise, measures });
  await writeFile(new URL(file, destination), score);
  const durationSeconds = Math.round(measures.length * 4 * 60 / exercise.bpm);
  songs.set(exercise.id, { ...exercise, file, format: 'musicxml', durationSeconds });
}
catalog.songs = [...songs.values()];
await writeFile(catalogUrl, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Сгенерировано упражнений: ${exercises.length}`);
