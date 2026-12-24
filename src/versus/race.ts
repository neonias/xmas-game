import { Group, type Object3D } from 'three';
import { setToon } from '../cartoon-art';
import { unlock } from '../achievements';
import { dogFor, preloadDog } from '../dogs';
import type { ScooterAudio } from '../audio';
import { drivers, type DriverId } from '../driver-options';
import { vehicles, type VehicleId } from '../vehicle-specs';
import type { World } from '../world';
import { SledFeel } from '../sledding/feel';
import { SledPhysics } from '../sledding/sled-physics';
import { SledRiderRig } from '../sledding/sled-rider';
import { steeringFor } from '../sledding/gift-items';
import { GiftBoxes } from '../sledding/gifts';
import { SledStage } from '../sledding/sled-stage';
import { sledIds, sleds, type SledId } from '../sledding/sleds';
import { sledSpecials } from '../sledding/specials';
import type { Theme } from '../theme';
import { abilities } from './abilities';
import { elzaFor, preloadElza } from './abilities/elza-model';
import { prepareForklift } from './abilities/forklift';
import { Announcer, type Announcement } from './announcer';
import { ArenaMatch, ARENA_Z, type ArenaContext, type ArenaGame } from './arena/arena';
import { CrankRace } from './arena/crank';
import { SwordDuel } from './arena/duel';
import { SnowballFight } from './arena/snowball-fight';
import { RoadSumo } from './arena/sumo';
import { Barrier, BARRIER_CHANCE, BARRIER_WAIT, barrierSpot } from './barrier';
import { BotDriver, type BotSenses } from './bot';
import { WeaponBoxes } from './boxes';
import { EggField } from './eggs';
import type { DeviceId, Devices } from './devices';
import type { Danger, Entity, RaceSound, RaceWorld, ScreenEffect } from './entities';
import { formatTime, playerColors, VersusHud } from './hud';
import { KartPhysics } from './kart';
import { Loadout } from './loadout';
import { vehicleProfile, versusDrivers } from './profiles';
import { Racer } from './racer';
import { RiderRig } from './rider';
import { VersusScene } from './scene';
import type { Track } from './tracks';
import { slickWeapon, weapons } from './weapons';

/** `sled` is the racer's sled on a sled track (then `vehicle` is not used). */
export type PlayerSetup = { device: DeviceId; driver: DriverId; vehicle: VehicleId; sled?: SledId };

const COUNTDOWN = 3;
const STEP = 1 / 120;
/** After the first racer finishes, the other gets this long before the results. */
const GRACE = 12;
/** The loser of a barrier minigame drives off slowed for this long. */
const LOSER_DAZE = 3;
/** The barrier minigames, one picked at random each time. */
const arenaGames: ((context: ArenaContext) => ArenaGame)[] = [
  (context) => new SwordDuel(context),
  (context) => new SnowballFight(context),
  (context) => new CrankRace(context),
  (context) => new RoadSumo(context),
];

export type RaceOutcome = 'rematch' | 'lobby' | 'exit';

type Menu = { title: string; text?: string; items: { label: string; action: () => void }[]; focus: number };

/**
 * One race from the countdown to the results, implementing what weapons and abilities may use.
 * Two players race on a split screen; against the computer the one player has the whole screen.
 */
export class VersusRace implements RaceWorld, BotSenses {
  racers: Racer[] = [];
  /** The racers someone watches: everyone but the computer. */
  viewers: Racer[] = [];
  private readonly bots = new Map<Racer, BotDriver>();
  clock = 0;
  private scene!: VersusScene;
  private hud!: VersusHud;
  private boxes_!: WeaponBoxes | GiftBoxes;
  private eggField: EggField | null = null;
  private announcer!: Announcer;
  private entities: Entity[] = [];
  private time = -COUNTDOWN;
  private remainder = 0;
  private firstFinish: number | null = null;
  private state: 'countdown' | 'racing' | 'results' = 'countdown';
  private menu: Menu | null = null;
  private menuNode: HTMLElement | null = null;
  private lastCount = '';
  private boosting = [false, false];
  private lastShove = -1;
  private disposed = false;
  /** A barrier across the road in some two-player races, and the minigame played at it. */
  private barrier: Barrier | null = null;
  private match: ArenaMatch | null = null;
  /** The sled run's own extras (grandmother at the start; later its obstacles and the dog team). */
  private sledStage: SledStage | null = null;
  /** The sled run's sense of speed: camera, powder, speed lines, runner and wind sounds (../sledding/feel.ts). */
  private feel: SledFeel | null = null;

