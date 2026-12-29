import { AlphaTabApi, StaveProfile, synth } from '@coderline/alphatab';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { buildHighwayScore, type HighwayScore } from '../services/highway/score';
import { HighwayCanvas } from './HighwayCanvas';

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
  const [highway, setHighway] = useState<{ api: AlphaTabApi; score: HighwayScore } | null>(null);
  const [game, setGame] = useState(true);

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
      const player = api;
      player.midiLoad.on(file => {
        if (player !== apiRef.current) return;
        const score = buildHighwayScore(player, file);
        setHighway(score ? { api: player, score } : null);
      });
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
  const showGame = game && !!highway && !error;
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
        {highway && (
          <div role="group" className="view-switch" aria-label="Вид партитуры">
            <button aria-pressed={game} onClick={() => setGame(true)}>Игра</button>
            <button aria-pressed={!game} onClick={() => setGame(false)}>Табы</button>
          </div>
        )}
        <output className="tempo" aria-label="Текущий темп">
          {tempo ? Math.round(tempo * speed / 100) : '—'} BPM
        </output>
      </div>
      {error && <p role="alert" className="message">{error}</p>}
      {!ready && !error && <p role="status" className="message">Подготовка воспроизведения…</p>}
      {showGame && <HighwayCanvas {...highway} />}
      <div className="score-scroll" aria-hidden={showGame} inert={showGame} ref={scrollElement}>
        <div ref={scoreElement} />
      </div>
    </>
  );
}
