import {
  CylinderGeometry,
  DoubleSide,
  DodecahedronGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { box, drum, oval, rod } from '../art';
import { baseY, halfWidth, headingAt, MARKS, point, rimY, right, SPLIT_FROM, SPLIT_TO, tangent } from './course';

/** Something moving that costs a point when it hits a glider: once per glider. */
export type Hazard = { id: string; at: Vector3; r: number; kind: 'donut' | 'snowball' | 'snow' | 'cabin' };
/** Something moving to catch for points. */
export type Catch = { id: string; at: Vector3; r: number; take: () => void };

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const xyz = (v: Vector3) => [v.x, v.y, v.z] as [number, number, number];

/** Something thrown or dropped: it falls, spins and goes after a while. */
type Flying = { mesh: Group | Mesh; velocity: Vector3; spin: Vector3; age: number; id: string; gravity: number };

function updateFlying(list: Flying[], dt: number, life: number) {
  for (const item of list) {
    item.age += dt;
    item.velocity.y -= item.gravity * dt;
    item.mesh.position.addScaledVector(item.velocity, dt);
    item.mesh.rotation.x += item.spin.x * dt;
    item.mesh.rotation.y += item.spin.y * dt;
    item.mesh.rotation.z += item.spin.z * dt;
  }
  return list.filter((item) => {
    if (item.age < life) return true;
    item.mesh.removeFromParent();
    return false;
  });
}

/** A little devil: red, horns, a tail and a pitchfork. */
export function devil() {
  const g = new Group();
  const red = new MeshStandardMaterial({ color: 0xc8281e, roughness: 0.6 });
  const dark = 0x2a1010;
  oval(g, red, 0, 0.55, 0, 0.2, 0.28, 0.17);
  oval(g, red, 0, 0.98, 0.01, 0.16, 0.17, 0.15);
  for (const side of [-1, 1]) {
    rod(g, 0xf3e6c8, [side * 0.08, 1.1, 0.02], [side * 0.14, 1.27, -0.02], 0.03, true);
    oval(g, 0xffffff, side * 0.055, 1.0, 0.13, 0.035, 0.04, 0.02);
    oval(g, dark, side * 0.055, 1.0, 0.15, 0.016, 0.02, 0.01);
    rod(g, red, [side * 0.18, 0.7, 0], [side * 0.3, 0.45, 0.12], 0.05, true);
  }
  oval(g, dark, 0, 0.92, 0.14, 0.06, 0.015, 0.01);
  // A pointy beard and the tail with its arrow.
  rod(g, dark, [0, 0.86, 0.12], [0, 0.78, 0.15], 0.025, true);
  rod(g, red, [0, 0.4, -0.15], [0, 0.25, -0.45], 0.025);
  rod(g, red, [0, 0.25, -0.45], [0, 0.45, -0.6], 0.025);
  oval(g, dark, 0, 0.47, -0.62, 0.05, 0.06, 0.02);
  const fork = new Group();
  fork.position.set(0.3, 0.45, 0.12);
  rod(fork, 0x3a3a3a, [0, -0.3, 0], [0, 0.6, 0], 0.02);
  for (const x of [-0.07, 0, 0.07]) rod(fork, 0x3a3a3a, [x, 0.6, 0], [x, 0.78, 0], 0.012);
  rod(fork, 0x3a3a3a, [-0.07, 0.6, 0], [0.07, 0.6, 0], 0.012);
  g.add(fork);
  g.userData.fork = fork;
  return g;
}

/** A broken donut: most of a ring with icing, a bite missing. */
function donut(rnd: () => number) {
  const g = new Group();
  const arc = Math.PI * (1.25 + rnd() * 0.5);
  const dough = new Mesh(new TorusGeometry(0.42, 0.18, 8, 16, arc), new MeshStandardMaterial({ color: 0xc58a4a, roughness: 0.8 }));
  const icing = new Mesh(
    new TorusGeometry(0.42, 0.19, 8, 16, arc * 0.92),
    new MeshStandardMaterial({ color: rnd() < 0.5 ? 0xf28ab2 : 0x6b3b22, roughness: 0.4 }),
  );
  icing.scale.set(1, 1, 0.6);
  icing.position.z = 0.05;
  g.add(dough, icing);
  g.scale.setScalar(1.4);
  return g;
}

/**
 * The cable car over the canyon: a cabin going to and fro on its cable, a little devil inside who drops
 * broken donuts on the gliders under him.
 */
export class CableCar extends Group {
  readonly s = MARKS.cableCar;
  readonly devil = devil();
  private readonly cabin = new Group();
  private time = 0;
  private donuts: Flying[] = [];
  private dropAt = 0;
  private made = 0;
  private readonly rnd = random(61);
  /** 0 not yet, 1 near: set by `update`. */
  started = false;
  readonly height: number;
  private readonly w: number;

  constructor() {
    super();
    const s = this.s;
    this.w = halfWidth(s);
    this.height = baseY(s) + 8;
    const a = point(s, -this.w - 6, this.height + 2),
      b = point(s, this.w + 6, this.height + 2);
    rod(this, 0x2b2b2b, xyz(a), xyz(b), 0.06);
    for (const end of [a, b]) {
      const pylon = new Group();
      pylon.position.copy(end);
      box(pylon, 0x6c6f75, 0, -6, 0, 0.6, 12, 0.6);
      box(pylon, 0x6c6f75, 0, 0, 0, 2.2, 0.4, 0.8);
      this.add(pylon);
    }
    // The cabin hangs from a wheel on the cable.
    rod(this.cabin, 0x3a3a3a, [0, 2.2, 0], [0, 0.9, 0], 0.05);
    box(this.cabin, 0xd23a2e, 0, 0, 0, 2.6, 1.8, 2.2);
    box(this.cabin, 0xbfe3ff, 0, 0.25, 1.11, 2.2, 0.8, 0.02);
    box(this.cabin, 0xbfe3ff, 0, 0.25, -1.11, 2.2, 0.8, 0.02);
    box(this.cabin, 0xf2f2f2, 0, 0.95, 0, 2.8, 0.15, 2.4);
    box(this.cabin, 0x8a1d16, 0, -0.95, 0, 2.7, 0.12, 2.3);
    this.devil.position.set(0, -0.62, 0.55);
    this.devil.scale.setScalar(1.2);
    this.cabin.add(this.devil);
    this.add(this.cabin);
    this.cabin.rotation.y = headingAt(s) + Math.PI;
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  /** Where the cabin is across the canyon now. */
  get u() {
    return Math.sin(this.time * 0.45) * (this.w - 8);
  }

  update(dt: number, nearest: number) {
    this.time += dt;
    point(this.s, this.u, this.height, this.cabin.position);
    this.cabin.rotation.z = Math.sin(this.time * 1.3) * 0.05;
    const arm = this.devil.userData.fork as Group;
    arm.rotation.z = Math.sin(this.time * 6) * 0.4;
    this.started = this.s - nearest < 110 && nearest < this.s + 20;
    if (this.started && this.time > this.dropAt) {
      this.dropAt = this.time + 0.45;
      const d = donut(this.rnd);
      d.position.copy(this.cabin.position).add(new Vector3(0, -1.2, 0));
      this.parent?.add(d);
      const across = right(this.s).multiplyScalar((this.rnd() - 0.5) * 6);
      const back = tangent(this.s).multiplyScalar(-(2 + this.rnd() * 5));
      this.donuts.push({
        mesh: d,
        velocity: across.add(back).add(new Vector3(0, -2, 0)),
        spin: new Vector3(this.rnd() * 4, this.rnd() * 4, this.rnd() * 4),
        age: 0,
        id: `donut${this.made++}`,
        gravity: 7,
      });
    }
    this.donuts = updateFlying(this.donuts, dt, 4);
  }

  hazards(): Hazard[] {
    const list: Hazard[] = this.donuts.map((d) => ({ id: d.id, at: d.mesh.position, r: 0.9, kind: 'donut' }));
    list.push({ id: `cabin${Math.floor(this.time / 3)}`, at: this.cabin.position, r: 2.0, kind: 'cabin' });
    return list;
  }

  /** Where the devil's bubble goes. */
  head() {
    return this.devil.localToWorld(new Vector3(0, 1.4, 0));
  }
}

/** The laundry line across the canyon: shirts, socks, grandma's stockings and big shorts. */
export class LaundryLine extends Group {
  readonly s = MARKS.laundry;
  /** The band of heights over `baseY` it blocks. */
  readonly h0: number;
  readonly h1: number;
  private readonly items: Group[] = [];
  private time = 0;

  constructor() {
    super();
    const s = this.s;
    const w = halfWidth(s);
    const base = baseY(s);
    const h = 4;
    this.h0 = h - 2.4;
    this.h1 = h + 0.4;
    const rnd = random(83);
    const colors = [0xf4f1e8, 0x6fa8dc, 0xe06666, 0xf6d35b, 0x93c47d, 0xc27ba0];
    const sag = (u: number) => -1.2 * (1 - (u / (w + 4)) ** 2);
    for (let k = -w - 4; k < w + 4; k += 3) {
      rod(this, 0xe8e2d0, xyz(point(s, k, base + h + sag(k))), xyz(point(s, k + 3, base + h + sag(k + 3))), 0.025);
    }
    for (let u = -w + 2; u < w - 2; u += 2.2 + rnd() * 1.6) {
      const item = new Group();
      point(s, u, base + h + sag(u), item.position);
      item.rotation.y = headingAt(s);
      const kind = Math.floor(rnd() * 4);
      const color = colors[Math.floor(rnd() * colors.length)];
      if (kind === 0) {
        // A shirt.
        box(item, color, 0, -0.55, 0, 1.0, 1.0, 0.04);
        box(item, color, -0.65, -0.25, 0, 0.4, 0.4, 0.04);
        box(item, color, 0.65, -0.25, 0, 0.4, 0.4, 0.04);
      } else if (kind === 1) {
        // A pair of socks.
        for (const x of [-0.2, 0.2]) {
          box(item, color, x, -0.35, 0, 0.16, 0.6, 0.04);
          box(item, color, x + 0.08, -0.65, 0, 0.3, 0.14, 0.04);
        }
      } else if (kind === 2) {
        // Grandma's stockings, long and beige.
        for (const x of [-0.18, 0.18]) box(item, 0xd9b99b, x, -0.85, 0, 0.16, 1.7, 0.04);
      } else {
        // Big striped shorts.
        box(item, color, 0, -0.3, 0, 1.2, 0.5, 0.04);
        for (const x of [-0.32, 0.32]) box(item, color, x, -0.75, 0, 0.52, 0.5, 0.04);
        box(item, 0xffffff, 0, -0.3, 0.025, 1.2, 0.08, 0.01);
      }
      for (const x of [-0.25, 0.25]) box(item, 0x8a6440, x, 0.02, 0, 0.05, 0.12, 0.06);
      item.traverse((part) => {
        if (part instanceof Mesh) {
          part.castShadow = true;
          (part.material as MeshStandardMaterial).side = DoubleSide;
        }
      });
      this.items.push(item);
      this.add(item);
    }
  }

  update(dt: number) {
    this.time += dt;
    for (const [k, item] of this.items.entries()) item.rotation.x = Math.sin(this.time * 2.2 + k) * 0.25 - 0.15;
  }
}

/** The avalanche: lumps of snow pour off both walls when the gliders come, and a cloud of powder. */
export class Avalanche extends Group {
  readonly s = MARKS.avalanche;
  private lumps: Flying[] = [];
  private time = -1;
  private made = 0;
  private spawnAt = 0;
  private readonly rnd = random(101);
  private readonly material = new MeshStandardMaterial({ color: 0xf2f6fa, roughness: 1 });
  private readonly geometry = new DodecahedronGeometry(1, 0);

  /** Seconds since it began, or -1. */
  get running() {
    return this.time;
  }

  update(dt: number, nearest: number) {
    if (this.time < 0 && this.s - nearest < 70) this.time = 0;
    if (this.time < 0) return;
    this.time += dt;
    if (this.time < 5 && this.time > this.spawnAt) {
      this.spawnAt = this.time + 0.06;
      const side = this.rnd() < 0.5 ? -1 : 1;
      // Just ahead of them, so it comes down in front of them.
      const s = nearest + 15 + this.rnd() * 55;
      const w = halfWidth(s);
      const lump = new Mesh(this.geometry, this.material);
      lump.scale.setScalar(0.9 + this.rnd() * 1.4);
      point(s, side * (w + 2), rimY(s) + 2, lump.position);
      lump.castShadow = true;
      this.add(lump);
      const inward = right(s).multiplyScalar(-side * (5 + this.rnd() * 8));
      this.lumps.push({ mesh: lump, velocity: inward.add(new Vector3(0, -3, 0)), spin: new Vector3(2, 1, 3), age: 0, id: `snow${this.made++}`, gravity: 9 });
    }
    this.lumps = updateFlying(this.lumps, dt, 4.5);
  }

  /** 0–1: how thick the powder is at s, after the snow has come down. */
  powder(s: number) {
    if (this.time < 0.8) return 0;
    const fade = 1 - MathUtils.smoothstep(this.time, 7, 12);
    return Math.max(0, 1 - Math.abs(s - this.s - 40) / 70) * fade;
  }

  hazards(): Hazard[] {
    return this.lumps.map((l) => ({ id: l.id, at: l.mesh.position, r: 1.1 * l.mesh.scale.x, kind: 'snow' as const }));
  }
}

/** A snowman with a hat, a carrot and stick arms; one arm throws. */
function snowman() {
  const g = new Group();
  const snow = new MeshStandardMaterial({ color: 0xf6f8fb, roughness: 1 });
  oval(g, snow, 0, 0.8, 0, 0.85, 0.8, 0.85);
  oval(g, snow, 0, 2.0, 0, 0.62, 0.58, 0.62);
  oval(g, snow, 0, 2.95, 0, 0.45, 0.43, 0.45);
  for (const side of [-1, 1]) oval(g, 0x1d1d1d, side * 0.15, 3.05, 0.4, 0.05, 0.05, 0.04);
  rod(g, 0xe8792b, [0, 2.95, 0.4], [0, 2.92, 0.85], 0.06, true);
  drum(g, 0x1d1d1d, 0, 3.4, 0, 0.32, 0.08);
  drum(g, 0x1d1d1d, 0, 3.65, 0, 0.22, 0.5);
  for (const y of [1.85, 2.15]) oval(g, 0x1d1d1d, 0, y, 0.6, 0.05, 0.05, 0.04);
  rod(g, 0x5a3a22, [-0.55, 2.1, 0], [-1.2, 2.5, 0.1], 0.04);
  const arm = new Group();
  arm.position.set(0.55, 2.1, 0);
  rod(arm, 0x5a3a22, [0, 0, 0], [0.7, 0.4, 0.1], 0.04);
  g.add(arm);
  g.userData.arm = arm;
  g.traverse((part) => {
    if (part instanceof Mesh) part.castShadow = true;
  });
  return g;
}

/** Snowmen along the left rim of the old way, throwing snowballs at whoever flies there. */
export class Snowmen extends Group {
  private readonly men: { body: Group; s: number; at: Vector3; next: number; swing: number }[] = [];
  private balls: Flying[] = [];
  private made = 0;
  private time = 0;
  private readonly ball = new SphereGeometry(0.35, 10, 8);
  private readonly material = new MeshStandardMaterial({ color: 0xffffff, roughness: 1 });

  constructor() {
    super();
    for (let s = SPLIT_FROM + 110; s < SPLIT_TO - 80; s += 85) {
      const body = snowman();
      const w = halfWidth(s);
      point(s, -w - 5, rimY(s) + 1.5, body.position);
      body.rotation.y = headingAt(s) - Math.PI / 2;
      this.add(body);
      this.men.push({ body, s, at: body.position.clone().add(new Vector3(0, 2.6, 0)), next: 0, swing: 0 });
    }
  }

  /** `targets`: the gliders in the old way, with their position and velocity. */
  update(dt: number, targets: { at: Vector3; velocity: Vector3 }[]) {
    this.time += dt;
    for (const man of this.men) {
      man.swing = Math.max(0, man.swing - dt * 3);
      (man.body.userData.arm as Group).rotation.z = -man.swing * 2;
      for (const target of targets) {
        const ahead = man.at.z - target.at.z;
        if (ahead < 15 || ahead > 75 || this.time < man.next) continue;
        man.next = this.time + 1.1;
        man.swing = 1;
        // Aimed where the glider will be, with a little scatter: it can be dodged.
        const flight = 1.3;
        const aim = target.at.clone().addScaledVector(target.velocity, flight).add(new Vector3((Math.random() - 0.5) * 2, 0.5, 0));
        const velocity = aim.sub(man.at).divideScalar(flight);
        velocity.y += 0.5 * 9 * flight;
        const mesh = new Mesh(this.ball, this.material);
        mesh.position.copy(man.at);
        mesh.castShadow = true;
        this.add(mesh);
        this.balls.push({ mesh, velocity, spin: new Vector3(), age: 0, id: `ball${this.made++}`, gravity: 9 });
      }
    }
    this.balls = updateFlying(this.balls, dt, 3);
  }

  hazards(): Hazard[] {
    return this.balls.map((b) => ({ id: b.id, at: b.mesh.position, r: 0.6, kind: 'snowball' as const }));
  }
}

/** A reindeer: body, legs, a head with antlers and a red nose for the first one. */
function reindeer(lead: boolean) {
  const g = new Group();
  const fur = new MeshStandardMaterial({ color: 0x7a5232, roughness: 0.9 });
  oval(g, fur, 0, 1.1, 0, 0.32, 0.3, 0.7);
  rod(g, fur, [0, 1.25, 0.55], [0, 1.7, 0.85], 0.12, true);
  oval(g, fur, 0, 1.75, 0.95, 0.16, 0.15, 0.24);
  oval(g, lead ? 0xff2a1a : 0x2a1a10, 0, 1.73, 1.2, 0.06, 0.06, 0.06);
  for (const side of [-1, 1]) {
    rod(g, 0xd8c39a, [side * 0.08, 1.88, 0.9], [side * 0.3, 2.25, 0.8], 0.03);
    rod(g, 0xd8c39a, [side * 0.2, 2.07, 0.85], [side * 0.35, 2.15, 1.0], 0.02);
    for (const z of [-0.45, 0.45]) {
      const leg = new Group();
      leg.position.set(side * 0.16, 0.95, z);
      rod(leg, fur, [0, 0, 0], [0, -0.75, 0.05], 0.06, true);
      g.add(leg);
      (g.userData.legs ??= []).push(leg);
    }
  }
  return g;
}

/** The sleigh with reindeer flies across the canyon, dropping presents for the gliders to catch. */
export class Sleigh extends Group {
  readonly s = MARKS.sleigh;
  private readonly team = new Group();
  private time = -1;
  private gifts: (Flying & { taken: boolean })[] = [];
  private dropAt = 0;
  private made = 0;
  private readonly rnd = random(131);
  private readonly w: number;

  constructor() {
    super();
    this.w = halfWidth(this.s);
    const sleigh = new Group();
    box(sleigh, 0xb3261e, 0, 0.6, 0, 1.4, 0.7, 2.4);
    box(sleigh, 0xb3261e, 0, 1.1, -0.9, 1.4, 0.6, 0.5);
    for (const x of [-0.6, 0.6]) rod(sleigh, 0xe6c35a, [x, 0, -1.2], [x, 0, 1.6], 0.05);
    // The driver in red with a white beard.
    oval(sleigh, 0xc8281e, 0, 1.4, -0.3, 0.38, 0.45, 0.32);
    oval(sleigh, 0xf1d2b6, 0, 2.0, -0.25, 0.18, 0.2, 0.18);
    oval(sleigh, 0xffffff, 0, 1.85, -0.1, 0.2, 0.2, 0.14);
    rod(sleigh, 0xc8281e, [0, 2.15, -0.25], [0, 2.5, -0.4], 0.17, true);
    oval(sleigh, 0xffffff, 0, 2.5, -0.42, 0.07, 0.07, 0.07);
    // A sack of presents.
    oval(sleigh, 0x8a6a3a, 0, 1.2, -0.95, 0.45, 0.45, 0.4);
    this.team.add(sleigh);
    for (let k = 0; k < 4; k++) {
      const deer = reindeer(k === 3);
      deer.position.set(k % 2 ? 0.55 : -0.55, 0, 3 + Math.floor(k / 2) * 2.2);
      this.team.add(deer);
    }
    this.team.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
    this.team.visible = false;
    this.add(this.team);
  }

  update(dt: number, nearest: number) {
    if (this.time < 0 && this.s - nearest < 90) this.time = 0;
    if (this.time >= 0) {
      this.time += dt;
      const t = this.time;
      // From the right wall to the left, over the gliders' heads, a little ahead of them.
      const u = MathUtils.lerp(this.w + 8, -this.w - 8, t / 7);
      const s = nearest + 42 - t * 2;
      this.team.visible = t < 7.5;
      point(s, u, baseY(s) + 8 + Math.sin(t * 2) * 0.6, this.team.position);
      this.team.rotation.y = headingAt(s) - Math.PI / 2;
      for (const deer of this.team.children.slice(1)) {
        for (const [k, leg] of ((deer.userData.legs ?? []) as Group[]).entries()) leg.rotation.x = Math.sin(t * 12 + k * 1.6) * 0.6;
      }
      if (t < 7 && t > this.dropAt && Math.abs(u) < this.w) {
        this.dropAt = t + 0.4;
        const gift = new Group();
        const colors = [0xd23a2e, 0x2f7fd0, 0x3aa05a, 0xf2b33d, 0xc04fc0];
        box(gift, colors[this.made % colors.length], 0, 0, 0, 0.7, 0.6, 0.7);
        box(gift, 0xffffff, 0, 0, 0, 0.72, 0.62, 0.14);
        box(gift, 0xffffff, 0, 0, 0, 0.14, 0.62, 0.72);
        oval(gift, 0xffffff, 0, 0.36, 0, 0.18, 0.1, 0.18);
        gift.scale.setScalar(1.3);
        gift.position.copy(this.team.position).add(new Vector3(0, 0.4, 0));
        this.add(gift);
        this.gifts.push({
          mesh: gift,
          velocity: tangent(s).multiplyScalar(-1).add(new Vector3(0, -1, 0)),
          spin: new Vector3(0, 1.5, 0),
          age: 0,
          id: `gift${this.made++}`,
          gravity: 0.6,
          taken: false,
        });
      }
    }
    for (const gift of this.gifts) {
      // Falling slowly, as if they had little parachutes.
      gift.velocity.y = Math.max(gift.velocity.y, -2.6);
      if (gift.taken) gift.mesh.scale.multiplyScalar(Math.exp(-8 * dt));
    }
    this.gifts = updateFlying(this.gifts, dt, 9) as typeof this.gifts;
  }

  catches(): Catch[] {
    return this.gifts
      .filter((g) => !g.taken)
      .map((g) => ({ id: g.id, at: g.mesh.position, r: 1.4, take: () => (g.taken = true) }));
  }
}

/** A bauble-like thing on a string: a firework rocket to collect for nitro. */
export function rocketPickup() {
  const g = new Group();
  const body = new Mesh(new CylinderGeometry(0.22, 0.22, 1.2, 12), new MeshStandardMaterial({ color: 0xd23a2e, roughness: 0.4, emissive: 0x3a0800 }));
  g.add(body);
  for (let k = 0; k < 3; k++) {
    const band = new Mesh(new CylinderGeometry(0.235, 0.235, 0.12, 12), new MeshStandardMaterial({ color: 0xf6d35b, roughness: 0.3, metalness: 0.4 }));
    band.position.y = -0.4 + k * 0.4;
    g.add(band);
  }
  const tip = new Mesh(new CylinderGeometry(0, 0.26, 0.45, 12), new MeshStandardMaterial({ color: 0xf6d35b, roughness: 0.3, metalness: 0.4 }));
  tip.position.y = 0.82;
  g.add(tip);
  rod(g, 0x8a6440, [0, -0.6, 0], [0, -1.6, 0], 0.03);
  oval(g, 0xffd34d, 0, 1.15, 0, 0.12, 0.12, 0.12);
  g.scale.setScalar(1.3);
  return g;
}

/** A sock stuck on a glider after the laundry line. */
export function stuckSock() {
  const g = new Group();
  box(g, 0xe06666, 0, -0.3, 0, 0.18, 0.6, 0.05);
  box(g, 0xe06666, 0.09, -0.62, 0, 0.34, 0.16, 0.05);
  box(g, 0xffffff, 0, 0, 0, 0.19, 0.1, 0.06);
  g.scale.setScalar(1.6);
  return g;
}