  /** The track's own look, or the story's. */
  get theme(): Theme {
    return this.track.theme ?? this.world.currentTheme;
  }

  get cartoon() {
    return this.theme === 'cartoon';
  }

  /** The racers ride sleds (Sánkovačka z kopca). */
  get sledding() {
    return this.track.vehicles === 'sled';
  }

  private constructor(
    private readonly world: World,
    readonly track: Track,
    private readonly setup: PlayerSetup[],
    private readonly audios: ScooterAudio[],
    private readonly root: HTMLElement,
    private readonly done: (outcome: RaceOutcome) => void,
  ) {}

  get effects() {
    return this.scene.effects;
  }

  /** A race against the computer. */
  get solo() {
    return this.setup.some((player) => player.device === 'bot');
  }

  static async create(
    world: World,
    track: Track,
    setup: PlayerSetup[],
    audios: ScooterAudio[],
    root: HTMLElement,
    done: (outcome: RaceOutcome) => void,
  ) {
    const race = new VersusRace(world, track, setup, audios, root, done);
    await race.build();
    return race;
  }

  private async build() {
    const cartoon = this.cartoon;
    // On sleds the drivers' own abilities give way to the sleds' tricks: no dogs or Elza to load.
    const abilitiesOn = !this.sledding;
    const [models] = await Promise.all([
      Promise.all(this.setup.map((player) => this.world.createDriver(player.driver))),
      // Dogs come in mid-race (the dog-tow ability), so their models are ready before the start.
      ...this.setup.map((player) =>
        abilitiesOn
          ? preloadDog(dogFor(player.driver), cartoon).catch((error: unknown) => console.warn('Psa sa nepodarilo načítať.', error))
          : null,
      ),
      // So is Elza, whom Mato turns into (the ice-queen ability).
      abilitiesOn && this.setup.some((player) => versusDrivers[player.driver].ability === 'ice-queen')
        ? preloadElza(cartoon).catch((error: unknown) => console.warn('Elzu sa nepodarilo načítať.', error))
        : null,
    ]);
    this.racers = this.setup.map((player, i) => {
      const index = i as 0 | 1;
      if (this.sledding) return this.sledRacer(player, index, models[i]);
      const vehicleRig = this.world.createVehicle(player.vehicle);
      const rig = new RiderRig(vehicleRig, models[i], Number.parseInt(playerColors[index].slice(1), 16), 2 + index);
      const profile = vehicleProfile(player.vehicle);
      const kart = new KartPhysics(this.track, profile.stats, vehicles[player.vehicle], 0);
      kart.lane = kart.clampLane(kart.at, (index === 0 ? 1.7 : -1.7) * kart.sign);
      const driver = versusDrivers[player.driver];
      const loadout = new Loadout(
        driver.weapons.map((id) => weapons[id]),
        abilities[driver.ability],
        slickWeapon(profile.slick),
      );
      const racer = new Racer(index, player.device, player.driver, player.vehicle, kart, rig, loadout);
      racer.world = this;
      if (driver.ability === 'ice-queen') elzaFor(rig, cartoon);
      // Zdenka's forklift is built now, so her vehicle turns into it at once.
      if (driver.ability === 'forklift') prepareForklift(rig, cartoon);
      return racer;
    });
    this.viewers = this.racers.filter((racer) => !racer.isBot);
    if (this.solo) {
      for (const racer of this.racers) racer.label = racer.isBot ? drivers[racer.driverId].name : 'Ty';
      for (const racer of this.racers) if (racer.isBot) this.bots.set(racer, new BotDriver(racer, this, this));
    }
    const theme = this.theme;
    this.scene = new VersusScene(this.world, this.track, theme, this.racers);
    for (const racer of this.racers) racer.kart.icy = theme === 'winter';
    if (this.sledding) {
      this.sledStage = new SledStage(this, {
        root: this.root,
        sister: () => this.world.createSister(),
        bells: () => this.sound('bells'),
        dangers: (racer) => this.dangers(racer),
      });
      if (cartoon) setToon(this.sledStage.group, true);
      this.scene.scene.add(this.sledStage.group);
      this.feel = new SledFeel(this.racers, this.viewers, this.audios);
      this.scene.scene.add(this.feel.group);
    }
    // On sleds the boxes are Christmas presents with presents of their own (src/sledding/gifts.ts).
    this.boxes_ = this.sledding ? new GiftBoxes(this) : new WeaponBoxes(this);
    this.scene.effects.add(this.boxes_.group);
    if (this.track.eggs?.length) {
      this.eggField = new EggField(this);
      this.scene.effects.add(this.eggField.group);
    }
    this.hud = new VersusHud(this.root, this.viewers, this.racers, !!this.eggField);
    if (this.racers.length === 2 && !this.sledding && Math.random() < BARRIER_CHANCE) {
      const at = barrierSpot(this.track);
      if (at !== null) {
        this.barrier = new Barrier(this.track, at);
        if (cartoon) setToon(this.barrier.group, true);
        this.scene.scene.add(this.barrier.group);
      }
    }
    for (const [i, audio] of this.audios.entries()) {
      audio.unlock();
      if (this.racers[i]?.profile.ability === 'ice-queen') audio.loadElzaMusic();
      if (i === 0 && this.barrier && this.racers.some((racer) => racer.driverId === 'janka')) audio.loadPokemonMusic();
      audio.setVehicleSound(this.racers[i]?.rig.vehicle.sound ?? 'scooter');
    }
    // One loudspeaker for both players, through the first player's audio (it plays unpanned).
    this.announcer = new Announcer(this.audios[0]);
    this.announcer.say('start');
    for (const racer of this.racers) {
      racer.rig.update(0, racer.kart, 0);
      racer.updateCamera(0, true);
    }
    const renderer = this.world.renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    const canvas = renderer.domElement;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  }

