import priestUrl from '../../assets/audio/rozhlas-farar-netrubili.mp3';
import dogUrl from '../../assets/audio/rozhlas-dunco-uviazat.mp3';
import roadworksUrl from '../../assets/audio/rozhlas-kanalizacia.mp3';
import raceUrl from '../../assets/audio/rozhlas-konaju-preteky.mp3';
import cowRightOfWayUrl from '../../assets/audio/rozhlas-krava-ma-prednost.mp3';
import oilUrl from '../../assets/audio/rozhlas-olej.mp3';
import meetCowUrl from '../../assets/audio/rozhlas-stretnut-kravu.mp3';
import teleportUrl from '../../assets/audio/rozhlas-teleport.mp3';
import type { ScooterAudio } from '../audio';

/** What the village loudspeaker may comment on. `quiet` is said into a long silence. */
export type Announcement = 'start' | 'cow' | 'dog' | 'roadworks' | 'oil' | 'teleport' | 'quiet';

/** The recordings for each occasion (one is picked at random) and the chance it is said at all. */
const announcements: Record<Announcement, { urls: string[]; chance: number }> = {
  start: { urls: [raceUrl], chance: 0.6 },
  cow: { urls: [meetCowUrl, cowRightOfWayUrl], chance: 0.4 },
  dog: { urls: [dogUrl], chance: 0.4 },
  roadworks: { urls: [roadworksUrl], chance: 0.5 },
  oil: { urls: [oilUrl], chance: 0.5 },
  teleport: { urls: [teleportUrl], chance: 0.4 },
  quiet: { urls: [priestUrl], chance: 0.3 },
};

/** Silence after an announcement before the next one. */
const PAUSE = 10;
/** Silence after which the loudspeaker may say something on its own. */
const QUIET = 45;
const PER_RACE = 4;

/**
 * The village loudspeaker during a race: now and then, not every time, it comments on what just
 * happened. One announcement at a time, a pause between them, no recording twice in a race.
 */
export class Announcer {
  private clock = 0;
  private quietUntil = 0;
  private silence = 0;
  private count = 0;
  private readonly said = new Set<string>();
  /** A recording chosen before it finished loading, still worth saying until `until`. */
  private pending: { url: string; until: number } | null = null;

  constructor(private readonly audio: ScooterAudio | undefined) {
    audio?.loadRecordings(Object.values(announcements).flatMap(({ urls }) => urls));
  }

  /** Advances the clock; `racing` counts the silence towards an unprompted announcement. */
  update(dt: number, racing: boolean) {
    this.clock += dt;
    if (this.pending) {
      const { url, until } = this.pending;
      if (this.clock > until) this.pending = null;
      else this.play(url);
    }
    if (!racing || this.clock < this.quietUntil) return;
    this.silence += dt;
    if (this.silence > QUIET) {
      this.silence = 0;
      this.say('quiet');
    }
  }

  /** Perhaps comments on `occasion`; says nothing while talking, too soon after, or by chance. */
  say(occasion: Announcement) {
    if (!this.audio || this.pending || this.clock < this.quietUntil || this.count >= PER_RACE) return;
    const { urls, chance } = announcements[occasion];
    const fresh = urls.filter((url) => !this.said.has(url));
    if (!fresh.length || Math.random() >= chance) return;
    const url = fresh[Math.floor(Math.random() * fresh.length)];
    // The first announcement can come before its recording is decoded: it waits a moment for it.
    if (!this.play(url)) this.pending = { url, until: this.clock + 3 };
  }

  private play(url: string) {
    const length = this.audio?.playRecording(url) ?? 0;
    if (!length) return false;
    this.pending = null;
    this.said.add(url);
    this.count++;
    this.silence = 0;
    this.quietUntil = this.clock + length + PAUSE;
    return true;
  }

  stop() {
    this.pending = null;
    this.audio?.stopRecording();
  }
}
