import { ExtrudeGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, Shape, Vector3, type Bone, type Object3D } from 'three';
import { aimArm, type ArmBones } from '../arm-pose';
import { box, drum, oval, rod, signMaterial } from '../art';
import { dogFor, preloadDog, type DogId } from '../dogs';
import { HarryParty } from '../harry-party';
import type { Sister } from '../sister';
import type { RaceWorld } from '../versus/entities';
import { playerColors } from '../versus/hud';
import type { Racer } from '../versus/racer';
import { personalities, RHYTHM, TeamDrive, type TeamEvent } from './dog-drive';
import { DogTeam } from './dog-team';
import './dog-run.css';
import { villager } from './hill-art';
import { COURSE, courseAt, harryHouse, sledCourse } from './sled-course';
import { SledPhysics } from './sled-physics';
import { VillageObstacles } from './village-obstacles';

/**
 * The dog-team half of "Sánkovačka z kopca" (SANKOVACKA_PLAN.md, „Psie záprahy okolo dediny“): a team for every
 * sled (./dog-drive.ts, ./dog-team.ts), the stamina meter and the hitching game on the screen, and the village's
 * twists for the dogs: sausages on the road, a cat on a fence, the church bells, the sausage cart by Hostinec
 * Šulík, Harry cheering at no. 185, one random twist (a pug swapped in, or two teams tangled), and the sister
 * with a Christmas star at the finish. Everything stands by world coordinates, resolved onto the course.
 */

/** What the race lends the dog run beyond `RaceWorld`. */
export type DogRunHost = {
  /** The race's DOM root, where the players' HUD halves are. */
  root: HTMLElement;
  /** A copy of the sister for the finish, if the world can make one. */
  sister?: () => Sister;
  /** A sound of its own (the bells) on top of `RaceWorld.sound`. */
  bells?: () => void;
};

/** Sausages on the road round the village, at world (x, z) and lane offset from where they resolve. */
const SAUSAGE_SPOTS: [number, number][] = [
  [92.0, 266.4],
  [200.9, 321.5],
  [284.4, 288.2],
  [309.3, 215.6],
  [307.8, 103.7],
  [227.6, 32.7],
  [165.0, 21.0],
  [75.0, 62.0],
  [15.1, 36.5],
];
const SAUSAGE_BACK = 6;
/** The cat on a fence after the turn onto the 1325 (Pohľad 1), and the sausage cart on the way home. */
const CAT_SPOT: [number, number] = [132.1, 284.6];
const CART_SPOT: [number, number] = [47.3, 50.2];

type Twist = 'pug' | 'klbko';

type Team = {
  racer: Racer;
  drive: TeamDrive;
  team: DogTeam | null;
  hud: TeamHud | null;
  /** Village events already met (each once per racer). */
  met: Set<string>;
  lastHijaLine: number;
  catStart: number;
  catWiggles: number;
  cartStopped: boolean;
};

type Sausage = { at: number; lane: number; object: Group; back: number };

export class DogRun {
  readonly group = new Group();
  private readonly teams: Team[];
  private readonly sausages: Sausage[];
  private readonly cat: { group: Group; body: Group; at: number; side: number; away: number };
  private readonly cart: { group: Group; vendor: Object3D; at: number; side: number };
  private readonly harry: HarryParty;
  /** The plough, the hen, the washing line, the narrow lane and the frozen puddle (./village-obstacles.ts). */
  private readonly village: VillageObstacles;
  private sister: { model: Sister; arm: ArmBones | null; star: Group } | null = null;
  private readonly twist: Twist = Math.random() < 0.5 ? 'pug' : 'klbko';
  private twistDone = false;
  private arrivals = 0;
  private time = 0;
  private sisterSaid = false;
  private vendorSaid = false;