  /** A racer on a sled: the sled's rig and physics, snowballs and the sled's trick instead of the driver's ability. */
  private sledRacer(player: PlayerSetup, index: 0 | 1, model: Awaited<ReturnType<World['createDriver']>>) {
    const design = sleds[player.sled ?? sledIds[index]];
    const rig = new SledRiderRig(design, design.build({ winter: true, cartoon: this.cartoon }), model, Number.parseInt(playerColors[index].slice(1), 16), 2 + index);
    const kart = new SledPhysics(this.track, design, 0);
    kart.lane = kart.clampLane(kart.at, (index === 0 ? 1.5 : -1.5) * kart.sign);
    const driver = versusDrivers[player.driver];
    const loadout = new Loadout(
      driver.weapons.map((id) => weapons[id]),
      sledSpecials[design.id],
    );
    const racer = new Racer(index, player.device, player.driver, player.vehicle, kart, rig, loadout);
    racer.sled = design;
    racer.world = this;
    return racer;
  }

  // What the computer driver sees (BotSenses).
  dangers(racer: Racer): Danger[] {
    const fromEntities = this.entities.flatMap((entity) => entity.danger?.(racer) ?? []);
    return [...fromEntities, ...this.scene.obstacles.dangers()];
  }

  get gates() {
    return this.scene.obstacles.gates;
  }

  get gateTime() {
    return this.scene.obstacles.time;
  }

  boxes() {
    return this.boxes_.available();
  }

  eggs() {
    // Behind the dogs the computer steers for the sausages on the road as it would for eggs.
    return [...(this.eggField?.remaining() ?? []), ...(this.sledStage?.dogs?.pickups() ?? [])];
  }

  spawn(entity: Entity) {
    this.entities.push(entity);
  }

