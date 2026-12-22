import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { oval, rod } from '../art';

const NOSE = new Vector3(0, 0.3, 2.0);
const KEEL_END = new Vector3(0, 0.08, -1.55);
const TIP = new Vector3(3.7, 0.5, -1.05);
const APEX = new Vector3(0, 0, 0.25);
/** The ends of the control bar: right (-x), then left. */
const BAR: [Vector3, Vector3] = [new Vector3(-0.75, -1.72, 0.95), new Vector3(0.75, -1.72, 0.95)];
const ALONG = 9;
const ACROSS = 5;

/** Ribbons on the wing tips and the keel that flap in the wind behind the glider. */
class Streamers extends Group {
  private readonly strips: { from: Vector3; mesh: Mesh; phase: number }[] = [];
  private time = Math.random() * 10;
  /** 0–1: how hard they flap. */
  speed = 1;

  constructor(points: Vector3[], colors: number[]) {
    super();
    for (const [k, from] of points.entries()) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(12 * 2 * 3), 3));
      const index: number[] = [];
      for (let i = 0; i < 11; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      geometry.setIndex(index);
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: colors[k % colors.length], side: DoubleSide, roughness: 0.6 }));
      mesh.frustumCulled = false;
      this.add(mesh);
      this.strips.push({ from, mesh, phase: k * 1.7 });
    }
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    for (const { from, mesh, phase } of this.strips) {
      const positions = mesh.geometry.attributes.position.array as Float32Array;
      const length = 1.6 + this.speed * 1.4;
      for (let i = 0; i < 12; i++) {
        const v = i / 11;
        const wave = Math.sin(t * (9 + this.speed * 9) - v * 6 + phase) * v * (0.15 + this.speed * 0.25);
        const x = from.x + Math.sin(t * 7 + v * 4 + phase) * v * 0.15;
        const y = from.y + wave;
        const z = from.z - v * length;
        const half = 0.07 * (1 - v * 0.4);
        positions.set([x - half, y, z, x + half, y, z], i * 6);
      }
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
  }
}

/**
 * A hang glider. Its origin is where the pilot hangs, under the keel; +z is forward. The sail is a
 * grid that flutters at the back; a torn glider has its right half in rags.
 */
export class HangGlider extends Group {
  torn = false;
  /** 0–1: how fast it flies, for the flutter and the ribbons. */
  speed = 1;
  private readonly sails: { mesh: Mesh; side: number; base: Float32Array }[] = [];
  private readonly streamers: Streamers;
  private time = Math.random() * 10;
  /** The control bar's ends in this glider's space, right then left. */
  readonly bar = BAR;

