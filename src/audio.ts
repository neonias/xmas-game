import barkUrl from '../assets/audio/dog-bark.mp3';
import musicUrl from '../assets/audio/neighbor-music.mp3';
import fightMusicUrl from '../assets/audio/music-fight.mp3';
import festiveMusicUrl from '../assets/audio/xmas-song.mp3';
import cartoonMusicUrl from '../assets/audio/simpsons-theme.mp3';
import vacuumUrl from '../assets/audio/vacuum-cleaner.mp3';
import elzaMusicUrl from '../assets/audio/mato-elza-effect.mp3';
import pokemonMusicUrl from '../assets/audio/pokemon.mp3';
import { assetUrl, audioElement, pauseAudio, playAudio } from './packed-asset';

export type ThemeTrack = 'xmas' | 'cartoon';
const themeTracks: Record<ThemeTrack, string> = { xmas: festiveMusicUrl, cartoon: cartoonMusicUrl };
import type { VehicleSound } from './vehicles';

// Engine-based vehicles share the scooter's waveform at a different pitch and brightness.
const enginePitch: Partial<Record<VehicleSound, { pitch: number; tone: number; level: number }>> = {
  scooter: { pitch: 1, tone: 1, level: 1 },
  car: { pitch: 1.25, tone: 0.75, level: 0.8 },
  tractor: { pitch: 0.48, tone: 0.55, level: 1.25 },
};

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
  const response = await fetch(await assetUrl(url));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

/**
 * The recorded vacuum cleaner as a seamless loop: the ends are trimmed and the last second is blended
 * into the first, so the repeat cannot be heard.
 */
