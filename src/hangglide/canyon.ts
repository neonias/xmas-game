import {
  BufferAttribute,
  CanvasTexture,
  SRGBColorSpace,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  TorusGeometry,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Scene,
  SphereGeometry,
  Vector3,
} from 'three';
import { box, canvasMaterial, drum, oval, rod, signMaterial, tree, withWinterArt } from '../art';
import { realVillage } from '../houses/standalone-village';
import { eggRoute } from '../route';
import { sky } from '../world';
import { haystack } from '../skydive/scenery';
import { Avalanche, CableCar, LaundryLine, rocketPickup, Sleigh, Snowmen } from './events';
import {
  baseY,
  CAVE_END,
  CAVE_START,
  caveShare,
  ceilingY,
  floorY,
  halfWidth,
  headingAt,
  HILL,
  inCave,
  MARKS,
  OPEN_FROM,
  OPEN_TO,
  point,
  RIDGE,
  RIDGE_U,
  ridgeRise,
  ridgeTop,
  rimY,
  SPLIT_FROM,
  SPLIT_TO,
  STREET_S,
  S_MAX,
  S_MIN,
  TARGET,
  TARGET_RADIUS,
  TARGET_S,
  VILLAGE,
} from './course';

const xyz = (v: Vector3) => [v.x, v.y, v.z] as [number, number, number];

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Something to fly round: it spans s ± `rs`, u ± `ru` and the heights `h0`–`h1` over `baseY(s)`. */
export type Obstacle = { s: number; u: number; rs: number; ru: number; h0: number; h1: number; kind: 'rock' | 'ice' | 'cave' | 'laundry' };
/** A Christmas bauble (points) or a firework rocket (nitro) on a rope, to collect. */
export type Pickup = { s: number; u: number; h: number; mesh: Group | Mesh; taken: boolean; kind: 'bauble' | 'rocket' };
/** A wreath on a rope or a hoop on a pole: flying through it scores, more for a smaller one. */
export type Ring = { s: number; u: number; h: number; r: number; points: number; kind: 'wreath' | 'hoop'; passed: [boolean, boolean]; mesh: Group };

/** The ring sizes: radius and points. */
const RINGS: [number, number][] = [
  [3, 5],
  [2, 10],
  [1.3, 20],
];

const SNOW = new Color(0xeef3f8);
const ICE = new Color(0xc9dfeb);
const ROCK = [new Color(0x8f8478), new Color(0x7a6e62), new Color(0x675d53), new Color(0x544c45)];

/** Rough, repeatable noise for the rock walls. */
function wobble(s: number, k: number) {
  return Math.sin(s * 0.13 + k * 1.7) * 1.1 + Math.sin(s * 0.047 + k * 3.1) * 2.2 + Math.sin(s * 0.71 + k * 5.3) * 0.45;
}

