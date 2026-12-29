import { AlphaTabApi, StaveProfile, synth } from '@coderline/alphatab';
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react';
import { ToneSelector } from './ToneSelector';
import { buildHighwayScore, type HighwayScore } from '../services/highway/score';
import { initialView, LiveScoring } from '../services/highway/LiveScoring';
import type { SharedAudioInput } from '../services/audio/SharedAudioInput';
import { bindPlaybackTone, voiceStarterGuitar } from '../services/audio/playbackTone';
import type { PracticeStore } from '../services/PracticeStore';
import type { SongDetails, TrackItem } from '../types/library';
import { HighwayCanvas, type PlayerView } from './HighwayCanvas';
import { RiffRepeater } from './RiffRepeater';
import { measureRange, nextLoopSpeed, type LoopRange } from '../services/highway/repeater';
import type { ScoreStats } from '../services/highway/judge';
import type { CoachSession } from '../services/coach/CoachSession';

interface TabPlayerProps {
  fileBuffer: ArrayBuffer;
  track: TrackItem;
  practice: PracticeStore;
  input: SharedAudioInput;
  coach: CoachSession;
  onDetails: (info: SongDetails) => void;
}

export function TabPlayer({ fileBuffer, track, input, practice, coach, onDetails }: TabPlayerProps) {
  const reportDetails = useEffectEvent(onDetails);
  const scoreElement = useRef<HTMLDivElement>(null);
  const scrollElement = useRef<HTMLDivElement>(null);
  const apiRef = useRef<AlphaTabApi | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(100);
  const [metronome, setMetronome] = useState(false);
  const [tempo, setTempo] = useState(track.bpm);
  const [error, setError] = useState('');
  const [highway, setHighway] = useState<{ api: AlphaTabApi; score: HighwayScore; scoring: LiveScoring } | null>(null);
  const [view, setView] = useState(initialView);
  const [visual, setVisual] = useState<PlayerView>('highway');
  const [loop, setLoop] = useState<LoopRange | null>(null);
  const [autoSpeed, setAutoSpeed] = useState(false);
  const [lastAccuracy, setLastAccuracy] = useState<number>();
  const [speedNotice, setSpeedNotice] = useState('');

  const onLoopComplete = useEffectEvent((stats: ScoreStats, targets: number) => {
    setLastAccuracy(stats.hits + stats.misses ? stats.accuracy : undefined);
    const next = nextLoopSpeed(speed, autoSpeed, stats, targets);
    if (next > speed) {
      changeSpeed(next);
      setSpeedNotice(`${speed}% → ${next}%`);
    }
  });

  useEffect(() => {
    if (!speedNotice) return;
    const timer = window.setTimeout(() => setSpeedNotice(''), 1800);
    return () => window.clearTimeout(timer);
  }, [speedNotice]);

  useEffect(() => {
    const element = scoreElement.current;
    const scroller = scrollElement.current;
    if (!element || !scroller) return;

    let api: AlphaTabApi | undefined;
    let session: LiveScoring | undefined;
    let disposeTone: (() => void) | undefined;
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
      disposeTone = bindPlaybackTone(player, practice);
      player.midiLoad.on(file => {
        if (player !== apiRef.current) return;
        if (track.source === 'starter') voiceStarterGuitar(file);
        session?.dispose();
        setView(initialView);
        setLoop(null);
        const score = buildHighwayScore(player, file);
        coach.attach(score, player.tracks[0]?.name ?? '');
        session = score ? new LiveScoring(player, score, input, setView, practice, track, onLoopComplete, coach) : undefined;
        setHighway(score && session ? { api: player, score, scoring: session } : null);
      });
      api.scoreLoaded.on((score) => setTempo(score.tempo));
      api.playerReady.on(() => setReady(true));
      api.playerStateChanged.on(({ state }) => setPlaying(state === synth.PlayerState.Playing));
      let needsDetails = track.source !== 'starter';
      api.playerPositionChanged.on(({ originalTempo, endTime, currentTick }) => {
        if (player !== apiRef.current) return;
        coach.position(currentTick);
        if (originalTempo > 0) setTempo(originalTempo);
        if (needsDetails && originalTempo > 0 && endTime > 0 && player === apiRef.current) {
          needsDetails = false;
          const staff = player.tracks[0]?.staves[0];
          reportDetails({
            bpm: Math.round(originalTempo),
            durationSeconds: Math.round(endTime / 1000),
            tuning: staff?.tuning.join(',') === '64,59,55,50,45,40' ? 'E Standard' : staff?.stringTuning.name,
          });
        }
      });
      api.error.on(() => {
        session?.disable();
        setError('Не удалось открыть партитуру или запустить плеер.');
      });
      if (!api.load(fileBuffer)) setError('Формат партитуры не распознан.');
    } catch {
      setError('Не удалось инициализировать плеер.');
    }

    return () => {
      session?.dispose();
      disposeTone?.();
      apiRef.current = null;
      api?.destroy();
    };
  }, [fileBuffer, input, practice, track, coach]);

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
  const showControls = !!highway && !error;
  const scoring = highway?.scoring;
  const { mode, stats, finished } = view;
  const connecting = mode === 'starting';

  function changeLoop(range: LoopRange | null) {
    // A click in the classic score must not replace an active repeater range.
    if (highway) highway.api.settings.player.enablePlaybackRangeSelection = !range;
    scoring?.setLoop(range);
    setLoop(range);
    setLastAccuracy(undefined);
    setSpeedNotice('');
  }

  useEffect(() => {
    if (highway && canPlay && !playing && !connecting) {
      coach.drill = (measure, percent) => {
        const range = measureRange(highway.score, measure, measure);
        if (!range) return;
        changeSpeed(percent);
        changeLoop(range);
      };
    }
    coach.transport(tempo, speed, loop, playing);
    return () => { coach.drill = undefined; };
  }, [coach, highway, canPlay, playing, connecting, tempo, speed, loop]);

  return (
    <>
      <div className="transport" aria-label="Управление воспроизведением">
        <button className="primary" data-playing={playing} disabled={!canPlay || (connecting && !playing)}
          onClick={() => scoring ? scoring.playPause() : apiRef.current?.playPause()}>
          {playing ? 'Пауза' : 'Играть'}
        </button>
        <button className="stop" disabled={!canPlay} onClick={() => {
          setSpeedNotice('');
          setLastAccuracy(undefined);
          if (scoring) scoring.stop();
          else apiRef.current?.stop();
        }}>Стоп</button>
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
        <div className="playback-options">
          {highway && (
            <div role="group" className="view-switch" aria-label="Вид партитуры">
              <button aria-pressed={visual === 'highway'} onClick={() => setVisual('highway')}>Дорожка</button>
              <button aria-pressed={visual === 'ribbon'} onClick={() => setVisual('ribbon')}>Лента</button>
              <button aria-pressed={visual === 'tabs'} onClick={() => setVisual('tabs')}>Табы</button>
            </div>
          )}
          <ToneSelector practice={practice} />
        </div>
      </div>
      {error && <p role="alert" className="message">{error}</p>}
      {!ready && !error && <p role="status" className="message">Подготовка воспроизведения…</p>}
      {showControls && (
        <HighwayCanvas {...highway} loop={loop} visual={visual} toggle={<>
          <button className="loop-toggle" aria-label="Петля (Riff Repeater)" title="Петля (Riff Repeater)"
            aria-pressed={!!loop} aria-expanded={!!loop} aria-controls={loop ? 'riff-repeater' : undefined}
            disabled={!canPlay} onClick={() => changeLoop(loop ? null : measureRange(highway.score, 1, highway.score.measures.length))}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m15 2 4 4-4 4M19 6H7a4 4 0 0 0-4 4v3m6 9-4-4 4-4M5 18h12a4 4 0 0 0 4-4v-3" />
            </svg>
            <span>Петля</span>
          </button>
          <button className="score-toggle" aria-label="Режим оценки / Микрофон" aria-pressed={mode !== 'off'}
            title="Оценка игры через выбранный в тюнере аудиовход" disabled={!canPlay} onClick={() => scoring?.toggle()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="9" y="2" width="6" height="13" rx="3" />
              <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
            </svg>
            {connecting ? 'Подключение…' : mode === 'live' ? 'Оценка · Микрофон' : mode === 'armed' ? 'Оценка · При старте' : 'Оценка'}
          </button>
        </>}>
          {loop && (
            <RiffRepeater loop={loop} measures={highway.score.measures.length}
              onChange={(start, end) => changeLoop(measureRange(highway.score, start, end))}
              autoSpeed={autoSpeed} onAutoSpeed={setAutoSpeed} scoringEnabled={mode !== 'off'}
              accuracy={lastAccuracy} speedNotice={speedNotice} />
          )}
          {view.error && <p className="score-error" role="alert">{view.error}</p>}
          {mode !== 'off' && (
            <div className="score-hud" role="group" aria-label="Результат игры">
              <span>Очки <b>{stats.score}</b></span>
              <span>Комбо <b>×{stats.combo}</b></span>
              <span>Множитель <b>×{stats.multiplier}</b></span>
              <span>Точность <b>{stats.hits + stats.misses ? stats.accuracy + '%' : '—'}</b></span>
            </div>
          )}
          {finished && (
            <section className="score-results" aria-label="Итоги трека">
              <h2>Итоги трека</h2>
              {view.newRecord && <span className="new-record" role="status">НОВЫЙ РЕКОРД!</span>}
              <strong>{stats.accuracy}%</strong>
              <span>Точность</span>
              <div className="score-details">
                <span>Попадания <b>{stats.hits}</b></span>
                <span>Промахи <b>{stats.misses}</b></span>
                <span>Макс. комбо <b>×{stats.maxCombo}</b></span>
                <span>Очки <b>{stats.score}</b></span>
              </div>
              <div className="score-actions">
                <button className="primary" onClick={() => scoring?.playPause()}>Играть снова</button>
                <button onClick={() => scoring?.stop()}>Закрыть</button>
              </div>
            </section>
          )}
        </HighwayCanvas>
      )}
      <div className="score-scroll" aria-hidden={showControls && (visual !== 'tabs' || finished)}
        inert={showControls && (visual !== 'tabs' || finished)} ref={scrollElement}>
        <div ref={scoreElement} />
      </div>
    </>
  );
}