function seamlessLoop(context: AudioContext, recording: AudioBuffer, trim = 0.3, fade = 1) {
  const rate = recording.sampleRate;
  const start = Math.floor(trim * rate);
  const length = recording.length - 2 * start;
  const blend = Math.floor(fade * rate);
  const loop = context.createBuffer(recording.numberOfChannels, length - blend, rate);
  for (let channel = 0; channel < recording.numberOfChannels; channel++) {
    const input = recording.getChannelData(channel).subarray(start, start + length);
    const output = loop.getChannelData(channel);
    output.set(input.subarray(0, length - blend));
    for (let i = 0; i < blend; i++) {
      // Equal-power crossfade from the recording's tail into its head.
      const t = i / blend;
      output[i] = input[i] * Math.sin((t * Math.PI) / 2) + input[length - blend + i] * Math.cos((t * Math.PI) / 2);
    }
  }
  return loop;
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
  private readonly themeMusic = new Map<ThemeTrack, HTMLAudioElement>();
  private fightMusicMode: FightMusicMode = 'idle';
  private fightMusicLoading?: Promise<void>;
  private fightMusicBuffer?: AudioBuffer;
  private fightMusicSource?: AudioBufferSourceNode;
  private fightMusicOffset = 0;
  private fightMusicStartedAt = 0;
  private rpm = 27;
  private sound: VehicleSound = 'scooter';
  private hum?: { source: AudioScheduledSourceNode; filter: BiquadFilterNode; output: GainNode };
  private hoofClock = 0;
  private vacuumLoading?: Promise<void>;
  private vacuumBuffer?: AudioBuffer;
  private boost = 0;
  private lastScheduledRpm = 0;
  private readonly recordings = new Map<string, AudioBuffer | Promise<void>>();
  private recording?: AudioBufferSourceNode;
  /** Songs of the ultimates that are playing now, by URL. */
  private readonly songs = new Map<string, { source: AudioBufferSourceNode; level: GainNode }>();
  muted = false;
  /** Stereo position of everything this instance plays: -1 left, 1 right. The race mode gives each player a side. */
  pan = 0;
  private panner?: StereoPannerNode;

  private out(context: AudioContext): AudioNode {
    if (!this.pan || !context.createStereoPanner) return context.destination;
    if (!this.panner || this.panner.context !== context) {
      this.panner = context.createStereoPanner();
      this.panner.pan.value = this.pan;
      this.panner.connect(context.destination);
    }
    this.panner.pan.value = this.pan;
    return this.panner;
  }

  /** The running context and this instance's (panned) output, for sounds made elsewhere (src/sledding/feel-audio.ts); null when muted or not started. */
  sink(): { context: AudioContext; out: AudioNode } | null {
    const context = this.context;
    if (this.muted || context?.state !== 'running') return null;
    return { context, out: this.out(context) };
  }

  /** A short tune of bell notes: [frequency, delay, volume, duration]. */
  jingle(notes: [frequency: number, delay: number, volume: number, duration: number][]) {
    this.chime(notes);
  }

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

  /** Decodes recordings ahead, so `playRecording` can start them the moment they are wanted. */
  loadRecordings(urls: readonly string[]) {
    const context = this.context;
    if (!context) return;
    for (const url of urls) {
      if (this.recordings.has(url)) continue;
      this.recordings.set(
        url,
        decode(context, url)
          .then((buffer) => {
            this.recordings.set(url, buffer);
          })
          .catch((error: unknown) => {
            this.recordings.delete(url);
            console.warn('Nahrávku sa nepodarilo načítať.', error);
          }),
      );
    }
  }

  /**
   * Plays a loaded recording at full volume through the middle, whatever this instance's pan, stopping
   * the one before. Returns its length in seconds, or 0 when muted or not loaded yet.
   */
  playRecording(url: string) {
    const context = this.context;
    const buffer = this.recordings.get(url);
    if (!context || this.muted || !(buffer instanceof AudioBuffer)) return 0;
    this.stopRecording();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = () => {
      if (this.recording === source) this.recording = undefined;
    };
    source.start();
    this.recording = source;
    return buffer.duration;
  }

  stopRecording() {
    try {
      this.recording?.stop();
    } catch {
      // Already stopped.
    }
    this.recording = undefined;
  }

  /** Decodes Mato's transformation music ahead, for the race (see `elzaMusic`). */
  loadElzaMusic() {
    this.loadRecordings([elzaMusicUrl]);
  }

  /**
   * Mato turns into Elza in the race: starts her music through this player's side, or with `false`
   * fades it out over `fade` seconds and stops it. Unlike `playRecording` it leaves the loudspeaker alone.
   */
  elzaMusic(playing: boolean, fade = 0.6) {
    this.song(elzaMusicUrl, playing, fade);
  }

  /** Decodes the Pokémon song ahead, for Janka's ultimate at the moat. */
  loadPokemonMusic() {
    this.loadRecordings([pokemonMusicUrl]);
  }

  /** Janka calls Pikachu: starts the Pokémon song, or with `false` fades it out over `fade` seconds. */
  pokemonMusic(playing: boolean, fade = 1.2) {
    this.song(pokemonMusicUrl, playing, fade);
  }

  /** Starts a loaded song from the beginning, or with `false` fades it out; it leaves the loudspeaker alone. */
  private song(url: string, playing: boolean, fade: number) {
    const context = this.context;
    const current = this.songs.get(url);
    if (current && context) {
      const now = context.currentTime;
      const gain = current.level.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, now + (playing ? 0.05 : fade));
      try {
        current.source.stop(now + (playing ? 0.05 : fade) + 0.02);
      } catch {
        // Already stopped.
      }
      this.songs.delete(url);
    }
    if (!playing || !context || this.muted) return;
    const buffer = this.recordings.get(url);
    if (!(buffer instanceof AudioBuffer)) {
      // Not decoded yet: load it for the next time rather than start late.
      this.loadRecordings([url]);
      return;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const level = context.createGain();
    level.gain.value = 0.9;
    source.connect(level).connect(this.out(context));
    source.onended = () => {
      if (this.songs.get(url)?.source === source) this.songs.delete(url);
    };
    source.start();
    this.songs.set(url, { source, level });
  }

  toggle() {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopRecording();
      this.elzaMusic(false, 0.05);
      this.pokemonMusic(false, 0.05);
    }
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
      if (this.speakerMusic) pauseAudio(this.speakerMusic);
      if (!powered && this.speakerMusic) this.speakerMusic.currentTime = 0;
      return;
    }

    if (!this.speakerMusic) {
      const music = audioElement(musicUrl);
      music.loop = true;
      if (this.context) {
        const level = this.context.createGain();
        level.gain.value = 0.24;
        this.context.createMediaElementSource(music).connect(level).connect(this.out(this.context));
      } else {
        music.volume = 0.24;
      }
      this.speakerMusic = music;
    }
    if (this.speakerMusic.paused) {
      // The next interaction retries if the browser blocks playback on entry.
      playAudio(this.speakerMusic);
    }
  }

  /** The theme's background song: the Christmas song or the cartoon theme tune; null for none. */
  setThemeMusic(track: ThemeTrack | null) {
    for (const [name, music] of this.themeMusic) {
      if (name !== track || this.muted) pauseAudio(music);
    }
    if (!track || this.muted) return;
    let music = this.themeMusic.get(track);
    if (!music) {
      music = audioElement(themeTracks[track]);
      music.loop = true;
      if (this.context) {
        const level = this.context.createGain();
        level.gain.value = 0.3;
        this.context.createMediaElementSource(music).connect(level).connect(this.out(this.context));
      } else {
        music.volume = 0.3;
      }
      this.themeMusic.set(track, music);
    }
    if (music.paused) {
      // The next interaction retries if the browser blocks playback.
      playAudio(music);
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
    source.connect(filter).connect(level).connect(this.out(context));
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
    source.connect(level).connect(this.out(context));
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
      bell.connect(envelope).connect(this.out(context));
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
    source.connect(level).connect(this.out(context));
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
    source.connect(filter).connect(level).connect(this.out(context));
    source.start();
    if (effect === 'swing') return;
    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(effect === 'hit' ? 165 : 92, time);
    thump.frequency.exponentialRampToValueAtTime(42, time + 0.17);
    const decay = context.createGain();
    decay.gain.setValueAtTime(0.001, time);
    decay.gain.exponentialRampToValueAtTime(effect === 'hit' ? 0.34 : 0.14, time + 0.012);
    decay.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
    thump.connect(decay).connect(this.out(context));
    thump.start();
    thump.stop(time + 0.2);
  }

  /** The crocodile's low growl at the dog. */
  growl() {
    const context = this.context;
    if (this.muted || context?.state !== 'running') return;
    const time = context.currentTime;
    const length = 0.85;
    const voice = context.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(62, time);
    voice.frequency.linearRampToValueAtTime(84, time + 0.3);
    voice.frequency.linearRampToValueAtTime(55, time + length);
    // A rattle in the throat.
    const rattle = context.createOscillator();
    rattle.frequency.value = 23;
    const depth = context.createGain();
    depth.gain.value = 0.5;
    const level = context.createGain();
    level.gain.setValueAtTime(0.001, time);
    level.gain.exponentialRampToValueAtTime(0.5, time + 0.08);
    level.gain.setValueAtTime(0.5, time + length - 0.2);
    level.gain.exponentialRampToValueAtTime(0.001, time + length);
    const tremolo = context.createGain();
    tremolo.gain.value = 0.6;
    rattle.connect(depth).connect(tremolo.gain);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    voice.connect(tremolo).connect(filter).connect(level).connect(this.out(context));
    voice.start(time);
    rattle.start(time);
    voice.stop(time + length + 0.05);
    rattle.stop(time + length + 0.05);
  }

  /** The dog's frightened whine. */
  whine() {
    this.jingle([
      [1180, 0, 0.06, 0.22],
      [1420, 0.08, 0.05, 0.25],
      [980, 0.36, 0.05, 0.3],
    ]);
  }

  /** Sounds of the moat fight's ultimates: an air-rifle pop, an electric zap, ice, a heavy thud and the call. */
  ultEffect(effect: 'shot' | 'zap' | 'freeze' | 'thud' | 'ult') {
    const context = this.context;
    if (this.muted || context?.state !== 'running') return;
    const time = context.currentTime;
    const out = this.out(context);
    const tone = (type: OscillatorType, from: number, to: number, start: number, length: number, volume: number) => {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(from, time + start);
      oscillator.frequency.exponentialRampToValueAtTime(to, time + start + length);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.001, time + start);
      gain.gain.exponentialRampToValueAtTime(volume, time + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, time + start + length);
      oscillator.connect(gain).connect(out);
      oscillator.start(time + start);
      oscillator.stop(time + start + length + 0.02);
    };
    if (effect === 'shot') {
      tone('square', 1400, 180, 0, 0.07, 0.18);
      this.moatEffect('swing');
    } else if (effect === 'zap') {
      for (let i = 0; i < 6; i++) tone('sawtooth', 900 + Math.random() * 900, 120, i * 0.07, 0.09, 0.12);
    } else if (effect === 'freeze') {
      for (const [i, note] of [1568, 2093, 2637, 3136].entries()) tone('sine', note, note * 0.98, i * 0.06, 0.5, 0.08);
    } else if (effect === 'thud') {
      tone('sine', 120, 32, 0, 0.45, 0.6);
      this.moatEffect('hit');
    } else {
      for (const [i, note] of [523, 659, 784, 1047].entries()) tone('triangle', note, note, i * 0.08, 0.22, 0.12);
    }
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
    impact.connect(filter).connect(noiseLevel).connect(this.out(context));
    impact.start(now);

    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(112, now);
    thump.frequency.exponentialRampToValueAtTime(39, now + 0.19);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.exponentialRampToValueAtTime(0.31, now + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    thump.connect(envelope).connect(this.out(context));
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
    source.connect(highpass).connect(filter).connect(output).connect(compressor).connect(this.out(context));
    source.start();
    return { source, filter, output };
  }

  stopEngines() {
    this.scooter?.source.stop();
    this.cruiser?.source.stop();
    this.hum?.source.stop();
    this.scooter = undefined;
    this.cruiser = undefined;
    this.hum = undefined;
  }

  setVehicleSound(sound: VehicleSound) {
    if (sound === this.sound) return;
    this.sound = sound;
    this.stopEngines();
  }

  /** A short squeaky raspberry when the unicorn fires its rainbow. */
  fart() {
    const context = this.context;
    if (this.muted || context?.state !== 'running') return;
    const now = context.currentTime;
    const buzz = context.createOscillator();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(95, now);
    buzz.frequency.linearRampToValueAtTime(150, now + 0.25);
    buzz.frequency.linearRampToValueAtTime(70, now + 0.55);
    const wobble = context.createOscillator();
    wobble.frequency.value = 23;
    const depth = context.createGain();
    depth.gain.value = 30;
    wobble.connect(depth).connect(buzz.frequency);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const level = context.createGain();
    level.gain.setValueAtTime(0.001, now);
    level.gain.exponentialRampToValueAtTime(0.4, now + 0.03);
    level.gain.setValueAtTime(0.4, now + 0.4);
    level.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    buzz.connect(filter).connect(level).connect(this.out(context));
    for (const node of [buzz, wobble]) {
      node.start(now);
      node.stop(now + 0.62);
    }
  }

  private clop(context: AudioContext, strength: number) {
    const now = context.currentTime;
    const knock = context.createOscillator();
    knock.frequency.setValueAtTime(420, now);
    knock.frequency.exponentialRampToValueAtTime(160, now + 0.05);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.exponentialRampToValueAtTime(0.22 * strength, now + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    knock.connect(envelope).connect(this.out(context));
    knock.start(now);
    knock.stop(now + 0.09);
  }

  /**
   * The recorded vacuum cleaner, looped. Speed raises its pitch a little; nitro pushes the motor
   * higher and brighter, like a vacuum switched to full power.
   */
  private updateVacuum(context: AudioContext, driving: boolean, speedFraction: number, throttle: boolean) {
    if (!this.vacuumBuffer) {
      this.vacuumLoading ??= decode(context, vacuumUrl)
        .then((recording) => {
          this.vacuumBuffer = seamlessLoop(context, recording);
        })
        .catch((error: unknown) => {
          this.vacuumLoading = undefined;
          console.warn('Zvuk vysávača sa nepodarilo načítať.', error);
        });
      return;
    }
    if (!this.hum) {
      if (!driving || this.muted) return;
      const source = context.createBufferSource();
      source.buffer = this.vacuumBuffer;
      source.loop = true;
      // Start somewhere in the loop, so each ride does not open with the same moment.
      const offset = Math.random() * this.vacuumBuffer.duration;
      const filter = context.createBiquadFilter();
      filter.type = 'highshelf';
      filter.frequency.value = 2500;
      filter.gain.value = 0;
      const output = context.createGain();
      output.gain.value = 0;
      source.connect(filter).connect(output).connect(this.out(context));
      source.start(0, offset);
      this.hum = { source, filter, output };
    }
    const { source, filter, output } = this.hum;
    const now = context.currentTime;
    const on = driving && !this.muted;
    const boost = this.boost;
    // About +4 semitones on full nitro, a little less than a semitone from speed alone.
    (source as AudioBufferSourceNode).playbackRate.setTargetAtTime(
      0.94 + speedFraction * 0.06 + (throttle ? 0.02 : 0) + boost * 0.26,
      now,
      boost ? 0.12 : 0.3,
    );
    filter.gain.setTargetAtTime(boost * 6, now, 0.15);
    output.gain.setTargetAtTime(on ? 0.16 + speedFraction * 0.1 + boost * 0.08 : 0, now, 0.12);
  }

  /** Vacuum, broom wind and hoofbeats for the vehicles without an engine. */
  private updateOther(context: AudioContext, dt: number, driving: boolean, speedFraction: number, throttle: boolean) {
    if (this.sound === 'vacuum') {
      this.updateVacuum(context, driving, speedFraction, throttle);
      return;
    }
    const now = context.currentTime;
    if (this.sound === 'hooves') {
      if (!driving || this.muted || speedFraction < 0.02) return;
      // Gallop: four beats per stride, faster with speed.
      this.hoofClock += dt * (3 + speedFraction * 9);
      while (this.hoofClock >= 1) {
        this.hoofClock -= 1;
        this.clop(context, 0.6 + Math.random() * 0.4);
      }
      return;
    }
    if (!this.hum) {
      if (!driving || this.muted) return;
      const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.8;
      const output = context.createGain();
      output.gain.value = 0;
      source.connect(filter).connect(output).connect(this.out(context));
      source.start();
      this.hum = { source, filter, output };
    }
    const { filter, output } = this.hum;
    const on = driving && !this.muted;
    filter.frequency.setTargetAtTime(300 + speedFraction * 1100, now, 0.15);
    output.gain.setTargetAtTime(on ? 0.02 + speedFraction * 0.22 : 0, now, 0.12);
  }

  update(dt: number, driving: boolean, speed: number, throttle: boolean, boost = false) {
    const context = this.context;
    if (!context) return;
    this.boost = boost ? 1 : 0;
    const engine = enginePitch[this.sound];
    if (!engine) {
      this.updateOther(context, dt, driving, Math.min(1, speed / 25), throttle);
      return;
    }
    if (!this.scooter) {
      if (!driving || this.muted) return;
      const source = context.createOscillator();
      source.setPeriodicWave(context.createPeriodicWave(scooterCosine, scooterSine, { disableNormalization: true }));
      source.frequency.value = this.rpm * engine.pitch;
      this.scooter = this.engine(context, source, 62);
      this.lastScheduledRpm = this.rpm;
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
      source.frequency.setTargetAtTime(this.rpm * engine.pitch, moment, 0.07);
      this.lastScheduledRpm = this.rpm;
    }
    filter.frequency.setTargetAtTime((730 + speedFraction * 890 + (throttle ? 640 : 0)) * engine.tone, moment, 0.1);
    output.gain.setTargetAtTime(
      driving && !this.muted
        ? (throttle ? 0.44 + speedFraction * 0.14 : 0.25 + speedFraction * 0.11) * engine.level
        : 0,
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
