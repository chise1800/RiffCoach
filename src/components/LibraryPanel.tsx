import { useRef, useState } from 'react';
import type { Difficulty, TrackItem } from '../types/library';
import { importAccept } from '../services/songProviders/UserImportProvider';

const difficultyLabels: Record<Difficulty, string> = {
  beginner: 'Начальный',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
};

interface LibraryPanelProps {
  tracks: readonly TrackItem[];
  activeTrack?: TrackItem;
  onSelect: (track: TrackItem) => void;
  onImport: (files: File[]) => void;
}

export function LibraryPanel({ tracks, activeTrack, onSelect, onImport }: LibraryPanelProps) {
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
