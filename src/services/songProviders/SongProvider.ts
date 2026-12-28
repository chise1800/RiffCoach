import type { TrackItem, TrackSource } from '../../types/library';

export interface SongProvider {
  readonly source: TrackSource;
  listTracks(): Promise<readonly TrackItem[]>;
  loadTrackFile(track: TrackItem): Promise<ArrayBuffer>;
}
