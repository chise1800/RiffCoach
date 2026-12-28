import { importer } from '@coderline/alphatab';
import type { TrackItem } from '../../types/library';
import { readRemoteCache, writeRemoteCache } from './remoteCache';
import type { SongProvider } from './SongProvider';

const requestTimeoutMs = 4000;

interface RemoteTrack {
  track: TrackItem;
  url: URL;
}

function catalogUrl(value?: string): URL | undefined {
  if (!value?.trim()) return undefined;

  try {
    const url = new URL(value.trim());
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    const supported = url.protocol === 'https:' || (url.protocol === 'http:' && loopback);
    if (supported && !url.username && !url.password && !url.hash) return url;
  } catch {
    return undefined;
  }
}

function trackUrl(file: string, format: string, catalog: URL): URL | undefined {
  try {
    const url = new URL(file, catalog);
    if (
      url.origin === catalog.origin && url.protocol === catalog.protocol &&
      !url.username && !url.password && !url.hash &&
      url.pathname.toLowerCase().endsWith(`.${format}`)
    ) return url;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseCatalog(value: unknown, url: URL): Map<string, RemoteTrack> {
  if (!isRecord(value) || value.schemaVersion !== 1 || !Array.isArray(value.songs)) {
    throw new Error('Неподдерживаемый формат удалённого каталога.');
  }

  const tracks = new Map<string, RemoteTrack>();
  for (const entry of value.songs) {
    if (!isRecord(entry)) continue;
    const { id, title, file, format, difficulty, techniques, bpm, coachTip } = entry;
    if (
      typeof id !== 'string' || !id.trim() || typeof title !== 'string' || !title.trim() ||
      typeof file !== 'string' || (format !== 'gp5' && format !== 'musicxml')
    ) continue;

    const fileUrl = trackUrl(file, format, url);
    if (!fileUrl || tracks.has(id)) continue;

    tracks.set(id, {
      url: fileUrl,
      track: {
        id,
        title,
        source: 'remote',
        format,
        difficulty: difficulty === 'beginner' || difficulty === 'intermediate' || difficulty === 'advanced'
          ? difficulty : undefined,
        techniques: Array.isArray(techniques)
          ? techniques.filter((tag): tag is string => typeof tag === 'string') : [],
        bpm: typeof bpm === 'number' && Number.isFinite(bpm) && bpm > 0 ? bpm : undefined,
        coachTip: typeof coachTip === 'string' ? coachTip : undefined,
      },
    });
  }

  if (value.songs.length && !tracks.size) throw new Error('В каталоге нет корректных записей.');
  return tracks;
}

async function fetchResource(url: URL): Promise<Response> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(requestTimeoutMs),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`Удалённый каталог недоступен (HTTP ${response.status}).`);
  return response;
}

export class RemoteCatalogProvider implements SongProvider {
  readonly source = 'remote';
  private readonly url?: URL;
  private tracks = new Map<string, RemoteTrack>();

  constructor(url?: string) {
    this.url = catalogUrl(url);
  }

  async listTracks(): Promise<TrackItem[]> {
    if (!this.url) return [];
    const key = `catalog:${this.url.href}`;

    try {
      const data: unknown = await (await fetchResource(this.url)).json();
      this.tracks = parseCatalog(data, this.url);
      await writeRemoteCache(key, data);
    } catch {
      try {
        this.tracks = parseCatalog(await readRemoteCache(key), this.url);
      } catch {
        // Keep any catalog already loaded in this session if persistent storage is unavailable.
      }
    }

    return Array.from(this.tracks.values(), ({ track }) => track);
  }

  async loadTrackFile(track: TrackItem): Promise<ArrayBuffer> {
    const entry = this.tracks.get(track.id);
    if (!entry) throw new Error('Трек отсутствует в удалённом каталоге.');

    const key = `score:${entry.url.href}`;
    try {
      const data = await (await fetchResource(entry.url)).arrayBuffer();
      importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(data));
      await writeRemoteCache(key, data);
      return data;
    } catch {
      const saved = await readRemoteCache(key);
      if (saved instanceof ArrayBuffer && saved.byteLength > 0) return saved;
      throw new Error('Трек недоступен и ещё не сохранён для работы без сети.');
    }
  }
}
