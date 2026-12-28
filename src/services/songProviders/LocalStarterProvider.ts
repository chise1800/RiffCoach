import catalogJson from '../../../assets/starter_songs/catalog.json';
import type { TrackCatalog, TrackItem } from '../../types/library';
import type { SongProvider } from './SongProvider';

const scores = import.meta.glob<string>(
  '../../../assets/starter_songs/*.{musicxml,gp,gp5,gpx}',
  { eager: true, query: '?url', import: 'default' },
);
const catalog = catalogJson as TrackCatalog;

export class LocalStarterProvider implements SongProvider {
  readonly source = 'starter';

  async listTracks(): Promise<TrackItem[]> {
    return catalog.songs.map(({ file, techniques, ...track }) => ({
      ...track,
      techniques: techniques ?? [],
      source: this.source,
    }));
  }

  async loadTrackFile(track: TrackItem): Promise<ArrayBuffer> {
    const entry = catalog.songs.find(({ id }) => id === track.id);
    const url = entry && scores[`../../../assets/starter_songs/${entry.file}`];
    if (!url) throw new Error('Файл упражнения отсутствует в каталоге.');

    const response = await fetch(url);
    if (!response.ok) throw new Error('Не удалось загрузить файл упражнения.');
    return response.arrayBuffer();
  }
}
