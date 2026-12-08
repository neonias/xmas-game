import idleUrl from '../assets/audio/scooter-idle.mp3';
import driveUrl from '../assets/audio/scooter-drive.mp3';
import barkUrl from '../assets/audio/dog-bark.mp3';
import musicUrl from '../assets/audio/neighbor-music.mp3';

type Layer = { source: AudioBufferSourceNode; gain: GainNode; pitch: number };
const preference = 'xmas-scooter.muted';

async function decode(context: AudioContext, url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

export class ScooterAudio {
  private context?: AudioContext;
  private layers: Layer[] = [];
  private filter?: BiquadFilterNode;
  private output?: GainNode;
  private loading?: Promise<void>;
  private barkLoading?: Promise<void>;
  private barkBuffer?: AudioBuffer;
  private speakerMusic?: HTMLAudioElement;
  private rpm = 27;
  private lastScheduledRpm = 0;
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(preference) === '1';
    } catch {
      // The sound switch can still be used with storage disabled.
    }
  }

  unlock() {
    if (this.muted || !window.AudioContext) return;
    try {
      const context = (this.context ??= new AudioContext());
      void context.resume().catch(() => undefined);
      // A single CC0 bark by kwahmah_02. https://freesound.org/people/kwahmah_02/sounds/277058/
      this.barkLoading ??= decode(context, barkUrl)
        .then((buffer) => {
          this.barkBuffer = buffer;
        })
        .catch((error: unknown) => {
          this.barkLoading = undefined;
          console.warn('Štekanie sa nepodarilo načítať.', error);
        });
      this.loading ??= this.load(context).catch((error: unknown) => {
        this.loading = undefined;
        console.warn('Zvuk motora sa nepodarilo načítať.', error);
      });
    } catch {
      // Audio availability does not prevent driving.
    }
  }

  toggle() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(preference, this.muted ? '1' : '0');
    } catch {
      // The preference remains usable in this tab.
    }
    if (!this.muted) this.unlock();
    return this.muted;
  }

  setSpeaker(powered: boolean, paused: boolean) {
    if (!powered || paused || this.muted) {
      this.speakerMusic?.pause();
      if (!powered && this.speakerMusic) this.speakerMusic.currentTime = 0;
      return;
    }

    if (!this.speakerMusic) {
      const music = new Audio(musicUrl);
      music.loop = true;
      if (this.context) {
        const level = this.context.createGain();
        level.gain.value = 0.24;
        this.context.createMediaElementSource(music).connect(level).connect(this.context.destination);
      } else {
        music.volume = 0.24;
      }
      this.speakerMusic = music;
    }
    if (this.speakerMusic.paused) {
      // The next interaction retries if the browser blocks playback on entry.
      void this.speakerMusic.play().catch(() => undefined);
    }
  }

  coin() {
    this.chime([
      [1047, 0, 0.112, 0.15],
      [1568, 0.045, 0.094, 0.18],
    ]);
  }

  reward() {
    this.unlock();
    this.chime([
      [523, 0, 0.125, 0.21],
      [659, 0.082, 0.125, 0.22],
      [784, 0.164, 0.125, 0.24],
      [1047, 0.246, 0.112, 0.36],
    ]);
  }

  private chime(notes: [frequency: number, delay: number, volume: number, duration: number][]) {
    const context = this.context;
    if (this.muted || !context || context.state === 'closed') return;
    const now = context.currentTime;
    for (const [frequency, delay, volume, duration] of notes) {
      const bell = context.createOscillator();
      const envelope = context.createGain();
      const start = now + delay;
      bell.type = 'triangle';
      bell.frequency.value = frequency;
      envelope.gain.setValueAtTime(0.001, start);
      envelope.gain.exponentialRampToValueAtTime(volume, start + 0.009);
      envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
      bell.connect(envelope).connect(context.destination);
      bell.start(start);
      bell.stop(start + duration + 0.012);
    }
  }

  bark() {
    const context = this.context;
    if (this.muted || !this.barkBuffer || context?.state !== 'running') return;
    const source = context.createBufferSource();
    source.buffer = this.barkBuffer;
    const level = context.createGain();
    level.gain.value = 0.48;
    source.connect(level).connect(context.destination);
    source.start();
  }

  crash(glass: boolean) {
    const context = this.context;
    if (this.muted || context?.state !== 'running') return;
    const now = context.currentTime;
    const buffer = context.createBuffer(1, Math.round(context.sampleRate * 0.42), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const time = i / context.sampleRate;
      const grit = Math.random() * 2 - 1;
      const rattle = 0.35 + 0.65 * Math.abs(Math.sin(time * (glass ? 162 : 85)));
      samples[i] = grit * rattle * Math.exp(-time * (glass ? 13 : 10)) * Math.min(1, time * 1200);
    }
    const impact = context.createBufferSource();
    impact.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = glass ? 4300 : 930;
    const noiseLevel = context.createGain();
    noiseLevel.gain.value = glass ? 0.38 : 0.59;
    impact.connect(filter).connect(noiseLevel).connect(context.destination);
    impact.start(now);

    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(112, now);
    thump.frequency.exponentialRampToValueAtTime(39, now + 0.19);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.exponentialRampToValueAtTime(0.31, now + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    thump.connect(envelope).connect(context.destination);
    thump.start(now);
    thump.stop(now + 0.24);
  }

  private async load(context: AudioContext) {
    // The clips use steady sections of Kang_Alpin's CC0 "Automatic Scooter Engine".
    // Playback rate supplies the rise and fall, so looping cannot replay a recorded rev.
    // https://freesound.org/people/Kang_Alpin/sounds/676835/
    const recordings = await Promise.all([idleUrl, driveUrl].map((url) => decode(context, url)));
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.44;
    const output = context.createGain();
    output.gain.value = 0;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 2.4;
    filter.connect(output).connect(compressor).connect(context.destination);
    this.filter = filter;
    this.output = output;
    this.layers = recordings.map((buffer, i) => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(filter);
      source.start(0, buffer.duration * (i * 0.23));
      return { source, gain, pitch: [25.6, 33.3][i] };
    });
  }

  update(dt: number, driving: boolean, speed: number, throttle: boolean) {
    const context = this.context;
    if (!context || !this.output || !this.filter) return;
    const speedFraction = Math.min(1, speed / 25);
    const overspeed = Math.max(0, speed - 25);
    const pullAway = throttle ? 11 * (1 - speedFraction) : 0;
    const target = 27 + speedFraction * 38 + pullAway + overspeed * 1.1;
    const difference = target - this.rpm;
    this.rpm =
      Math.abs(difference) < 0.025
        ? target
        : this.rpm + difference * (1 - Math.exp(-dt * (difference > 0 ? 4.5 : 3.1)));

    const moment = context.currentTime;
    if (this.rpm !== this.lastScheduledRpm) {
      // At cruise the pitch and crossfade finish their ramps and are held until speed changes.
      const tone = Math.max(0, Math.min(1, (this.rpm - 29) / 22));
      const weights = [Math.cos((tone * Math.PI) / 2), Math.sin((tone * Math.PI) / 2)];
      this.layers.forEach(({ source, gain, pitch }, index) => {
        source.playbackRate.setTargetAtTime(this.rpm / pitch, moment, 0.07);
        gain.gain.setTargetAtTime(weights[index], moment, 0.11);
      });
      this.lastScheduledRpm = this.rpm;
    }
    this.filter.frequency.setTargetAtTime(730 + speedFraction * 890 + (throttle ? 640 : 0), moment, 0.1);
    this.output.gain.setTargetAtTime(
      driving && !this.muted ? (throttle ? 0.44 + speedFraction * 0.14 : 0.25 + speedFraction * 0.11) : 0,
      moment,
      0.095,
    );
  }
}
