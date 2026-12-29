import { AudioInputService, type AudioReading } from './AudioInputService';

interface Listener {
  status: (state: 'starting' | 'on') => void;
  reading: (value: AudioReading, capturedAt: number) => void;
  error: (message: string) => void;
}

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

// The tuner and game have independent lifetimes but share one stream and one YIN analysis.
export class SharedAudioInput {
  private readonly source = new AudioInputService();
  private readonly listeners = new Set<Listener>();
  private status: 'starting' | 'on' = 'starting';
  private selected = '';

  get deviceId() { return this.selected; }
  listDevices() { return this.source.listDevices(); }

  select(deviceId: string) {
    if (this.selected === deviceId) return;
    this.selected = deviceId;
    if (this.listeners.size) void this.connect();
  }

  listen(listener: Listener) {
    this.listeners.add(listener);
    if (this.listeners.size === 1) void this.connect();
    else listener.status(this.status);
    return () => {
      if (this.listeners.delete(listener) && !this.listeners.size) this.source.stop();
    };
  }

  private notify(status: 'starting' | 'on') {
    this.status = status;
    for (const listener of this.listeners) listener.status(status);
  }

  private fail(message: string) {
    const subscribers = [...this.listeners];
    this.listeners.clear();
    for (const listener of subscribers) listener.error(message);
  }

  private async connect() {
    this.notify('starting');
    try {
      const started = await this.source.start(this.selected, (reading, capturedAt) => {
        for (const listener of this.listeners) listener.reading(reading, capturedAt);
      }, () => this.fail('Аудиовход отключён. Выберите доступное устройство и включите микрофон.'));
      if (started) this.notify('on');
    } catch (error) {
      this.fail(inputError(error));
    }
  }
}
