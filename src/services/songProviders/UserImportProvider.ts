import type { TrackFormat, TrackItem } from '../../types/library';
import type { SongProvider } from './SongProvider';

const formats: readonly TrackFormat[] = ['gp', 'gp5', 'gpx', 'musicxml', 'mid'];
export const importAccept = formats.map((format) => `.${format}`).join(',');

export class UserImportProvider implements SongProvider {
  readonly source = 'import';
  private readonly imports = new Map<string, { track: TrackItem; file: File }>();
  private nextId = 0;

  addFile(file: File): TrackItem {
    const extension = file.name.split('.').pop()?.toLowerCase();
    const format = formats.find((candidate) => candidate === extension);
    if (!file.name.includes('.') || !format) throw new Error(`Неподдерживаемый формат: ${file.name}`);
    if (!file.size) throw new Error(`Файл пуст: ${file.name}`);

    const track: TrackItem = {
      id: `import-${++this.nextId}`,
      title: file.name,
      format,
      source: this.source,
      techniques: [],
    };
    this.imports.set(track.id, { track, file });
    return track;
  }

  async listTracks(): Promise<TrackItem[]> {
    return Array.from(this.imports.values(), ({ track }) => track);
  }

  async loadTrackFile(track: TrackItem): Promise<ArrayBuffer> {
    const entry = this.imports.get(track.id);
    if (!entry) throw new Error('Выберите локальный файл заново.');
    return entry.file.arrayBuffer();
  }
}