  constructor(main: string, accent: string) {
    super();
    const colorMain = new Color(main),
      colorAccent = new Color(accent),
      white = new Color(0xf6f3ea);
    for (const side of [-1, 1]) {
      const tip = TIP.clone().setX(TIP.x * side);
      const count = (ALONG + 1) * (ACROSS + 1);
      const base = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      for (let a = 0; a <= ALONG; a++) {
        for (let b = 0; b <= ACROSS; b++) {
          const ka = a / ALONG,
            kb = b / ACROSS;
          const lead = NOSE.clone().lerp(tip, ka);
          const trail = KEEL_END.clone().lerp(tip, ka);
          const p = lead.lerp(trail, kb);
          p.y -= 0.24 * Math.sin(Math.PI * kb) * (1 - ka * 0.7);
          const i = a * (ACROSS + 1) + b;
          base.set([p.x, p.y, p.z], i * 3);
          // A band along the leading edge, and stripes towards the tip.
          const color = kb < 0.21 ? colorAccent : a % 3 === 2 ? white : colorMain;
          colors.set([color.r, color.g, color.b], i * 3);
        }
      }
      const index: number[] = [];
      for (let a = 0; a < ALONG; a++) {
        for (let b = 0; b < ACROSS; b++) {
          const i = a * (ACROSS + 1) + b;
          index.push(i, i + ACROSS + 1, i + 1, i + 1, i + ACROSS + 1, i + ACROSS + 2);
        }
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(base.slice(), 3));
      geometry.setAttribute('color', new BufferAttribute(colors, 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.65 }));
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.add(mesh);
      this.sails.push({ mesh, side, base });
    }
    // The frame: keel, leading edges, cross bar, the A-frame with its bar, the king post.
    const tube = 0x3b3f46;
    const tipL = TIP.clone(),
      tipR = TIP.clone().setX(-TIP.x);
    const xyz = (v: Vector3) => [v.x, v.y, v.z] as [number, number, number];
    rod(this, tube, xyz(NOSE), xyz(KEEL_END), 0.035);
    rod(this, tube, xyz(NOSE), xyz(tipL), 0.035);
    rod(this, tube, xyz(NOSE), xyz(tipR), 0.035);
    rod(this, tube, xyz(NOSE.clone().lerp(tipL, 0.45)), xyz(NOSE.clone().lerp(tipR, 0.45)), 0.03);
    for (const end of BAR) rod(this, tube, xyz(APEX), xyz(end), 0.028);
    rod(this, 0x222222, xyz(BAR[0]), xyz(BAR[1]), 0.032);
    rod(this, tube, xyz(APEX), [0, 1.0, 0.25], 0.025);
    const wires = new Float32Array([
      0, 1.0, 0.25, ...xyz(NOSE), 0, 1.0, 0.25, ...xyz(tipL), 0, 1.0, 0.25, ...xyz(tipR), 0, 1.0, 0.25, ...xyz(KEEL_END),
      ...xyz(BAR[0]), ...xyz(tipR), ...xyz(BAR[1]), ...xyz(tipL), ...xyz(BAR[0]), ...xyz(NOSE), ...xyz(BAR[1]), ...xyz(NOSE),
    ]);
    const lines = new BufferGeometry();
    lines.setAttribute('position', new BufferAttribute(wires, 3));
    this.add(new LineSegments(lines, new LineBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.6 })));
    this.streamers = new Streamers([tipL.clone().add(new Vector3(0, 0, -0.05)), tipR.clone().add(new Vector3(0, 0, -0.05)), KEEL_END.clone()], [0xf2c94c, 0xf2c94c, new Color(accent).getHex()]);
    this.add(this.streamers);
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    this.streamers.speed = this.speed;
    for (const { mesh, side, base } of this.sails) {
      const positions = mesh.geometry.attributes.position.array as Float32Array;
      const rags = this.torn && side < 0;
      for (let a = 0; a <= ALONG; a++) {
        for (let b = 0; b <= ACROSS; b++) {
          const i = (a * (ACROSS + 1) + b) * 3;
          const kb = b / ACROSS;
          let x = base[i],
            y = base[i + 1],
            z = base[i + 2];
          // The back edge flutters, more at speed.
          y += Math.sin(t * (16 + this.speed * 10) + a * 1.3 + side) * 0.07 * kb * kb * (0.4 + this.speed);
          if (rags) {
            // In tatters: pulled to the leading edge and thrashing about.
            const lead = i - b * 3;
            x = base[lead] + (x - base[lead]) * 0.35;
            z = base[lead + 2] + (z - base[lead + 2]) * 0.35 - kb * 0.8;
            y += Math.sin(t * 19 + a * 2.1 + b) * 0.45 * kb;
            x += Math.sin(t * 23 + a + b * 2) * 0.2 * kb;
          }
          positions[i] = x;
          positions[i + 1] = y;
          positions[i + 2] = z;
        }
      }
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
    this.streamers.update(dt);
  }
}

/**
 * Mima's oversized bra, flown like a canopy: two cups catching the air, lace round them, a bow, and the
 * straps down to the pilot's hands. Its origin is between the pilot's shoulders, as a canopy's.
 * `snapped` breaks the right strap; `inflate` opens it.
 */
export class BraWing extends Group {
  inflate = 0;
  snapped = false;
  private readonly wing = new Group();
  private readonly loose: Group;
  private readonly straps: Group[] = [];
  private time = 0;

