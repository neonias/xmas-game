import { assetUrl } from '../packed-asset';

/** The skydive's own sounds: wind, the plane, canopies and geese made in code, and grandma's recorded voice. */
export class SkydiveSounds {
  private readonly recordings = new Map<string, AudioBuffer | Promise<void>>();
  private voice: AudioBufferSourceNode | null = null;
  /** A longer recording under everything else (music), apart from the voices. */
  private music: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private planeGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private loops: AudioScheduledSourceNode[] = [];
  /** Until when (audio time) a recording plays: the wind keeps down meanwhile. */
  private voiceUntil = 0;
  muted = false;

  start() {
    if (this.context) return;
    try {
      this.context = new AudioContext();
    } catch {
      return;
    }
    const ctx = this.context;
    void ctx.resume();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);
    const length = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    // Wind: looping noise through a band-pass whose pitch follows the speed.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();

    // The plane: two detuned low saws and a rumble.
    this.planeGain = ctx.createGain();
    this.planeGain.gain.value = 0;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 380;
    low.connect(this.planeGain).connect(this.master);
    for (const f of [62, 64.5, 124]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = f > 100 ? 0.08 : 0.16;
      osc.connect(g).connect(low);
      osc.start();
      this.loops.push(osc);
    }
    this.loops.push(wind);
  }

  /** Decodes recordings ahead, so `play` can start them at once. */
  load(urls: readonly string[]) {
    const ctx = this.context;
    if (!ctx) return;
    for (const url of urls) {
      if (this.recordings.has(url)) continue;
      const pending = assetUrl(url)
        .then((src) => fetch(src))
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.arrayBuffer();
        })
        .then((bytes) => ctx.decodeAudioData(bytes))
        .then((buffer) => {
          this.recordings.set(url, buffer);
        })
        .catch((error: unknown) => {
          this.recordings.delete(url);
          console.warn('Nahrávku sa nepodarilo načítať.', error);
        });
      this.recordings.set(url, pending);
    }
  }

  /**
   * Plays a loaded recording, stopping the one before. Returns its length in seconds, or 0 if it is not loaded.
   * `radio`: as from the village's loudspeakers: thin, with an echo off the hills.
   */
  play(url: string, { radio = false }: { radio?: boolean } = {}) {
    const ctx = this.context;
    const buffer = this.recordings.get(url);
    if (!ctx || !this.master || !(buffer instanceof AudioBuffer)) return 0;
    this.stopVoice();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 1.25;
    if (radio) {
      const high = ctx.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.value = 420;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 3200;
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.32;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.38;
      const wet = ctx.createGain();
      wet.gain.value = 0.55;
      source.connect(high).connect(low);
      low.connect(gain);
      low.connect(delay).connect(feedback).connect(delay);
      delay.connect(wet).connect(gain);
      gain.gain.value = 1.4;
    } else source.connect(gain);
    gain.connect(this.master);
    source.start();
    this.voice = source;
    this.voiceUntil = ctx.currentTime + buffer.duration;
    return buffer.duration;
  }

  stopVoice() {
    try {
      this.voice?.stop();
    } catch {
      // Already stopped.
    }
    this.voice = null;
    this.voiceUntil = 0;
  }

  /** Plays a loaded recording as music, fading out any music before. Returns its length, or 0 if not loaded. */
  playMusic(url: string, volume = 0.8) {
    const ctx = this.context;
    const buffer = this.recordings.get(url);
    if (!ctx || !this.master || !(buffer instanceof AudioBuffer)) return 0;
    this.stopMusic(0.3);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.master);
    source.start();
    const music = { source, gain };
    this.music = music;
    source.onended = () => {
      if (this.music === music) this.music = null;
    };
    return buffer.duration;
  }

  /** Fades the music out over about `fade` seconds. */
  stopMusic(fade = 1.2) {
    const music = this.music;
    const ctx = this.context;
    this.music = null;
    if (!music || !ctx) return;
    music.gain.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.01, fade / 4));
    try {
      music.source.stop(ctx.currentTime + fade);
    } catch {
      // Already stopped.
    }
  }

  get playingMusic() {
    return this.music !== null;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.context) this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.context.currentTime, 0.05);
  }

  /** `speed` 0–1 for the wind's strength; `plane` 0–1 for the engines; `wind` scales the wind's volume (0 silences it). */
  ambience(speed: number, plane: number, wind = 1) {
    if (!this.context || !this.windGain || !this.windFilter || !this.planeGain) return;
    const now = this.context.currentTime;
    // Quieter while someone speaks from a recording, so they can be heard.
    const duck = now < this.voiceUntil ? 0.3 : 1;
    this.windGain.gain.setTargetAtTime((0.05 + speed * 0.45) * duck * wind, now, duck < 1 || wind === 0 ? 0.08 : 0.4);
    this.windFilter.frequency.setTargetAtTime(250 + speed * 900, now, 0.15);
    this.planeGain.gain.setTargetAtTime(plane * 0.6, now, 0.2);
  }

  private burst(duration: number, from: number, to: number, volume: number, type: BiquadFilterType = 'lowpass') {
    const ctx = this.context;
    if (!ctx || !this.noise || !this.master) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    source.stop(ctx.currentTime + duration);
  }

  private tone(type: OscillatorType, from: number, to: number, duration: number, volume: number, delay = 0) {
    const ctx = this.context;
    if (!ctx || !this.master) return;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain).connect(this.master);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  /** The canopy catching air. */
  whump() {
    this.burst(0.5, 900, 80, 0.9);
  }

  /** A goose. */
  honk() {
    this.tone('square', 420, 330, 0.16, 0.12);
    this.tone('square', 430, 340, 0.16, 0.12, 0.2);
  }

  /** Something rushing past. */
  whoosh() {
    this.burst(0.9, 300, 2600, 0.5, 'bandpass');
  }

  /** A soft hit: a goose, grandma, the ground. */
  bump() {
    this.burst(0.25, 600, 60, 0.8);
    this.tone('sine', 140, 60, 0.25, 0.3);
  }

  /** A good thing happened. */
  ding() {
    this.tone('triangle', 880, 880, 0.18, 0.2);
    this.tone('triangle', 1320, 1320, 0.3, 0.2, 0.12);
  }

  /** The alarm on the altimeter. */
  beep() {
    this.tone('square', 1500, 1500, 0.09, 0.08);
  }

  /** The cord being cut. */
  snip() {
    this.burst(0.12, 4000, 2000, 0.5, 'highpass');
  }

  /** Bats squeaking. */
  screech() {
    for (let k = 0; k < 4; k++) this.tone('square', 3200 - k * 150, 2300, 0.07, 0.05, k * 0.09);
    this.burst(0.5, 1800, 600, 0.25, 'bandpass');
  }

  /** A firework rocket firing. */
  hiss() {
    this.burst(1.4, 5000, 1200, 0.5, 'highpass');
    this.tone('sawtooth', 220, 660, 0.6, 0.06);
  }

  /** Landing in the hay. */
  crunch() {
    this.burst(0.7, 2500, 200, 1);
  }

  dispose() {
    this.stopVoice();
    this.stopMusic(0.05);
    for (const loop of this.loops) {
      try {
        loop.stop();
      } catch {
        // Already stopped.
      }
    }
    void this.context?.close();
    this.context = null;
  }
}
