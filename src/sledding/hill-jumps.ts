import { BufferGeometry, Float32BufferAttribute, Group, MathUtils, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Vector3 } from 'three';
import { box, drum, oval, rod, signMaterial } from '../art';
import { iceMaterial } from '../winter-art';
import type { RaceWorld } from '../versus/entities';
import type { Racer } from '../versus/racer';
import type { SnowPuffs } from './hill-art';
import { HillTricks } from './hill-tricks';
import { SPIN_TIME } from './sled-physics';
import { sledOf } from './specials';

/**
 * More jumps on the hill of "Sánkovačka z kopca", and the ice run along the frozen ditch at its foot.
 *
 * - Three small kickers off to one side of the road: two drifts the plough pushed up and a snow-covered pile
 *   of firewood. Ride over one at speed and the sled flies; in the air come the tricks (./hill-tricks.ts).
 * - The ice run: on the flat at the foot of the hill the ditch on the right of the road is frozen over. Turn in
 *   at its mouth (a gap in the snow bank, a „Pozor, ľad!“ sign) and the sled is in the ice groove down to the
 *   stream: almost no friction, it gathers speed, but it slides about and a hard tug on the stick spins it
 *   round. At the end its own icy kicker throws it further over the stream than the bridge ramp does; too
 *   slow, and it is into the water.
 *
 * Everything is placed by WORLD position and found on the route when the race starts, like ./hill-obstacles.ts.
 */

type XZ = readonly [number, number];

/** The kickers (world x, z, egg route distance in the comment) and the side of the road they are on (+1 left of the run). */
const KICKERS: { spot: XZ; side: 1 | -1; kind: 'drift' | 'wood' }[] = [
  /** A drift left by the plough where the road starts to fall (≈598). */
  { spot: [-0.8, 460.6], side: -1, kind: 'drift' },
  /** A snow-covered pile of firewood by the Kasans' neighbour (≈520; the fallen tree at ≈530 lies on the other side). */
  { spot: [5.1, 384.8], side: -1, kind: 'wood' },
  /** Another plough drift on the flat below the hump (≈455). */
  { spot: [29.9, 324.7], side: 1, kind: 'drift' },
];

/** The mouth of the frozen ditch, at the foot of the hill (egg route ≈412, past the fallen tree at ≈425); the run goes on to the stream. */
const ICE_MOUTH: XZ = [46.5, 285.1];
/** Metres of open mouth before the snow bank closes the ditch off from the road. */
const MOUTH = 6;
/** The bank between the road and the ice, across the road from the middle (on the right of the run). */
const BANK = 1.72;
/** Inside the ditch the sled's middle stays at least this far right, clear of the bank and the stream ramp. */
const INSIDE = 1.95;
/** Outside the ditch the sled's middle stays this far left of the bank. */
const OUTSIDE = 1.5;
/** On the ice: acceleration (m/s²) and the speed it gives up to. */
const ICE_ACCEL = 1.8;
const ICE_TOP = 20;
/** The ice kicker's length before the stream's bank. */
const ICE_KICKER = 3.4;
const ON_ROUTE = 8;

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const snow = new MeshStandardMaterial({ color: 0xf3f6fb, roughness: 0.95 });

const shadows = (group: Object3D, cast = true) =>
  group.traverse((node) => {
    if (node instanceof Mesh) {
      node.castShadow = cast;
      node.receiveShadow = true;
    }
  });

