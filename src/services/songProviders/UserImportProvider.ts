import type { TrackFormat, TrackItem } from '../../types/library';
import type { SongProvider } from './SongProvider';

const formats: readonly TrackFormat[] = ['gp', 'gp5', 'gpx', 'musicxml', 'mid'];
export const importAccept = formats.map((format) => `.${format}`).join(',');

async function contentHash(file: File) {
  // In a WebView without Web Crypto imports still work, with session-only results.
  if (!globalThis.crypto?.subtle) return undefined;
  const bytes = await file.arrayBuffer();
  try {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  } catch { return undefined; }
}

export class UserImportProvider implements SongProvider {
  readonly source = 'import';
  private readonly imports = new Map<string, { track: TrackItem; file: File }>();
  private nextId = 0;

  async addFile(file: File): Promise<TrackItem> {
    const extension = file.name.split('.').pop()?.toLowerCase();
    const format = formats.find((candidate) => candidate === extension);
    if (!file.name.includes('.') || !format) throw new Error(`Неподдерживаемый формат: ${file.name}`);
    if (!file.size) throw new Error(`Файл пуст: ${file.name}`);

    // Session IDs can be reused in a different order. Only the content identifies a personal best.
    const track: TrackItem = {
      id: `import-${++this.nextId}`,
      contentHash: await contentHash(file),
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
