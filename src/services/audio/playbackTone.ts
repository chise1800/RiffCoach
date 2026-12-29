import { midi, synth, type AlphaTabApi } from '@coderline/alphatab';
import type { PlaybackTone, PracticeStore } from '../PracticeStore';

// The bundled MusicXML scores omit MIDI instruments and otherwise default to piano.
export function voiceStarterGuitar(file: midi.MidiFile) {
  for (const event of file.events) {
    if (event instanceof midi.ProgramChangeEvent && event.program === 0 && event.channel !== 9) {
      event.program = 27; // Sonivox Clean Gt., zero-based General MIDI
    }
  }
}

function roomImpulse(context: BaseAudioContext) {
  const length = Math.round(context.sampleRate * 0.34);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = Math.floor(context.sampleRate * 0.012); i < length; i++) {
      samples[i] = (Math.random() * 2 - 1) * Math.exp(-6 * i / length);
    }
  }
  return buffer;
}

function createToneGraph(source: AudioNode, initial: PlaybackTone) {
  const ctx = source.context;
  const input = ctx.createGain();
  const clean = ctx.createGain();
  const warm = ctx.createGain();
  const low = ctx.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = 240;
  low.gain.value = 1.5;
  const high = ctx.createBiquadFilter();
  high.type = 'lowpass';
  high.frequency.value = 4900;
  high.Q.value = -3;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 12;
  compressor.ratio.value = 2;
  compressor.attack.value = 0.014;
  compressor.release.value = 0.16;
  const room = ctx.createConvolver();
  room.buffer = roomImpulse(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.085;
  clean.gain.value = initial === 'clean' ? 1 : 0;
  warm.gain.value = initial === 'warm' ? 0.88 : 0;
  input.connect(clean);
  input.connect(low).connect(high).connect(compressor).connect(warm);
  compressor.connect(room).connect(wet).connect(warm);
  const nodes = [input, clean, low, high, compressor, room, wet, warm];
  const dispose = () => {
    try { source.disconnect(input); } catch { /* alphaTab already released the node */ }
    for (const node of nodes) node.disconnect();
  };
  // Leave the native route intact until both paths are ready.
  try {
    clean.connect(ctx.destination);
    warm.connect(ctx.destination);
    source.connect(input);
    source.disconnect(ctx.destination);
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    source, dispose,
    setTone(tone: PlaybackTone) {
      clean.gain.setTargetAtTime(tone === 'clean' ? 1 : 0, ctx.currentTime, 0.012);
      warm.gain.setTargetAtTime(tone === 'warm' ? 0.88 : 0, ctx.currentTime, 0.012);
    },
  };
}

// ISynthOutput exposes sample requests, but not the final Web Audio node.
// Isolate this optional alphaTab adapter. Unknown backends keep native playback.
type WebOutput = synth.ISynthOutput & { _worklet?: AudioNode; _audioNode?: AudioNode };

export function bindPlaybackTone(api: AlphaTabApi, practice: PracticeStore) {
  let graph: ReturnType<typeof createToneGraph> | undefined;
  let offSamples: (() => void) | undefined;
  let tone = practice.tone;
  let disposed = false;
  let attempted: AudioNode | undefined;
  const release = () => {
    graph?.dispose();
    graph = undefined;
    attempted = undefined;
  };
  function attach() {
    if (disposed || api.playerState !== synth.PlayerState.Playing) return;
    const output = api.player?.output as WebOutput | undefined;
    const source = output?._worklet ?? output?._audioNode;
    if (!source || source === attempted || !(source instanceof AudioNode)) return;
    release();
    attempted = source;
    try { graph = createToneGraph(source, tone); } catch { /* Native output still connected. */ }
  }

  const offReady = api.playerReady.on(() => {
    offSamples?.();
    // alphaTab replaces the node on resume. A script processor can request
    // its first buffer synchronously, just before connecting to the output.
    offSamples = api.player?.output.sampleRequest.on(() => {
      if (!attempted) queueMicrotask(attach);
    });
  });
  const offState = api.playerStateChanged.on(({ state }) => {
    if (state === synth.PlayerState.Playing) queueMicrotask(attach);
    else release();
  });
  const offTone = practice.subscribe(() => {
    if (tone === practice.tone) return;
    tone = practice.tone;
    graph?.setTone(tone);
  });
  return () => {
    disposed = true;
    offReady();
    offSamples?.();
    offState();
    offTone();
    release();
  };
}