  constructor() {
    super();
    const pink = new MeshStandardMaterial({ color: 0xf07aa8, roughness: 0.55, side: DoubleSide });
    const lace = new MeshStandardMaterial({ color: 0xfff4f8, roughness: 0.7 });
    const radius = 1.65;
    this.add(this.wing);
    for (const side of [-1, 1]) {
      const cup = new Mesh(new SphereGeometry(radius, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2), pink);
      cup.position.set(side * 1.62, 0, 0);
      cup.scale.set(1, 0.78, 1.12);
      this.wing.add(cup);
      const trim = new Mesh(new TorusGeometry(radius, 0.1, 6, 40), lace);
      trim.rotation.x = Math.PI / 2;
      trim.position.copy(cup.position);
      trim.scale.set(1, 1.12, 1);
      this.wing.add(trim);
      // Little lace scallops along the rim.
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        oval(this.wing, lace, cup.position.x + Math.cos(a) * radius, -0.06, Math.sin(a) * radius * 1.12, 0.14, 0.09, 0.14);
      }
    }
    // The middle and the bow.
    oval(this.wing, pink, 0, -0.05, 0.1, 0.22, 0.18, 0.2);
    for (const side of [-1, 1]) oval(this.wing, lace, side * 0.2, 0.05, 1.0, 0.2, 0.12, 0.08).rotation.z = side * 0.5;
    oval(this.wing, lace, 0, 0.05, 1.02, 0.08, 0.08, 0.08);
    // The straps, from the cups down to the hands (about 0.63 over the shoulders).
    const ends: [number, number][] = [
      [-1.62 - 1.2, -0.3], [-1.62 + 1.1, 0.4], [1.62 - 1.1, 0.4], [1.62 + 1.2, -0.3],
    ];
    for (const [x, z] of ends) {
      const strap = new Group();
      rod(strap, 0xf07aa8, [x, 0, z], [Math.sign(x) * 0.3, -3.05, 0.08], 0.045);
      this.wing.add(strap);
      this.straps.push(strap);
    }
    // The broken strap, flapping loose.
    this.loose = new Group();
    this.loose.position.set(1.62 + 1.2, 0, -0.3);
    rod(this.loose, 0xf07aa8, [0, 0, 0], [0.4, -1.4, -0.6], 0.045);
    this.loose.visible = false;
    this.wing.add(this.loose);
    this.wing.position.y = 3.7;
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    const open = Math.min(1, this.inflate);
    this.visible = open > 0.01;
    const puff = 0.15 + 0.85 * open;
    this.wing.scale.set(puff, (0.3 + 0.7 * open) * (1 + Math.sin(t * 3) * 0.03), puff);
    this.wing.position.y = 3.7 * (0.4 + 0.6 * open);
    this.straps[3].visible = !this.snapped;
    this.loose.visible = this.snapped;
    if (this.snapped) {
      this.wing.rotation.z = -0.35 + Math.sin(t * 7) * 0.18;
      this.wing.rotation.x = Math.sin(t * 5.3) * 0.15;
      this.loose.rotation.z = Math.sin(t * 13) * 0.6;
    } else {
      this.wing.rotation.z = Math.sin(t * 1.4) * 0.04;
      this.wing.rotation.x = 0;
    }
  }
}

/** A small folded bra for Mima's hand, before it is given over. */
export function miniBra() {
  const g = new Group();
  const pink = new MeshStandardMaterial({ color: 0xf07aa8, roughness: 0.55, side: DoubleSide });
  for (const side of [-1, 1]) {
    const cup = new Mesh(new SphereGeometry(0.09, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), pink);
    cup.position.x = side * 0.09;
    cup.rotation.x = Math.PI / 2;
    g.add(cup);
  }
  rod(g, 0xf07aa8, [-0.18, 0, 0], [-0.25, 0.15, -0.05], 0.01);
  rod(g, 0xf07aa8, [0.18, 0, 0], [0.25, 0.15, -0.05], 0.01);
  return g;
}
