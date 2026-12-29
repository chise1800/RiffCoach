export type Difficulty = 'beginner' | 'intermediate' | 'advanced';
export type TechniqueTag = string;
export type TrackSource = 'starter' | 'import' | 'remote';
export type TrackFormat = 'gp' | 'gp5' | 'gpx' | 'musicxml' | 'mid';

export interface TrackItem {
  id: string;
  contentHash?: string;
  title: string;
  source: TrackSource;
  format: TrackFormat;
  difficulty?: Difficulty;
  techniques: readonly TechniqueTag[];
  bpm?: number;
  coachTip?: string;
}

export interface TrackCatalog {
  schemaVersion: number;
  songs: readonly (Omit<TrackItem, 'source' | 'techniques' | 'contentHash'> & {
    file: string;
    techniques?: readonly TechniqueTag[];
  })[];
}
