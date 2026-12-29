import { PitchDetector } from './PitchDetector';

export interface AudioReading {
  levelDb: number;
  frequency: number | null;
}

const meterFloor = -60;
const pitchThreshold = -52;
const updateIntervalMs = 45;

function closeContext(context: AudioContext) {
  if (context.state !== 'closed') void context.close().catch(() => {});
}

function stopStream(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

export class AudioInputService {
  private generation = 0;
  private release?: () => void;

  async listDevices(): Promise<MediaDeviceInfo[]> {
    const devices = await navigator.mediaDevices?.enumerateDevices();
    return devices?.filter(({ kind, deviceId }) => kind === 'audioinput' && deviceId !== '') ?? [];
  }

  async start(
    deviceId: string,
    onReading: (reading: AudioReading, capturedAt: number) => void,
    onEnded: () => void,
  ): Promise<boolean> {
    this.stop();
    const generation = this.generation;
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) throw new Error('Захват звука недоступен в этом окне.');

    const context = new AudioContext({ latencyHint: 'interactive' });
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    this.release = () => {
      clearInterval(timer);
      if (stream) stopStream(stream);
      closeContext(context);
    };

    try {
      // Start resume from the same user gesture as the permission request.
      const resumed = context.resume().then(() => true, () => false);
      stream = await devices.getUserMedia({
        audio: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          channelCount: { ideal: 1 },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      if (generation !== this.generation) {
        stopStream(stream);
        return false;
      }
      const running = await resumed;
      if (generation !== this.generation) return false;
      if (!running) throw new Error('Не удалось запустить обработку звука.');

      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === 'ended') throw new DOMException('Audio input unavailable', 'NotFoundError');

      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      // Keep roughly the same analysis window on high sample-rate audio interfaces.
      analyser.fftSize = 2 ** Math.round(Math.log2(context.sampleRate * 0.085));
      source.connect(analyser);
      const frame = new Float32Array(analyser.fftSize);
      const halfWindowMs = frame.length * 500 / context.sampleRate;
      const detector = new PitchDetector(context.sampleRate, frame.length);
      const handleEnded = () => {
        this.stop();
        onEnded();
      };
      track.addEventListener('ended', handleEnded, { once: true });
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(frame);
        // Timestamp the center of the YIN analysis window, before doing the analysis.
        const capturedAt = performance.now() - halfWindowMs;
        let sum = 0;
        let squareSum = 0;
        for (const sample of frame) {
          sum += sample;
          squareSum += sample * sample;
        }
        const rms = Math.sqrt(Math.max(0, squareSum / frame.length - (sum / frame.length) ** 2));
        const levelDb = Math.max(meterFloor, Math.min(0, 20 * Math.log10(rms)));
        onReading({ levelDb, frequency: levelDb >= pitchThreshold ? detector.detect(frame) : null }, capturedAt);
      }, updateIntervalMs);
      const release = this.release;
      this.release = () => {
        track.removeEventListener('ended', handleEnded);
        source.disconnect();
        release();
      };
      return true;
    } catch (error) {
      if (generation !== this.generation) return false;
      this.stop();
      throw error;
    }
  }

  stop() {
    this.generation++;
    this.release?.();
    this.release = undefined;
  }
}
