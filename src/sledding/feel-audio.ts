import type { ScooterAudio } from '../audio';

/** What the sled under one player is doing now, for its sounds. */
export type SledSoundState = {
  /** 0–1 of the sled's top speed. */
  speed: number;
  /** The runners touch the ground (not in the air). */
  grounded: boolean;
  onIce: boolean;
  /** 0–1: braking, drifting or turning hard, the runners scrape sideways. */
  scrape: number;
};

type Loop = { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode };

const buffers = new WeakMap<BaseAudioContext, { noise: AudioBuffer; crunch: AudioBuffer }>();

/** White noise, and a crackle of little snow crunches, both two-second loops (made once per context). */
function sharedBuffers(context: BaseAudioContext) {
  let made = buffers.get(context);
  if (made) return made;
  const length = context.sampleRate * 2;
  const noise = context.createBuffer(1, length, context.sampleRate);
  const white = noise.getChannelData(0);
  for (let i = 0; i < length; i++) white[i] = Math.random() * 2 - 1;
  const crunch = context.createBuffer(1, length, context.sampleRate);
  const grains = crunch.getChannelData(0);
  // About 70 grains a second: each a short burst of noise that dies away within a few milliseconds.
  for (let g = 0; g < 140; g++) {
    const start = Math.floor(Math.random() * length);
    const decay = context.sampleRate * (0.004 + Math.random() * 0.012);
    const level = 0.3 + Math.random() * 0.7;
    for (let i = 0; i < decay * 4; i++) {
      grains[(start + i) % length] += (Math.random() * 2 - 1) * level * Math.exp(-i / decay);
    }
  }
  made = { noise, crunch };
  buffers.set(context, made);
  return made;
}

/**
 * The sounds of one player's sled, synthesized: the runners' hiss (bright and loud on ice), the crunch of
 * the snow under them, the wind rising with speed, and one-shots for a landing (thump) and a hard turn
 * (a "pff" of powder). Plays through the player's own ScooterAudio, so split screen keeps its stereo sides.
 */
export class SledSound {
  private context?: AudioContext;
  private hiss?: Loop;
  private crunch?: Loop;
  private wind?: Loop;
  private gust = 0;

  constructor(private readonly audio: ScooterAudio) {}

  private loop(context: AudioContext, out: AudioNode, buffer: AudioBuffer, type: BiquadFilterType, frequency: number, q: number): Loop {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(out);
    source.start(0, Math.random() * buffer.duration);
    return { source, filter, gain };
  }

  /** Every frame; `on` false (paused, results, dt 0) fades everything out. */
  update(dt: number, on: boolean, state: SledSoundState) {
    const sink = this.audio.sink();
    if (!sink) {
      this.silence();
      return;
    }
    const { context, out } = sink;
    if (this.context !== context) {
      this.stop();
      this.context = context;
    }
    if (!this.hiss) {
      if (!on) return;
      const { noise, crunch } = sharedBuffers(context);
      this.hiss = this.loop(context, out, noise, 'bandpass', 4000, 1.4);
      this.crunch = this.loop(context, out, crunch, 'lowpass', 1600, 0.7);
      this.wind = this.loop(context, out, noise, 'lowpass', 500, 1.1);
    }
    const now = context.currentTime;
    const v = on ? Math.min(1, Math.max(0, state.speed)) : 0;
    const ground = on && state.grounded ? 1 : 0;
    const ice = state.onIce ? 1 : 0;
    const scrape = Math.min(1, state.scrape);
    // Runners: a hiss, higher and louder on ice, and harsher when they scrape sideways.
    const hiss = this.hiss!;
    hiss.filter.frequency.setTargetAtTime(2600 + v * 2600 + ice * 2200 - scrape * 900, now, 0.08);
    hiss.filter.Q.value = ice ? 3 : 1.4;
    hiss.gain.gain.setTargetAtTime(ground * (v * (ice ? 0.2 : 0.07) + scrape * v * 0.12), now, 0.06);
    // Snow: crunches that come faster with speed; none on ice.
    const crunch = this.crunch!;
    crunch.source.playbackRate.setTargetAtTime(0.55 + v * 1.1, now, 0.1);
    crunch.filter.frequency.setTargetAtTime(1100 + v * 1500 + scrape * 800, now, 0.1);
    crunch.gain.gain.setTargetAtTime(ground * (1 - ice) * (Math.min(1, v * 3) * 0.16 + scrape * v * 0.25), now, 0.06);
    // Wind: a low rush rising with speed, with slow gusts; it sings a little higher at the top.
    this.gust += dt * (0.4 + v);
    const gust = 0.8 + 0.2 * Math.sin(this.gust * 1.7) * Math.sin(this.gust * 0.63);
    const wind = this.wind!;
    wind.filter.frequency.setTargetAtTime(280 + v * v * 1500 * gust, now, 0.15);
    wind.gain.gain.setTargetAtTime(on ? v * v * 0.3 * gust : 0, now, 0.12);
  }

  /** Landing: a soft thump and a burst of snow; `strength` 0–1. */
  thump(strength: number) {
    const sink = this.audio.sink();
    if (!sink) return;
    const { context, out } = sink;
    const now = context.currentTime;
    const s = Math.min(1, Math.max(0.2, strength));
    const body = context.createOscillator();
    body.frequency.setValueAtTime(95, now);
    body.frequency.exponentialRampToValueAtTime(38, now + 0.2);
    const level = context.createGain();
    level.gain.setValueAtTime(0.001, now);
    level.gain.exponentialRampToValueAtTime(0.5 * s, now + 0.01);
    level.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    body.connect(level).connect(out);
    body.start(now);
    body.stop(now + 0.3);
    this.burst(context, out, 700, 250, 0.35, 0.3 * s);
  }

  /** A hard turn or a skid throws up powder: "pff"; `strength` 0–1. */
  pff(strength: number) {
    const sink = this.audio.sink();
    if (!sink) return;
    this.burst(sink.context, sink.out, 1500, 500, 0.4, 0.22 * Math.min(1, Math.max(0.3, strength)));
  }

  private burst(context: AudioContext, out: AudioNode, from: number, to: number, duration: number, volume: number) {
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = sharedBuffers(context).noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + duration);
    const level = context.createGain();
    level.gain.setValueAtTime(0.001, now);
    level.gain.exponentialRampToValueAtTime(volume, now + 0.025);
    level.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter).connect(level).connect(out);
    source.start(now, Math.random());
    source.stop(now + duration + 0.05);
  }

  /** Fades the loops out (they keep running, silent). */
  silence() {
    const now = this.context?.currentTime ?? 0;
    for (const loop of [this.hiss, this.crunch, this.wind]) loop?.gain.gain.setTargetAtTime(0, now, 0.05);
  }

  stop() {
    for (const loop of [this.hiss, this.crunch, this.wind]) {
      try {
        loop?.source.stop();
      } catch {
        // Already stopped.
      }
      loop?.gain.disconnect();
    }
    this.hiss = this.crunch = this.wind = undefined;
  }
}
