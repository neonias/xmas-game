import { Color, FogExp2, Group, MathUtils, Mesh, Object3D, Scene, ShaderMaterial, Vector3 } from 'three';
import { drum, oval, rod } from '../art';
import { Hippo } from '../hippo';
import { icePatch, snowman } from '../winter-art';
import type { Danger, Entity, RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import { trackSign } from '../versus/tracks';
import { snowballMesh } from '../versus/weapons/art';
import { forkSign, hedge, hedgeHole, lampGlow, mogul, shovel, snowHump, snowmanRemains, SnowPuffs, villager } from './hill-art';
import { SledPhysics, SPIN_TIME } from './sled-physics';
import { SLED_HILL } from './sled-track';
import { sledOf } from './specials';

/**
 * The obstacles and twists of the downhill run of "Sánkovačka z kopca" (SANKOVACKA_PLAN.md, „Zjazd z kopca“):
 * grandmother's false start, the hedge with a hole, the fork, the children's snowmen and snowballs, the ice by
 * the Kasans', the neighbour's shovel, the hump under the Brestovskýs with its somersault, Gabina sliding on
 * her belly and, now and then, a blizzard.
 *
 * Everything is placed by WORLD position (x, z) and found on the track's route when the race starts, so it
 * stays where it is in the village whatever route the sled track runs on; anything the route does not pass
 * any more is left out.
 */

/** Where things are in the village (world x, z); the comments give the egg route distance at the time of writing. */
const SPOTS = {
  /** Grandmother's hedge, just below her gate (egg route ≈704). */
  hedge: [-93.3, 485.6],
  /** The children's snowmen in front of the Mičians' (≈661, 655, 649). */
  snowmen: [
    [-50.7, 491.3],
    [-44.7, 491.6],
    [-38.7, 491.5],
  ],
  /** The children on the verge by house no. 101 (≈640). */
  kids: [-29.8, 490.0],
  kidsHouse: [-21.86, 506.37],
  /** The fork (≈577) and the end of the bumpy short way (≈549). */
  fork: [5.0, 440.7],
  forkEnd: [-0.05, 413.5],
  /** Ice by the Kasans' (house no. 110, ≈543 and ≈536). */
  ice: [
    [0.2, 407.2],
    [1.1, 400.3],
  ],
  kasans: [-16.68, 408.22],
  /** The Kasans' neighbour shovelling his drive (≈516), by house no. 111. */
  shoveller: [6.4, 381.1],
  neighbour: [-18.97, 379.4],
  /** The hump below the Brestovskýs (house no. 96, ≈489). */
  hump: [16.7, 356.1],
  /** Gabina joins the race at about the fork's foot (≈566) and ends up grazing by the road (route's `hippoSpot`). */
  gabinaStart: [3.4, 429.8],
  gabinaRest: [42.6, 281.3],
} as const;

type XZ = readonly [number, number];

/** How far off the route a spot may be (metres) and still count as on it. */
const ON_ROUTE = 8;
const TAU = Math.PI * 2;
/** The children's snowballs: seconds in the air. */
const BALL_TIME = 0.55;

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

/** One snowball from a child's hand towards where a sled will be. */
type Ball = { mesh: Object3D; from: Vector3; target: Racer; at: number; lane: number; t: number };

/** A danger the computer driver steers around, as a race entity. */
class Watch implements Entity {
  alive = true;
  constructor(readonly danger: (racer: Racer) => Danger | null) {}
  update() {
    return this.alive;
  }
  dispose() {
    this.alive = false;
  }
}

export class HillObstacles {
  readonly group = new Group();
  private readonly route;
  private readonly sign: number;
  private readonly lo: number;
  private readonly hi: number;
  private readonly puffs = new SnowPuffs();
  private readonly watches: Watch[] = [];
  private time = -10;
  private readonly racers: readonly Racer[];

  constructor(
    private readonly world: RaceWorld,
    private readonly grandmother: Object3D,
  ) {
    const track = world.track;
    this.route = track.route;
    this.sign = trackSign(track);
    // Only the hill: from grandmother's gate to the meadow where the dogs are hitched (the village has its own twists).
    this.lo = Math.min(SLED_HILL.start, SLED_HILL.finish);
    this.hi = Math.max(SLED_HILL.start, SLED_HILL.finish);
    this.racers = world.racers;
    this.group.add(this.puffs.mesh);
    this.setupStart();
    this.setupHedge();
    this.setupSnowmen();
    this.setupFork();
    this.setupIce();
    this.setupShoveller();
    this.setupHump();
    this.setupGabina();
    this.setupBlizzard();
  }

  // ---------------------------------------------------------------- Helpers

  /** The spot's distance along the route, or null if the route does not pass it. */
  private find([x, z]: XZ) {
    const at = this.route.distanceOf(x, z, this.lo, this.hi);
    const point = this.route.coord(at).position;
    return Math.hypot(point.x - x, point.z - z) < ON_ROUTE ? at : null;
  }

  /** Which side of the road (in lane terms, ±1) the point (x, z) lies on at `at`. */
  private sideOf(at: number, [x, z]: XZ) {
    const c = this.route.coord(at);
    return Math.sign((x - c.position.x) * c.side.x + (z - c.position.z) * c.side.z) || 1;
  }

  /** A lane `across` metres to the left (+) or right (−) of the direction of the run. */
  private left(across: number) {
    return this.sign * across;
  }

  /** Puts `object` on the road at (`at`, `lane`), facing the direction of the run (its +Z downhill). */
  private put(object: Object3D, at: number, lane: number, lift = 0, turn = 0) {
    const point = this.route.coord(at, lane, lift);
    object.position.copy(point.position);
    object.rotation.y = point.yaw + (this.sign < 0 ? Math.PI : 0) + turn;
    this.group.add(object);
    return object;
  }

  /** Turns `object` (upright, its +Z forward) to look at the road at (`at`, `lane`). */
  private face(object: Object3D, at: number, lane: number) {
    const target = this.route.coord(at, lane).position;
    object.lookAt(target.setY(object.position.y));
  }

  /** Metres from the racer to `at`, positive when `at` is still ahead. */
  private ahead(racer: Racer, at: number) {
    return (at - racer.kart.at) * this.sign;
  }

  private watch(danger: (racer: Racer) => Danger | null) {
    const entity = new Watch(danger);
    this.watches.push(entity);
    this.world.spawn(entity);
  }

  private heavy(racer: Racer) {
    return (racer.sled?.stats.weight ?? 3) >= 5;
  }

  private readonly updates: ((dt: number) => void)[] = [];

  update(dt: number, time: number) {
    this.time = time;
    for (const update of this.updates) update(dt);
    this.puffs.update(dt);
  }

  dispose() {
    for (const watch of this.watches) watch.alive = false;
    this.restoreSky?.();
    this.puffs.dispose();
    this.group.removeFromParent();
  }

  // ---------------------------------------------------------------- 1. Grandmother's start

  /**
   * Grandmother holds a cord across the road until „Teraz!“. Whoever kicks off before it is pulled back by the
   * cord, held for a moment and told off: „Kto skôr vyštartuje, nedostane koláč!“
   */
  private setupStart() {
    const track = this.world.track;
    const halfWidth = this.route.halfWidth(track.start);
    const cordAt = track.start + this.sign * 1.5;
    const cord = new Group();
    const a = this.route.coord(cordAt, -halfWidth + 0.15, 0.55).position;
    const b = this.route.coord(cordAt, halfWidth - 0.15, 0.55).position;
    for (const end of [a, b]) {
      const post = new Group();
      post.position.copy(end).setY(end.y - 0.55);
      drum(post, 0x6b4a2f, 0, 0.35, 0, 0.05, 0.7);
      oval(post, 0xf3f6fb, 0, 0.72, 0, 0.07, 0.04, 0.07);
      cord.add(post);
    }
    const line = new Group();
    rod(line, 0xc8312c, [a.x, a.y, a.z], [b.x, b.y, b.z], 0.018);
    for (let i = 1; i < 6; i++) {
      // Little flags on the cord.
      const p = a.clone().lerp(b, i / 6);
      const flag = oval(line, i % 2 ? 0xf2c230 : 0x2f8a4a, p.x, p.y - 0.08, p.z, 0.06, 0.09, 0.012);
      flag.rotation.y = this.route.coord(cordAt).yaw;
    }
    cord.add(line);
    this.group.add(cord);

    const early = new Set<Racer>();
    // Now and then a computer racer cannot wait either.
    const eagerBot = Math.random() < 0.3 ? pick(this.racers.filter((racer) => racer.isBot)) : undefined;
    const eagerAt = -0.4 - Math.random() * 1.2;
    let warned = false,
      penalised = false,
      scolded = false;
    this.updates.push((dt) => {
      const time = this.time;
      if (time < 0) {
        line.position.y = Math.sin(time * 9) * 0.01;
        for (const racer of this.racers) {
          const sled = sledOf(racer);
          const pushing = racer === eagerBot ? time > eagerAt : !racer.isBot && !!sled?.rawInput.throttle;
          if (time > -2.2 && pushing && !early.has(racer)) {
            early.add(racer);
            racer.rig.shake = 0.3;
            line.position.y = -0.05;
            if (!warned) {
              warned = true;
              this.world.sayAt(this.grandmother, 'Ešte nie! Držím šnúru!', 1.2, 1.75);
            }
          }
        }
        return;
      }
      // The cord drops into the snow.
      line.position.y = MathUtils.damp(line.position.y, -0.52, 6, dt);
      if (!penalised) {
        penalised = true;
        for (const racer of early) {
          const kart = racer.kart;
          kart.warpTo(kart.at - this.sign * 1.4, kart.lane);
          kart.hold(1.1);
          racer.rig.shake = 0.5;
          racer.snapCamera = true;
          this.world.say(racer, 'Jaj, šnúra!', 1.1);
          this.world.sound('denied', racer);
        }
      }
      if (early.size > 0 && !scolded && time > 1.3) {
        scolded = true;
        this.world.sayAt(this.grandmother, 'Kto skôr vyštartuje, nedostane koláč!', 2.4, 1.75);
      }
      if (time > 4) cord.visible = false;
    });
  }

  // ---------------------------------------------------------------- 2. The hedge with a hole

  /**
   * Below grandmother's gate her hedge grows half across the road. Round it on the open side, or straight
   * through the hole in it: quicker, but now and then the sled sticks in the twigs.
   */
  private setupHedge() {
    const at = this.find(SPOTS.hedge);
    if (at === null) return;
    const halfWidth = this.route.halfWidth(at);
    const depth = 1.4;
    // Across the run (+ left): the hedge fills the right side from just right of the middle to the verge.
    const inner = -0.35,
      outer = -halfWidth - 0.6;
    const hole = { centre: -2.1, half: 0.62 };
    const pieces = [
      [inner, hole.centre + hole.half],
      [hole.centre - hole.half, outer],
    ] as const;
    for (const [i, [from, to]] of pieces.entries()) {
      const piece = hedge(Math.abs(from - to), depth, i + 2);
      this.put(piece, at, this.left((from + to) / 2));
    }
    this.put(hedgeHole(hole.half * 2, depth), at, this.left(hole.centre));
    for (const [from, to] of pieces) {
      this.watch(() => ({ at, lane: this.left((from + to) / 2), halfAlong: 2, halfAcross: Math.abs(from - to) / 2 }));
    }
    const done = new Set<Racer>();
    const stuck = new Map<Racer, number>();
    this.updates.push(() => {
      for (const racer of this.racers) {
        const kart = racer.kart;
        if (done.has(racer) || Math.abs(kart.at - at) > depth / 2 + 0.5) continue;
        done.add(racer);
        const across = kart.lane * this.sign;
        if (across > inner + racer.halfWidth) continue;
        const centre = this.route.coord(at, kart.lane, 0.6).position;
        if (Math.abs(across - hole.centre) + racer.halfWidth < hole.half + 0.12) {
          this.puffs.burst(centre, new Vector3(0, 1.2, 0), 10, 2.2, 0.06);
          if (Math.random() < 0.35) {
            // Stuck in the twigs.
            kart.hold(1.2);
            racer.rig.shake = 0.6;
            stuck.set(racer, this.time);
            this.world.say(racer, 'Zasekol som sa v plote! 🌿', 1.6);
            this.world.sound('splat', racer);
          } else {
            kart.addBoost(1.06, 1.2);
            this.world.say(racer, 'Skratka cez plot! 😎', 1.4);
          }
          continue;
        }
        // Into the hedge itself: it stops the sled and pushes it back towards the open side.
        if (kart.immune > 0) continue;
        kart.speed = Math.min(kart.speed, 1);
        kart.lane = kart.clampLane(at, this.left(inner + racer.halfWidth + 0.1));
        kart.recovery = 0.8;
        kart.stunned = Math.max(kart.stunned, 0.5);
        racer.rig.shake = 0.6;
        racer.crashes++;
        this.puffs.burst(centre, new Vector3(0, 1.5, 0), 16, 2.5, 0.07);
        this.world.sound('hit', racer);
        this.world.say(racer, pick(['Au! Babkin plot!', 'Pichľavé!', 'Kto tu zasadil ten plot?!']), 1.5);
      }
    });
  }

  // ---------------------------------------------------------------- 3. The fork

  /**
   * At the fork the road splits for a stretch: the left way is shorter but full of small bumps (little jumps),
   * the right one smooth. Whoever rides the bumpy side through gets the shortcut's head start.
   */
  private setupFork() {
    const from = this.find(SPOTS.fork);
    const to = this.find(SPOTS.forkEnd);
    if (from === null || to === null || (to - from) * this.sign < 10) return;
    const length = (to - from) * this.sign;
    const count = Math.floor(length / 4.5);
    const moguls: number[] = [];
    for (let i = 0; i < count; i++) {
      const at = from + this.sign * (2 + i * 4.5);
      moguls.push(at);
      const halfWidth = this.route.halfWidth(at);
      for (const across of [halfWidth * 0.32, halfWidth * 0.72]) {
        this.put(mogul(i), at + this.sign * (across > 1.5 ? 0.6 : 0), this.left(across));
      }
    }
    // A snowy divider down the middle and the signpost at its head.
    for (let d = 1; d < length - 1; d += 1.6) {
      const at = from + this.sign * d;
      const lump = new Group();
      oval(lump, 0xf3f6fb, 0, 0.05, 0, 0.22, 0.16 + (d % 3) * 0.03, 0.75);
      this.put(lump, at, this.left(0.05));
    }
    // The signpost stands at the head of the divider: the computer steers round it, a player may hit it.
    const post = { at: from + this.sign * 0.4, lane: this.left(0.05) };
    this.put(forkSign('← Skratka', 'Hladká →'), post.at, post.lane, 0, Math.PI);
    this.watch(() => ({ at: post.at, lane: post.lane, halfAlong: 1.2, halfAcross: 0.25 }));
    const knocked = new Set<Racer>();

    const state = new Map<Racer, { left: number; total: number; hops: Set<number> }>();
    this.updates.push(() => {
      for (const racer of this.racers) {
        const kart = racer.kart;
        if (!knocked.has(racer) && Math.abs(kart.at - post.at) < 0.5 && Math.abs(kart.lane - post.lane) < racer.halfWidth + 0.08 && kart.height < 1) {
          knocked.add(racer);
          if (kart.bump()) {
            racer.crashes++;
            racer.rig.shake = 0.6;
            this.world.sound('hit', racer);
            this.world.say(racer, pick(['Vľavo, či vpravo?!', 'Au, smerovník!']), 1.4);
          }
        }
        const d = this.ahead(racer, from) * -1;
        if (d < 0 || d > length) {
          const run = state.get(racer);
          if (run && d > length) {
            state.delete(racer);
            if (run.total > 0 && run.left / run.total > 0.7) {
              kart.addBoost(1.06, 1.5);
              this.world.say(racer, pick(['Skratka! 😎', 'Hrboľatá, ale rýchla!']), 1.4);
            }
          }
          continue;
        }
        const run = state.get(racer) ?? { left: 0, total: 0, hops: new Set<number>() };
        state.set(racer, run);
        const onLeft = kart.lane * this.sign > 0.3;
        run.total++;
        if (onLeft) run.left++;
        if (!onLeft || kart.airborne) continue;
        for (const [i, at] of moguls.entries()) {
          if (run.hops.has(i) || this.ahead(racer, at) > 0) continue;
          run.hops.add(i);
          if (kart.speed < 3) continue;
          // A little jump off each bump: hardly any speed lost, the shortcut pays for it at the end.
          kart.airborne = true;
          kart.height = 0.05;
          kart.lift = 1.6 + kart.speed * 0.06;
          kart.speed *= 1.05;
          racer.rig.shake = Math.max(racer.rig.shake, 0.15);
        }
      }
    });
  }

  // ---------------------------------------------------------------- 4. The snowmen and the children

  /**
   * The children by the Mičians' built three snowmen on the road. The heavy Rohačky smash them to bits; the
   * lighter sleds stop dead or bounce off. Then the children pelt the passing racers with snowballs.
   */
  private setupSnowmen() {
    const lanes = [-1.4, 1.5, -0.2];
    const men: { at: number; lane: number; model: Object3D; remains: Object3D; standing: boolean; hit: Set<Racer> }[] = [];
    for (const [i, spot] of SPOTS.snowmen.entries()) {
      const at = this.find(spot);
      if (at === null) continue;
      const lane = this.left(lanes[i % lanes.length]);
      const model = this.put(snowman(i + 1), at, lane, 0, (i - 1) * 0.4);
      model.traverse((node) => {
        if (node instanceof Mesh) node.castShadow = true;
      });
      const remains = this.put(snowmanRemains(i), at, lane);
      remains.visible = false;
      const man = { at, lane, model, remains, standing: true, hit: new Set<Racer>() };
      men.push(man);
      // The computer steers round them, except on the Rohačky.
      this.watch((racer) => (man.standing && !this.heavy(racer) ? { at, lane, halfAlong: 2, halfAcross: 0.5 } : null));
    }
    let angry = false;
    this.updates.push(() => {
      for (const man of men) {
        for (const racer of this.racers) {
          const kart = racer.kart;
          if (!man.standing || man.hit.has(racer) || kart.height > 0.6) continue;
          if (Math.abs(kart.at - man.at) > 0.85 || Math.abs(kart.lane - man.lane) > racer.halfWidth + 0.42) continue;
          man.hit.add(racer);
          const centre = man.model.position.clone().setY(man.model.position.y + 0.9);
          const forward = this.route.coord(man.at).tangent.multiplyScalar(this.sign);
          if (this.heavy(racer) || kart.immune > 0) {
            // Smashed.
            man.standing = false;
            man.model.visible = false;
            man.remains.visible = true;
            kart.speed *= 0.9;
            racer.rig.shake = 0.4;
            this.puffs.burst(centre, forward.multiplyScalar(Math.max(3, kart.speed * 0.7)).setY(2.5), 40, 4, 0.11, 1.3);
            this.world.sound('splat', racer);
            if (Math.random() < 0.6) this.world.say(racer, pick(['Prerazené! 💪', 'Prepáčte, deti!', 'Rohačky idú!']), 1.4);
            angry = true;
            continue;
          }
          const light = (racer.sled?.stats.weight ?? 3) <= 2;
          racer.crashes++;
          racer.rig.shake = 0.6;
          kart.recovery = 0.9;
          kart.boosting = false;
          this.puffs.burst(centre, new Vector3(0, 2, 0), 14, 2.5, 0.07);
          this.world.sound('hit', racer);
          if (light) {
            // The Lopár bounces off like a ball.
            const away = Math.sign(kart.lane - man.lane) || 1;
            kart.speed = Math.min(kart.speed, 1.2);
            kart.slide += away * 4.5;
            this.world.say(racer, pick(['Bum! Snehuliak vyhral.', 'Boing! 🏓', 'Ten má tvrdé brucho!']), 1.5);
          } else {
            kart.speed = Math.min(kart.speed, 0.6);
            kart.stunned = Math.max(kart.stunned, 0.7);
            this.world.say(racer, pick(['Au! Snehuliak má tvrdú hlavu.', 'Stoj! Snehuliak!', 'Ups, prepáč, snehuliak.']), 1.5);
          }
        }
      }
    });

    // The children.
    const kidsAt = this.find(SPOTS.kids) ?? men.at(-1)?.at;
    if (kidsAt === undefined || kidsAt === null) return;
    const kidSide = this.sideOf(kidsAt, SPOTS.kidsHouse);
    const outfits = [
      [0x2f5fb4, 0x283044, 0xc8312c],
      [0xc8312c, 0x3a3a46, 0x2f8a4a],
      [0x2f8a4a, 0x283044, 0xf2c230],
    ] as const;
    const kids = outfits.map(([coat, trousers, hat], i) => {
      const kid = villager(coat, trousers, hat, 0.6 + (i % 2) * 0.06);
      const along = kidsAt + this.sign * (i - 1) * 1.6;
      const lane = kidSide * (this.route.halfWidth(along) + 0.9 + (i % 2) * 0.5);
      this.put(kid.group, along, lane);
      this.face(kid.group, along - this.sign * 7, 0);
      return { ...kid, at: along, lane, wait: Math.random(), throwing: 0 };
    });
    // A snowball heap by the children.
    const heap = new Group();
    for (let i = 0; i < 7; i++) oval(heap, 0xf3f6fb, (i % 3) * 0.14 - 0.14, 0.08 + Math.floor(i / 3) * 0.11, (i % 2) * 0.12, 0.09, 0.09, 0.09);
    this.put(heap, kidsAt, kidSide * (this.route.halfWidth(kidsAt) + 0.5));

    const balls: Ball[] = [];
    const hits = new Map<Racer, number>();
    let shouted = false;
    this.updates.push((dt) => {
      for (const kid of kids) {
        kid.wait -= dt;
        kid.throwing = Math.max(0, kid.throwing - dt);
        kid.arm.rotation.x = kid.throwing > 0 ? -Math.sin((1 - kid.throwing / 0.4) * Math.PI) * 2.4 : MathUtils.damp(kid.arm.rotation.x, 0, 8, dt);
        kid.body.position.y = Math.abs(Math.sin(this.time * 5 + kid.at)) * 0.04;
        if (kid.wait > 0 || this.time < 0) continue;
        // The nearest racer coming past, 2–14 m up the road; a few hits each is enough, and nobody standing still.
        const target = this.racers
          .filter((racer) => {
            const d = this.ahead(racer, kid.at);
            return !racer.kart.finished && racer.kart.speed > 1.5 && (hits.get(racer) ?? 0) < 3 && d > -2 && d < 14;
          })
          .sort((a, b) => this.ahead(a, kid.at) - this.ahead(b, kid.at))[0];
        if (!target) continue;
        kid.wait = (angry ? 0.7 : 1.2) + Math.random() * 0.6;
        kid.throwing = 0.4;
        const kart = target.kart;
        const mesh = snowballMesh(0.12);
        this.group.add(mesh);
        const from = kid.group.localToWorld(new Vector3(0.2, 1.4 * kid.body.scale.x, 0.3));
        // Aimed at where the sled will be, give or take.
        balls.push({
          mesh,
          from,
          target,
          at: kart.at + this.sign * kart.speed * BALL_TIME,
          lane: kart.lane + (Math.random() - 0.5) * 0.9,
          t: 0,
        });
        this.world.sound('throw', target);
        if (!shouted && angry) {
          shouted = true;
          this.world.sayAt(kid.group, 'Náš snehuliak! Do nich! ❄️', 2, 1.3);
        } else if (!shouted && Math.random() < 0.3) {
          shouted = true;
          this.world.sayAt(kid.group, 'Guľovačka! ❄️', 1.6, 1.3);
        }
      }
      for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i];
        ball.t += dt / BALL_TIME;
        const end = this.route.coord(ball.at, ball.lane, 1);
        const p = ball.from.clone().lerp(end.position, Math.min(1, ball.t));
        p.y += Math.sin(Math.min(1, ball.t) * Math.PI) * 1.2;
        ball.mesh.position.copy(p);
        if (ball.t < 1) continue;
        balls.splice(i, 1);
        ball.mesh.removeFromParent();
        this.puffs.burst(p, new Vector3(0, 1, 0), 6, 1.5, 0.04, 0.5);
        const kart = ball.target.kart;
        if (Math.abs(kart.at - ball.at) < 1.4 && Math.abs(kart.lane - ball.lane) < ball.target.halfWidth + 0.35 && kart.immune <= 0) {
          hits.set(ball.target, (hits.get(ball.target) ?? 0) + 1);
          kart.stunned = Math.max(kart.stunned, 0.35);
          ball.target.rig.shake = Math.max(ball.target.rig.shake, 0.35);
          this.world.screen(ball.target, 'snow', 0.6);
          this.world.sound('splat', ball.target);
          if (Math.random() < 0.3) this.world.say(ball.target, pick(['Au, guľa!', 'Hej, deti!', 'Mám sneh za golierom!']), 1.2);
        }
      }
    });
  }

  // ---------------------------------------------------------------- 5. Ice by the Kasans'

  /** Two patches of ice by the Kasans': a sled that rides onto one spins round and slides aside. */
  private setupIce() {
    const pushes = [-1, 1];
    const lanes = [0.9, -0.8];
    for (const [i, spot] of SPOTS.ice.entries()) {
      const at = this.find(spot);
      if (at === null) continue;
      const patch = { at, lane: this.left(lanes[i]), length: 5, halfWidth: 1.15 };
      const model = icePatch(patch.length, patch.halfWidth, i + 7);
      this.put(model, at, patch.lane, 0.02);
      this.watch(() => ({ at, lane: patch.lane, halfAlong: patch.length / 2, halfAcross: patch.halfWidth }));
      const done = new Set<Racer>();
      this.updates.push(() => {
        for (const racer of this.racers) {
          const kart = racer.kart;
          if (Math.abs(kart.at - at) > patch.length / 2 + 3) done.delete(racer);
          if (done.has(racer) || kart.airborne || kart.height > 0.05) continue;
          if (Math.abs(kart.at - at) > patch.length / 2 || Math.abs(kart.lane - patch.lane) > patch.halfWidth) continue;
          done.add(racer);
          if (!kart.applySlick(pushes[i] * this.sign)) continue;
          const sled = kart instanceof SledPhysics ? kart : null;
          // The pirouette's spin, without its protection.
          if (sled && sled.spin === 0) sled.spin = SPIN_TIME;
          racer.rig.shake = 0.3;
          racer.slicked++;
          this.world.sound('splat', racer);
          if (Math.random() < 0.5) this.world.say(racer, pick(['Jéééj, ľad!', 'Točím sa! 🌀', 'Kasanovci, posypte to!']), 1.4);
        }
      });
    }
  }

  // ---------------------------------------------------------------- 6. The neighbour's shovel

  /** The Kasans' neighbour shovels his drive and throws the snow right across the road: whoever passes sees white. */
  private setupShoveller() {
    const at = this.find(SPOTS.shoveller);
    if (at === null) return;
    const side = this.sideOf(at, SPOTS.neighbour);
    const halfWidth = this.route.halfWidth(at);
    const man = villager(0x6b4a2f, 0x2d3340, 0x8a1f24, 1);
    const lane = side * (halfWidth + 1.3);
    this.put(man.group, at, lane);
    this.face(man.group, at, 0);
    const tool = shovel();
    man.arm.add(tool);
    tool.position.set(0.04, -0.42, 0.08);
    // His heap.
    const heap = new Group();
    oval(heap, 0xf3f6fb, 0, 0.2, 0, 0.9, 0.45, 0.7);
    this.put(heap, at - this.sign * 1.6, side * (halfWidth + 1.6));
    const across = this.route.coord(at).side.multiplyScalar(-side);
    const PERIOD = 3.4,
      SPRAY = 1.3;
    const caught = new Map<Racer, number>();
    let lastSpray = -1;
    let apologised = 0;
    this.updates.push(() => {
      const t = this.time;
      const phase = ((t % PERIOD) + PERIOD) % PERIOD;
      const spraying = t > -1 && phase < SPRAY;
      // The swing: dig, lift, throw.
      man.arm.rotation.x = spraying ? -0.4 - Math.sin((phase / SPRAY) * Math.PI) * 1.6 : -0.4 + Math.sin(phase * 3) * 0.15;
      man.body.rotation.x = spraying ? 0.1 : 0.35 + Math.sin(phase * 3) * 0.08;
      if (!spraying) return;
      if (t - lastSpray > 0.05) {
        lastSpray = t;
        const origin = this.route.coord(at, side * (halfWidth + 0.6), 1.6).position;
        this.puffs.burst(origin, across.clone().multiplyScalar(5.5).setY(2.2), 4, 1.6, 0.07, 1.1);
      }
      for (const racer of this.racers) {
        const kart = racer.kart;
        if (Math.abs(kart.at - at) > 1.6 || (caught.get(racer) ?? -9) > t - 2) continue;
        caught.set(racer, t);
        this.world.screen(racer, 'snow', 2.2);
        kart.speed *= 0.9;
        racer.rig.shake = 0.3;
        this.world.say(racer, pick(['Nevidím! ❄️', 'Fuj, sneh!', 'Hej, sused!']), 1.4);
        if (t - apologised > 4) {
          apologised = t;
          this.world.sayAt(man.group, pick(['Pardon! Ja len odhŕňam!', 'Ja som vás nevidel!', 'Zima je, sneh musí preč!']), 1.8, 1.9);
        }
      }
    });
  }

  // ---------------------------------------------------------------- 7. The hump and the somersault

  /**
   * The hump below the Brestovskýs throws the sled into the air. In the air ↑ (or ↓) turns a somersault:
   * land it straight for a burst of speed, land it crooked and it is head first into the snow.
   */
  private setupHump() {
    const at = this.find(SPOTS.hump);
    if (at === null) return;
    const halfWidth = this.route.halfWidth(at);
    this.put(snowHump(halfWidth + 0.4, 1.7, 0.42), at, 0, -0.05);
    // Coming down the hill the sleds take it at speed.
    const flips = new Map<Racer, { spinning: number; plan: number; done: boolean }>();
    const passed = new Set<Racer>();
    this.updates.push((dt) => {
      for (const racer of this.racers) {
        const kart = racer.kart;
        const sled = sledOf(racer);
        if (!sled) continue;
        if (!passed.has(racer) && this.ahead(racer, at) <= 0 && this.ahead(racer, at) > -3 && !kart.airborne) {
          passed.add(racer);
          if (kart.speed > 4) {
            kart.airborne = true;
            kart.height = 0.1;
            kart.lift = 3.2 + kart.speed * 0.26;
            racer.rig.shake = 0.3;
            this.puffs.burst(this.route.coord(at, kart.lane, 0.3).position, new Vector3(0, 2, 0), 12, 2, 0.06);
            // The computer goes for one somersault, most of the time.
            const air = (2 * kart.lift) / 12;
            flips.set(racer, { spinning: 0, plan: racer.isBot && air > 0.95 && Math.random() < 0.65 ? TAU : 0, done: false });
            if (!racer.isBot) this.world.say(racer, 'Hore! ↑ Saltíčko!', 0.9);
          }
        }
        const flip = flips.get(racer);
        if (!flip) {
          // Unwind a leftover angle after a landing.
          if (sled.flip !== 0) {
            sled.flip = MathUtils.damp(sled.flip, 0, 7, dt);
            if (Math.abs(sled.flip) < 0.01) sled.flip = 0;
          }
          continue;
        }
        if (kart.airborne) {
          // Forward with ↑, backward with ↓; let go and it finishes a nearly done turn by itself.
          let rate = 0;
          if (racer.isBot) rate = sled.flip < flip.plan - 0.05 ? 8.5 : 0;
          else if (sled.rawInput.throttle) rate = 8.5;
          else if (sled.rawInput.brake) rate = -8.5;
          else {
            const nearest = Math.round(sled.flip / TAU) * TAU;
            const off = nearest - sled.flip;
            if (Math.abs(off) < 1.3) rate = MathUtils.clamp(off * 9, -6, 6);
          }
          sled.flip += rate * dt;
          continue;
        }
        // Landed.
        flips.delete(racer);
        const turns = Math.round(sled.flip / TAU);
        const off = sled.flip - turns * TAU;
        sled.flip = off;
        if (Math.abs(off) < 0.5) {
          if (turns !== 0) {
            kart.addBoost(1.12 + 0.04 * Math.min(2, Math.abs(turns) - 1), 1.6);
            this.world.sound('boost', racer);
            this.world.say(racer, Math.abs(turns) > 1 ? `Dvojité saltíčko! 🤸🤸` : pick(['Saltíčko! 🤸', 'Ta-dá! 🤸', 'Čisto pristáté!']), 1.6);
          }
        } else {
          kart.speed *= 0.35;
          kart.stunned = Math.max(kart.stunned, 1);
          kart.recovery = 1;
          racer.rig.shake = 0.8;
          racer.crashes++;
          this.world.screen(racer, 'snow', 1.2);
          this.puffs.burst(this.route.coord(kart.at, kart.lane, 0.4).position, new Vector3(0, 2.5, 0), 26, 3, 0.09);
          this.world.sound('hit', racer);
          this.world.say(racer, pick(['Hlavou do snehu! ☃️', 'To nebolo saltíčko, to bol kotrmelec.', 'Kde je hore?']), 1.8);
        }
      }
    });
  }

  // ---------------------------------------------------------------- 8. Gabina

  /**
   * Gabina the hippo joins the run below the fork, sliding on her belly faster than the sleds, overtakes
   * them („Gabina predbieha!“) and settles down to graze by the road before the stream.
   */
  private setupGabina() {
    const start = this.find(SPOTS.gabinaStart);
    if (start === null) return;
    const rest = this.route.distanceOf(SPOTS.gabinaRest[0], SPOTS.gabinaRest[1], this.lo, this.hi);
    const restPoint = this.route.coord(rest).position;
    if (Math.hypot(restPoint.x - SPOTS.gabinaRest[0], restPoint.z - SPOTS.gabinaRest[1]) > 14 || (rest - start) * this.sign < 30) return;
    const restLane = (this.sideOf(rest, SPOTS.gabinaRest) * (this.route.halfWidth(rest) + 1.6));
    const hippo = new Hippo();
    hippo.setFestive(true);
    hippo.setGrass(false);
    hippo.scale.setScalar(0.8);
    hippo.visible = false;
    this.group.add(hippo);
    const g = { state: 'waiting' as 'waiting' | 'sliding' | 'resting', at: start, lane: 0, speed: 0, passed: new Set<Racer>(), bumped: new Map<Racer, number>(), said: 0 };
    this.watch((racer) =>
      g.state === 'sliding' && !this.heavy(racer) ? { at: g.at, lane: g.lane, halfAlong: 1.6, halfAcross: 0.85 } : null,
    );
    const progress = (at: number) => (at - this.world.track.start) * this.sign;
    this.updates.push((dt) => {
      const t = this.time;
      if (g.state === 'waiting') {
        const leader = Math.max(...this.racers.map((racer) => racer.kart.progress));
        if (leader < progress(start) + 6) return;
        // She starts behind the last sled.
        const last = Math.min(...this.racers.map((racer) => racer.kart.progress));
        g.at = this.world.track.start + this.sign * Math.max(progress(start) - 25, last - 9);
        g.lane = this.left(-1.6);
        g.speed = 8;
        g.state = 'sliding';
        hippo.visible = true;
        this.world.sayAt(hippo, 'Juchúúú! 🦛', 1.6, 2.2);
      }
      if (g.state === 'sliding') {
        const fastest = Math.max(...this.racers.map((racer) => racer.kart.speed));
        const toRest = (rest - g.at) * this.sign;
        const wanted = toRest < 25 ? Math.max(2, toRest * 0.5) : Math.min(19, Math.max(9, fastest + 3));
        g.speed = MathUtils.damp(g.speed, wanted, 1.2, dt);
        g.at += this.sign * g.speed * dt;
        // Overtake beside the sleds: keep away from the nearest one just ahead.
        const near = this.racers
          .filter((racer) => {
            const d = (racer.kart.at - g.at) * this.sign;
            return d > -2 && d < 9;
          })
          .sort((a, b) => Math.abs(a.kart.at - g.at) - Math.abs(b.kart.at - g.at))[0];
        const halfWidth = this.route.halfWidth(g.at);
        let target = toRest < 30 ? restLane * MathUtils.clamp(1 - toRest / 30, 0, 1) : g.lane;
        if (near && toRest >= 30) target = near.kart.lane > 0 ? -halfWidth + 1 : halfWidth - 1;
        g.lane = MathUtils.damp(g.lane, target, 1.4, dt);
        for (const racer of this.racers) {
          const kart = racer.kart;
          const d = (kart.at - g.at) * this.sign;
          if (d < -1.5 && d > -5 && !g.passed.has(racer)) {
            g.passed.add(racer);
            if (t - g.said > 2.5) {
              g.said = t;
              this.world.sayAt(hippo, 'Gabina predbieha! 🦛', 1.6, 2.2);
              this.world.say(racer, pick(['Čo to bolo?!', 'Hroch na saniach?!', 'Gabina, počkaj!']), 1.5);
            }
          }
          // A bump: the heavy Rohačky hold their line, the others bounce aside.
          if (Math.abs(d) < 1.9 && Math.abs(kart.lane - g.lane) < racer.halfWidth + 0.8 && kart.height < 0.8) {
            if ((g.bumped.get(racer) ?? -9) > t - 1.5) continue;
            g.bumped.set(racer, t);
            if (kart.immune > 0) continue;
            const away = Math.sign(kart.lane - g.lane) || 1;
            if (this.heavy(racer)) {
              g.lane -= away * 0.8;
              kart.speed *= 0.92;
            } else {
              kart.slide += away * this.sign * 4;
              kart.speed *= 0.75;
              kart.recovery = 0.7;
            }
            racer.rig.shake = 0.5;
            this.world.sound('hit', racer);
            this.world.say(racer, pick(['Hroch! 🦛', 'Gabina, uhni!', 'Mäkké, ale ťažké!']), 1.4);
          }
        }
        if (toRest < 0.5) {
          g.state = 'resting';
          hippo.setGrass(true);
          this.world.sayAt(hippo, 'Uf. Tu je tráva.', 1.8, 2.2);
        }
        // Belly down, legs in the snow, nose ahead; snow flies from her chest.
        const point = this.route.coord(g.at, g.lane);
        hippo.position.copy(point.position).setY(point.position.y - 0.38);
        hippo.rotation.set(0.08, point.yaw + (this.sign < 0 ? Math.PI : 0) + (g.lane - target) * -0.08, 0);
        hippo.pose(t, 1, 0);
        if (g.speed > 4 && Math.random() < 0.6) {
          const nose = hippo.localToWorld(new Vector3(0, 0.6, 1.6));
          this.puffs.burst(nose, new Vector3(0, 1.4, 0), 2, 2, 0.06, 0.6);
        }
      } else if (g.state === 'resting') {
        const point = this.route.coord(rest, restLane);
        hippo.position.copy(point.position);
        hippo.rotation.set(0, point.yaw + Math.PI / 2, 0);
        hippo.pose(t, 0);
      }
    });
  }

  // ---------------------------------------------------------------- 9. The blizzard

  private restoreSky?: () => void;
  /** Where on the route the leader sets the blizzard off; null for a race without one. */
  blizzardAt: number | null = null;

  /**
   * Now and then, a short blizzard somewhere on the hill: white all round for about 8 s, only the sleds' lamps
   * shine through.
   */
  private setupBlizzard() {
    const first = this.find(SPOTS.snowmen[0]);
    const last = this.find(SPOTS.hump);
    if (first !== null && last !== null && Math.random() < 0.5) this.blizzardAt = MathUtils.lerp(first, last, 0.2 + Math.random() * 0.6);
    const lamps = this.racers.map((racer) => {
      const lamp = new Group();
      const front = lampGlow(0xfff2c8, 1.6);
      front.position.set(0, 0.6, 1);
      const back = lampGlow(0xff3030, 0.9);
      back.position.set(0, 0.6, -0.9);
      lamp.add(front, back);
      lamp.visible = false;
      racer.rig.group.add(lamp);
      return { lamp, materials: [front.material, back.material] };
    });
    const DURATION = 8;
    let began: number | null = null;
    let saved: { fog: FogExp2; color: Color; density: number; background: Color | null; skies: Object3D[] } | null = null;
    const white = new Color(0xc7d1dc);
    const scene = () => {
      let node: Object3D | null = this.group;
      while (node?.parent) node = node.parent;
      return node instanceof Scene ? node : null;
    };
    this.restoreSky = () => {
      for (const { lamp } of lamps) lamp.removeFromParent();
      const s = scene();
      if (!saved || !s) return;
      saved.fog.color.copy(saved.color);
      saved.fog.density = saved.density;
      if (saved.background) s.background = saved.background;
      for (const sky of saved.skies) sky.visible = true;
      saved = null;
    };
    this.updates.push(() => {
      const leader = Math.max(...this.racers.map((racer) => racer.kart.progress));
      if (began === null) {
        if (this.blizzardAt === null || leader < (this.blizzardAt - this.world.track.start) * this.sign) return;
        const s = scene();
        if (!(s?.fog instanceof FogExp2)) return;
        began = this.time;
        const skies = s.children.filter((child) => child instanceof Mesh && child.material instanceof ShaderMaterial && child.visible && child.renderOrder < 0);
        saved = {
          fog: s.fog,
          color: s.fog.color.clone(),
          density: s.fog.density,
          background: s.background instanceof Color ? s.background.clone() : null,
          skies,
        };
        for (const racer of this.racers) if (!racer.isBot) this.world.say(racer, pick(['Víchrica! Nič nevidím!', 'Kde je cesta?!', 'Brrr, fujavica!']), 1.8);
        for (const { lamp } of lamps) lamp.visible = true;
      }
      if (!saved) return;
      const s = scene();
      if (!s) return;
      const t = this.time - began;
      const level = MathUtils.smoothstep(t, 0, 1.2) * (1 - MathUtils.smoothstep(t, DURATION - 1.5, DURATION));
      saved.fog.color.copy(saved.color).lerp(white, level);
      saved.fog.density = MathUtils.lerp(saved.density, 0.085, level);
      if (saved.background && s.background instanceof Color) s.background.copy(saved.background).lerp(white, level);
      for (const sky of saved.skies) sky.visible = level < 0.6;
      for (const { materials } of lamps) for (const material of materials) material.opacity = level;
      // Over after its time, and never into the dogs' part of the race.
      if (t > DURATION || leader > (this.hi - this.lo) - 5) this.restoreSky?.();
    });
  }
}