/** A drift pushed up by the plough: a long wedge of snow, steep at its downhill end, and a marker pole. */
function driftArt(halfAcross: number, seed: number) {
  const g = new Group();
  // Uphill the slope, downhill the lip (+Z is downhill).
  oval(g, snow, 0, 0, -0.5, halfAcross, 0.48, 1.5);
  oval(g, snow, 0, 0.1, 0.3, halfAcross * 0.92, 0.38, 0.7);
  for (let i = 0; i < 6; i++) {
    const x = (((i * 37 + seed * 11) % 10) / 10 - 0.5) * halfAcross * 2;
    oval(g, snow, x, 0.05, 1.2 + (i % 3) * 0.3, 0.18 + (i % 2) * 0.08, 0.12, 0.16);
  }
  // A ski track up the middle.
  box(g, 0xd8e1ec, 0, 0.47, -0.6, 0.1, 0.01, 2.2).rotation.x = 0.17;
  // The plough's orange-tipped marker pole at the outer end.
  rod(g, 0x2a2a2a, [halfAcross + 0.2, 0, 0], [halfAcross + 0.2, 1.1, 0], 0.025);
  rod(g, 0xe9772a, [halfAcross + 0.2, 1.1, 0], [halfAcross + 0.2, 1.4, 0], 0.03);
  shadows(g);
  return g;
}

/** A pile of firewood under the snow, with a snowy ramp up its uphill side. */
function woodArt(halfAcross: number) {
  const g = new Group();
  const bark = 0x6e4a2d;
  const cut = 0xd4b07a;
  const rows = [3, 2];
  for (const [row, count] of rows.entries()) {
    for (let i = 0; i < count; i++) {
      const z = (i - (count - 1) / 2) * 0.34;
      const y = 0.16 + row * 0.27;
      const log = drum(g, bark, 0, y, z, 0.15, halfAcross * 2);
      log.rotation.z = Math.PI / 2;
      // The sawn ends.
      for (const end of [-1, 1]) {
        const face = drum(g, cut, end * halfAcross, y, z, 0.135, 0.02);
        face.rotation.z = Math.PI / 2;
      }
    }
  }
  // Snow on top and the ramp up to it.
  oval(g, snow, 0, 0.6, 0, halfAcross * 0.96, 0.14, 0.62);
  oval(g, snow, 0, 0, -0.9, halfAcross * 0.95, 0.6, 1.1);
  // A forgotten axe in the chopping block beside it.
  const block = drum(g, bark, -halfAcross - 0.45, 0.2, 0.3, 0.22, 0.4);
  void block;
  rod(g, 0x8a6a42, [-halfAcross - 0.45, 0.42, 0.3], [-halfAcross - 0.3, 0.9, 0.45], 0.025);
  box(g, 0x9aa3ab, -halfAcross - 0.45, 0.42, 0.3, 0.04, 0.12, 0.16);
  shadows(g);
  return g;
}

/** A road sign on a post: `text` on a white board with a red rim. Faces +Z. */
function iceSign(text: string) {
  const g = new Group();
  rod(g, 0x6d737a, [0, 0, 0], [0, 1.55, 0], 0.035);
  const board = new Mesh(new PlaneGeometry(1.2, 0.32), signMaterial(text, { color: '#b3221f', background: '#fbf9ed', border: true }));
  board.position.set(0, 1.45, 0.04);
  g.add(board);
  const back = new Mesh(new PlaneGeometry(1.2, 0.32), new MeshStandardMaterial({ color: 0x8a9096 }));
  back.position.set(0, 1.45, 0.03);
  back.rotation.y = Math.PI;
  g.add(back);
  // A red warning triangle above it.
  const triangle = new Mesh(new PlaneGeometry(0.5, 0.5), signMaterial('!', { color: '#fbf9ed', background: '#c8312c' }));
  triangle.position.set(0, 1.92, 0.04);
  triangle.rotation.z = Math.PI / 4;
  triangle.scale.set(0.6, 0.6, 1);
  g.add(triangle);
  oval(g, 0xf3f6fb, 0, 1.63, 0, 0.62, 0.05, 0.06);
  shadows(g);
  return g;
}

