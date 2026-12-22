/** The skydive's own sounds, all made in code: wind, the plane, canopies opening, geese and grandma. */
export class SkydiveSounds {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private planeGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private loops: AudioScheduledSourceNode[] = [];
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

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.context) this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.context.currentTime, 0.05);
  }

  /** `speed` 0–1 for the wind's strength; `plane` 0–1 for the engines. */
  ambience(speed: number, plane: number) {
    if (!this.context || !this.windGain || !this.windFilter || !this.planeGain) return;
    const now = this.context.currentTime;
    this.windGain.gain.setTargetAtTime(0.05 + speed * 0.45, now, 0.15);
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

  /** Landing in the hay. */
  crunch() {
    this.burst(0.7, 2500, 200, 1);
  }

  dispose() {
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
