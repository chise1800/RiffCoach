import type { TrackItem } from '../types/library';
import type { ScoreStats } from './highway/judge';

export const latencyRange = { min: -150, max: 250, step: 5 } as const;
const prefix = 'riffcoach:v1:';
const latencyKey = prefix + 'latencyMs';
const toneKey = prefix + 'tone';
export type PlaybackTone = 'warm' | 'clean';

interface TrackProgress {
  bestScore: number;
  bestAccuracy: number;
  maxCombo: number;
  lastPlayed: number;
  playCount: number;
}

function validLatency(value: unknown): value is number {
  const { min, max, step } = latencyRange;
  return typeof value === 'number' && value >= min && value <= max && value % step === 0;
}

function validProgress(value: unknown): value is TrackProgress {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { bestScore, bestAccuracy, maxCombo, lastPlayed, playCount } = value as Partial<TrackProgress>;
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  return count(bestScore) && count(bestAccuracy) && bestAccuracy <= 100 && count(maxCombo)
    && count(lastPlayed) && lastPlayed <= 8.64e15 && count(playCount) && playCount > 0;
}

function progressKey(track: TrackItem, kind = 'track') {
  const id = track.source === 'import' ? track.contentHash : track.id;
  // Never persist a temporary import ID across sessions.
  return id ? prefix + kind + ':' + track.source + ':' + id : track;
}

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'length' | 'key'>>;

function localStorageOrNull() {
  try { return window.localStorage; } catch { return null; }
}

// The in-memory copy also keeps the session usable when WebView storage is blocked or full.
export class PracticeStore {
  private readonly storage: StorageAccess | null;
  private readonly progress = new Map<string | TrackItem, TrackProgress | undefined>();
  private readonly favorites = new Map<string | TrackItem, boolean>();
  private favoriteVersion = 0;
  private readonly listeners = new Set<() => void>();
  private offset: number;
  private playbackTone: PlaybackTone;

  constructor(storage: StorageAccess | null = localStorageOrNull()) {
    this.storage = storage;
    const saved = this.read(latencyKey);
    this.offset = validLatency(saved) ? saved : 0;
    this.playbackTone = this.read(toneKey) === 'clean' ? 'clean' : 'warm';
  }

  private read(key: string): unknown {
    try {
      const value = this.storage?.getItem(key);
      return value ? JSON.parse(value) : undefined;
    } catch { return undefined; }
  }

  private save(key: string | TrackItem, value: number | boolean | TrackProgress | PlaybackTone) {
    if (typeof key === 'string') {
      try { this.storage?.setItem(key, JSON.stringify(value)); } catch { /* Session only. */ }
    }
    for (const listener of this.listeners) listener();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get latencyMs() { return this.offset; }

  get tone() { return this.playbackTone; }

  setTone(tone: string) {
    if ((tone !== 'clean' && tone !== 'warm') || this.playbackTone === tone) return;
    this.playbackTone = tone;
    this.save(toneKey, tone);
  }

  setLatency(ms: number) {
    if (!validLatency(ms) || ms === this.offset) return;
    this.offset = ms;
    this.save(latencyKey, ms);
  }

  get favoriteRevision() { return this.favoriteVersion; }

  isFavorite(track: TrackItem) {
    const key = progressKey(track, 'favorite');
    if (!this.favorites.has(key)) {
      this.favorites.set(key, typeof key === 'string' && this.read(key) === true);
    }
    return this.favorites.get(key) === true;
  }

  toggleFavorite(track: TrackItem) {
    const key = progressKey(track, 'favorite');
    const favorite = !this.isFavorite(track);
    this.favorites.set(key, favorite);
    this.favoriteVersion++;
    this.save(key, favorite);
  }

  summary(tracks: readonly TrackItem[]) {
    // Count closed imports too, without persisting personal filenames.
    const results = new Map<string | TrackItem, TrackProgress>();
    const names = new Map(tracks.map(track => [progressKey(track), track.title]));
    for (const track of tracks) this.getProgress(track);
    try {
      const storage = this.storage;
      for (let i = 0; i < (storage?.length ?? 0); i++) {
        const key = storage?.key?.(i);
        if (!key?.startsWith(prefix + 'track:')) continue;
        const entry = this.read(key);
        if (validProgress(entry)) results.set(key, entry);
      }
    } catch { /* The session cache remains available. */ }
    for (const [key, entry] of this.progress) {
      if (entry) results.set(key, entry);
    }
    const songs = Array.from(results, ([key, entry]) => ({
      title: names.get(key) ?? 'Трек вне библиотеки',
      ...entry,
    })).sort((a, b) => b.bestAccuracy - a.bestAccuracy || b.lastPlayed - a.lastPlayed);
    return { songs, completions: songs.reduce((sum, song) => sum + song.playCount, 0) };
  }

  getProgress(track: TrackItem) {
    const key = progressKey(track);
    if (!this.progress.has(key)) {
      const saved = typeof key === 'string' ? this.read(key) : undefined;
      this.progress.set(key, validProgress(saved) ? saved : undefined);
    }
    return this.progress.get(key);
  }

  complete(track: TrackItem, stats: ScoreStats): boolean {
    if (stats.hits + stats.misses === 0) return false;
    const previous = this.getProgress(track);
    const result = {
      bestScore: Math.max(previous?.bestScore ?? 0, stats.score),
      bestAccuracy: Math.max(previous?.bestAccuracy ?? 0, stats.accuracy),
      maxCombo: Math.max(previous?.maxCombo ?? 0, stats.maxCombo),
      lastPlayed: Date.now(),
      playCount: (previous?.playCount ?? 0) + 1,
    };
    const key = progressKey(track);
    this.progress.set(key, result);
    this.save(key, result);
    return !!previous && (stats.score > previous.bestScore || stats.accuracy > previous.bestAccuracy);
  }
}