  sound(kind: RaceSound, racer?: Racer) {
    const audio = this.audios[racer?.index ?? 0];
    if (!audio) return;
    switch (kind) {
      case 'throw':
        audio.moatEffect('swing');
        break;
      case 'hit':
        audio.moatEffect('hit');
        break;
      case 'shatter':
        audio.crash(true);
        break;
      case 'splat':
        audio.skid();
        break;
      case 'pickup':
        audio.coin();
        break;
      case 'boost':
        audio.reward();
        break;
      case 'bark':
        audio.bark();
        break;
      case 'whistle':
        audio.jingle([
          [1760, 0, 0.09, 0.12],
          [2350, 0.15, 0.1, 0.28],
        ]);
        break;
      case 'teleport':
        audio.jingle([
          [784, 0, 0.08, 0.12],
          [1175, 0.06, 0.08, 0.12],
          [1568, 0.12, 0.09, 0.14],
          [2093, 0.18, 0.1, 0.3],
        ]);
        break;
      case 'muscle':
        audio.jingle([
          [131, 0, 0.18, 0.22],
          [98, 0.18, 0.2, 0.35],
        ]);
        break;
      case 'honk':
        audio.jingle([
          [392, 0, 0.12, 0.09],
          [349, 0.1, 0.13, 0.12],
          [392, 0.26, 0.12, 0.09],
          [330, 0.36, 0.13, 0.16],
        ]);
        break;
      case 'elza':
        audio.elzaMusic(true);
        break;
      case 'elza-end':
        audio.elzaMusic(false);
        break;
      case 'forklift':
        // The reversing beeper, then a toot of the horn.
        audio.jingle([
          [1046, 0, 0.09, 0.14],
          [1046, 0.24, 0.09, 0.14],
          [1046, 0.48, 0.09, 0.14],
          [330, 0.72, 0.12, 0.3],
          [415, 0.72, 0.1, 0.3],
        ]);
        break;
      case 'forklift-end':
        audio.jingle([
          [784, 0, 0.08, 0.1],
          [523, 0.1, 0.08, 0.22],
        ]);
        break;
      case 'denied':
        audio.jingle([[208, 0, 0.07, 0.13]]);
        break;
      case 'carols':
        // Jingle bells, jingle bells, jingle all the way.
        audio.jingle(
          ([[659, 0], [659, 0.2], [659, 0.4], [659, 0.75], [659, 0.95], [659, 1.15], [659, 1.5], [784, 1.7], [523, 1.9], [587, 2.1], [659, 2.3]] as const).map(
            ([frequency, delay]) => [frequency, delay, 0.16, delay === 2.3 ? 0.6 : 0.2] as [number, number, number, number],
          ),
        );
        break;
      case 'moo':
        // The cow bell, then a long low „múúú“.
        audio.jingle([
          [1175, 0, 0.12, 0.15],
          [1175, 0.18, 0.12, 0.15],
          [147, 0.3, 0.28, 0.5],
          [139, 0.75, 0.26, 0.5],
          [123, 1.2, 0.24, 0.7],
        ]);
        break;
      case 'bells':
        // The church bells: bim-bam, bim-bam.
        audio.jingle([
          [392, 0, 0.32, 1.3],
          [196, 0, 0.16, 1.3],
          [330, 0.6, 0.32, 1.3],
          [165, 0.6, 0.16, 1.3],
          [392, 1.2, 0.3, 1.3],
          [330, 1.8, 0.3, 1.6],
        ]);
        break;
    }
  }

  announce(occasion: Announcement) {
    this.announcer.say(occasion);
  }

  screen(racer: Racer, effect: ScreenEffect, seconds: number) {
    this.hud.effect(racer, effect, seconds);
  }

  say(racer: Racer, text: string, seconds: number) {
    this.hud.say(racer, text, seconds);
  }

  sayAt(anchor: Object3D, text: string, seconds: number, height = 1.6) {
    this.hud.sayAt(anchor, text, seconds, height);
  }

  private beep(final: boolean) {
    for (const audio of this.audios) {
      audio.jingle(final ? [[988, 0, 0.12, 0.5]] : [[659, 0, 0.09, 0.16]]);
    }
  }

  /** One frame: input, physics, weapons, camera, sound, drawing. */
  frame(dt: number, devices: Devices) {
    if (this.disposed) return;
    if (this.menu) {
      this.navigateMenu(devices);
      if (this.match) this.drawArena(0);
      else this.draw(0);
      return;
    }
    for (const racer of this.racers) {
      if (racer.isBot) continue;
      const presses = devices.presses(racer.device);
      if (presses.pause) {
        this.pause();
        return;
      }
      if (racer.device !== 'keyboard' && !devices.connected(racer.device)) {
        this.pause(`${racer.name}: pripoj ${devices.name(racer.device).toLowerCase()} a stlač na ňom tlačidlo.`);
        return;
      }
      if (this.state !== 'racing' || racer.kart.finished || this.match) continue;
      // On a sled the nitro button (Shift / Space, RT or B) is the sled's trick.
      if (racer.sled && presses.special && !racer.loadout.useAbility(racer, this)) {
        this.hud.deny(racer);
        this.sound('denied', racer);
      }
      if (presses.weaponNext) racer.loadout.next();
      if (presses.weaponFire && !racer.loadout.fire(racer, this)) {
        this.hud.deny(racer);
        this.sound('denied', racer);
      }
    }
    if (devices.presses('keyboard').pause && !this.racers.some((racer) => racer.device === 'keyboard')) {
      this.pause();
      return;
    }

    this.clock += dt;
    this.announcer.update(dt, this.state === 'racing');
    if (this.state === 'countdown') {
      this.time += dt;
      const left = Math.ceil(-this.time);
      const label = left > 0 ? String(left) : 'ŠTART!';
      if (label !== this.lastCount) {
        this.lastCount = label;
        this.beep(left <= 0);
      }
      this.hud.setCountdown(label);
      if (this.time >= 0) this.state = 'racing';
    } else if (this.state === 'racing') {
      this.time += dt;
      if (this.time > 0.8) this.hud.setCountdown(null);
    }

    if (this.match) {
      if (this.match.frame(dt, devices)) this.endMatch();
      else {
        this.drawArena(dt);
        return;
      }
    }

    for (const [racer, bot] of this.bots) bot.update(dt, this.state === 'racing' && !racer.kart.finished);

    this.remainder += dt;
    while (this.remainder >= STEP) {
      this.remainder -= STEP;
      this.step(STEP, devices);
    }
    for (const racer of this.racers) racer.loadout.update(dt);
    // Entities may spawn others while they update (a dish leaves its shards): those join the new list.
    const current = this.entities;
    this.entities = [];
    const survivors = current.filter((entity) => {
      const alive = entity.update(dt);
      if (!alive) entity.dispose();
      return alive;
    });
    this.entities = [...survivors, ...this.entities];
    this.boxes_.update(dt);
    this.eggField?.update();
    this.scene.obstacles.update(dt, Math.max(0, this.time), this.racers, this, (racer) => {
      if (!racer.kart.bump()) return;
      racer.crashes++;
      racer.rig.shake = 0.5;
      this.audios[racer.index]?.crash(false);
    });
    this.scene.updateHazards(this.racers, this.clock);
    this.sledStage?.update(dt, this.time);
    this.updateBarrier(dt);
    this.rank();

    if (this.state === 'racing') {
      const allDone = this.racers.every((racer) => racer.kart.finished);
      if (allDone || (this.firstFinish !== null && this.time - this.firstFinish > this.grace)) this.showResults();
    }
    this.draw(dt);
  }