/** A target painted on the snow: red and white rings. */
function targetMaterial() {
  return canvasMaterial(256, 256, (ctx) => {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#f7f4ec' : '#d23a2e';
      ctx.beginPath();
      ctx.arc(128, 128, 126 - i * 25, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** A bat: a dark body, wide wings that flap, and glowing eyes, so it shows in the dark. */
function bat() {
  const g = new Group();
  const dark = new MeshStandardMaterial({ color: 0x5a4668, roughness: 0.8, emissive: 0x2c1a3a, emissiveIntensity: 1 });
  oval(g, dark, 0, 0, 0, 0.14, 0.12, 0.22);
  oval(g, dark, 0, 0.06, 0.2, 0.09, 0.09, 0.09);
  for (const side of [-1, 1]) {
    const wing = new Group();
    wing.position.set(side * 0.1, 0.02, 0);
    const skin = new Mesh(
      new PlaneGeometry(0.8, 0.42),
      new MeshStandardMaterial({ color: 0x6a5278, side: DoubleSide, emissive: 0x30203e, emissiveIntensity: 1 }),
    );
    skin.rotation.x = -Math.PI / 2;
    skin.position.x = side * 0.4;
    wing.add(skin);
    g.add(wing);
    g.userData[side < 0 ? 'left' : 'right'] = wing;
    oval(g, dark, side * 0.05, 0.15, 0.22, 0.025, 0.06, 0.02);
    // Eyes that glow in the dark.
    oval(g, new MeshStandardMaterial({ color: 0xffe36a, emissive: 0xffb020, emissiveIntensity: 4 }), side * 0.035, 0.09, 0.28, 0.024, 0.024, 0.015);
  }
  g.scale.setScalar(3.2);
  return g;
}

/** A flock of bats that flies at the gliders out of the dark, into their lamps, when they come near. */
export class BatSwarm extends Group {
  readonly bats: Group[] = [];
  private readonly offsets: Vector3[] = [];
  private time = 0;
  /** -1 waiting, then the seconds since they took off. */
  flying = -1;

  constructor(
    readonly at: number,
    private readonly drift: number,
    rnd: () => number,
  ) {
    super();
    for (let i = 0; i < 14; i++) {
      const b = bat();
      this.bats.push(b);
      this.offsets.push(new Vector3((rnd() - 0.5) * 13, (rnd() - 0.5) * 11, rnd() * 22));
      this.add(b);
    }
    this.visible = false;
  }

  /** Where bat k is: (s, u, h). */
  place(k: number) {
    const t = Math.max(0, this.flying);
    const o = this.offsets[k];
    return new Vector3(this.at + o.z - t * 7, o.x + this.drift * t * 1.2 + Math.sin(t * 5 + k) * 0.9, o.y + Math.sin(t * 3 + k * 2) * 1.2);
  }

  /** A new bat like these, to cling to a glider. */
  static one() {
    return bat();
  }

  update(dt: number, nearest: number) {
    this.time += dt;
    if (this.flying < 0 && this.at - nearest < 95) this.flying = 0;
    if (this.flying < 0) return;
    this.flying += dt;
    this.visible = this.flying < 6;
    for (const [k, b] of this.bats.entries()) {
      const p = this.place(k);
      point(p.x, p.y, baseY(p.x) + p.z, b.position);
      b.rotation.y = headingAt(p.x) + Math.PI;
      const flap = Math.sin(this.time * 20 + k) * 0.9;
      (b.userData.left as Group).rotation.z = -flap;
      (b.userData.right as Group).rotation.z = flap;
    }
  }
}

/**
 * Everything the gliders fly through: the hill, the canyon with its rocks and baubles, the cave with
 * its stalactites, stalagmites, columns and bats, and the valley with Dolné Otrokovce and the home.
 */
export class CanyonScenery {
  readonly scene = new Scene();
  readonly sun = new DirectionalLight(0xfff0d8, 2.4);
  readonly hemi = new HemisphereLight(0xdfeaf5, 0x8b8f99, 1.7);
  readonly obstacles: Obstacle[] = [];
  readonly pickups: Pickup[] = [];
  readonly rings: Ring[] = [];
  readonly cableCar = new CableCar();
  readonly laundry = new LaundryLine();
  readonly avalanche = new Avalanche();
  readonly snowmen = new Snowmen();
  readonly sleigh = new Sleigh();
  readonly swarms: BatSwarm[] = [];
  /** Head lamps for the cave, one per glider. */
  readonly lamps = [new PointLight(0xfff1d0, 0, 45, 1.2), new PointLight(0xfff1d0, 0, 45, 1.2)];
  readonly hay = haystack();
  readonly haySpot: Vector3;
  private readonly sky = sky();
  private readonly haze = new Color(0xc4d3dc);
  private readonly dark = new Color(0x08080b);
  private readonly fog = new Fog(0xc4d3dc, 500, 3800);
  /** The light at the end of the cave, seen only from inside. */
  private readonly exitGlow: Mesh;

  constructor() {
    this.scene.background = this.haze.clone();
    this.scene.fog = this.fog;
    this.scene.add(this.sky, this.hemi);
    this.sun.position.set(-60, 120, 40);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 320 });
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target, ...this.lamps);

    const ground = new Mesh(new PlaneGeometry(9000, 9000), new MeshStandardMaterial({ color: 0xe9eef4, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.06;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.scene.add(this.canyon(), this.caveRoof());
    this.addHill();
    this.addRimTrees();
    this.scene.add(this.ridge(), this.cableCar, this.laundry, this.avalanche, this.snowmen, this.sleigh);
    const band = this.laundry;
    this.obstacles.push({ s: band.s, u: 0, rs: 1.2, ru: 200, h0: band.h0, h1: band.h1, kind: 'laundry' });
    this.addCollectibles();
    this.addCanyonObstacles();
    this.addCave();
    this.haySpot = point(TARGET_S + 4, 17, 0);
    this.addValley();

    // A soft glow, bright in the middle and fading out at the edge.
    const glow = document.createElement('canvas');
    glow.width = glow.height = 256;
    const ctx = glow.getContext('2d')!;
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, 'rgba(255, 250, 232, 1)');
    gradient.addColorStop(0.35, 'rgba(255, 240, 200, 0.9)');
    gradient.addColorStop(0.7, 'rgba(255, 226, 170, 0.35)');
    gradient.addColorStop(1, 'rgba(255, 220, 160, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    const texture = new CanvasTexture(glow);
    texture.colorSpace = SRGBColorSpace;
    this.exitGlow = new Mesh(
      new PlaneGeometry(30, 30),
      new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    );
    point(CAVE_END + 30, 0, baseY(CAVE_END + 30), this.exitGlow.position);
    this.exitGlow.rotation.y = headingAt(CAVE_END) + Math.PI;
    this.scene.add(this.exitGlow);
  }

  /** The canyon as one mesh: a cross-section every few metres, from the far hills on the left to the right. */
  private canyon() {
    const step = 5;
    const rows: { u: number; y: number; c: Color }[][] = [];
    for (let s = S_MIN; s <= S_MAX; s += step) {
      const w = halfWidth(s),
        f = floorY(s),
        r = rimY(s);
      const open = MathUtils.smoothstep(s, 1900, OPEN_TO + 200);
      // Far hills round the valley, plateau elsewhere.
      const far = MathUtils.lerp(r + 26, f + 70, open);
      const row: { u: number; y: number; c: Color }[] = [];
      const side = (dir: number) => {
        const k = dir < 0 ? 0 : 10;
        const pts: { u: number; y: number; c: Color }[] = [
          { u: dir * (w + 900), y: far + 30, c: SNOW },
          { u: dir * (w + 220), y: far, c: SNOW },
          { u: dir * (w + 60), y: MathUtils.lerp(r + 8, f + 18, open), c: SNOW },
          { u: dir * (w + 12), y: r + 2, c: SNOW },
          { u: dir * (w + 3 + wobble(s, k) * 0.3), y: r, c: SNOW },
        ];
        // The rock face, with ledges, from the rim down to the floor.
        for (let j = 1; j <= 5; j++) {
          const v = j / 6;
          pts.push({
            u: dir * (w + 1.5 + wobble(s, k + j) * (1 - open)),
            y: MathUtils.lerp(r, f, v),
            c: ROCK[Math.min(3, Math.floor(v * 4 + ((Math.sin(s * 0.05 + j) + 1) / 2) * 0.8))],
          });
        }
        pts.push({ u: dir * (w - 2), y: f + 1.2, c: caveShare(s, 15) > 0.5 ? ROCK[3] : SNOW });
        if (dir > 0) pts.reverse();
        return pts;
      };
      row.push(...side(-1));
      // The cave's floor is bare rock, the canyon's is snow and a frozen stream.
      const bare = caveShare(s, 15) > 0.5;
      // In the valley the floor is flat, just under the snowfield the village stands on.
      const flat = MathUtils.smoothstep(s, OPEN_FROM, OPEN_TO);
      row.push(
        { u: -w * 0.45, y: f + 0.3 - 0.45 * flat, c: bare ? ROCK[2] : SNOW },
        { u: 0, y: f - 0.4 + 0.25 * flat, c: bare ? ROCK[3] : ICE },
        { u: w * 0.45, y: f + 0.3 - 0.45 * flat, c: bare ? ROCK[2] : SNOW },
      );
      row.push(...side(1));
      rows.push(row);
    }
    const n = rows[0].length;
    const positions = new Float32Array(rows.length * n * 3);
    const colors = new Float32Array(rows.length * n * 3);
    const v = new Vector3();
    const rnd = random(3);
    for (const [i, row] of rows.entries()) {
      const s = S_MIN + i * step;
      for (const [j, p] of row.entries()) {
        point(s, p.u, p.y, v);
        positions.set([v.x, v.y, v.z], (i * n + j) * 3);
        const shade = 0.92 + rnd() * 0.12;
        colors.set([p.c.r * shade, p.c.g * shade, p.c.b * shade], (i * n + j) * 3);
      }
    }
    const index: number[] = [];
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const a = i * n + j,
          b = a + 1,
          c = a + n,
          d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: DoubleSide }));
    mesh.receiveShadow = true;
    return mesh;
  }

  /** The mountain over the cave: its rough ceiling inside, a hump of rock and snow outside, closed at both ends. */
  private caveRoof() {
    const step = 4;
    const rows: Vector3[][] = [];
    for (let s = CAVE_START; s <= CAVE_END + 0.01; s += step) {
      const w = halfWidth(s) + 3,
        c = ceilingY(s),
        r = rimY(s);
      const profile: [number, number][] = [
        [-w, c],
        [-w * 0.5, c + 0.8 + wobble(s, 21) * 0.3],
        [0, c + 1.4 + wobble(s, 22) * 0.4],
        [w * 0.5, c + 0.8 + wobble(s, 23) * 0.3],
        [w, c],
        [w + 45, r + 10],
        [w * 0.6, r + 30 + wobble(s, 24)],
        [-w * 0.6, r + 30 + wobble(s, 25)],
        [-w - 45, r + 10],
      ];
      rows.push(profile.map(([u, y]) => point(s, u, y)));
    }
    const n = rows[0].length;
    const verts: Vector3[] = rows.flat();
    const index: number[] = [];
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < n; j++) {
        const a = i * n + j,
          b = i * n + ((j + 1) % n),
          c = a + n,
          d = b + n;
        index.push(a, c, b, b, c, d);
      }
    }
    // The ends: a fan from the middle of each cross-section.
    for (const row of [0, rows.length - 1]) {
      const middle = rows[row].reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(n);
      const m = verts.length;
      verts.push(middle);
      for (let j = 0; j < n; j++) index.push(m, row * n + j, row * n + ((j + 1) % n));
    }
    const positions = new Float32Array(verts.length * 3);
    const colors = new Float32Array(verts.length * 3);
    for (const [i, p] of verts.entries()) {
      positions.set([p.x, p.y, p.z], i * 3);
      const k = i % n;
      const color = k >= 5 && k <= 8 && i < rows.length * n ? (k === 6 || k === 7 ? SNOW : ROCK[0]) : ROCK[2];
      colors.set([color.r, color.g, color.b], i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** The hilltop: a wooden take-off ramp, a flag and a few pines. */
  private addHill() {
    const g = new Group();
    const wood = new MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9 });
    // The ramp runs to the edge (s = 0), a little downhill.
    const ramp = new Group();
    point(-6, 0, HILL + 0.35, ramp.position);
    ramp.rotation.y = headingAt(0);
    box(ramp, wood, 0, 0, 0, 7, 0.18, 14);
    for (const x of [-3.3, 3.3]) box(ramp, wood, x, 0.45, 0, 0.12, 0.7, 14);
    ramp.rotation.x = 0.04;
    g.add(ramp);
    const flag = new Group();
    point(-14, -9, HILL, flag.position);
    drum(flag, 0xd8d8d8, 0, 3, 0, 0.06, 6);
    const cloth = new Mesh(
      new PlaneGeometry(1.8, 1.1),
      signMaterial('ŠTART', { background: '#d23a2e', color: '#ffffff' }),
    );
    cloth.material.side = DoubleSide;
    cloth.position.set(0.95, 5.3, 0);
    flag.add(cloth);
    g.add(flag);
    withWinterArt(true, () => {
      const rnd = random(41);
      for (let i = 0; i < 14; i++) {
        const s = -150 + rnd() * 140;
        const side = rnd() < 0.5 ? -1 : 1;
        const u = side * (14 + rnd() * 9);
        const t = tree(7 + rnd() * 5, 3 + rnd() * 1.5, i + 100, true, i % 4 === 0);
        point(s, u, HILL, t.position);
        g.add(t);
      }
    });
    g.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
    });
    this.scene.add(g);
  }

  /** Snowy pines along both rims. */
  private addRimTrees() {
    const g = new Group();
    withWinterArt(true, () => {
      const rnd = random(17);
      for (let s = 20; s < 1980; s += 26 + rnd() * 30) {
        if (s > CAVE_START - 10 && s < CAVE_END + 10) continue;
        for (const side of [-1, 1]) {
          if (rnd() < 0.35) continue;
          const extra = 16 + rnd() * 40;
          const w = halfWidth(s);
          const r = rimY(s);
          const t = tree(8 + rnd() * 6, 3.5 + rnd() * 2, Math.floor(s) + side, true);
          point(s, side * (w + extra), r + 2 + ((extra - 12) / 48) * 6, t.position);
          g.add(t);
        }
      }
    });
    this.scene.add(g);
  }

  /** The rocky ridge that splits the canyon into the old way (left) and Harry's branch (right). */
  private ridge() {
    const rows: { u: number; y: number; c: Color }[][] = [];
    const step = 5;
    for (let s = SPLIT_FROM; s <= SPLIT_TO; s += step) {
      const f = floorY(s);
      const top = Math.max(f, ridgeTop(s));
      const height = top - f;
      const half = RIDGE + 3;
      rows.push([
        { u: -half - 2, y: f - 0.5, c: SNOW },
        { u: -half + wobble(s, 31) * 0.4, y: f + height * 0.35, c: ROCK[2] },
        { u: -RIDGE * 0.9 + wobble(s, 32) * 0.3, y: f + height * 0.75, c: ROCK[1] },
        { u: -RIDGE * 0.45, y: top, c: SNOW },
        { u: 0, y: top + Math.min(3, height * 0.1), c: SNOW },
        { u: RIDGE * 0.45, y: top, c: SNOW },
        { u: RIDGE * 0.9 + wobble(s, 33) * 0.3, y: f + height * 0.75, c: ROCK[1] },
        { u: half + wobble(s, 34) * 0.4, y: f + height * 0.35, c: ROCK[2] },
        { u: half + 2, y: f - 0.5, c: SNOW },
      ].map((p) => ({ ...p, u: p.u + RIDGE_U })));
    }
    const n = rows[0].length;
    const positions = new Float32Array(rows.length * n * 3);
    const colors = new Float32Array(rows.length * n * 3);
    const v = new Vector3();
    for (const [i, row] of rows.entries()) {
      for (const [j, p] of row.entries()) {
        point(SPLIT_FROM + i * step, p.u, p.y, v);
        positions.set([v.x, v.y, v.z], (i * n + j) * 3);
        colors.set([p.c.r, p.c.g, p.c.b], (i * n + j) * 3);
      }
    }
    const index: number[] = [];
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const a = i * n + j;
        index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** Where a rope can hang across at s: the whole canyon, or one branch where the ridge stands. */
  private span(s: number, branch: -1 | 0 | 1): [number, number] {
    const w = halfWidth(s);
    if (branch === 0 || ridgeRise(s) <= 0) return [-w, w];
    return branch < 0 ? [-w, RIDGE_U - RIDGE - 2] : [RIDGE_U + RIDGE + 2, w];
  }

  /** A rope across at height y, between u0 and u1. */
  private rope(s: number, u0: number, u1: number, y: number) {
    const rope = new Group();
    rod(rope, 0xb9a27a, xyz(point(s, u0 - 2, y)), xyz(point(s, u1 + 2, y)), 0.05);
    this.scene.add(rope);
    return rope;
  }

  /** A row of baubles hanging from a rope across at s. */
  private baubleRow(s: number, branch: -1 | 0 | 1, rnd: () => number) {
    const colors = [0xd23a2e, 0xf2b33d, 0x2f7fd0, 0x3aa05a, 0xc04fc0];
    const [u0, u1] = this.span(s, branch);
    const h = (rnd() - 0.4) * 12;
    const y = baseY(s) + h;
    const rope = this.rope(s, u0, u1, y + 3.2);
    for (let k = 0; k < 3; k++) {
      const u = MathUtils.lerp(u0, u1, 0.2 + k * 0.3) + (rnd() - 0.5) * 4;
      const ball = new Mesh(
        new SphereGeometry(1.1, 18, 14),
        new MeshStandardMaterial({ color: colors[Math.floor(rnd() * colors.length)], roughness: 0.25, metalness: 0.35, emissive: 0x221100 }),
      );
      point(s, u, y, ball.position);
      rod(rope, 0xb9a27a, [ball.position.x, y + 3.2, ball.position.z], [ball.position.x, y + 1.1, ball.position.z], 0.025);
      drum(rope, 0xd8c27a, ball.position.x, y + 1.15, ball.position.z, 0.22, 0.25);
      ball.castShadow = true;
      this.scene.add(ball);
      this.pickups.push({ s, u, h, mesh: ball, taken: false, kind: 'bauble' });
    }
  }

  /** A firework rocket on a string, for nitro. */
  private rocket(s: number, u: number, h: number) {
    const mesh = rocketPickup();
    point(s, u, baseY(s) + h, mesh.position);
    const top = mesh.position.y + 6;
    const rope = new Group();
    rod(rope, 0xb9a27a, [mesh.position.x, top, mesh.position.z], [mesh.position.x, mesh.position.y + 1.5, mesh.position.z], 0.02);
    this.scene.add(rope, mesh);
    this.pickups.push({ s, u, h, mesh, taken: false, kind: 'rocket' });
  }

  /** A wreath on a rope (`hoop` false) or a golden hoop on a pole, size 0 big … 2 small. */
  private ring(s: number, u: number, h: number, size: number, hoop: boolean) {
    const [r, points] = RINGS[size];
    const g = new Group();
    point(s, u, baseY(s) + h, g.position);
    g.rotation.y = headingAt(s);
    if (hoop) {
      const gold = new MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.25, metalness: 0.7, emissive: 0x3a2800 });
      g.add(new Mesh(new TorusGeometry(r, 0.14, 8, 40), gold));
      const pole = floorY(s) - g.position.y;
      rod(g, 0xd9b24a, [0, -r, 0], [0, pole, 0], 0.12);
    } else {
      const green = new MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.9 });
      g.add(new Mesh(new TorusGeometry(r, 0.3, 8, 36), green));
      // Little red berries and a bow at the top.
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        oval(g, k % 2 ? 0xd23a2e : 0xf2c94c, Math.cos(a) * r, Math.sin(a) * r, 0.25, 0.13, 0.13, 0.13);
      }
      for (const side of [-1, 1]) oval(g, 0xd23a2e, side * 0.28, r + 0.1, 0.2, 0.3, 0.17, 0.08).rotation.z = side * 0.5;
      rod(g, 0xb9a27a, [0, r + 0.2, 0], [0, r + 4.5, 0], 0.03);
    }
    g.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
    this.scene.add(g);
    this.rings.push({ s, u, h, r, points, kind: hoop ? 'hoop' : 'wreath', passed: [false, false], mesh: g });
  }

  /** Baubles, wreaths and rockets along the way, and the hoops in Harry's branch. */
  private addCollectibles() {
    const rnd = random(29);
    const height = () => (rnd() - 0.45) * 12;
    // Before the split: baubles, wreaths, rockets round the cable car and the laundry.
    for (const s of [45, 80, 115, 150, 190, 230, 350, 390, 430, 530]) this.baubleRow(s, 0, rnd);
    for (const s of [65, 135, 210, 270, 370, 455, 515]) this.ring(s, (rnd() - 0.5) * 30, height(), Math.floor(rnd() * 3), false);
    this.rocket(100, -8, 2);
    this.rocket(100, 8, 2);
    this.rocket(330, 0, -6);
    // The old way, on the left.
    for (let s = SPLIT_FROM + 90; s < SPLIT_TO - 60; s += 60) this.baubleRow(s, -1, rnd);
    for (let s = SPLIT_FROM + 120; s < SPLIT_TO - 60; s += 120) this.ring(s, -26 + (rnd() - 0.5) * 30, height(), Math.floor(rnd() * 3), false);
    this.rocket(SPLIT_FROM + 300, -26, 0);
    // Harry's branch, on the right: hoops all the way, and rockets for the chase.
    for (let s = SPLIT_FROM + 100; s < SPLIT_TO - 50; s += 38) this.ring(s, 44 + (rnd() - 0.5) * 24, height(), Math.floor(rnd() * 3), true);
    for (const s of [SPLIT_FROM + 80, SPLIT_FROM + 210, SPLIT_FROM + 340, SPLIT_FROM + 470]) this.rocket(s, 44 + (rnd() - 0.5) * 16, height());
    // After the split, round grandma, and before the cave.
    for (const s of [1200, 1330, 1800, 1880, 1960, 2040]) this.baubleRow(s, 0, rnd);
    for (const s of [1240, 1840, 1920, 2010]) this.ring(s, (rnd() - 0.5) * 30, height(), Math.floor(rnd() * 3), false);
    this.rocket(1860, 0, 4);
  }

  /** Rock spurs from the walls and an icy arch with icicles. */
  private addCanyonObstacles() {
    const rnd = random(53);
    const rock = new MeshStandardMaterial({ color: 0x7a6e62, roughness: 0.95, flatShading: true });
    const ice = new MeshStandardMaterial({ color: 0xcfe9f5, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.88 });
    let side = 1;
    for (let s = MARKS.obstacles + 20; s < MARKS.breakdown - 15; s += 42) {
      if (Math.abs(s - MARKS.avalanche) < 30) continue;
      const kind = Math.floor((s - MARKS.obstacles) / 42) % 3;
      const w = halfWidth(s);
      const base = baseY(s);
      if (kind === 2) {
        // An icy arch across the canyon, icicles hanging under it: fly low.
        const top = 9 + rnd() * 4;
        const arch = new Group();
        point(s, 0, base + top + 2.5, arch.position);
        arch.rotation.y = headingAt(s);
        box(arch, rock, 0, 0, 0, w * 2 + 6, 5, 7);
        box(arch, new MeshStandardMaterial({ color: 0xeef3f8, roughness: 1 }), 0, 2.7, 0, w * 2 + 6, 0.6, 7.4);
        for (let k = 0; k < 18; k++) {
          const length = 3 + rnd() * 4.5;
          const x = -w + (k + 0.5) * ((w * 2) / 18);
          const cone = new Mesh(new ConeGeometry(0.35 + rnd() * 0.25, length, 7), ice);
          cone.rotation.x = Math.PI;
          cone.position.set(x, -2.5 - length / 2, (rnd() - 0.5) * 4);
          arch.add(cone);
        }
        arch.traverse((part) => {
          if (part instanceof Mesh) part.castShadow = true;
        });
        this.scene.add(arch);
        this.obstacles.push({ s, u: 0, rs: 3.8, ru: w, h0: top - 5, h1: 60, kind: 'ice' });
        continue;
      }
      // A spur from one wall, at some height: go round it, over it or under it.
      side = -side;
      const reach = w * (0.5 + rnd() * 0.15);
      const h = (rnd() - 0.5) * 14;
      const thick = 6;
      const spur = new Group();
      point(s, side * (w - reach / 2 + 1), base + h, spur.position);
      spur.rotation.y = headingAt(s);
      box(spur, rock, 0, 0, 0, reach + 2, thick, 9);
      oval(spur, rock, side * (reach / 2), 0, 0, 2.2, thick * 0.55, 4.2);
      box(spur, new MeshStandardMaterial({ color: 0xeef3f8, roughness: 1 }), 0, thick / 2 + 0.2, 0, reach + 2, 0.5, 9);
      spur.traverse((part) => {
        if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
      });
      this.scene.add(spur);
      this.obstacles.push({ s, u: side * (w - reach / 2 + 1), rs: 4.5, ru: reach / 2 + 1.5, h0: h - thick / 2, h1: h + thick / 2, kind: 'rock' });
    }
  }

  /** Stalactites, stalagmites and columns in rows through the cave, always with a way past, and bats. */
  private addCave() {
    const rnd = random(71);
    const stone = new MeshStandardMaterial({ color: 0xb7a58c, roughness: 0.8 });
    const wet = new MeshStandardMaterial({ color: 0x9c8a73, roughness: 0.5 });
    for (let s = CAVE_START + 40; s < CAVE_END - 40; s += 19 + rnd() * 6) {
      const floor = floorY(s),
        ceiling = ceilingY(s),
        base = baseY(s);
      const height = ceiling - floor;
      const kind = Math.floor(rnd() * 3);
      // Each row leaves a gap somewhere.
      const gap = (rnd() - 0.5) * 10;
      const spots = [-6.5, -2.2, 2.2, 6.5].filter((u) => Math.abs(u - gap) > 3.4);
      for (const u of spots.slice(0, kind === 2 ? 1 : 2)) {
        const at = point(s, u, 0);
        if (kind === 0) {
          // A stalactite from the ceiling.
          const length = height * (0.45 + rnd() * 0.2);
          const cone = new Mesh(new ConeGeometry(1.4 + rnd() * 0.6, length, 9), wet);
          cone.rotation.x = Math.PI;
          cone.position.set(at.x, ceiling - length / 2 + 0.5, at.z);
          this.scene.add(cone);
          this.obstacles.push({ s, u, rs: 1.4, ru: 1.4, h0: ceiling - length - base, h1: 30, kind: 'cave' });
        } else if (kind === 1) {
          // A stalagmite from the floor.
          const length = height * (0.45 + rnd() * 0.2);
          const cone = new Mesh(new ConeGeometry(1.7 + rnd() * 0.6, length, 9), stone);
          cone.position.set(at.x, floor + length / 2 - 0.3, at.z);
          this.scene.add(cone);
          this.obstacles.push({ s, u, rs: 1.6, ru: 1.6, h0: -30, h1: floor + length - base, kind: 'cave' });
        } else {
          // A column where the two have grown together: thin in the middle.
          const radius = 1.6 + rnd() * 0.6;
          const lower = new Mesh(new CylinderGeometry(radius * 0.55, radius * 1.3, height / 2, 10), stone);
          lower.position.set(at.x, floor + height / 4, at.z);
          const upper = new Mesh(new CylinderGeometry(radius * 1.2, radius * 0.55, height / 2, 10), wet);
          upper.position.set(at.x, floor + (height * 3) / 4, at.z);
          this.scene.add(lower, upper);
          this.obstacles.push({ s, u, rs: radius, ru: radius, h0: -30, h1: 30, kind: 'cave' });
        }
      }
    }
    for (const [k, s] of [CAVE_START + 110, CAVE_START + 215, CAVE_START + 300].entries()) {
      const swarm = new BatSwarm(s, k % 2 ? -0.6 : 0.6, rnd);
      this.swarms.push(swarm);
      this.scene.add(swarm);
    }
  }

  /**
   * Dolné Otrokovce in the snow: the real village (src/houses/standalone-village.ts), turned so that its
   * street from the bend leads to our yard with the target; the haystack and the sign. The trees on the
   * plateau above the canyon's last stretch.
   */
  private addValley() {
    const g = new Group();
    withWinterArt(true, () => {
      const rnd = random(97);
      for (let i = 0; i < 60; i++) {
        const s = 2150 + rnd() * 750;
        const u = (rnd() < 0.5 ? -1 : 1) * (32 + rnd() * 240);
        const t = tree(6 + rnd() * 6, 3 + rnd() * 2, i + 300, rnd() < 0.5, rnd() < 0.15);
        point(s, u, 0, t.position);
        g.add(t);
      }
    });
    const at = new Vector3();
    const hay = this.haySpot;
    const centre = TARGET;
    // Around the middle of the street, so the houses ahead and beside it are there.
    const middle = eggRoute.coord(90).position;
    const village = realVillage({
      winter: true,
      center: [middle.x, middle.z],
      radius: 420,
      detailRadius: 170,
      ground: () => VILLAGE.ground,
      keep: (x, z, size) => {
        VILLAGE.toWorld(x, z, 0, at);
        const s = at.z,
          u = Math.abs(at.x - centre.x);
        // Not in the canyon's mouth or up its sides, not on the line the gliders take over the bend, and
        // not where the haystack stands.
        if (s < OPEN_TO - 10 + size || u > 268 - size) return false;
        if (s < STREET_S + 4 && u < 11 + size) return false;
        return Math.hypot(at.x - hay.x, at.z - hay.z) > 4 + size;
      },
    });
    village.group.rotation.y = VILLAGE.yaw;
    village.group.position.copy(VILLAGE.offset);
    g.add(village.group);
    // The village sign by the bend, where the street begins.
    const sign = new Group();
    point(STREET_S - 14, -8, 0, sign.position);
    sign.rotation.y = headingAt(TARGET_S) + Math.PI / 2;
    for (const x of [-0.9, 0.9]) drum(sign, 0x9a9a9a, x, 1.1, 0, 0.05, 2.2);
    const plate = new Mesh(new PlaneGeometry(2.6, 0.75), signMaterial('Dolné Otrokovce', { border: true }));
    plate.position.y = 2.0;
    sign.add(plate);
    const back = plate.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.01;
    sign.add(back);
    g.add(sign);
    // The target at our gate, and the haystack across the street.
    const target = new Mesh(new CircleGeometry(TARGET_RADIUS, 48), targetMaterial());
    target.rotation.x = -Math.PI / 2;
    target.position.copy(TARGET).setY(0.09);
    target.receiveShadow = true;
    g.add(target);
    this.hay.position.copy(this.haySpot);
    g.add(this.hay);
    g.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
    });
    this.scene.add(g);
  }

  /** How dark it is at s: 1 deep in the cave, 0 outside. */
  darkness(s: number) {
    return MathUtils.smoothstep(s, CAVE_START - 6, CAVE_START + 40) * (1 - MathUtils.smoothstep(s, CAVE_END - 55, CAVE_END + 4));
  }

  update(dt: number, nearest: number) {
    for (const swarm of this.swarms) swarm.update(dt, nearest);
    this.cableCar.update(dt, nearest);
    this.laundry.update(dt);
    this.avalanche.update(dt, nearest);
    this.sleigh.update(dt, nearest);
    for (const pickup of this.pickups) {
      if (pickup.taken) {
        pickup.mesh.scale.multiplyScalar(Math.exp(-6 * dt));
        pickup.mesh.position.y += dt * 4;
        pickup.mesh.visible = pickup.mesh.scale.x > 0.05;
      } else pickup.mesh.rotation.y += dt;
    }
  }

  /** Before drawing a view: the sky and the sun follow the camera, the cave is dark from inside. */
  prepare(camera: Vector3, focus: Vector3, cameraS: number) {
    this.sky.position.copy(camera);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).add(new Vector3(-40, 90, 30));
    const dark = this.darkness(cameraS);
    this.hemi.intensity = MathUtils.lerp(1.7, 0.16, dark);
    this.sun.intensity = MathUtils.lerp(2.4, 0.04, dark);
    this.fog.color.copy(this.haze).lerp(this.dark, dark);
    this.fog.near = MathUtils.lerp(500, 6, dark);
    this.fog.far = MathUtils.lerp(3800, 120, dark);
    (this.scene.background as Color).copy(this.fog.color);
    this.sky.visible = dark < 0.4;
    for (const lamp of this.lamps) lamp.intensity = dark * 10.5;
    this.exitGlow.visible = inCave(cameraS) && cameraS < CAVE_END - 8;
  }
}