/** A tuft of reeds standing out of the frozen ditch. */
function reeds(seed: number) {
  const g = new Group();
  const stalks = 4 + (seed % 3);
  for (let i = 0; i < stalks; i++) {
    const a = seed * 1.7 + i * 2.4;
    const x = Math.sin(a) * 0.18,
      z = Math.cos(a) * 0.18;
    const h = 0.8 + ((seed * 13 + i * 7) % 10) * 0.05;
    const lean = Math.sin(a * 1.3) * 0.12;
    rod(g, i % 2 ? 0xb89a5c : 0xa58a4f, [x, 0, z], [x + lean, h, z + lean * 0.5], 0.012, true);
    if (i % 2 === 0) oval(g, 0x5b3a22, x + lean * 0.9, h - 0.12, z + lean * 0.45, 0.028, 0.09, 0.028);
  }
  oval(g, 0xf3f6fb, 0, 0.02, 0, 0.28, 0.06, 0.28);
  shadows(g, false);
  return g;
}

type Kicker = { at: number; across: number; halfAcross: number; passed: Set<Racer>; aimers: Set<Racer> };
type IceState = { inside: boolean; lastLane: number; skid: number; phase: number };

export class HillJumps {
  readonly group = new Group();
  readonly tricks: HillTricks;
  private readonly route;
  private readonly kickers: Kicker[] = [];
  private time = 0;
  private ice: {
    mouth: number;
    bankFrom: number;
    lip: number;
    kicker: number;
    states: Map<Racer, IceState>;
    bots: Set<Racer>;
    told: Set<Racer>;
  } | null = null;

  constructor(
    private readonly world: RaceWorld,
    private readonly puffs: SnowPuffs,
    private readonly sign: number,
    private readonly lo: number,
    private readonly hi: number,
  ) {
    this.route = world.track.route;
    this.tricks = new HillTricks(world, puffs, sign, lo, hi);
    this.setupKickers();
    this.setupIceRun();
    // The ramp over the stream is a jump for tricks as well.
    for (const moat of this.route.moats) {
      if (moat.at > lo && moat.at < hi) this.tricks.addSpot(moat.at - (sign * moat.gap) / 2);
    }
  }

  // ---------------------------------------------------------------- Helpers (as in ./hill-obstacles.ts)

  private find([x, z]: XZ) {
    const at = this.route.distanceOf(x, z, this.lo, this.hi);
    const point = this.route.coord(at).position;
    return Math.hypot(point.x - x, point.z - z) < ON_ROUTE ? at : null;
  }

  /** The lane `across` metres to the left (+) or right (−) of the direction of the run. */
  private left(across: number) {
    return this.sign * across;
  }

  private put(object: Object3D, at: number, lane: number, lift = 0, turn = 0) {
    const point = this.route.coord(at, lane, lift);
    object.position.copy(point.position);
    object.rotation.y = point.yaw + (this.sign < 0 ? Math.PI : 0) + turn;
    this.group.add(object);
    return object;
  }

  private ahead(racer: Racer, at: number) {
    return (at - racer.kart.at) * this.sign;
  }

  update(dt: number, time: number) {
    this.time = time;
    this.updateKickers(dt);
    this.updateIce(dt);
    this.tricks.update(dt);
  }

  dispose() {
    this.tricks.dispose();
    this.group.removeFromParent();
  }

  // ---------------------------------------------------------------- The kickers

  private setupKickers() {
    for (const [i, { spot, side, kind }] of KICKERS.entries()) {
      const at = this.find(spot);
      if (at === null) continue;
      const halfWidth = this.route.halfWidth(at);
      const halfAcross = halfWidth * 0.36;
      const across = side * (halfWidth * 0.5);
      const art = kind === 'wood' ? woodArt(halfAcross) : driftArt(halfAcross, i);
      // The lip of the kicker sits at `at`.
      this.put(art, at - this.sign * 0.3, this.left(across), -0.02);
      const kicker: Kicker = { at, across, halfAcross, passed: new Set(), aimers: new Set() };
      // Now and then the computer goes for it.
      for (const racer of this.world.racers) if (racer.isBot && Math.random() < 0.5) kicker.aimers.add(racer);
      this.kickers.push(kicker);
      this.tricks.addSpot(at);
    }
  }

