import { useCallback, useEffect, useRef, useState } from 'react';
import { LibraryPanel } from './components/LibraryPanel';
import { CoachPanel } from './components/CoachPanel';
import { CoachSession } from './services/coach/CoachSession';
import type { CoachSettings } from './services/coach/chat';
import { MainMenu, type MenuAction } from './components/MainMenu';
import { MenuDialog, type DialogName } from './components/MenuDialog';
import { SongSelectView } from './components/SongSelectView';
import { useNavigationKeys } from './components/navigation';
import { MetronomePanel } from './components/MetronomePanel';
import { TabPlayer } from './components/TabPlayer';
import { TunerPanel } from './components/TunerPanel';
import { SharedAudioInput } from './services/audio/SharedAudioInput';
import { PracticeStore } from './services/PracticeStore';
import { LibraryManager } from './services/songProviders/LibraryManager';
import { LocalStarterProvider } from './services/songProviders/LocalStarterProvider';
import { RemoteCatalogProvider } from './services/songProviders/RemoteCatalogProvider';
import { importAccept, UserImportProvider } from './services/songProviders/UserImportProvider';
import type { SongDetails, TrackItem } from './types/library';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось открыть трек.';
}

export function App() {
  const [screen, setScreen] = useState<'menu' | 'songs' | 'player'>('menu');
  const [dialog, setDialog] = useState<DialogName>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [userImports] = useState(() => new UserImportProvider());
  const [library] = useState(() => new LibraryManager([
    new LocalStarterProvider(),
    new RemoteCatalogProvider(import.meta.env.VITE_REMOTE_CATALOG_URL),
    userImports,
  ]));
  const [tunerOpen, setTunerOpen] = useState(false);
  const [input] = useState(() => new SharedAudioInput());
  const [practice] = useState(() => new PracticeStore());
  const [coach, setCoach] = useState(() => new CoachSession());
  const [settings, setSettings] = useState<CoachSettings>({ provider: 'offline', model: '' });
  const [narrow] = useState(() => window.matchMedia('(max-width: 1179px)'));
  const [coachOpen, setCoachOpen] = useState(!narrow.matches);
  useEffect(() => {
    const resize = () => setCoachOpen(!narrow.matches);
    narrow.addEventListener('change', resize);
    return () => narrow.removeEventListener('change', resize);
  }, [narrow]);
  // Only open scores have a known tuning and playback duration. Reuse alphaTab's
  // first position report instead of parsing every import again in the menu.
  const [details] = useState(() => new WeakMap<TrackItem, SongDetails>());
  const [metronomeOpen, setMetronomeOpen] = useState(false);
  const [tracks, setTracks] = useState<readonly TrackItem[]>([]);
  const [activeTrack, setActiveTrack] = useState<TrackItem>();
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [importError, setImportError] = useState('');
  const request = useRef(0);

  const selectTrack = useCallback(async (track: TrackItem) => {
    const currentRequest = ++request.current;
    setDialog(undefined);
    setScreen('player');
    setCoach(new CoachSession());
    if (narrow.matches) setCoachOpen(false);
    setActiveTrack(track);
    setFileBuffer(undefined);
    setLoading(true);
    setError('');
    try {
      const buffer = await library.loadTrackFile(track);
      if (currentRequest === request.current) setFileBuffer(buffer);
    } catch (cause) {
      if (currentRequest === request.current) setError(errorMessage(cause));
    } finally {
      if (currentRequest === request.current) setLoading(false);
    }
  }, [library, narrow]);

  useEffect(() => {
    let active = true;
    library.listTracks().then((items) => {
      if (!active) return;
      setTracks((previous) => [...items.filter((item) => item.source !== 'import'), ...previous]);
      if (request.current === 0) setLoading(false);
    }).catch((cause: unknown) => {
      if (active && request.current === 0) {
        setError(errorMessage(cause));
        setLoading(false);
      }
    });
    return () => {
      active = false;
      if (request.current !== 0) request.current++;
    };
  }, [library]);

  async function importFiles(files: File[]) {
    const selection = request.current;
    const imported: TrackItem[] = [];
    const errors: string[] = [];
    for (const file of files) {
      try {
        imported.push(await userImports.addFile(file));
      } catch (cause) {
        errors.push(errorMessage(cause));
      }
    }
    setImportError(errors.join(' '));
    setTracks((previous) => [...previous, ...imported]);
    if (imported[0] && selection === request.current) void selectTrack(imported[0]);
  }

  function back() {
    if (screen === 'player') {
      request.current++;
      setTunerOpen(false);
      setMetronomeOpen(false);
      setFileBuffer(undefined);
      setError('');
      setLoading(false);
      setScreen('songs');
    } else if (screen === 'songs') setScreen('menu');
  }

  function menuAction(action: MenuAction) {
    setImportError('');
    if (action === 'songs') setScreen('songs');
    else if (action === 'import') fileInput.current?.click();
    else if (action === 'quick') {
      const playable = tracks.filter(track => track.format !== 'mid');
      const last = playable.sort((a, b) =>
        (practice.getProgress(b)?.lastPlayed ?? 0) - (practice.getProgress(a)?.lastPlayed ?? 0))[0];
      const track = activeTrack && playable.includes(activeTrack) ? activeTrack : last;
      if (track) void selectTrack(track);
    } else setDialog(action);
  }

  useNavigationKeys((key, event) => {
    if (event.target instanceof Element && event.target.closest('#coach-panel')) return false;
    if (key === 'Escape' && screen !== 'menu') back();
    else if (key === ' ' && !event.shiftKey) {
      if (screen !== 'player') setDialog('tuner');
      else if (!metronomeOpen && !(event.target instanceof HTMLButtonElement)) setTunerOpen(open => !open);
      else return false;
    } else return false;
    return true;
  });

  const brand = <h1><span className="brand-pick" aria-hidden="true" />Riff<span>Coach</span></h1>;
  if (screen !== 'player') return (
    <main className="studio" data-screen={screen}>
      <header className="studio-header">{brand}</header>
      <input ref={fileInput} type="file" hidden multiple accept={importAccept} onChange={event => {
        void importFiles(Array.from(event.currentTarget.files ?? []));
        event.currentTarget.value = '';
      }} />
      {(error || importError) && <p className="studio-error" role="alert">{error || importError}</p>}
      {screen === 'menu'
        ? <MainMenu onAction={menuAction} canPlay={tracks.some(track => track.format !== 'mid')} />
        : <SongSelectView tracks={tracks} details={details} practice={practice} activeTrack={activeTrack} loading={loading}
            onSelect={selectTrack} onBack={back} onImport={() => menuAction('import')}
            onTuner={() => setDialog('tuner')} />}
      {dialog && <MenuDialog name={dialog} close={() => setDialog(undefined)} input={input}
        practice={practice} tracks={tracks} />}
    </main>
  );

  return (
    <main>
      <header className="app-header">
        <div className="player-brand">
          <button className="back-songs" onClick={back} title="Выбор трека (Esc)" aria-label="Выбор трека" />
          {brand}
        </div>
        <button className="coach-toggle" aria-controls="coach-panel" aria-expanded={coachOpen}
          onClick={() => setCoachOpen(!coachOpen)}>Наставник</button>
        <div className="practice-tools">
          <button aria-expanded={tunerOpen} aria-controls={tunerOpen ? 'tuner-panel' : undefined}
            onClick={() => setTunerOpen((open) => !open)}>
            Тюнер / Вход
          </button>
          <button className="practice-toggle" aria-label="Метроном / Струны"
            aria-expanded={metronomeOpen} aria-controls={metronomeOpen ? 'metronome-panel' : undefined}
            onClick={() => setMetronomeOpen((open) => !open)}>
            <span>Метроном<span className="guide-label"> / Струны</span></span>
          </button>
        </div>
      </header>
      {tunerOpen && <TunerPanel input={input} practice={practice} />}
      {metronomeOpen && <MetronomePanel />}
      <div className="workspace" data-coach={coachOpen}>
        <div className="library-column">
          <LibraryPanel tracks={tracks} activeTrack={activeTrack} onSelect={selectTrack} onImport={importFiles}
            practice={practice} />
          {importError && <p role="alert" className="message">{importError}</p>}
        </div>
        <section
          className="player"
          aria-labelledby="player-title"
          data-source={activeTrack?.source}
          data-cover={activeTrack?.id}
        >
          <h2 id="player-title"><span>{activeTrack?.title ?? 'Табулатура'}</span></h2>
          {loading && <p role="status" className="message">Загрузка трека…</p>}
          {error && <p role="alert" className="message">{error}</p>}
          {!loading && !error && !fileBuffer && <p className="message">Выберите трек в библиотеке.</p>}
          {fileBuffer && activeTrack?.format === 'mid' && (
            <p className="message">Файл MIDI добавлен. Для табулатуры откройте версию в MusicXML или Guitar Pro.</p>
          )}
          {fileBuffer && activeTrack && activeTrack.format !== 'mid' && (
            <TabPlayer key={request.current} fileBuffer={fileBuffer} track={activeTrack} coach={coach}
              input={input} practice={practice} onDetails={info => details.set(activeTrack, info)} />
          )}
        </section>
        {activeTrack && <CoachPanel key={request.current} session={coach} track={activeTrack} practice={practice}
          open={coachOpen} narrow={narrow.matches} close={() => setCoachOpen(false)}
          settings={settings} onSettings={setSettings} />}
      </div>
    </main>
  );
}
