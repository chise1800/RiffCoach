import { useEffect, useState } from 'react';
import { AudioInputService, type AudioReading } from '../services/audio/AudioInputService';
import { centsBetween, frequencyForMidi, nearestNote, standardTuning } from '../services/audio/noteUtils';

const silent: AudioReading = { levelDb: -60, frequency: null };
const tuningTolerance = 5;

function inputError(error: unknown): string {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Доступ к микрофону отклонён. Разрешите его в настройках приложения или системы.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Аудиовход не найден. Подключите устройство или выберите другой вход.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Не удалось открыть аудиовход. Проверьте, доступен ли он другим приложениям.';
    default:
      return error instanceof Error ? error.message : 'Не удалось открыть аудиовход.';
  }
}

export function TunerPanel() {
  const [input] = useState(() => new AudioInputService());
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [status, setStatus] = useState<'off' | 'starting' | 'on'>('off');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(silent);
  const [target, setTarget] = useState<(typeof standardTuning)[number] | null>(null);
  // Refresh labels after access is granted and update the list when interfaces are plugged in.
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void input.listDevices().then((available) => {
        if (active) setDevices(available);
      }).catch(() => {});
    };
    refresh();
    navigator.mediaDevices?.addEventListener('devicechange', refresh);
    return () => {
      active = false;
      navigator.mediaDevices?.removeEventListener('devicechange', refresh);
    };
  }, [input, status]);

  useEffect(() => () => input.stop(), [input]);

  function stopCapture() {
    input.stop();
    setStatus('off');
    setReading(silent);
  }

  async function startCapture(selectedDevice: string) {
    setStatus('starting');
    setError('');
    setReading(silent);
    try {
      const started = await input.start(selectedDevice, setReading, () => {
        setStatus('off');
        setReading(silent);
        setError('Аудиовход отключён. Выберите доступное устройство и включите микрофон.');
      });
      if (started) setStatus('on');
    } catch (cause) {
      setStatus('off');
      setError(inputError(cause));
    }
  }

  const frequency = reading.frequency;
  const note = frequency === null ? null : nearestNote(frequency);
  const cents = frequency !== null && target
    ? centsBetween(frequency, frequencyForMidi(target.midi))
    : note?.cents;
  const inTune = cents !== undefined && Math.abs(cents) <= tuningTolerance;
  const markerPosition = cents === undefined ? null : (Math.max(-50, Math.min(50, cents)) + 50) / 100;
  const roundedCents = cents === undefined ? undefined : Math.round(cents);
  const centsLabel = roundedCents === undefined
    ? '— центов'
    : `${roundedCents > 0 ? '+' : ''}${roundedCents} центов`;

  return (
    <section id="tuner-panel" className="tuner" aria-labelledby="tuner-title">
      <div className="tuner-input">
        <h2 id="tuner-title">Тюнер / Вход</h2>
        <label className="tuner-device">
          Аудиовход
          <select value={deviceId} disabled={status === 'starting'} onChange={(event) => {
            const chosen = event.currentTarget.value;
            setDeviceId(chosen);
            if (status === 'on') void startCapture(chosen);
          }}>
            <option value="">Устройство по умолчанию</option>
            {devices.filter((device) => device.deviceId !== 'default').map((device, index) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || `Аудиовход ${index + 1}`}
              </option>
            ))}
            {deviceId && !devices.some((device) => device.deviceId === deviceId) && (
              <option value={deviceId} disabled>Устройство недоступно</option>
            )}
          </select>
        </label>
        <button className={status === 'off' ? 'primary' : undefined} onClick={() => {
          if (status === 'off') void startCapture(deviceId);
          else stopCapture();
        }}>
          {status === 'off' ? 'Включить микрофон' : status === 'starting' ? 'Отменить подключение' : 'Выключить микрофон'}
        </button>
        <label className="input-level">
          Уровень сигнала
          <meter min={-60} max={0} value={reading.levelDb} low={-48} high={-6} optimum={-16} />
          <span>{status === 'on' ? `${Math.round(reading.levelDb)} дБFS` : '— дБFS'}</span>
        </label>
        {error && <p role="alert">{error}</p>}
        {status === 'starting' && <p role="status">Подключение аудиовхода…</p>}
      </div>

      <div className="tuner-pitch">
        <div className="tuner-strings" role="group" aria-label="Целевая струна, стандартный строй">
          <button aria-pressed={!target} onClick={() => setTarget(null)}>Авто</button>
          {standardTuning.map((string) => (
            <button key={string.note} aria-label={string.note} aria-pressed={target === string}
              onClick={() => setTarget(string)}>
              {string.label}
            </button>
          ))}
        </div>
        <div className={inTune ? 'tuner-reading in-tune' : 'tuner-reading'}>
          <strong aria-label="Распознанная нота">{note?.name ?? '—'}</strong>
          <span>{frequency?.toFixed(1) ?? '—'} Гц</span>
          <span>{centsLabel}</span>
        </div>
        <div className="tuner-scale" aria-hidden="true">
          {markerPosition !== null && <span className={inTune ? 'needle in-tune' : 'needle'}
            style={{ left: `${markerPosition * 100}%` }} />}
        </div>
        <div className="tuner-ticks" aria-hidden="true"><span>−50</span><span>0</span><span>+50</span></div>
        <p className="tuner-hint">
          {status !== 'on' ? 'Включите микрофон, чтобы начать настройку.' : !note
            ? 'Сыграйте одну струну.' : inTune ? 'В строю' : (cents ?? 0) < 0 ? 'Ниже цели' : 'Выше цели'}
          {target && ` · Цель ${target.note}`}
        </p>
      </div>
    </section>
  );
}