  private updateKickers(dt: number) {
    for (const kicker of this.kickers) {
      for (const racer of this.world.racers) {
        const kart = racer.kart;
        const d = this.ahead(racer, kicker.at);
        if (d > 20) kicker.passed.delete(racer);
        const across = kart.lane * this.sign;
        // The computer that wants the jump drifts over to it in the last metres.
        if (kicker.aimers.has(racer) && d > 0 && d < 16 && !kart.airborne && kart.held === 0) {
          const wanted = kicker.across;
          kart.lane = kart.clampLane(kart.at, this.left(MathUtils.damp(across, wanted, 2.6, dt)));
        }
        // The sled takes off as it climbs the kicker's face, so it rides up it rather than through it.
        if (kicker.passed.has(racer) || d > 1.3 || d < -3 || kart.airborne) continue;
        kicker.passed.add(racer);
        if (Math.abs(across - kicker.across) > kicker.halfAcross + 0.15 || kart.speed < 4) continue;
        kart.airborne = true;
        kart.height = 0.15;
        kart.lift = 2.6 + kart.speed * 0.24;
        racer.rig.shake = Math.max(racer.rig.shake, 0.25);
        this.puffs.burst(this.route.coord(kart.at, kart.lane, 0.3).position, new Vector3(0, 2.2, 0), 14, 2, 0.06);
      }
    }
  }

  // ---------------------------------------------------------------- The ice run

