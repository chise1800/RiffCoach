import { useCallback, useEffect, useRef, useState } from 'react';
import { LibraryPanel } from './components/LibraryPanel';
import { MetronomePanel } from './components/MetronomePanel';
import { TabPlayer } from './components/TabPlayer';
import { TunerPanel } from './components/TunerPanel';
import { SharedAudioInput } from './services/audio/SharedAudioInput';
import { PracticeStore } from './services/PracticeStore';
import { LibraryManager } from './services/songProviders/LibraryManager';
import { LocalStarterProvider } from './services/songProviders/LocalStarterProvider';
import { RemoteCatalogProvider } from './services/songProviders/RemoteCatalogProvider';
import { UserImportProvider } from './services/songProviders/UserImportProvider';
import type { TrackItem } from './types/library';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось открыть трек.';
}

export function App() {
  const [userImports] = useState(() => new UserImportProvider());
  const [library] = useState(() => new LibraryManager([
    new LocalStarterProvider(),
    new RemoteCatalogProvider(import.meta.env.VITE_REMOTE_CATALOG_URL),
    userImports,
  ]));
  const [tunerOpen, setTunerOpen] = useState(false);
  const [input] = useState(() => new SharedAudioInput());
  const [practice] = useState(() => new PracticeStore());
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
  }, [library]);

  useEffect(() => {
    let active = true;
    library.listTracks().then((items) => {
      if (!active) return;
      setTracks((previous) => [...items.filter((item) => item.source !== 'import'), ...previous]);
      if (request.current !== 0) return;
      if (items[0]) void selectTrack(items[0]);
      else setLoading(false);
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
  }, [library, selectTrack]);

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

  return (
    <main>
      <header className="app-header">
        <h1><span className="brand-pick" aria-hidden="true" />Riff<span>Coach</span></h1>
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
      <div className="workspace">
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
            <TabPlayer key={request.current} fileBuffer={fileBuffer} track={activeTrack} input={input} practice={practice} />
          )}
        </section>
        <aside className="coach" aria-labelledby="coach-title">
          <h2 id="coach-title">ИИ-наставник</h2>
          <p>{activeTrack?.coachTip ?? 'Для этого трека пока нет подсказки.'}</p>
        </aside>
      </div>
    </main>
  );
}