  constructor(
    private readonly world: RaceWorld,
    private readonly host: DogRunHost,
  ) {
    // All three family dogs come along: each team's lead is one of them.
    for (const id of ['raya', 'ela', 'penny'] as const) preloadDog(id, world.cartoon).catch((error: unknown) => console.warn('Psa sa nepodarilo načítať.', error));
    const taken = new Set<DogId>();
    this.teams = world.racers.map((racer) => {
      let lead = dogFor(racer.driverId);
      if (taken.has(lead)) lead = (['raya', 'ela', 'penny'] as const).find((id) => !taken.has(id))!;
      taken.add(lead);
      const drive = new TeamDrive(lead, racer.isBot);
      if (racer.kart instanceof SledPhysics) racer.kart.drive = drive;
      return { racer, drive, team: null, hud: null, met: new Set<string>(), lastHijaLine: -9, catStart: 0, catWiggles: 0, cartStopped: false };
    });
    this.sausages = SAUSAGE_SPOTS.map(([x, z]) => {
      const at = courseAt(x, z, COURSE.turn, COURSE.home);
      const object = sausage();
      this.group.add(object);
      return { at, lane: laneOf(at, x, z), object, back: 0 };
    });
    this.cat = this.buildCat();
    this.cart = this.buildCart();
    this.harry = new HarryParty(true, world.cartoon);
    const [lx, lz] = [-3, 7.3];
    const { x, z, yaw } = harryHouse;
    this.harry.position.set(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), 0, z - lx * Math.sin(yaw) + lz * Math.cos(yaw));
    this.harry.position.y = sledCourse.terrainHeight(this.harry.position.z) - 0.275;
    this.harry.rotation.y = yaw;
    this.group.add(this.harry);
    this.placeSister();
    this.village = new VillageObstacles(world, host.root, this.teams);
    this.group.add(this.village.group);
  }

  /** Sausages still on the road, for the computer driver to steer for. */
  pickups() {
    return [...this.sausages.filter((s) => s.back <= 0).map(({ at, lane }) => ({ at, lane })), ...this.village.pickups()];
  }

  /** Two racers touched: in the dog phase that may knot the teams together (the „psie klbko“ twist). */
  bumped(a: Racer, b: Racer) {
    if (this.twist !== 'klbko' || this.twistDone) return;
    const teams = [a, b].map((racer) => this.teams.find((team) => team.racer === racer));
    if (!teams.every((team) => team && team.drive.phase === 'running')) return;
    this.twistDone = true;
    for (const team of teams) {
      team!.drive.tangle = 2.8;
      this.world.say(team!.racer, 'Psie klbko! 🌀', 2.4);
    }
    this.world.sound('bark');
  }

  update(dt: number, raceTime: number) {
    this.time += dt;
    const clock = this.world.clock;
    this.harry.update(dt);
    for (const team of this.teams) this.updateTeam(team, dt, clock, raceTime);
    this.updateSausages(dt);
    this.updateCat(dt);
    this.updateSister(dt);
    this.village.update(dt);
    if (this.twist === 'klbko' && !this.twistDone && this.teams.length === 2) {
      const [a, b] = this.teams;
      const close = Math.abs(a.racer.kart.at - b.racer.kart.at) < 2.2 && Math.abs(a.racer.kart.lane - b.racer.kart.lane) < 1.1;
      if (close && a.racer.kart.at > COURSE.turn) this.bumped(a.racer, b.racer);
    }
  }

  private updateTeam(team: Team, dt: number, clock: number, raceTime: number) {
    const { racer, drive } = team;
    const kart = racer.kart;
    for (const event of drive.events.splice(0)) this.onEvent(team, event, clock);
    if (drive.phase !== 'sled' && !team.team) {
      const index = this.teams.indexOf(team);
      const from = sledCourse.coord(COURSE.hitch + 16, -9 - index * 3).position;
      team.team = new DogTeam(racer, drive, this.world.cartoon, Number.parseInt(playerColors[racer.index].slice(1), 16), from, index);
      this.group.add(team.team.group);
    }
    team.team?.update(dt, clock);
    if (!team.hud && !racer.isBot) team.hud = TeamHud.attach(this.host.root, racer, drive);
    team.hud?.update(dt);
    // Lopár's own pull rope goes once the dogs have the gangline.
    if (drive.hitched >= 1 && !team.met.has('rope')) {
      team.met.add('rope');
      for (const name of ['pull-rope', 'pull-toggle']) {
        const part = racer.rig.vehicle.root.getObjectByName(name);
        if (part) part.visible = false;
      }
    }
    if (drive.phase !== 'running') return;
    const at = kart.at;
    const once = (key: string, from: number) => {
      if (team.met.has(key) || at < from) return false;
      team.met.add(key);
      return true;
    };

    // The cat on the fence: the lead dog wants it; swap ← → quickly to keep the line.
    if (once('cat', this.cat.at - 15) && this.cat.away <= 0) {
      drive.lure = { lane: this.cat.side * sledCourse.halfWidth(this.cat.at), strength: 0.75 * drive.personality.cats };
      team.catStart = this.time;
      team.catWiggles = drive.wiggles;
      team.team?.woof();
      this.world.sayAt(this.cat.body, 'Mňau!', 1.2, 0.5);
      this.world.say(racer, racer.isBot ? 'Mačka! Nie, nie!' : 'Mačka! Rýchlo ← → ← →, drž ich!', 2.2);
      this.world.sound('bark', racer);
    }
    if (team.met.has('cat') && !team.met.has('cat-over')) {
      const pulls = drive.lure.strength - (drive.wiggles - team.catWiggles) * 0.2;
      const verge = sledCourse.halfWidth(at) - Math.abs(kart.lane);
      const towardCat = Math.sign(kart.lane) === this.cat.side;
      if (pulls <= 0.12) {
        team.met.add('cat-over');
        drive.lure.strength = 0;
        this.world.say(racer, 'Udržal som ich! 💪', 1.4);
      } else if (towardCat && verge < 0.75 && Math.abs(at - this.cat.at) < 12) {
        team.met.add('cat-over');
        drive.lure.strength = 0;
        drive.stopped = 1.7;
        this.cat.away = 7;
        this.world.say(racer, `${dogName(drive.lead)}, NIE! Nechaj mačku!`, 2);
      } else if (this.time - team.catStart > 3.2) {
        team.met.add('cat-over');
        drive.lure.strength = 0;
      } else {
        drive.lure.strength = Math.max(0, pulls);
      }
    }

    // The church bells: „Bim-bam, a psi sú preč.“ Three seconds at a gallop, steering anyhow.
    if (once('bells', COURSE.church - 10)) {
      drive.bells = 3;
      this.host.bells?.();
      this.world.say(racer, 'Bim-bam, a psi sú preč! 🔔', 2.6);
    }

    // The sausage cart by Hostinec Šulík: every team veers for it; hold the line and get by.
    if (at > this.cart.at - 30 && at < this.cart.at + 3 && !team.met.has('cart-over')) {
      if (!this.vendorSaid) {
        this.vendorSaid = true;
        this.world.sayAt(this.cart.vendor, 'Teplé klobásky! Od Šulíka!', 2.6, 1.95);
      }
      if (!team.met.has('cart')) {
        team.met.add('cart');
        this.world.say(racer, racer.isBot ? 'Klobásky…' : 'Klobásky! Drž smer, inak zastanú!', 2);
      }
      drive.lure = { lane: this.cart.side * sledCourse.halfWidth(at), strength: 0.42 * drive.personality.sniff };
      const verge = sledCourse.halfWidth(at) - Math.abs(kart.lane);
      if (Math.sign(kart.lane) === this.cart.side && verge < 0.8 && Math.abs(at - this.cart.at) < 5) {
        team.met.add('cart-over');
        team.cartStopped = true;
        drive.lure.strength = 0;
        drive.stopped = 1.5;
        team.team?.woof();
        this.world.sayAt(this.cart.vendor, 'Hej! To sú moje klobásky!', 1.8, 1.95);
        this.world.say(racer, `${dogName(drive.lead)}: „Haf?“ · Nie! Hija! HIJA!`, 2.2);
      }
    } else if (team.met.has('cart') && !team.met.has('cart-over') && at >= this.cart.at + 3) {
      team.met.add('cart-over');
      drive.lure.strength = 0;
      drive.hype = Math.min(1, drive.hype + 0.3);
      this.world.say(racer, 'Odolali sme! 💪', 1.4);
    }

    // Harry on her table at no. 185: cheers, and „Hija!“ counts double for a few seconds.
    if (once('harry', COURSE.harry - 26)) {
      drive.harry = 4;
      this.world.sayAt(this.harry, 'Hijaaa! Do toho, psíčkovia! 🍷', 2.6, 2.7);
      this.world.say(racer, 'Harry fandí: dvojité Hija! 🎉', 2);
      this.world.screen(racer, 'rainbow', 1.2);
    }

    // The pug: one team's dog is swapped for a pug that cannot keep up (the leader's, for a closer race).
    if (this.twist === 'pug' && !this.twistDone && at > COURSE.view2 + 40 && racer.place === 1) {
      this.twistDone = true;
      drive.pug = 9;
      this.world.say(racer, 'Mopslík?! Kto mi vymenil psa? 🐶', 2.6);
    }

    // Too long without „Hija!“ while there is strength: a reminder for the player.
    if (!racer.isBot && drive.sinceHija > 7 && !drive.tired && drive.stamina > 0.6 && raceTime - team.lastHijaLine > 12) {
      team.lastHijaLine = raceTime;
      this.world.say(racer, 'Hija! (↑ / A do rytmu)', 1.6);
    }
  }

  private onEvent(team: Team, event: TeamEvent, clock: number) {
    const { racer, drive } = team;
    switch (event) {
      case 'arrive': {
        drive.stopAt = COURSE.hitch + (this.arrivals++ === 0 ? 1.5 : -2.2);
        this.world.say(racer, racer.isBot ? 'Psíky, ku mne!' : 'Psíky, ku mne! Zapriahni ich: ← → ← → alebo ťukaj ↑', 2.6);
        this.world.sound('whistle', racer);
        break;
      }
      case 'caught':
        this.world.sound('bark', racer);
        break;
      case 'go':
        this.world.say(racer, `${personalities[drive.lead].team}: Hija! 🐕`, 1.8);
        this.world.sound('bark', racer);
        team.team?.woof();
        break;
      case 'hija':
      case 'hija-rhythm':
        team.team?.woof();
        if (!racer.isBot && clock - team.lastHijaLine > 2.4) {
          team.lastHijaLine = clock;
          this.world.say(racer, event === 'hija-rhythm' ? 'Hija! 🎵' : 'Hija!', 0.8);
        }
        break;
      case 'tired':
        this.world.say(racer, 'Psy nevládzu… 👅', 2.2);
        break;
      case 'rested':
        this.world.say(racer, 'Už vládzu! Hija!', 1.4);
        break;
      case 'too-tired':
        this.world.say(racer, 'Nechaj ich vydýchnuť! 🥵', 1.4);
        break;
      case 'swerve':
        if (team.team) this.world.sayAt(team.team.leader, 'Haf? 👃', 1, 0.9);
        break;
    }
  }

  private updateSausages(dt: number) {
    for (const s of this.sausages) {
      s.back -= dt;
      s.object.visible = s.back <= 0;
      if (!s.object.visible) continue;
      const point = sledCourse.coord(s.at, s.lane, 0.35 + Math.sin(this.time * 3 + s.at) * 0.06).position;
      s.object.position.copy(point);
      s.object.rotation.y = this.time * 1.6 + s.at;
      for (const team of this.teams) {
        if (team.drive.phase !== 'running' || !team.team) continue;
        const lead = team.team.leadSpot;
        const kart = team.racer.kart;
        const byDogs = Math.abs(lead.at - s.at) < 1.3 && Math.abs(lead.lane - s.lane) < 0.9;
        const bySled = Math.abs(kart.at - s.at) < 1.1 && Math.abs(kart.lane - s.lane) < 0.8;
        if (!byDogs && !bySled) continue;
        s.back = SAUSAGE_BACK;
        team.drive.eat();
        team.team.woof();
        this.world.sound('pickup', team.racer);
        this.world.say(team.racer, `Ňam! 🌭 ×${team.drive.sausages}`, 1.3);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- The cat on the fence

  private buildCat() {
    const at = courseAt(...CAT_SPOT, COURSE.turn, COURSE.view2);
    const side = 1;
    const group = new Group();
    const lane = side * (sledCourse.halfWidth(at) + 1.0);
    const point = sledCourse.coord(at, lane);
    group.position.copy(point.position);
    group.rotation.y = point.yaw;
    // A garden fence along the road, under snow.
    for (let i = 0; i < 11; i++) box(group, 0x7b5a3c, 0, 0.55, -4 + i * 0.8, 0.09, 1.1, 0.09);
    for (const y of [0.35, 0.85]) box(group, 0x8a6747, 0, y, 0, 0.05, 0.09, 8.2);
    box(group, 0xf2f6fa, 0, 1.13, 0, 0.12, 0.05, 8.2);
    // The cat: ginger, on the top rail, tail swishing.
    const body = new Group();
    body.scale.setScalar(1.5);
    body.position.set(0, 1.12, 0.3);
    body.rotation.y = -side * Math.PI / 2;
    const fur = 0xd98a3a;
    oval(body, fur, 0, 0.13, 0, 0.1, 0.12, 0.17);
    oval(body, fur, 0, 0.27, 0.11, 0.085, 0.08, 0.08);
    oval(body, 0xf3e2c8, 0, 0.25, 0.17, 0.04, 0.035, 0.03);
    for (const s of [-1, 1]) {
      const ear = box(body, fur, s * 0.045, 0.35, 0.11, 0.03, 0.05, 0.02);
      ear.rotation.z = s * 0.3;
      oval(body, 0x2d6b2a, s * 0.032, 0.29, 0.18, 0.012, 0.016, 0.008);
    }
    const tail = new Group();
    tail.position.set(0, 0.1, -0.15);
    rod(tail, fur, [0, 0, 0], [0, -0.05, -0.22], 0.022, true);
    body.add(tail);
    body.userData.tail = tail;
    group.add(body);
    this.group.add(group);
    return { group, body, at, side, away: 0 };
  }

  private updateCat(dt: number) {
    const cat = this.cat;
    cat.away = Math.max(0, cat.away - dt);
    const tail = cat.body.userData.tail as Group;
    tail.rotation.y = Math.sin(this.time * 3) * 0.6;
    // Off over the fence when a team goes for her, back a few seconds later.
    const gone = MathUtils.smoothstep(cat.away, 5.5, 6.6);
    cat.body.visible = cat.away < 5.4 ? cat.away <= 0.05 : true;
    cat.body.position.set(cat.side * gone * 1.5, 1.12 + Math.sin(gone * Math.PI) * 0.6, 0.3);
  }

  // ---------------------------------------------------------------- Hostinec Šulík's sausage cart

  private buildCart() {
    const at = courseAt(...CART_SPOT, COURSE.bend, COURSE.home);
    const side = 1;
    const group = new Group();
    const point = sledCourse.coord(at, side * (sledCourse.halfWidth(at) + 1.7));
    group.position.copy(point.position);
    group.rotation.y = point.yaw + (side * Math.PI) / 2;
    // A wooden cart on two wheels, a grill with sausages, an umbrella and the pub's sign.
    box(group, 0x8a5a33, 0, 0.75, 0, 1.6, 0.6, 0.8);
    box(group, 0x5d3a20, 0, 1.07, 0, 1.7, 0.05, 0.9);
    for (const s of [-1, 1]) {
      const wheel = drum(group, 0x3b2a1c, s * 0.62, 0.36, 0.45, 0.34, 0.08);
      wheel.rotation.x = Math.PI / 2;
    }
    box(group, 0x2b2b2e, 0, 1.13, 0.05, 1.1, 0.06, 0.55);
    for (let i = 0; i < 6; i++) {
      const link = oval(group, 0xa8432f, -0.42 + i * 0.17, 1.19, 0.05, 0.035, 0.035, 0.2);
      link.rotation.x = Math.PI / 2;
    }
    rod(group, 0x6d6d6d, [0, 1.1, -0.3], [0, 2.4, -0.3], 0.025);
    const shade = drum(group, 0xd23b3b, 0, 2.45, -0.3, 1.1, 0.12, true);
    shade.scale.y = 0.35;
    const sign = box(group, signMaterial('Hostinec Šulík · klobásky'), 0, 1.6, -0.42, 1.5, 0.38, 0.03);
    sign.rotation.y = Math.PI;
    const man = villager(0xf1efe8, 0x34383e, 0xffffff, 1);
    man.group.position.set(0.25, 0, -0.75);
    man.group.rotation.y = 0;
    group.add(man.group);
    group.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = true;
    });
    this.group.add(group);
    return { group, vendor: man.group, at, side };
  }

  // ---------------------------------------------------------------- The sister at the finish, with a star

  private placeSister() {
    if (!this.host.sister) return;
    let model: Sister;
    try {
      model = this.host.sister();
    } catch (error) {
      console.warn('Sestru sa nepodarilo pripraviť.', error);
      return;
    }
    const at = COURSE.home + 2.5;
    const point = sledCourse.coord(at, sledCourse.halfWidth(at) + 0.7);
    model.position.copy(point.position);
    // Facing the sleds coming home.
    model.rotation.y = point.yaw + Math.PI - 0.5;
    this.group.add(model);
    const bone = (name: string) => model.getObjectByName(name) as Bone | undefined;
    const upper = bone('RightUpperArm'),
      lower = bone('RightLowerArm'),
      hand = bone('RightHand');
    const star = christmasStar();
    this.group.add(star);
    const fingers = bone('RightMiddle1')?.position.clone().normalize() ?? new Vector3(0, 1, 0);
    this.sister = { model, arm: upper && lower && hand ? { upper, lower, hand, fingers } : null, star };
  }

  private updateSister(dt: number) {
    const sister = this.sister;
    if (!sister) return;
    const { model, arm, star } = sister;
    model.pose(dt);
    // The star held high, waving.
    const wave = Math.sin(this.time * 2.2) * 0.12;
    const wrist = model.localToWorld(new Vector3(-0.3 + wave, 1.95, 0.18));
    if (arm) {
      model.updateMatrixWorld(true);
      aimArm(arm, wrist, model.localToWorld(new Vector3(-0.7, 1.3, -0.3)));
      model.updateMatrixWorld(true);
      arm.hand.getWorldPosition(star.position);
    } else {
      star.position.copy(wrist);
    }
    star.rotation.y = model.rotation.y + Math.sin(this.time * 1.4) * 0.4;
    const finished = this.teams.find((team) => team.racer.kart.finished);
    if (finished && !this.sisterSaid) {
      this.sisterSaid = true;
      this.world.sayAt(model, 'Kto vyhral? ⭐', 3, 1.95);
    }
  }

  dispose() {
    this.village.dispose();
    for (const team of this.teams) {
      team.hud?.dispose();
      team.team?.dispose();
      if (team.racer.kart instanceof SledPhysics) team.racer.kart.drive = null;
    }
    this.group.removeFromParent();
  }
}