  private setupIceRun() {
    const mouth = this.find(ICE_MOUTH);
    const moat = this.route.moats.find((m) => m.at > this.lo && m.at < this.hi);
    if (mouth === null || !moat) return;
    const lip = moat.at - (this.sign * moat.gap) / 2;
    if ((lip - mouth) * this.sign < 25) return;
    const bankFrom = mouth + this.sign * MOUTH;
    const kicker = lip - this.sign * ICE_KICKER;
    const bots = new Set(this.world.racers.filter((racer) => racer.isBot && Math.random() < 0.45));
    this.ice = { mouth, bankFrom, lip, kicker, states: new Map(), bots, told: new Set() };
    this.tricks.addSpot(lip);

    // The ice: a ribbon from the bank out over the edge of the road into the ditch.
    const positions: number[] = [];
    const indices: number[] = [];
    const length = (lip - mouth) * this.sign;
    const steps = Math.ceil(length);
    for (let i = 0; i <= steps; i++) {
      const at = mouth + this.sign * Math.min(length, i);
      const outer = this.route.halfWidth(at) + 0.35;
      const inner = i * 1 < MOUTH ? MathUtils.lerp(outer - 0.4, BANK, Math.min(1, i / 3)) : BANK;
      for (const across of [-inner, -outer]) {
        const p = this.route.coord(at, this.left(across), 0.035).position;
        positions.push(p.x, p.y, p.z);
      }
      if (i > 0) {
        const a = (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    // Face up whichever way the strip was wound.
    const normal = geometry.getAttribute('normal');
    if (normal.getY(0) < 0) {
      indices.reverse();
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
    }
    const ribbon = new Mesh(geometry, iceMaterial);
    ribbon.receiveShadow = true;
    this.group.add(ribbon);
    // Scratches and white streaks in the ice.
    for (let d = 2; d < length - 1; d += 2.3) {
      const at = mouth + this.sign * d;
      const streak = new Group();
      box(streak, 0xf4fbff, 0, 0, 0, 0.05, 0.006, 0.7 + (d % 3) * 0.3).rotation.y = Math.sin(d * 1.7) * 0.25;
      const across = -(BANK + 0.4 + ((d * 7) % 10) / 10 * (this.route.halfWidth(at) - BANK - 0.3));
      this.put(streak, at, this.left(across), 0.045);
    }

    // The snow bank between the road and the ice, from the end of the mouth to the stream.
    for (let d = MOUTH; d < length - 0.4; d += 1.1) {
      const lump = new Group();
      oval(lump, snow, 0, 0, 0, 0.24, 0.3 + Math.sin(d * 2.1) * 0.05, 0.72);
      this.put(lump, mouth + this.sign * d, this.left(-BANK + 0.08));
    }
    // Reeds along the far side of the ditch.
    for (let d = 1, i = 0; d < length; d += 2.2 + (i % 3) * 0.4, i++) {
      const at = mouth + this.sign * d;
      this.put(reeds(i), at, this.left(-(this.route.halfWidth(at) + 0.75 + (i % 2) * 0.25)));
    }
    // The sign at the mouth, facing the sleds coming down.
    const signAt = mouth - this.sign * 1.5;
    this.put(iceSign('Pozor, ľad!'), signAt, this.left(-(this.route.halfWidth(signAt) + 0.9)), 0, Math.PI);
    // The icy kicker at the end of the run.
    const ramp = new Group();
    const kickerAcross = -(BANK + this.route.halfWidth(lip)) / 2;
    const width = this.route.halfWidth(lip) - BANK + 0.2;
    const slab = box(ramp, iceMaterial, 0, 0.38, ICE_KICKER / 2, width, 0.1, ICE_KICKER + 0.2);
    slab.rotation.x = -Math.atan(0.72 / ICE_KICKER);
    oval(ramp, snow, 0, 0, ICE_KICKER * 0.62, width / 2, 0.62, ICE_KICKER * 0.45);
    for (const side of [-1, 1]) {
      // Icicles hanging off the lip.
      for (let k = 0; k < 4; k++) {
        const x = side * (0.15 + k * 0.2);
        rod(ramp, 0xdff3ff, [x, 0.74, ICE_KICKER + 0.05], [x, 0.45 - (k % 2) * 0.12, ICE_KICKER + 0.08], 0.03, true).rotation.x += Math.PI;
      }
    }
    shadows(ramp, false);
    this.put(ramp, kicker, this.left(kickerAcross));
  }

  private updateIce(dt: number) {
    const ice = this.ice;
    if (!ice) return;
    for (const racer of this.world.racers) {
      const kart = racer.kart;
      const sled = sledOf(racer);
      const toMouth = this.ahead(racer, ice.mouth);
      const toBank = this.ahead(racer, ice.bankFrom);
      const toLip = this.ahead(racer, ice.lip);
      let across = kart.lane * this.sign;

      // The computer that fancies the ice turns in at the mouth (only past the fallen tree that lies on that side 13 m before it).
      if (ice.bots.has(racer) && toBank > 0 && toMouth < 12 && !kart.airborne && kart.held === 0) {
        across = MathUtils.damp(across, -(BANK + 0.9), 6, dt);
        kart.lane = kart.clampLane(kart.at, this.left(across));
      }
      if (!racer.isBot && toMouth > 0 && toMouth < 22 && !ice.told.has(racer) && kart.speed > 3) {
        ice.told.add(racer);
        this.world.say(racer, 'Vpravo zamrznutá priekopa! 🧊', 1.6);
      }

      const inSection = toBank <= 0 && toLip > -0.5;
      if (!inSection) {
        ice.states.delete(racer);
        continue;
      }
      if (kart.airborne && kart.height > 0.5) continue;
      let state = ice.states.get(racer);
      if (!state) {
        // A computer that chose the ice is in, even if its own line-keeping held it a little off.
        state = { inside: across < -BANK || (ice.bots.has(racer) && across < 0), lastLane: kart.lane, skid: 0, phase: Math.random() * 6 };
        ice.states.set(racer, state);
        if (state.inside && !racer.isBot) this.world.say(racer, pick(['Ľadová dráha! 🧊', 'Klzisko! Jéj!', 'Ideme po ľade!']), 1.4);
      }
      const halfWidth = this.route.halfWidth(kart.at);
      if (!state.inside) {
        // The bank keeps the road and the ice apart.
        if (across < -OUTSIDE && !kart.airborne) {
          if (across < -OUTSIDE - 0.25 && kart.speed > 6) {
            kart.speed *= 1 - 1.5 * dt;
            this.puffs.burst(this.route.coord(kart.at, this.left(-BANK), 0.3).position, new Vector3(0, 1.4, 0), 4, 1.5, 0.05, 0.6);
          }
          kart.lane = kart.clampLane(kart.at, this.left(-OUTSIDE));
        }
        state.lastLane = kart.lane;
        continue;
      }

      if (!kart.airborne) {
        // On the ice: hardly any friction, it gathers speed.
        if (kart.speed < ICE_TOP) kart.speed = Math.min(ICE_TOP, kart.speed + ICE_ACCEL * dt);
        // It slides: the stick does less, and the sled wanders.
        const steered = kart.lane - state.lastLane;
        const wander = Math.sin(this.time * 2.1 + state.phase) * 0.45 * dt * MathUtils.clamp(kart.speed / 10, 0, 1.4);
        across = state.lastLane * this.sign + steered * this.sign * 0.45 + wander;
        // A hard tug on the stick at speed spins the sled round.
        const steer = sled?.rawInput.steer ?? 0;
        state.skid = !racer.isBot && Math.abs(steer) > 0.7 && kart.speed > 12 ? state.skid + dt : Math.max(0, state.skid - dt * 2);
        if (state.skid > 0.75 && sled && sled.spin === 0) {
          state.skid = 0;
          sled.spin = SPIN_TIME;
          kart.speed *= 0.8;
          racer.rig.shake = 0.35;
          racer.slicked++;
          this.world.sound('splat', racer);
          this.world.say(racer, pick(['Šmyk! 🌀', 'Jéééj, ľad!', 'Netoč sa!']), 1.3);
        }
        // The bank on the left, the ditch's edge on the right.
        const inner = -INSIDE;
        const outer = -(halfWidth - 0.45);
        if (across > inner) {
          // Scraping along the bank costs a little (the computer only leans on it out of habit: no cost).
          if (across > inner + 0.1 && kart.speed > 8 && !racer.isBot) {
            kart.speed *= 1 - 0.9 * dt;
            this.puffs.burst(this.route.coord(kart.at, this.left(-BANK), 0.3).position, new Vector3(0, 1.2, 0), 3, 1.2, 0.05, 0.5);
          }
          across = inner;
        }
        across = Math.max(across, outer);
        kart.lane = kart.clampLane(kart.at, this.left(across));
        if (kart.lane * this.sign > inner) kart.lane = this.left(inner);
        if (sled && Math.random() < dt * 8 && kart.speed > 6) {
          // Ice dust from the runners.
          this.puffs.burst(this.route.coord(kart.at, kart.lane, 0.05).position, new Vector3(0, 0.8, 0), 1, 0.8, 0.035, 0.4);
        }
      }
      state.lastLane = kart.lane;

      // The icy kicker throws the sled over the stream, further than the ramp, if it is quick enough.
      if (!kart.airborne && toLip < ICE_KICKER * 0.8 + kart.speed * 0.06 && kart.speed >= 5) {
        kart.airborne = true;
        kart.height = 0.6;
        kart.speed = Math.min(kart.speed * 1.06, 23);
        // Far, but down before the meadow where the dogs wait (about 22 m past the lip).
        const air = Math.min((2.2 + kart.speed * 0.33) / 6, 22 / Math.max(kart.speed, 1));
        kart.lift = Math.max(3, 6 * air - kart.height / air);
        racer.rig.shake = Math.max(racer.rig.shake, 0.35);
        this.puffs.burst(this.route.coord(kart.at, kart.lane, 0.6).position, new Vector3(0, 2.6, 0), 18, 2.4, 0.05);
        this.world.sound('boost', racer);
        if (!racer.isBot) this.world.say(racer, pick(['Ľadový skok! 🧊', 'Letíííím!', 'Ďalej ako z mosta!']), 1.4);
        ice.states.delete(racer);
      }
    }
  }
}
