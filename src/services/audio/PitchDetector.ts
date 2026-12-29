const minFrequency = 60;
// Include the high E string up to fret 24 (E6, ~1319 Hz) and its tuning margin.
const maxFrequency = 1400;
const yinThreshold = 0.15;
const maxDifference = 0.24;

export class PitchDetector {
  private readonly downsampleFactor: number;
  private readonly analysisRate: number;
  private readonly samples: Float32Array;
  private readonly difference: Float32Array;

  constructor(sampleRate: number, frameSize: number) {
    this.downsampleFactor = Math.max(1, Math.floor(sampleRate / 12000));
    this.analysisRate = sampleRate / this.downsampleFactor;
    this.samples = new Float32Array(Math.floor(frameSize / this.downsampleFactor));
    this.difference = new Float32Array(Math.ceil(this.analysisRate / minFrequency) + 1);
  }

  detect(frame: Float32Array): number | null {
    const samples = this.samples;
    const factor = this.downsampleFactor;
    const length = Math.min(samples.length, Math.floor(frame.length / factor));
    for (let index = 0; index < length; index++) {
      let sum = 0;
      for (let offset = 0; offset < factor; offset++) sum += frame[index * factor + offset];
      samples[index] = sum / factor;
    }

    const difference = this.difference;
    const minLag = Math.max(2, Math.floor(this.analysisRate / maxFrequency));
    const maxLag = Math.min(difference.length - 1, Math.floor(length / 2));
    if (maxLag <= minLag) return null;

    // YIN uses a fixed comparison window and normalizes each lag by the mean of all shorter lags.
    const windowSize = length - maxLag;
    let cumulative = 0;
    difference[0] = 1;
    for (let lag = 1; lag <= maxLag; lag++) {
      let sum = 0;
      for (let index = 0; index < windowSize; index++) {
        const delta = samples[index] - samples[index + lag];
        sum += delta * delta;
      }
      cumulative += sum;
      difference[lag] = cumulative > 0 ? (sum * lag) / cumulative : 1;
    }

    let candidate = minLag;
    for (let lag = minLag; lag < maxLag; lag++) {
      if (difference[lag] < difference[candidate]) candidate = lag;
      // Prefer the first strong trough to avoid choosing a multiple of the fundamental period.
      if (difference[lag] < yinThreshold && difference[lag] <= difference[lag + 1]) {
        candidate = lag;
        break;
      }
    }

    if (difference[candidate] > maxDifference) return null;
    const left = difference[candidate - 1];
    const center = difference[candidate];
    const right = difference[candidate + 1];
    const curvature = left - 2 * center + right;
    const offset = curvature > 0 ? Math.max(-0.5, Math.min(0.5, (left - right) / (2 * curvature))) : 0;
    const frequency = this.analysisRate / (candidate + offset);
    return frequency >= minFrequency && frequency <= maxFrequency ? frequency : null;
  }
}
