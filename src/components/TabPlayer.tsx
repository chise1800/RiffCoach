import { AlphaTabApi, StaveProfile, synth } from '@coderline/alphatab';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

interface TabPlayerProps {
  fileBuffer: ArrayBuffer;
  bpm?: number;
}

export function TabPlayer({ fileBuffer, bpm }: TabPlayerProps) {
  const scoreElement = useRef<HTMLDivElement>(null);
  const scrollElement = useRef<HTMLDivElement>(null);
  const apiRef = useRef<AlphaTabApi | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(100);
  const [metronome, setMetronome] = useState(false);
  const [tempo, setTempo] = useState<number | undefined>(bpm);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = scoreElement.current;
    const scroller = scrollElement.current;
    if (!element || !scroller) return;

    let api: AlphaTabApi | undefined;
    try {
      const base = import.meta.env.BASE_URL;
      api = new AlphaTabApi(element, {
        core: { fontDirectory: `${base}font/` },
        display: { staveProfile: StaveProfile.Tab },
        player: {
          enablePlayer: true,
          soundFont: `${base}soundfont/sonivox.sf2`,
          scrollElement: scroller,
        },
      });
      apiRef.current = api;
      api.scoreLoaded.on((score) => setTempo(score.tempo));
      api.playerReady.on(() => setReady(true));
      api.playerStateChanged.on(({ state }) => setPlaying(state === synth.PlayerState.Playing));
      api.playerPositionChanged.on(({ originalTempo }) => {
        if (originalTempo > 0) setTempo(originalTempo);
      });
      api.error.on(() => setError('Не удалось открыть партитуру или запустить плеер.'));
      if (!api.load(fileBuffer)) setError('Формат партитуры не распознан.');
    } catch {
      setError('Не удалось инициализировать плеер.');
    }

    return () => {
      apiRef.current = null;
      api?.destroy();
    };
  }, [fileBuffer]);

  function changeSpeed(value: number) {
    const api = apiRef.current;
    if (api) api.playbackSpeed = value / 100;
    setSpeed(value);
  }

  function toggleMetronome() {
    const api = apiRef.current;
    if (api) api.metronomeVolume = metronome ? 0 : 0.7;
    setMetronome(!metronome);
  }

  const canPlay = ready && !error;
  return (
    <>
      <div className="transport" aria-label="Управление воспроизведением">
        <button className="primary" data-playing={playing} disabled={!canPlay} onClick={() => apiRef.current?.playPause()}>
          {playing ? 'Пауза' : 'Играть'}
        </button>
        <button className="stop" disabled={!canPlay} onClick={() => apiRef.current?.stop()}>Стоп</button>
        <label className="speed">
          Скорость
          <input
            type="range" min="50" max="100" value={speed} disabled={!canPlay}
            style={{ '--speed': `${speed}%` } as CSSProperties}
            onChange={(event) => changeSpeed(event.currentTarget.valueAsNumber)}
          />
          <span>{speed}%</span>
        </label>
        <button className="metronome" disabled={!canPlay} aria-pressed={metronome} onClick={toggleMetronome}>Метроном</button>
        <output className="tempo" aria-label="Текущий темп">
          {tempo ? Math.round(tempo * speed / 100) : '—'} BPM
        </output>
      </div>
      {error && <p role="alert" className="message">{error}</p>}
      {!ready && !error && <p role="status" className="message">Подготовка воспроизведения…</p>}
      <div className="score-scroll" ref={scrollElement}>
        <div ref={scoreElement} />
      </div>
    </>
  );
}