  private step(dt: number, devices: Devices) {
    const running = this.state === 'racing';
    for (const racer of this.racers) {
      // The carol singers (a present on the sled course) may have turned the steering round.
      const input = steeringFor(racer, this.bots.get(racer)?.input ?? devices.input(racer.device));
      const events = racer.kart.step(dt, input, running);
      if (this.barrier?.restrain(racer.kart)) {
        racer.rig.shake = 0.4;
        this.audios[racer.index]?.crash(false);
      }
      for (const event of events) {
        if (event === 'crash') {
          racer.crashes++;
          this.audios[racer.index]?.crash(false);
        } else if (event === 'splash') {
          this.audios[racer.index]?.moatEffect('splash');
          if (racer.sled) this.say(racer, 'Brrr, mokro! 💦', 2);
        } else if (event === 'land') {
          racer.rig.shake = Math.max(racer.rig.shake, 0.3);
          this.audios[racer.index]?.crash(false);
        } else if (event === 'ice') {
          this.audios[racer.index]?.skid();
        } else if (event === 'finish') {
          racer.finishTime = this.time;
          this.firstFinish ??= this.time;
          this.audios[racer.index]?.reward();
          racer.loadout.cancel();
        }
      }
    }
    if (running) this.collide();
  }

  /** Touching racers shove each other sideways; one running into the back of the other loses speed. */
  private collide() {
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i].kart,
          b = this.racers[j].kart;
        if (a.finished || b.finished || a.ghost > 0 || b.ghost > 0 || Math.abs(a.height - b.height) > 0.6) continue;
        const along = Math.abs(a.at - b.at);
        const reach = a.vehicle.halfWidth + b.vehicle.halfWidth + 0.08;
        const across = b.lane - a.lane;
        if (along > 1.9 || Math.abs(across) >= reach) continue;
        const overlap = reach - Math.abs(across);
        const away = Math.sign(across) || (i % 2 ? 1 : -1);
        // Mega nitro makes a racer the immovable one; otherwise the lighter one gives way (sleds differ in weight).
        const share = a.immune > 0 && b.immune === 0 ? 0 : b.immune > 0 && a.immune === 0 ? 1 : b.mass / (a.mass + b.mass);
        a.lane = a.clampLane(a.at, a.lane - away * overlap * share);
        b.lane = b.clampLane(b.at, b.lane + away * overlap * (1 - share));
        a.slide -= away * 1.6 * share * a.bounce * a.sign;
        b.slide += away * 1.6 * (1 - share) * b.bounce * b.sign;
        // Mostly one behind the other: the one behind is held back by the one in front.
        if (along > 1.1 && Math.abs(across) < reach * 0.6) {
          const [front, back] = (a.at - b.at) * a.sign > 0 ? [a, b] : [b, a];
          if (back.speed > front.speed) {
            const spare = back.speed - front.speed;
            back.speed = front.speed + spare * 0.2;
            front.speed += spare * 0.25 * Math.min(2, back.mass / front.mass);
          }
        }
        const now = this.clock;
        if (now - this.lastShove > 0.35) {
          this.lastShove = now;
          for (const racer of [this.racers[i], this.racers[j]]) racer.rig.shake = Math.max(racer.rig.shake, 0.25);
          this.audios[0]?.moatEffect('hit');
          this.sledBump(this.racers[i], this.racers[j]);
          this.sledStage?.dogs?.bumped(this.racers[i], this.racers[j]);
        }
      }
    }
  }

  /** Now and then the lighter sled comments on bouncing off the heavier one. */
  private sledBump(a: Racer, b: Racer) {
    if (!a.sled || !b.sled || a.sled.stats.weight === b.sled.stats.weight || Math.random() > 0.35) return;
    const lighter = a.sled.stats.weight < b.sled.stats.weight ? a : b;
    const lines = ['Prečo mám pocit, že som pingpongová loptička?', 'Au! To bola vaňa?', 'Hej, to je moja stopa!'];
    this.say(lighter, lines[Math.floor(Math.random() * lines.length)], 2);
  }

  /**
   * The barrier stays down until both racers are there: within BARRIER_WAIT of each other they play a
   * minigame for who goes first; if the other is later than that, it simply opens for the first.
   */
  private updateBarrier(dt: number) {
    const barrier = this.barrier;
    if (!barrier) return;
    barrier.update(dt, this.clock);
    if (barrier.state !== 'down' || this.state !== 'racing') return;
    for (const racer of this.racers) {
      if (barrier.arrived[racer.index] === null && barrier.reached(racer.kart.at)) {
        barrier.arrived[racer.index] = this.time;
        if (!this.racers.every((other) => barrier.arrived[other.index] !== null)) {
          this.say(racer, 'Rampa! Čakám na súpera…', BARRIER_WAIT);
        }
      }
    }
    const [first, second] = barrier.arrived;
    if (first !== null && second !== null) {
      // Whoever waited a while gets a small head start in the game.
      const early = Math.abs(first - second) < 0.6 ? null : first < second ? 0 : 1;
      this.startMatch(barrier, early);
    } else {
      const waiting = first ?? second;
      if (waiting !== null && this.time - waiting > BARRIER_WAIT) {
        barrier.state = 'up';
        const racer = this.racers[first !== null ? 0 : 1];
        this.say(racer, 'Súper nikde, idem ďalej!', 1.6);
      }
    }
  }

  private startMatch(barrier: Barrier, early: 0 | 1 | null) {
    barrier.state = 'busy';
    for (const racer of this.racers) {
      // Abilities end first, so their drivers and vehicles are the racers' own again.
      racer.loadout.cancel();
      // The waiting line is over.
      this.say(racer, '', 0);
      racer.kart.speed = 0;
      racer.kart.boosting = false;
    }
    for (const audio of this.audios) audio.stopEngines();
    const context: ArenaContext = {
      stage: new Group(),
      barrier,
      drivers: [this.racers[0].rig.driver, this.racers[1].rig.driver],
      racers: [this.racers[0], this.racers[1]],
      halfWidth: barrier.halfWidth,
      cartoon: this.cartoon,
      early,
    };
    const game = arenaGames[Math.floor(Math.random() * arenaGames.length)](context);
    this.root.classList.add('vs-arena-on');
    this.match = new ArenaMatch(game, context, this.audios[0], this.root);
  }

  private endMatch() {
    const match = this.match;
    const barrier = this.barrier;
    if (!match || !barrier) return;
    const loser = match.winner === null ? null : this.racers[1 - match.winner];
    const winner = match.winner === null ? null : this.racers[match.winner];
    const earned = winner && !winner.isBot ? unlock(winner.driverId, `arena-${match.game.id}`) : null;
    match.dispose();
    this.match = null;
    this.root.classList.remove('vs-arena-on');
    barrier.state = 'up';
    if (loser) {
      // The loser drives off dazed.
      loser.kart.stunned = Math.max(loser.kart.stunned, LOSER_DAZE);
      loser.kart.recovery = Math.max(loser.kart.recovery, 0.8);
      this.say(loser, 'Točí sa mi hlava… 💫', LOSER_DAZE);
    }
    if (winner && earned) this.say(winner, `🏆 ${earned}`, 3.5);
    for (const racer of this.racers) racer.snapCamera = true;
  }

  private drawArena(dt: number) {
    const match = this.match!;
    for (const racer of this.racers) racer.rig.update(dt, racer.kart, this.clock);
    this.barrier?.update(dt, this.clock);
    const canvas = this.world.renderer.domElement;
    match.frameCamera(canvas.clientWidth / Math.max(1, canvas.clientHeight), dt);
    const focus = this.barrier!.toWorld(0, 0, match.game.focusZ ?? ARENA_Z);
    this.scene.renderArena(this.world.renderer, match.camera, focus, this.clock);
    this.hud.setCountdown(null);
  }

  /** Finishing time with a second off for every egg; null until the racer is home. */
  private score(racer: Racer) {
    return racer.finishTime === null ? null : racer.finishTime - (this.eggField ? racer.eggs : 0);
  }

  /** How long the others get after the first finish: on egg tracks, also the eggs they could still win back. */
  private get grace() {
    if (!this.eggField) return GRACE;
    const first = this.racers.find((racer) => racer.finishTime !== null);
    const most = Math.max(...this.racers.map((racer) => racer.eggs));
    return GRACE + Math.max(0, most - (first?.eggs ?? 0));
  }

  private rank() {
    const order = [...this.racers].sort((a, b) => {
      const sa = this.score(a),
        sb = this.score(b);
      if (sa !== null || sb !== null) return (sa ?? Infinity) - (sb ?? Infinity);
      return b.kart.progress - a.kart.progress;
    });
    for (const [place, racer] of order.entries()) racer.place = place + 1;
  }

  private draw(dt: number) {
    this.feel?.update(dt, dt > 0 && this.state !== 'results');
    for (const [i, racer] of this.racers.entries()) {
      racer.rig.update(dt, racer.kart, this.clock);
      racer.updateCamera(dt, racer.snapCamera);
      racer.snapCamera = false;
      const audio = this.audios[i];
      // The computer's engine stays quiet; its throws and hits still sound.
      if (audio && !racer.isBot) {
        // The engine follows the vehicle under the rider: Zdenka's forklift has its own.
        audio.setVehicleSound(racer.rig.vehicle.sound);
        const driving = dt > 0 && this.state !== 'results';
        audio.update(dt, driving, racer.kart.speed, racer.kart.speed > 1 && !racer.kart.finished, racer.kart.boosting);
        if (racer.kart.boosting && !this.boosting[i] && racer.rig.vehicle.id === 'unicorn') audio.fart();
        this.boosting[i] = racer.kart.boosting;
      }
    }
    this.scene.render(this.world.renderer, this.viewers, this.racers, this.clock);
    this.hud.update(dt, Math.max(0, this.time), (racer) => {
      if (racer.kart.finished) return racer.place === 1 ? 'Víťaz! 🏆' : 'V cieli!';
      if (this.firstFinish !== null && this.state === 'racing') {
        return `Do konca ${Math.max(0, Math.ceil(GRACE - (this.time - this.firstFinish)))} s`;
      }
      return null;
    });
  }

  private pause(reason?: string) {
    for (const audio of this.audios) audio.stopEngines();
    this.announcer.stop();
    this.openMenu({
      title: 'Pauza',
      text: reason,
      focus: 0,
      items: [
        { label: 'Pokračovať', action: () => this.closeMenu() },
        { label: 'Začať znova', action: () => this.finish('rematch') },
        { label: 'Zmeniť výber', action: () => this.finish('lobby') },
        { label: 'Koniec pretekov', action: () => this.finish('exit') },
      ],
    });
  }

  private showResults() {
    this.state = 'results';
    for (const racer of this.racers) racer.loadout.cancel();
    this.rank();
    const solo = this.solo;
    const best = recordTime(this.track.id, solo);
    const winner = this.racers.find((racer) => racer.place === 1);
    // Two players: the winner's time is the track record. Against the computer: the player's own time.
    const recorded = solo ? this.viewers[0] : winner;
    const time = recorded ? this.score(recorded) : null;
    let improved = false;
    if (time !== null && (best === null || time < best)) {
      saveRecord(this.track.id, time, solo);
      improved = true;
    }
    // Achievements for a person who won: the track, and beating the computer.
    const earned = winner && !winner.isBot && winner.finishTime !== null
      ? [`race-${this.track.id}`, ...(solo ? ['race-computer'] : [])].flatMap((id) => unlock(winner.driverId, id) ?? [])
      : [];
    const eggs = !!this.eggField;
    const rows = [...this.racers]
      .sort((a, b) => a.place - b.place)
      .map((racer) => {
        const time = racer.finishTime !== null ? formatTime(racer.finishTime) : 'nedojel(a)';
        const score = this.score(racer);
        const eggCells = eggs ? `<td>${racer.eggs} (−${racer.eggs} s)</td><td><b>${score !== null ? formatTime(score) : '—'}</b></td>` : '';
        return `<tr style="--player:${playerColors[racer.index]}"><td>${racer.place}.</td><td><b>${racer.name}</b><br><small>${versusName(racer)}</small></td><td>${time}</td>${eggCells}${this.sledStage ? `<td>✨ ${this.sledStage.style(racer)}</td>` : ''}<td>${racer.hitsGiven}</td><td>${racer.hitsTaken}</td><td>${racer.crashes}</td></tr>`;
      })
      .join('');
    const record = recordTime(this.track.id, solo);
    const title = !winner ? 'Koniec pretekov' : solo && !winner.isBot ? 'Vyhrávaš! 🏆' : `Vyhráva ${winner.name}!`;
    const recordName = solo ? 'Tvoj rekord trate' : 'Rekord trate';
    this.openMenu({
      title,
      text: `<table class="vs-results"><thead><tr><th></th><th>Hráč</th><th>Čas</th>${eggs ? '<th>Vajíčka</th><th>Výsledok</th>' : ''}${this.sledStage ? '<th>Štýl</th>' : ''}<th>Zásahy</th><th>Zásahy do neho</th><th>Nárazy</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="vs-record">${improved ? `🏅 Nový ${recordName.toLowerCase()}: ` : `${recordName}: `}${record !== null ? formatTime(record) : '—'}</p>${
          earned.length ? `<p class="vs-record">🏆 Nový úspech: ${earned.join(' · ')}</p>` : ''}`,
      focus: 0,
      items: [
        { label: 'Odveta', action: () => this.finish('rematch') },
        { label: 'Zmeniť výber', action: () => this.finish('lobby') },
        { label: 'Koniec pretekov', action: () => this.finish('exit') },
      ],
    });
  }

  private openMenu(menu: Menu) {
    this.menu = menu;
    this.menuNode?.remove();
    const node = document.createElement('section');
    node.className = 'vs-panel vs-menu';
    const title = document.createElement('h2');
    title.textContent = menu.title;
    node.append(title);
    if (menu.text) {
      const text = document.createElement('div');
      text.className = 'vs-menu-text';
      if (menu.text.startsWith('<')) text.innerHTML = menu.text;
      else text.textContent = menu.text;
      node.append(text);
    }
    const actions = document.createElement('div');
    actions.className = 'vs-menu-actions';
    for (const [i, item] of menu.items.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action';
      button.textContent = item.label;
      button.addEventListener('click', () => item.action());
      button.addEventListener('mouseenter', () => this.focusMenu(i));
      actions.append(button);
    }
    node.append(actions);
    this.root.append(node);
    this.menuNode = node;
    this.focusMenu(menu.focus);
  }

  private focusMenu(index: number) {
    if (!this.menu || !this.menuNode) return;
    this.menu.focus = (index + this.menu.items.length) % this.menu.items.length;
    for (const [i, button] of this.menuNode.querySelectorAll('button').entries()) {
      button.classList.toggle('focused', i === this.menu.focus);
    }
  }

  private navigateMenu(devices: Devices) {
    if (!this.menu) return;
    for (const device of devices.list()) {
      const presses = devices.presses(device);
      if (presses.up || presses.left) this.focusMenu(this.menu.focus - 1);
      else if (presses.down || presses.right) this.focusMenu(this.menu.focus + 1);
      else if (presses.confirm) {
        this.menu.items[this.menu.focus].action();
        return;
      } else if ((presses.back || presses.pause) && this.state !== 'results') {
        this.closeMenu();
        return;
      }
    }
  }

  private closeMenu() {
    this.menu = null;
    this.menuNode?.remove();
    this.menuNode = null;
  }

  private finish(outcome: RaceOutcome) {
    this.closeMenu();
    this.done(outcome);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.closeMenu();
    this.match?.dispose();
    this.match = null;
    for (const racer of this.racers) racer.loadout.cancel();
    for (const entity of this.entities) entity.dispose();
    this.entities = [];
    for (const audio of this.audios) audio.stopEngines();
    this.announcer?.stop();
    this.hud?.dispose();
    this.sledStage?.dispose();
    this.feel?.dispose();
    this.scene?.dispose();
  }
}

function versusName(racer: Racer) {
  return `${drivers[racer.driverId].name} · ${racer.vehicleName}`;
}

/** Records against the computer are kept apart from the two-player ones. */
const recordKey = (track: string, solo = false) => `xmas-scooter.${solo ? 'solo' : 'versus'}-record.${track}`;

export function recordTime(track: string, solo = false): number | null {
  try {
    const value = Number.parseFloat(localStorage.getItem(recordKey(track, solo)) ?? '');
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function saveRecord(track: string, time: number, solo: boolean) {
  try {
    localStorage.setItem(recordKey(track, solo), String(time));
  } catch {
    // The record still shows for this race.
  }
}