const dogName = (id: DogId) => ({ raya: 'Raya', ela: 'Ela', penny: 'Penny' })[id];

/** Lane of world (x, z) at `at` on the course: its offset along the road's side vector. */
function laneOf(at: number, x: number, z: number) {
  const c = sledCourse.coord(at);
  return (x - c.position.x) * c.side.x + (z - c.position.z) * c.side.z;
}

/** A sausage on a paper plate, for the road. */
function sausage() {
  const g = new Group();
  drum(g, 0xf4f1ea, 0, 0, 0, 0.2, 0.02);
  const link = oval(g, 0xb2472f, 0, 0.06, 0, 0.05, 0.05, 0.19);
  link.rotation.y = 0.3;
  rod(g, 0xe8c33a, [-0.03, 0.105, -0.1], [0.04, 0.105, 0.1], 0.008);
  g.scale.setScalar(1.6);
  g.traverse((node) => {
    if (node instanceof Mesh) node.castShadow = true;
  });
  return g;
}

/** A golden five-pointed Christmas star on a short stick. */
function christmasStar() {
  const g = new Group();
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.07 : 0.17;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  geometry.translate(0, 0, -0.02);
  const gold = new MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffb300, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.35 });
  const star = new Mesh(geometry, gold);
  star.position.y = 0.42;
  g.add(star);
  rod(g, 0x8a5a33, [0, 0, 0], [0, 0.3, 0], 0.012);
  return g;
}

