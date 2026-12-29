import { useRef, useState, useSyncExternalStore } from 'react';
import type { Difficulty, TrackItem } from '../types/library';
import type { PracticeStore } from '../services/PracticeStore';
import { importAccept } from '../services/songProviders/UserImportProvider';

export const difficultyLabels: Record<Difficulty, string> = {
  beginner: 'Начальный',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
};

interface LibraryPanelProps {
  tracks: readonly TrackItem[];
  practice: PracticeStore;
  activeTrack?: TrackItem;
  onSelect: (track: TrackItem) => void;
  onImport: (files: File[]) => void;
}

function TrackCover({ track, practice }: { track: TrackItem; practice: PracticeStore }) {
  const best = useSyncExternalStore(practice.subscribe, () => practice.getProgress(track));
  const level = !best ? 'none' : best.bestAccuracy >= 90 ? 'high' : best.bestAccuracy >= 70 ? 'mid' : 'low';
  const details = best
    ? `Лучшая точность ${best.bestAccuracy}% · Рекорд ${best.bestScore} · Макс. комбо ×${best.maxCombo}\n`
      + `Прохождений ${best.playCount} · Последняя игра ${new Date(best.lastPlayed).toLocaleString('ru-RU')}`
    : 'Нет завершённых игр с оценкой';
  return (
    <span className="track-cover" title={details} role="img" aria-label={details}>
      <span className="best-accuracy" data-level={level}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M6 3h12v6a6 6 0 0 1-12 0zM6 5H2v2a5 5 0 0 0 5 5M18 5h4v2a5 5 0 0 1-5 5M12 15v6M7 21h10" />
        </svg>
        {best ? `${best.bestAccuracy}%` : '—'}
      </span>
    </span>
  );
}

export function LibraryPanel({ tracks, activeTrack, onSelect, onImport, practice }: LibraryPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <aside className="library" aria-labelledby="library-title">
      <h2 id="library-title">Библиотека</h2>
      <ul className="tracks">
        {tracks.map((track) => (
          <li key={`${track.source}:${track.id}`}>
            <button
              className="track"
              data-cover={track.id}
              aria-current={track === activeTrack ? 'true' : undefined}
              onClick={() => onSelect(track)}
            >
              <TrackCover track={track} practice={practice} />
              <strong>{track.title}</strong>
              <span className="badges">
                {track.difficulty && (
                  <span className="difficulty" data-level={track.difficulty}>{difficultyLabels[track.difficulty]}</span>
                )}
                {track.techniques.map((technique) => <span key={technique}>{technique}</span>)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div
        className={dragging ? 'drop-zone dragging' : 'drop-zone'}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          onImport(Array.from(event.dataTransfer.files));
        }}
      >
        <input
          ref={fileInput} type="file" accept={importAccept} multiple hidden
          onChange={(event) => {
            onImport(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = '';
          }}
        />
        <button onClick={() => fileInput.current?.click()}>Добавить свой трек</button>
        <p>Или перетащите файл сюда</p>
      </div>
    </aside>
  );
}
