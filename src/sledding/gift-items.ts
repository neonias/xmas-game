import { Group, MathUtils, type Object3D } from 'three';
import type { BotSenses } from '../versus/bot';
import type { RacerInput } from '../versus/devices';
import type { Danger, Entity, RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import { snowballMesh } from '../versus/weapons/art';
import { Trap } from '../versus/weapons/projectiles';
import { snowball } from '../versus/weapons/snowball';
import type { WeaponDef } from '../versus/weapons/weapon';
import { butterMesh, noteMesh } from './gift-art';
import './gifts.css';
import { SledPhysics, SPIN_TIME } from './sled-physics';
import { awardStyle } from './style';

// What comes out of the Christmas presents on the sled course (./gifts.ts): butter from the shop, a snowball
// that grows as it rolls, carol singers who turn the rival's steering round, and three plain snowballs.

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

/** A speech bubble over the racer, now and then not at all (so it does not get old). */
function line(world: RaceWorld, racer: Racer, lines: readonly string[], seconds = 2.2) {
  world.say(racer, pick(lines), seconds);
}

// ---------------------------------------------------------------- Maslo z Kauflandu

const BUTTER_USE = ['Maslo z Kauflandu, dnes v akcii!', 'Kto si namaže, ten ide!', 'Teplé maslo, studená cesta!'];
const BUTTER_HIT = ['Kto tu namastil cestu?!', 'Mám maslové sane!', 'Voňá to ako rožok… a točím sa!', 'To nebol ľad, to bolo MASLO!'];

/** A slab of butter dropped behind: whoever runs over it slides aside and spins round. */
export const butter: WeaponDef = {
  id: 'gift-butter',
  name: 'Maslo z Kauflandu',
  icon: 'gf-butter',
  tier: 'box',
  charges: 1,
  botWants: (_owner, _rival, gap, across) => gap < -3 && gap > -24 && across < 1.4,
  fire(owner, world) {
    const kart = owner.kart;
    if (kart.airborne) return false;
    world.spawn(
      new Trap({
        owner,
        world,
        mesh: butterMesh(),
        at: kart.at - kart.sign * 2.6,
        lane: kart.lane,
        life: 25,
        halfWidth: 0.95,
        halfLength: 0.75,
        trigger(target) {
          const push = Math.sign(target.kart.lane - kart.lane || Math.random() - 0.5) || 1;
          if (!target.kart.applySlick(push * 1.25)) return false;
          target.slicked++;
          // The sled turns round once on the butter, as on the ice by the Kasans'.
          if (target.kart instanceof SledPhysics && target.kart.spin === 0) target.kart.spin = SPIN_TIME;
          world.sound('splat', target);
          line(world, target, BUTTER_HIT);
          awardStyle(owner.index, 10, 'Maslový šmyk!');
          return true;
        },
      }),
    );
    world.sound('splat', owner);
    line(world, owner, BUTTER_USE, 1.8);
    return true;
  },
};

// ---------------------------------------------------------------- Snehová koule

const BALL_USE = ['Snehová koule, valí sa!', 'Pozor, lavína na objednávku!', 'Guľa ide, uhnite!'];
const BALL_HIT = ['Mám sneh aj v ušiach!', 'Pfff… brrr… kto to bol?!', 'Som snehuliak. Doslova.', 'Prečo vždy ja?!'];
const START_RADIUS = 0.32;
const END_RADIUS = 1.3;
/** Metres of rolling to grow from the start to the end size. */
const GROW = 70;
const RANGE = 170;

/** The ball rolling along the road ahead: it picks up snow, steers gently for the rival and breaks on things. */
class RollingSnowball implements Entity {
  private readonly mesh = new Group();
  private readonly ball: Group;
  private at: number;
  private lane: number;
  private speed: number;
  private travelled = 0;
  private checking = false;
  private readonly sign: number;

  constructor(
    private readonly owner: Racer,
    private readonly world: RaceWorld,
  ) {
    const kart = owner.kart;
    this.sign = kart.sign;
    this.at = kart.at + kart.sign * 2.4;
    this.lane = kart.lane;
    this.speed = Math.max(18, kart.speed + 11);
    this.ball = snowballMesh(1);
    this.mesh.add(this.ball);
    world.effects.add(this.mesh);
    this.place();
  }

  private get radius() {
    return MathUtils.lerp(START_RADIUS, END_RADIUS, MathUtils.smoothstep(this.travelled, 0, GROW));
  }

  private place() {
    const r = this.radius;
    const point = this.world.track.route.coord(this.at, this.lane, r * 0.92);
    this.mesh.position.copy(point.position);
    this.mesh.rotation.y = point.yaw + (this.sign < 0 ? Math.PI : 0);
    this.ball.scale.setScalar(r);
  }

  update(dt: number) {
    const { world, owner } = this;
    const route = world.track.route;
    // Faster down the hill, slower on the flat.
    const downhill = -route.grade(this.at) * this.sign;
    this.speed = MathUtils.clamp(this.speed + (downhill * 6 - 0.8) * dt, 9, 40);
    const step = this.speed * dt;
    this.at += this.sign * step;
    this.travelled += step;
    const r = this.radius;
    this.ball.rotation.x += (step / r) * 1.0;

    const rivals = world.racers.filter((racer) => racer !== owner && !racer.kart.finished);
    const progress = (this.at - world.track.start) * this.sign;
    // A gentle pull towards the nearest rival ahead.
    const target = rivals
      .filter((racer) => racer.kart.progress > progress - 0.5)
      .sort((a, b) => a.kart.progress - b.kart.progress)[0];
    if (target) this.lane += MathUtils.clamp(target.kart.lane - this.lane, -1.1 * dt, 1.1 * dt);

    for (const rival of rivals) {
      const kart = rival.kart;
      if (
        Math.abs(kart.at - this.at) < r + 0.9 + step &&
        Math.abs(kart.lane - this.lane) < rival.halfWidth + r * 0.85 &&
        kart.height < r * 1.8 + 0.2
      ) {
        if (rival.hit(1.6 + r * 0.9, owner)) {
          world.sound('hit', rival);
          world.screen(rival, 'snow', 2.2);
          line(world, rival, BALL_HIT);
          awardStyle(owner.index, Math.round(8 + r * 8), r > 1 ? 'Snehový valec!' : 'Koulou do tváre!');
        }
        this.burst();
        return false;
      }
    }
    // Into the stream at the bridge, against the fence at the roadside, or into a snowman, a cow, a hedge.
    const half = route.halfWidth(this.at);
    const inStream = route.moats.some((moat) => Math.abs(this.at - moat.at) < moat.gap / 2);
    const atFence = Math.abs(this.lane) + r * 0.7 > half + 0.35;
    if (inStream || atFence || this.blocked(rivals[0], r)) {
      this.burst();
      return false;
    }
    if (this.travelled > RANGE || this.at < 0 || this.at > route.length) {
      this.burst();
      return false;
    }
    this.place();
    return true;
  }

  /** Something solid on the road ahead of it (what the computer driver steers round, bar slicks and ice). */
  private blocked(rival: Racer | undefined, r: number) {
    const senses = this.world as Partial<BotSenses>;
    if (!rival || !senses.dangers) return false;
    // Its own danger (and any other rolling ball's) is not something to break on.
    this.checking = true;
    const dangers = senses.dangers(rival);
    this.checking = false;
    return dangers
      .some(
        (danger) =>
          danger.halfAcross < 0.95 &&
          danger.halfAlong >= 1.5 &&
          Math.abs(danger.at - this.at) < danger.halfAlong * 0.6 + r &&
          Math.abs(danger.lane - this.lane) < danger.halfAcross + r * 0.6,
      );
  }

  private burst() {
    this.world.spawn(new SnowPuff(this.world, this.mesh.position.clone(), this.radius));
    this.world.sound('splat', this.owner);
  }

  danger(racer: Racer): Danger | null {
    if (racer === this.owner || this.checking) return null;
    const r = this.radius;
    return { at: this.at + this.sign * 3, lane: this.lane, halfAlong: r + 4, halfAcross: r };
  }

  dispose() {
    this.mesh.removeFromParent();
  }
}

/** The ball falling apart: chunks of snow flying out and settling. */
class SnowPuff implements Entity {
  private readonly group = new Group();
  private readonly chunks: { mesh: Object3D; vx: number; vy: number; vz: number }[] = [];
  private age = 0;

  constructor(world: RaceWorld, at: { x: number; y: number; z: number }, radius: number) {
    this.group.position.set(at.x, at.y, at.z);
    for (let i = 0; i < 10; i++) {
      const mesh = snowballMesh(radius * (0.18 + Math.random() * 0.2));
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const out = 2 + Math.random() * 3 * radius;
      this.chunks.push({ mesh, vx: Math.cos(a) * out, vy: 2 + Math.random() * 3, vz: Math.sin(a) * out });
      this.group.add(mesh);
    }
    world.effects.add(this.group);
  }

  update(dt: number) {
    this.age += dt;
    for (const chunk of this.chunks) {
      chunk.vy -= 12 * dt;
      chunk.mesh.position.x += chunk.vx * dt;
      chunk.mesh.position.y = Math.max(-0.5, chunk.mesh.position.y + chunk.vy * dt);
      chunk.mesh.position.z += chunk.vz * dt;
      chunk.mesh.scale.setScalar(Math.max(0.01, 1 - this.age / 0.9));
    }
    return this.age < 0.9;
  }

  dispose() {
    this.group.removeFromParent();
  }
}

/** Rolled ahead along the road; it grows as it goes and flattens the first rival it reaches. */
export const rollingBall: WeaponDef = {
  id: 'gift-snowball',
  name: 'Snehová koule',
  icon: 'gf-rollball',
  tier: 'box',
  charges: 1,
  botWants: (_owner, _rival, gap) => gap > 6 && gap < 75,
  fire(owner, world) {
    if (owner.kart.airborne) return false;
    world.spawn(new RollingSnowball(owner, world));
    owner.throwAnimation();
    world.sound('throw', owner);
    line(world, owner, BALL_USE, 1.8);
    return true;
  },
};

// ---------------------------------------------------------------- Koledníci

export const CAROL_TIME = 3;
const CAROL_USE = ['My tri králi ideme k vám…', 'Koledníci idú, koledu nesú!', 'Daj Boh šťastia tejto zemi…'];
const CAROL_HIT = ['Ja nechcem koledovať, ja chcem zatáčať!', 'Prečo idem doľava, keď chcem doprava?!', 'Tichá noc, ale moje sane nie!'];

/** Until when (race clock) each racer's steering is reversed. */
const reversed = new WeakMap<Racer, number>();

/** The rider's input, with left and right swapped while the carol singers sing to them. */
export function steeringFor(racer: Racer, input: RacerInput): RacerInput {
  const until = reversed.get(racer);
  if (until === undefined || !racer.world || racer.world.clock >= until) return input;
  return { ...input, steer: -input.steer };
}

/** Music notes dancing round the sung-to racer's head, and the warning in their half of the screen. */
class CarolSong implements Entity {
  private readonly notes = new Group();
  private readonly warning: HTMLElement | null;
  private age = 0;

  constructor(private readonly target: Racer) {
    for (let i = 0; i < 6; i++) {
      const note = noteMesh(i % 2 === 1, i % 3 === 0);
      note.userData.phase = (i / 6) * Math.PI * 2;
      this.notes.add(note);
    }
    this.notes.position.y = 2.15;
    target.rig.group.add(this.notes);
    const half = document.querySelector<HTMLElement>(`.vs-half.vs-player-${target.index}`);
    this.warning = target.isBot || !half ? null : document.createElement('div');
    if (this.warning && half) {
      this.warning.className = 'gift-warning';
      this.warning.innerHTML = '<b>🎶 Koledníci!</b><span>Zatáčanie naopak!</span>';
      half.append(this.warning);
    }
  }

  update(dt: number) {
    this.age += dt;
    const fade = Math.min(1, this.age / 0.3, (CAROL_TIME - this.age) / 0.4);
    for (const note of this.notes.children) {
      const a = note.userData.phase + this.age * 2.4;
      note.position.set(Math.cos(a) * 0.65, Math.sin(this.age * 5 + note.userData.phase) * 0.15 + (note.userData.phase % 1) * 0.25, Math.sin(a) * 0.65);
      note.rotation.y = -a + Math.PI / 2;
      note.scale.setScalar(Math.max(0.01, fade) * 0.85);
    }
    return this.age < CAROL_TIME;
  }

  dispose() {
    this.notes.removeFromParent();
    this.warning?.remove();
  }
}

/** The carol singers sing at the nearest rival ahead (or behind, if no one is ahead): their steering turns round. */
export const carols: WeaponDef = {
  id: 'gift-carols',
  name: 'Koledníci',
  icon: 'gf-carols',
  tier: 'box',
  charges: 1,
  botWants: (_owner, _rival, gap) => gap > -25 && gap < 60,
  fire(owner, world) {
    const rivals = world.racers.filter((racer) => racer !== owner && !racer.kart.finished);
    const ahead = rivals.filter((racer) => racer.kart.progress > owner.kart.progress);
    const target = (ahead.length ? ahead : rivals).sort(
      (a, b) => Math.abs(a.kart.progress - owner.kart.progress) - Math.abs(b.kart.progress - owner.kart.progress),
    )[0];
    if (!target) return false;
    world.sound('carols', owner);
    line(world, owner, CAROL_USE, 2);
    if (target.kart.immune > 0) {
      world.say(target, 'La-la-la, nepočujem!', 1.6);
      return true;
    }
    reversed.set(target, world.clock + CAROL_TIME);
    world.spawn(new CarolSong(target));
    if (target.index !== owner.index) world.sound('carols', target);
    line(world, target, CAROL_HIT, 2.4);
    awardStyle(owner.index, 8, 'Koleda!');
    return true;
  },
};

// ---------------------------------------------------------------- Plain snowballs

/** The common present: three plain snowballs, thrown one by one. */
export const snowballs: WeaponDef = {
  id: 'gift-snowballs',
  name: 'Tri snehové gule',
  icon: 'gf-snowballs',
  tier: 'box',
  charges: 3,
  botWants: (_owner, _rival, gap, across) => gap > 5 && gap < 40 && across < 0.7,
  fire: (owner, world) => snowball.fire(owner, world),
};

export const giftItems = [snowballs, butter, rollingBall, carols] as const;

/** Chances of each present for the leader (0) and for the last (1): the ones behind get the meaner ones. */
const WEIGHTS: Record<string, [leader: number, last: number]> = {
  'gift-snowballs': [45, 10],
  'gift-butter': [45, 15],
  'gift-snowball': [5, 40],
  'gift-carols': [5, 35],
};

/** A present for `racer`, weighted by their place in the race. */
export function pickGift(racer: Racer, world: RaceWorld): WeaponDef {
  const count = world.racers.length;
  const behind = count > 1 ? (racer.place - 1) / (count - 1) : 0.5;
  const weights = giftItems.map((item) => {
    const [leader, last] = WEIGHTS[item.id];
    return MathUtils.lerp(leader, last, behind);
  });
  let roll = Math.random() * weights.reduce((sum, w) => sum + w, 0);
  for (const [i, item] of giftItems.entries()) {
    roll -= weights[i];
    if (roll <= 0) return item;
  }
  return giftItems[0];
}
