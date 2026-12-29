import { useSyncExternalStore } from 'react';
import type { PracticeStore } from '../services/PracticeStore';

export function ToneSelector({ practice }: { practice: PracticeStore }) {
  const tone = useSyncExternalStore(practice.subscribe, () => practice.tone);
  return (
    <label className="tone">
      <span>Тон</span>
      <select aria-label="Тон воспроизведения нот" value={tone}
        onChange={event => practice.setTone(event.currentTarget.value)}>
        <option value="warm">Тёплый</option>
        <option value="clean">Чистый</option>
      </select>
    </label>
  );
}
