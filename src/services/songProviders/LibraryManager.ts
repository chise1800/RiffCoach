import type { TrackItem, TrackSource } from '../../types/library';
import type { SongProvider } from './SongProvider';

export class LibraryManager {
  private readonly providers: Map<TrackSource, SongProvider>;

  constructor(providers: readonly SongProvider[]) {
    this.providers = new Map(providers.map((provider) => [provider.source, provider]));
  }

  async listTracks(): Promise<TrackItem[]> {
    return (await Promise.all(Array.from(this.providers.values(), (provider) => provider.listTracks()))).flat();
  }

  async loadTrackFile(track: TrackItem): Promise<ArrayBuffer> {
    const provider = this.providers.get(track.source);
    if (!provider) throw new Error('Источник трека недоступен.');
    return provider.loadTrackFile(track);
  }
}
