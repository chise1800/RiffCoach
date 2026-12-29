import { useEffect, useRef } from 'react';
import type { PracticeStore } from '../services/PracticeStore';
import type { SharedAudioInput } from '../services/audio/SharedAudioInput';
import type { TrackItem } from '../types/library';
import { ToneSelector } from './ToneSelector';
import { TunerPanel } from './TunerPanel';

const titles = { tuner: 'Тюнер / Вход', sound: 'Настройки звука', progress: 'Прогресс' };
export type DialogName = keyof typeof titles;

interface DialogProps {
  name: DialogName;
  input: SharedAudioInput;
  practice: PracticeStore;
  tracks: readonly TrackItem[];
  close: () => void;
}

function ProgressSummary({ practice, tracks }: Pick<DialogProps, 'practice' | 'tracks'>) {
  const { songs, completions } = practice.summary(tracks);
  return (
    <>
      <div className="progress-totals">
        <div>Сыграно треков<strong>{songs.length}</strong></div>
        <div>Прохождений<strong>{completions}</strong></div>
        <div>Лучшая точность<strong>{songs.length ? songs[0].bestAccuracy + '%' : '—'}</strong></div>
      </div>
      {songs.length ? (
        <ol className="progress-songs">
          {songs.map((song, index) => (
            <li key={index}><span>{song.title}</span><strong>{song.bestAccuracy}%</strong></li>
          ))}
        </ol>
      ) : <p>Сыграйте трек целиком с включённой оценкой, чтобы сохранить первый результат.</p>}
    </>
  );
}

export function MenuDialog({ name, practice, input, tracks, close }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} className="menu-dialog" data-panel={name} aria-labelledby="dialog-title"
      onCancel={close}>
      <header>
        <h2 id="dialog-title">{titles[name]}</h2>
        <button aria-label="Закрыть" onClick={close}><kbd>Esc</kbd> ×</button>
      </header>
      {name === 'tuner' && <TunerPanel input={input} practice={practice} />}
      {name === 'progress' && <ProgressSummary practice={practice} tracks={tracks} />}
      {name === 'sound' && (
        <>
          <ToneSelector practice={practice} />
          <p>«Тёплый» смягчает высокие частоты и добавляет лёгкую реверберацию.
            «Чистый» оставляет исходный сигнал плеера.</p>
        </>
      )}
    </dialog>
  );
}
