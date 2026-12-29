import { useMemo } from 'react';
import type { LoopRange } from '../services/highway/repeater';

interface RepeaterProps {
  loop: LoopRange;
  measures: number;
  onChange: (start: number, end: number) => void;
  autoSpeed: boolean;
  onAutoSpeed: (enabled: boolean) => void;
  scoringEnabled: boolean;
  accuracy?: number;
  speedNotice: string;
}

export function RiffRepeater({
  loop, measures, onChange, autoSpeed, onAutoSpeed, scoringEnabled, accuracy, speedNotice,
}: RepeaterProps) {
  const options = useMemo(() => Array.from({ length: measures }, (_, i) =>
    <option key={i} value={i + 1}>{i + 1}</option>), [measures]);

  return (
    <div className="repeater" id="riff-repeater" role="group" aria-label="Петля по тактам">
      <div className="loop-bounds">
        Такты
        <select aria-label="Начальный такт" value={loop.startMeasure}
          onChange={event => onChange(Number(event.currentTarget.value), loop.endMeasure)}>
          {options}
        </select>
        <span aria-hidden="true">—</span>
        <select aria-label="Конечный такт" value={loop.endMeasure} onChange={event => {
          const end = Number(event.currentTarget.value);
          onChange(Math.min(loop.startMeasure, end), end);
        }}>
          {options}
        </select>
      </div>
      <button className="auto-speed" aria-pressed={autoSpeed} onClick={() => onAutoSpeed(!autoSpeed)}
        title="При точности от 90% скорость вырастет на 5 процентных пунктов, максимум до 100%">
        Авто-ускорение (+5%)
      </button>
      <div className="loop-result">
        {autoSpeed && !scoringEnabled ? 'Включите оценку'
          : accuracy !== undefined ? <>За круг <b>{accuracy}%</b></>
          : autoSpeed && 'Цель ≥ 90%'}
        {speedNotice && (
          <span className="speed-notice" role="status">
            <span>Скорость </span>{speedNotice}
          </span>
        )}
      </div>
    </div>
  );
}
