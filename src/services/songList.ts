import type { SongDetails, TrackItem } from '../types/library';
import type { PracticeStore } from './PracticeStore';

const levels = { beginner: 1, intermediate: 2, advanced: 3 };
export const sorts = { title: 'По названию', accuracy: 'По точности', difficulty: 'По сложности', bpm: 'По BPM' };
export const filters = { all: 'Все треки', starter: 'Встроенные', import: 'Импортированные', favorite: 'Избранное' };
export type Sort = keyof typeof sorts;
export type Filter = keyof typeof filters;

export function songList(tracks: readonly TrackItem[], practice: PracticeStore, search: string, sort: Sort,
  filter: Filter, details?: WeakMap<TrackItem, SongDetails>) {
  const query = search.trim().toLocaleLowerCase('ru');
  const rows = tracks.map((track, index) => ({
    track,
    info: details?.get(track) ?? track,
    number: index + 1,
    accuracy: practice.getProgress(track)?.bestAccuracy ?? 0,
    favorite: practice.isFavorite(track),
    level: track.difficulty ? levels[track.difficulty] : Infinity,
  })).filter(({ track, favorite }) => {
    if (filter === 'favorite' ? !favorite : filter !== 'all' && filter !== track.source) return false;
    return !query || [track.title, ...track.techniques].some(value => value.toLocaleLowerCase('ru').includes(query));
  });
  return rows.sort((a, b) => {
    let order = 0;
    if (sort === 'accuracy') order = b.accuracy - a.accuracy;
    if (sort === 'difficulty') order = a.level - b.level;
    if (sort === 'bpm') order = (a.info.bpm ?? Infinity) - (b.info.bpm ?? Infinity);
    return order || a.track.title.localeCompare(b.track.title, 'ru', { numeric: true });
  });
}
