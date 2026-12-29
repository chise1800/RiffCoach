interface Settings {
  bpm: number;
  beats: number;
  accent: boolean;
  volume: number;
}

interface Beat {
  time: number;
  number: number;
}

const lookahead = 0.1;
const pollMs = 25;

export function startMetronome(initial: Settings, onBeat: (beat: number) => void, onError: () => void) {
  const context = new AudioContext({ latencyHint: 'interactive' });
  const output = context.createGain();
  output.gain.value = initial.volume / 100;
  output.connect(context.destination);

  let settings = initial;
  let next: Beat = { time: 0, number: 1 };
  let timer: number | undefined;
  let frame = 0;
  let stopped = false;
  const clicks = new Map<OscillatorNode, { envelope: GainNode; beat: Beat }>();
  const pending: Beat[] = [];

  function release(oscillator: OscillatorNode) {
    oscillator.onended = null;
    oscillator.disconnect();
    clicks.get(oscillator)?.envelope.disconnect();
    clicks.delete(oscillator);
  }

  function click(beat: Beat) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.frequency.value = settings.accent && beat.number === 1 ? 1500 : 950;
    envelope.gain.setValueAtTime(0, beat.time);
    envelope.gain.linearRampToValueAtTime(0.4, beat.time + 0.001);
    envelope.gain.exponentialRampToValueAtTime(0.0001, beat.time + 0.04);
    oscillator.connect(envelope).connect(output);
    clicks.set(oscillator, { envelope, beat });
    oscillator.onended = () => release(oscillator);
    oscillator.start(beat.time);
    oscillator.stop(beat.time + 0.045);
    // Frames can be suspended while the window is hidden.
    while (pending.length && pending[0].time < beat.time - 1) pending.shift();
    pending.push(beat);
  }

  function schedule() {
    const now = context.currentTime;
    // Advance the musical clock even after a stalled UI thread. Never replay missed clicks.
    const interval = 60 / settings.bpm;
    if (next.time < now) {
      const missed = Math.ceil((now - next.time) / interval);
      next.time += missed * interval;
      next.number = (next.number - 1 + missed) % settings.beats + 1;
    }
    while (next.time < now + lookahead) {
      click(next);
      next = { time: next.time + interval, number: next.number % settings.beats + 1 };
    }
    if (pending.length && !frame) frame = requestAnimationFrame(showBeat);
  }

  function showBeat() {
    frame = 0;
    // Match the frame to the sound reaching the device, including its output latency.
    const now = context.getOutputTimestamp?.().contextTime ?? context.currentTime;
    let current: Beat | undefined;
    while (pending.length && pending[0].time <= now) current = pending.shift();
    if (current) onBeat(current.number);
    if (pending.length) frame = requestAnimationFrame(showBeat);
  }

  function configure(updated: Settings) {
    const previous = settings;
    settings = updated;
    const now = context.currentTime;
    if (updated.volume !== previous.volume) {
      output.gain.setTargetAtTime(updated.volume / 100, now, 0.005);
    }
    if (timer === undefined || (updated.bpm === previous.bpm &&
      updated.beats === previous.beats && updated.accent === previous.accent)) return;
    // Only one future click fits in the lookahead at 40–240 BPM. Replace it in place.
    for (const [oscillator, { beat }] of clicks) {
      if (beat.time <= now) continue;
      oscillator.stop();
      release(oscillator);
      next = beat;
      pending.pop();
    }
    // Retain the elapsed fraction of this beat while the tempo slider is moving.
    if (updated.bpm !== previous.bpm) {
      next.time = now + (next.time - now) * previous.bpm / updated.bpm;
    }
    if (updated.beats !== previous.beats) {
      pending.length = 0;
      next.number = 1;
    }
    schedule();
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    cancelAnimationFrame(frame);
    pending.length = 0;
    for (const oscillator of clicks.keys()) {
      oscillator.stop();
      release(oscillator);
    }
    output.disconnect();
    void context.close();
  }

  void context.resume().then(() => {
    if (stopped) return;
    next.time = context.currentTime + 0.03;
    schedule();
    // The timer only refills the queue. Web Audio starts each click at its exact time.
    timer = window.setInterval(schedule, pollMs);
  }).catch(() => {
    if (stopped) return;
    stop();
    onError();
  });

  return { configure, stop };
}
