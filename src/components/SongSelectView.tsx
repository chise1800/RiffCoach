import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { SongDetails, TrackItem } from '../types/library';
import type { PracticeStore } from '../services/PracticeStore';
import { filters, songList, sorts, type Filter, type Sort } from '../services/songList';
import { difficultyLabels } from './LibraryPanel';
import { useNavigationKeys } from './navigation';

interface SongSelectProps {
  tracks: readonly TrackItem[];
  details: WeakMap<TrackItem, SongDetails>;
  activeTrack?: TrackItem;
  loading: boolean;
  practice: PracticeStore;
  onSelect: (track: TrackItem) => void;
  onImport: () => void;
  onBack: () => void;
  onTuner: () => void;
}

const sources = { starter: 'Встроен', import: 'Импорт', remote: 'Каталог' };

function cycle<T extends string>(options: Record<T, string>, current: T): T {
  const values = Object.keys(options) as T[];
  return values[(values.indexOf(current) + 1) % values.length];
}

function Metadata({ track, info, number }: { track: TrackItem; info: SongDetails; number: number }) {
  const seconds = info.durationSeconds;
  return (
    <span className="song-meta">
      <span>№ {String(number).padStart(2, '0')}</span>
      {!!seconds && <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>}
      {!!info.bpm && <span>{info.bpm} BPM</span>}
      <span>{track.source === 'starter' ? 'E Standard' : info.tuning || track.format}</span>
    </span>
  );
}

export function SongSelectView({ tracks, details, activeTrack, loading, practice, onSelect, onImport, onBack, onTuner }: SongSelectProps) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('title');
  const [filter, setFilter] = useState<Filter>('all');
  const [cursor, setCursor] = useState(activeTrack);
  const searchBox = useRef<HTMLInputElement>(null);
  const selectedRow = useRef<HTMLLIElement>(null);
  const revision = useSyncExternalStore(practice.subscribe, () => practice.favoriteRevision);
  const rows = useMemo(() => songList(tracks, practice, search, sort, filter, details),
    [tracks, practice, search, sort, filter, revision, details]);
  const index = Math.max(0, rows.findIndex(row => row.track === cursor));
  const selected = rows[index]?.track;

  useLayoutEffect(() => {
    selectedRow.current?.scrollIntoView({ block: 'nearest' });
  }, [index, selected, rows]);

  function move(by: number) {
    if (!rows.length) return;
    setCursor(rows[(index + by + rows.length) % rows.length].track);
  }
  function favorite() {
    if (selected) practice.toggleFavorite(selected);
  }
  function play() {
    if (selected) onSelect(selected);
  }
  function reset() {
    setSearch('');
    setFilter('all');
  }

  useNavigationKeys((key, event) => {
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      move(key === 'ArrowDown' ? 1 : -1);
      selectedRow.current?.closest('ul')?.focus({ preventScroll: true });
    } else if (key === 'Shift') searchBox.current?.focus();
    else if (key === 'Tab' && !event.shiftKey) setSort(cycle(sorts, sort));
    else if (key === 'Alt') setFilter(cycle(filters, filter));
    else if (key === '+' || event.code === 'NumpadAdd') favorite();
    else if (key === 'Enter' && !(event.target instanceof Element &&
        event.target.closest('footer, .song-tools, .star'))) play();
    else return false;
    return true;
  });

  return (
    <>
      <div className="song-browser">
        <section className="song-library" aria-label="Библиотека">
          <div className="song-head"><span>Треки <b>{rows.length}</b></span><span>Точность</span></div>
          <ul tabIndex={-1} className="song-list" aria-label="Треки">
            {rows.map(({ track, info, accuracy, favorite: starred, number }) => {
              const active = track === selected;
              const subtitle = [track.difficulty && difficultyLabels[track.difficulty], ...track.techniques]
                .filter(Boolean).join(' · ') || track.format.toUpperCase();
              return (
                <li key={track.source + ':' + track.id} ref={active ? selectedRow : null}
                  className="song-row" data-active={active} data-cover={track.source === 'starter' ? track.id : undefined}
                  onPointerMove={event => { if (event.pointerType === 'mouse') setCursor(track); }}>
                  <button className="song-pick" aria-current={active || undefined} title={track.title}
                    onClick={() => onSelect(track)} onFocus={() => setCursor(track)}>
                    <span className="track-cover">{active && <span>{sources[track.source]}</span>}</span>
                    <span className="song-copy">
                      <strong>{track.title}</strong>
                      <span>{subtitle}</span>
                    </span>
                    <span className="mastery">{accuracy}<small>%</small></span>
                    {active && <Metadata track={track} number={number} info={info} />}
                  </button>
                  {(active || starred) && (
                    <button className="star" aria-pressed={starred} aria-label={'Избранное · ' + track.title}
                      onClick={() => practice.toggleFavorite(track)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="m12 2 3.1 6.4 7.1 1-5.1 5 1.2 7-6.3-3.3-6.3 3.3 1.2-7-5.1-5 7.1-1Z" />
                      </svg>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!rows.length && (
            <div className="empty-songs" role="status">
              {loading ? 'Загрузка…' : 'Треки не найдены'}
              {(filter !== 'all' || search) && <button onClick={reset}>Сбросить фильтры</button>}
            </div>
          )}
        </section>
        <aside className="song-tools" aria-label="Поиск, сортировка и фильтр">
          <label><span>Поиск <kbd>Shift</kbd></span>
            <input type="search" ref={searchBox} value={search} placeholder="Найти трек…"
              aria-label="Найти трек" aria-keyshortcuts="Shift" onChange={event => setSearch(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape' || event.key === 'Enter' || event.key === 'ArrowDown') {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.blur();
                  if (event.key === 'Escape') setSearch('');
                }
              }} />
          </label>
          <label><span>Сортировка <kbd>Tab</kbd></span>
            <select aria-label="Сортировка" value={sort} aria-keyshortcuts="Tab"
              onChange={event => { setSort(event.currentTarget.value as Sort); event.currentTarget.blur(); }}>
              {Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label><span>Фильтр <kbd>Alt</kbd></span>
            <select aria-label="Фильтр" value={filter} aria-keyshortcuts="Alt"
              onChange={event => { setFilter(event.currentTarget.value as Filter); event.currentTarget.blur(); }}>
              {Object.entries(filters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button className="song-import" onClick={onImport}>Свой трек</button>
        </aside>
      </div>
      <h2 className="screen-title">Выбор трека</h2>
      <footer className="key-bar">
        <button onClick={onBack}><kbd>Esc</kbd>Назад в меню</button>
        <button onClick={onTuner}><kbd>Space</kbd>Тюнер / Вход</button>
        <button disabled={!selected} onClick={favorite} aria-pressed={!!rows[index]?.favorite}>
          <kbd>+</kbd>Избранное
        </button>
        <button disabled={!selected} onClick={play}><kbd>Enter</kbd>Играть</button>
      </footer>
    </>
  );
}
