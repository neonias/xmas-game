import barkUrl from '../assets/audio/dog-bark.mp3';
import musicUrl from '../assets/audio/neighbor-music.mp3';
import fightMusicUrl from '../assets/audio/music-fight.mp3';
import festiveMusicUrl from '../assets/audio/xmas-song.mp3';

type Engine<Source extends AudioScheduledSourceNode> = { source: Source; filter: BiquadFilterNode; output: GainNode };
type FightMusicMode = 'idle' | 'paused' | 'playing';
const preference = 'xmas-scooter.muted';

// Harmonics measured from Kang_Alpin's CC0 "Automatic Scooter Engine".
// One combustion waveform preserves the tone without the recording's repeating surge.
// https://freesound.org/people/Kang_Alpin/sounds/676835/
const scooterCosine = new Float32Array([
  0, 0.0506, 0.0441, 0.0254, 0.0228, 0.0452, 0.0510, -0.0167, -0.0374, 0.0172, 0.0094, -0.0215, 0.0083,
  0.0069, 0.0057, 0.0048, 0.0034, -0.0022, -0.0009, -0.0004, -0.0018, -0.0007, 0.0031, -0.0051, -0.0039,
  0.0021, 0.0051, 0.0024, 0.0082, -0.0002, 0.0028, -0.0087, 0.0051, -0.0103, -0.0081, 0.0015, 0.0020,
]);
const scooterSine = new Float32Array([
  0, 0.0355, 0.1419, 0.0051, 0.0204, 0.0764, 0.1061, 0.0149, 0.0108, 0.0146, 0.0021, -0.0036, 0.0117,
  0.0054, 0.0059, 0.0012, -0.0085, 0.0032, -0.0001, 0.0026, 0.0062, -0.0024, 0.0001, 0.0049, 0.0071,
  -0.0021, 0.0004, 0.0029, 0.0022, 0.0018, -0.0024, -0.0033, 0.0045, -0.0021, 0.0017, -0.0052, 0.0006,
]);