/** The team's stamina (a bone), its fire and the hitching game, in the player's half of the screen. */
class TeamHud {
  private readonly node: HTMLElement;
  private readonly stamina: HTMLElement;
  private readonly hype: HTMLElement;
  private readonly status: HTMLElement;
  private readonly hitch: HTMLElement;
  private readonly hitchDogs: HTMLElement;
  private beat = 0;

  static attach(root: HTMLElement, racer: Racer, drive: TeamDrive) {
    const half = root.querySelector<HTMLElement>(`.vs-half.vs-player-${racer.index}`);
    return half ? new TeamHud(half, racer, drive) : null;
  }

  private constructor(
    half: HTMLElement,
    racer: Racer,
    private readonly drive: TeamDrive,
  ) {
    this.node = el('div', 'dt-team', half);
    this.node.hidden = true;
    el('div', 'dt-name', this.node, personalities[drive.lead].team);
    const meter = el('div', 'dt-meter dt-stamina', this.node);
    el('span', 'dt-bone', meter, '🦴');
    this.stamina = el('i', '', el('div', 'dt-bar', meter));
    const fire = el('div', 'dt-meter dt-fire', this.node);
    el('span', 'dt-bone', fire, '🔥');
    this.hype = el('i', '', el('div', 'dt-bar', fire));
    this.status = el('div', 'dt-status', this.node);
    const keys = racer.device === 'keyboard' ? '↑ Hija! do rytmu · ←→ zatáčanie · ↓ pomalšie' : 'A Hija! do rytmu · páčka zatáčanie';
    el('div', 'dt-keys', this.node, keys);
    this.hitch = el('div', 'dt-hitch', half);
    this.hitch.hidden = true;
    el('div', 'dt-hitch-title', this.hitch, 'Zapriahni psy!');
    this.hitchDogs = el('div', 'dt-hitch-dogs', this.hitch);
    el('div', 'dt-hitch-keys', this.hitch, racer.device === 'keyboard' ? '← → ← → alebo ťukaj ↑' : 'páčka ← → ← → alebo ťukaj A');
  }

