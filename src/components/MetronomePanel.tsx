import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { startMetronome } from '../services/audio/Metronome';
import { standardTuning } from '../services/audio/noteUtils';

const minBpm = 40;
const maxBpm = 240;
const signatures = ['4/4', '3/4', '6/8', '2/4'];

function rangeFill(percent: number) {
  return { '--fill': `${percent}%` } as CSSProperties;
}

function StringGuide() {
  return (
    <section className="string-guide practice-card" aria-labelledby="strings-title">
      <div className="practice-heading">
        <h2 id="strings-title">Струны</h2>
        <span>Standard E</span>
      </div>
      <ol className="string-strip" reversed aria-label="Стандартный строй от шестой струны к первой">
        {standardTuning.map(({ label, note }, index) => (
          <li key={note} data-string={note} aria-label={`Струна ${6 - index}, ${note}`}>
            <span>{6 - index}</span>
            <strong>{label.toUpperCase()}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function MetronomePanel() {
  const [bpm, setBpm] = useState(120);
  const [draft, setDraft] = useState('120');
  const [signature, setSignature] = useState('4/4');
  const [accent, setAccent] = useState(true);
  const [volume, setVolume] = useState(60);
  const [beat, setBeat] = useState(0);
  const [error, setError] = useState(false);
  const [player, setPlayer] = useState<ReturnType<typeof startMetronome> | null>(null);
  const taps = useRef<number[]>([]);
  const beats = Number(signature.split('/')[0]);

  useLayoutEffect(() => () => player?.stop(), [player]);
  useLayoutEffect(() => {
    player?.configure({ bpm, beats, accent, volume });
  }, [player, bpm, beats, accent, volume]);

  const toggle = useCallback(() => {
    if (player) {
      setPlayer(null);
      setBeat(0);
      return;
    }
    function failed() {
      setPlayer(null);
      setBeat(0);
      setError(true);
    }
    setError(false);
    try {
      setPlayer(startMetronome({ bpm, beats, accent, volume }, setBeat, failed));
    } catch {
      failed();
    }
  }, [player, bpm, beats, accent, volume]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.code !== 'Space' && event.key !== ' ') || event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.isComposing || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest('input, textarea, select, a[href], [role="textbox"]') ||
        (target.closest('button') && !target.closest('#metronome-panel')))) return;
      event.preventDefault();
      if (!event.repeat) toggle();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [toggle]);

  function changeTempo(value: number) {
    const tempo = Math.max(minBpm, Math.min(maxBpm, Math.round(value)));
    setBpm(tempo);
    setDraft(String(tempo));
  }

  function tapTempo() {
    const now = performance.now();
    const last = taps.current.at(-1);
    if (last !== undefined && now - last > 2000) taps.current = [];
    const times = taps.current;
    times.push(now);
    if (times.length > 6) times.shift();
    if (times.length > 1) changeTempo(60000 * (times.length - 1) / (now - times[0]));
  }

  return (
    <div className="practice-panel" id="metronome-panel">
      <section className="click-track practice-card" aria-labelledby="metronome-title">
        <div className="practice-heading">
          <h2 id="metronome-title">Метроном</h2>
          <label className="meter-select">
            Размер
            <select aria-label="Размер такта" value={signature} onChange={(event) => {
              setSignature(event.currentTarget.value);
              setBeat(0);
            }}>
              {signatures.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <button className="accent-switch" aria-label="Акцент на первой доле" title="Акцент на первой доле"
            aria-pressed={accent} onClick={() => setAccent(!accent)}>
            Акцент
          </button>
        </div>
        <ol className="beat-pads" aria-label="Доли такта">
          {Array.from({ length: beats }, (_, index) => (
            <li key={index} aria-current={beat === index + 1 ? 'step' : undefined}>
              {index + 1}
            </li>
          ))}
        </ol>
        <div className="practice-controls">
          <button className="practice-play primary" autoFocus aria-keyshortcuts="Space"
            aria-label={player ? 'Остановить метроном' : 'Запустить метроном'}
            title="Старт / стоп — пробел" data-running={!!player} onClick={toggle}>
            {player ? 'Стоп' : 'Старт'}
          </button>
          <div className="practice-tempo">
            <label>
              <input type="number" min={minBpm} max={maxBpm} value={draft}
                aria-label="Темп в ударах в минуту" onChange={(event) => {
                  const { value, valueAsNumber } = event.currentTarget;
                  setDraft(value);
                  if (Number.isInteger(valueAsNumber) && valueAsNumber >= minBpm && valueAsNumber <= maxBpm) {
                    setBpm(valueAsNumber);
                  }
                }}
                onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                onBlur={() => changeTempo(draft === '' ? bpm : Number(draft))} />
              BPM
            </label>
            <input type="range" min={minBpm} max={maxBpm} value={bpm} aria-label="Темп метронома"
              aria-valuetext={`${bpm} BPM`} style={rangeFill((bpm - minBpm) * 100 / (maxBpm - minBpm))}
              onChange={(event) => changeTempo(event.currentTarget.valueAsNumber)} />
          </div>
          <button className="tap-tempo" aria-label="Задать темп нажатиями (Tap Tempo)"
            title="Нажимайте в ритм, чтобы задать темп" onClick={tapTempo}>Tap Tempo</button>
          <label className="practice-volume">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 9h4l5-4v14l-5-4H3Z" />
              <path d={volume ? 'M15 8q4 4 0 8M18 5q7 7 0 14' : 'm16 9 6 6m0-6-6 6'} />
            </svg>
            <input type="range" min="0" max="100" value={volume} aria-label="Громкость метронома"
              aria-valuetext={`${volume}%`} style={rangeFill(volume)}
              onChange={(event) => setVolume(event.currentTarget.valueAsNumber)} />
            <span>{volume}%</span>
          </label>
        </div>
        {error && <p role="alert">Не удалось запустить метроном. Проверьте устройство вывода звука.</p>}
      </section>
      <StringGuide />
    </div>
  );
}