async function decode(context: AudioContext, url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

function cruiserLoop(context: AudioContext) {
  const frequency = 20;
  const period = Math.round(context.sampleRate / frequency);
  const loop = context.createBuffer(1, period * 24, context.sampleRate);
  const samples = loop.getChannelData(0);
  for (const [phase, level] of [[0, 1], [0.417, 0.8]]) {
    const offset = Math.round(period * phase);
    for (let cycle = 0; cycle < 24; cycle++) {
      const strength = level * (0.94 + 0.06 * Math.cos(2 * Math.PI * cycle / 6));
      for (let i = 0; i < period; i++) {
        const time = i / context.sampleRate;
        const angle = 2 * Math.PI * time;
        const thump = Math.exp(-100 * time) * (Math.sin(76 * angle) + 0.43 * Math.sin(124 * angle));
        const snap = Math.exp(-270 * time) * (0.29 * Math.sin(280 * angle) + 0.18 * Math.sin(530 * angle));
        const taper = Math.min(1, (period - i) / (period * 0.18));
        samples[(cycle * period + offset + i) % samples.length] += strength * (thump + snap) * taper * 0.65;
      }
    }
  }
  return loop;
}

export class ScooterAudio {
  private context?: AudioContext;
  private scooter?: Engine<OscillatorNode>;
  private cruiser?: Engine<AudioBufferSourceNode>;
  private barkLoading?: Promise<void>;
  private barkBuffer?: AudioBuffer;
  private speakerMusic?: HTMLAudioElement;
  private festiveMusic?: HTMLAudioElement;
  private fightMusicMode: FightMusicMode = 'idle';
  private fightMusicLoading?: Promise<void>;
  private fightMusicBuffer?: AudioBuffer;
  private fightMusicSource?: AudioBufferSourceNode;
  private fightMusicOffset = 0;
  private fightMusicStartedAt = 0;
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

  /** The Christmas theme's background song. */
  setFestiveMusic(playing: boolean) {
    if (!playing || this.muted) {
      this.festiveMusic?.pause();
      return;
    }
    if (!this.festiveMusic) {
      const music = new Audio(festiveMusicUrl);
      music.loop = true;
      if (this.context) {
        const level = this.context.createGain();
        level.gain.value = 0.3;
        this.context.createMediaElementSource(music).connect(level).connect(this.context.destination);
      } else {
        music.volume = 0.3;
      }
      this.festiveMusic = music;
    }
    if (this.festiveMusic.paused) {
      // The next interaction retries if the browser blocks playback.
      void this.festiveMusic.play().catch(() => undefined);
    }
  }

  skid() {
    const context = this.context;
    if (this.muted || context?.state !== 'running') return;
    const now = context.currentTime;
    const duration = 0.7;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / samples.length;
      samples[i] = (Math.random() * 2 - 1) * Math.min(1, t * 30) * (1 - t) ** 1.6;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(2300, now);
    filter.frequency.exponentialRampToValueAtTime(1300, now + duration);
    const level = context.createGain();
    level.gain.value = 0.32;
    source.connect(filter).connect(level).connect(context.destination);
    source.start(now);
  }

  setFightMusic(mode: FightMusicMode) {
    this.fightMusicMode = mode;
    const context = this.context;
    if (context && !this.muted && mode !== 'idle') {
      this.fightMusicLoading ??= decode(context, fightMusicUrl)
        .then((buffer) => {
          this.fightMusicBuffer = buffer;
          this.syncFightMusic();
        })
        .catch((error: unknown) => console.warn('Hudbu k súboju sa nepodarilo načítať.', error));
    }
    this.syncFightMusic();
  }

  private syncFightMusic() {
    const context = this.context;
    const buffer = this.fightMusicBuffer;
    if (!context || !buffer) return;
    if (this.fightMusicMode !== 'playing' || this.muted) {
      if (this.fightMusicSource) {
        this.fightMusicOffset = (this.fightMusicOffset + context.currentTime - this.fightMusicStartedAt) % buffer.duration;
        this.fightMusicSource.stop();
        this.fightMusicSource = undefined;
      }
      if (this.fightMusicMode === 'idle') this.fightMusicOffset = 0;
      return;
    }
    if (this.fightMusicSource) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const level = context.createGain();
    level.gain.value = 0.35;
    source.connect(level).connect(context.destination);
    this.fightMusicStartedAt = context.currentTime;
    source.start(0, this.fightMusicOffset);
    this.fightMusicSource = source;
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

  moatEffect(effect: 'swing' | 'hit' | 'splash') {
    const context = this.context;
    if (this.muted || context?.state !== 'running') return;
    const time = context.currentTime;
    const duration = effect === 'splash' ? 0.57 : effect === 'hit' ? 0.23 : 0.21;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / samples.length;
      const grit = Math.random() * 2 - 1;
      const envelope = effect === 'swing' ? Math.sin(Math.PI * t) ** 2.7
        : Math.min(1, t * 80) * (1 - t) ** (effect === 'splash' ? 2 : 5);
      samples[i] = grit * envelope * (effect === 'splash' ? 0.75 + 0.25 * Math.sin(t * 67) : 1);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = effect === 'swing' ? 0.8 : 0.55;
    filter.frequency.setValueAtTime(effect === 'swing' ? 3400 : effect === 'hit' ? 2000 : 1750, time);
    filter.frequency.exponentialRampToValueAtTime(effect === 'swing' ? 490 : effect === 'hit' ? 350 : 540, time + duration);
    const level = context.createGain();
    level.gain.value = effect === 'hit' ? 0.55 : 0.37;
    source.connect(filter).connect(level).connect(context.destination);
    source.start();
    if (effect === 'swing') return;
    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(effect === 'hit' ? 165 : 92, time);
    thump.frequency.exponentialRampToValueAtTime(42, time + 0.17);
    const decay = context.createGain();
    decay.gain.setValueAtTime(0.001, time);
    decay.gain.exponentialRampToValueAtTime(effect === 'hit' ? 0.34 : 0.14, time + 0.012);
    decay.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
    thump.connect(decay).connect(context.destination);
    thump.start();
    thump.stop(time + 0.2);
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

  private engine<Source extends AudioScheduledSourceNode>(context: AudioContext, source: Source, lowCut: number) {
    const highpass = context.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = lowCut;
    highpass.Q.value = 0.707;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.44;
    const output = context.createGain();
    output.gain.value = 0;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 2.4;
    source.connect(highpass).connect(filter).connect(output).connect(compressor).connect(context.destination);
    source.start();
    return { source, filter, output };
  }

  stopEngines() {
    this.scooter?.source.stop();
    this.cruiser?.source.stop();
    this.scooter = undefined;
    this.cruiser = undefined;
  }

  update(dt: number, driving: boolean, speed: number, throttle: boolean) {
    const context = this.context;
    if (!context) return;
    if (!this.scooter) {
      if (!driving || this.muted) return;
      const source = context.createOscillator();
      source.setPeriodicWave(context.createPeriodicWave(scooterCosine, scooterSine, { disableNormalization: true }));
      source.frequency.value = this.rpm;
      this.scooter = this.engine(context, source, 62);
    }
    const { source, filter, output } = this.scooter;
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
      source.frequency.setTargetAtTime(this.rpm, moment, 0.07);
      this.lastScheduledRpm = this.rpm;
    }
    filter.frequency.setTargetAtTime(730 + speedFraction * 890 + (throttle ? 640 : 0), moment, 0.1);
    output.gain.setTargetAtTime(
      driving && !this.muted ? (throttle ? 0.44 + speedFraction * 0.14 : 0.25 + speedFraction * 0.11) : 0,
      moment,
      0.095,
    );
  }

  updateCruiser(distance: number, speed = 0, boost = 0) {
    const context = this.context;
    if (!context) return;
    const audible = distance < 75 && !this.muted && context.state === 'running';
    if (audible && !this.cruiser) {
      const source = context.createBufferSource();
      source.buffer = cruiserLoop(context);
      source.loop = true;
      this.cruiser = this.engine(context, source, 38);
    }
    if (!this.cruiser) return;
    const { source, filter, output } = this.cruiser;
    const now = context.currentTime;
    if (!audible) {
      output.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const throttle = Math.min(1, speed / 25);
    const range = Math.max(0, distance - 1.8);
    const attenuation = (1 - (distance / 75) ** 2) / (1 + (range / 7) ** 2);
    source.playbackRate.setTargetAtTime(0.9 + throttle * 0.58 + boost * 0.29, now, 0.1);
    filter.frequency.setTargetAtTime((850 + throttle * 750 + boost * 550) / (1 + range / 28), now, 0.12);
    output.gain.setTargetAtTime(attenuation * (0.61 + throttle * 0.30 + boost * 0.20), now, 0.1);
  }
}