  update(dt: number) {
    const drive = this.drive;
    this.hitch.hidden = drive.phase !== 'hitching';
    if (!this.hitch.hidden) {
      const caught = Math.floor(drive.hitched);
      this.hitchDogs.textContent = Array.from({ length: 4 }, (_, i) => (i < caught ? '🐕' : '·')).join(' ');
    }
    this.node.hidden = !drive.hitchedUp;
    if (this.node.hidden) return;
    this.stamina.style.width = `${Math.round(drive.stamina * 100)}%`;
    this.node.classList.toggle('dt-tired', drive.tired);
    this.hype.style.width = `${Math.round(drive.hype * 100)}%`;
    // A beat to „Hija!“ to: the dot pulses at the rhythm's middle.
    this.beat = (this.beat + dt / ((RHYTHM[0] + RHYTHM[1]) / 2)) % 1;
    this.node.style.setProperty('--beat', String(1 - this.beat));
    const status = drive.phase === 'done'
      ? 'V cieli! Psy si ľahli do snehu.'
      : drive.tired
        ? 'Psy nevládzu 👅 – nechaj ich vydýchnuť'
        : drive.stopped > 0
          ? 'Psy zastali! 😤'
          : drive.bells > 0
            ? 'Bim-bam! Psy cválajú 🔔'
            : drive.tangle > 0
              ? 'Psie klbko! 🌀'
              : drive.harry > 0
                ? 'Harry fandí: dvojité Hija! 🎉'
                : drive.pug > 0
                  ? 'Mopslík nestíha 🐶'
                  : drive.frenzy > 0
                    ? 'Klobáskové šialenstvo! 🌭'
                    : drive.sinceHija < 0.6
                      ? drive.rhythm ? 'Hija! 🎵 v rytme' : 'Hija!'
                      : `🌭 ${drive.sausages}`;
    if (this.status.textContent !== status) this.status.textContent = status;
  }

  dispose() {
    this.node.remove();
    this.hitch.remove();
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}
