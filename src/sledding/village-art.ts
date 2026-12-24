import {
  CanvasTexture,
  CircleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
  type Object3D,
} from 'three';
import { box, canvasMaterial, drum, oval, rod, signMaterial } from '../art';
import { tractor } from '../vehicles';
import { villager } from './hill-art';

/**
 * Art for the village obstacles of the dog run (./village-obstacles.ts): the snow plough, the neighbour's hen,
 * the washing line with its laundry, picket fences for the narrow lane and the thin ice of the puddle.
 */

const castShadows = (object: Object3D) =>
  object.traverse((node) => {
    if (node instanceof Mesh) node.castShadow = true;
  });

const snowWhite = new MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.9 });

// ---------------------------------------------------------------- The snow plough

/** The village tractor with a plough blade in front, an orange beacon and a villager at the wheel. Faces +Z. */
export function plough() {
  const rig = tractor();
  const group = new Group();
  const body = new Group();
  group.add(body);
  body.add(rig.root);
  if (rig.carrier) rig.carrier.visible = false;
  const driver = villager(0x2f5d8a, 0x2b2b30, 0xe0a020, 0.92);
  driver.group.position.copy(rig.seat).add(new Vector3(0, -0.55, 0));
  body.add(driver.group);
  // The blade: a curved steel plate on two arms, set at an angle so the snow pours off its right end.
  const blade = new Group();
  blade.position.set(0, 0, 2.35);
  blade.rotation.y = -0.32;
  const steel = new MeshStandardMaterial({ color: 0xf0a020, roughness: 0.45, metalness: 0.3 });
  for (let i = 0; i < 4; i++) {
    const strip = box(blade, steel, 0, 0.12 + i * 0.17, 0.06 * Math.sin((i / 3) * Math.PI), 3.2, 0.18, 0.08);
    strip.rotation.x = -0.35 + i * 0.22;
  }
  box(blade, 0x2b2b2e, 0, 0.04, 0.1, 3.25, 0.08, 0.12);
  for (const s of [-1, 1]) {
    // Black-and-yellow marker poles at the blade's ends.
    rod(blade, 0x222222, [s * 1.55, 0.6, -0.05], [s * 1.55, 1.35, -0.05], 0.02);
    oval(blade, 0xff3b2b, s * 1.55, 1.38, -0.05, 0.05, 0.05, 0.05);
  }
  // Snow piling up in front of the blade.
  const pile = new Group();
  for (let i = 0; i < 6; i++) oval(pile, snowWhite, -1.3 + i * 0.52, 0.22, 0.35 + Math.sin(i * 1.7) * 0.08, 0.38, 0.28 + (i % 2) * 0.08, 0.32);
  blade.add(pile);
  body.add(blade);
  for (const s of [-1, 1]) rod(body, 0x2b2b2e, [s * 0.45, 0.45, 1.3], [s * 0.6, 0.35, 2.3], 0.05);
  // The orange beacon on a mast behind the seat.
  rod(body, 0x333333, [0.35, 0.9, -0.9], [0.35, 2.15, -0.9], 0.03);
  const beacon = oval(body, new MeshStandardMaterial({ color: 0xff8a1a, emissive: 0xff7a00, emissiveIntensity: 1.5, roughness: 0.3 }), 0.35, 2.22, -0.9, 0.11, 0.09, 0.11);
  castShadows(group);
  return { group, body, rig, blade, pile, beacon, driver };
}

// ---------------------------------------------------------------- The neighbour's hen

/** A speckled hen, about 0.45 m tall, facing +Z. `legs` and `wings` are pivots for running and flapping. */
export function hen() {
  const group = new Group();
  const body = new Group();
  group.add(body);
  const feathers = 0xb5652e;
  oval(body, feathers, 0, 0.27, 0, 0.15, 0.14, 0.2);
  oval(body, 0x8c4a22, 0, 0.33, -0.17, 0.08, 0.13, 0.08);
  for (let i = 0; i < 6; i++) oval(body, 0xf2e3c4, Math.sin(i * 2.4) * 0.1, 0.25 + (i % 3) * 0.05, -0.08 + i * 0.04, 0.025, 0.02, 0.025);
  const head = new Group();
  head.position.set(0, 0.43, 0.15);
  oval(head, feathers, 0, 0, 0, 0.07, 0.08, 0.07);
  for (let i = 0; i < 3; i++) oval(head, 0xd8261c, 0, 0.08, -0.03 + i * 0.03, 0.015, 0.035, 0.02);
  oval(head, 0xd8261c, 0, -0.06, 0.05, 0.02, 0.035, 0.015);
  const beak = drum(head, 0xf2b21c, 0, 0, 0.08, 0.022, 0.06, true);
  beak.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) oval(head, 0x111111, s * 0.05, 0.02, 0.04, 0.012, 0.014, 0.01);
  body.add(head);
  const legs: Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new Group();
    leg.position.set(s * 0.06, 0.16, 0);
    rod(leg, 0xf2b21c, [0, 0, 0], [0, -0.15, 0.02], 0.012);
    for (const toe of [-0.4, 0, 0.4]) rod(leg, 0xf2b21c, [0, -0.15, 0.02], [Math.sin(toe) * 0.05, -0.16, 0.02 + Math.cos(toe) * 0.05], 0.007);
    group.add(leg);
    legs.push(leg);
  }
  const wings: Group[] = [];
  for (const s of [-1, 1]) {
    const wing = new Group();
    wing.position.set(s * 0.13, 0.32, 0);
    oval(wing, 0x9a5426, s * 0.03, -0.04, -0.02, 0.03, 0.09, 0.15);
    body.add(wing);
    wings.push(wing);
  }
  castShadows(group);
  return { group, body, head, legs, wings };
}

/** A low garden fence with an open gate, `length` m along local Z; the gate gap is at z = 0. */
export function yardFence(length: number) {
  const group = new Group();
  const posts = Math.round(length / 0.9);
  for (let i = 0; i <= posts; i++) {
    const z = -length / 2 + i * (length / posts);
    if (Math.abs(z) < 0.6) continue;
    box(group, 0x6b4c34, 0, 0.5, z, 0.08, 1.0, 0.08);
    box(group, snowWhite, 0, 1.03, z, 0.12, 0.05, 0.12);
  }
  for (const [a, b] of [[-length / 2, -0.6], [0.6, length / 2]]) {
    for (const y of [0.3, 0.75]) box(group, 0x7d5a3d, 0, y, (a + b) / 2, 0.05, 0.08, b - a);
  }
  // The gate, swung open into the yard.
  const gate = new Group();
  gate.position.set(0, 0, -0.6);
  for (let i = 0; i < 4; i++) box(gate, 0x8a6747, -0.03 - i * 0.28, 0.5, 0, 0.07, 0.9, 0.07);
  for (const y of [0.3, 0.75]) box(gate, 0x8a6747, -0.45, y, 0, 0.95, 0.07, 0.05);
  gate.rotation.y = 1.2;
  group.add(gate);
  castShadows(group);
  return group;
}

/** A small henhouse on legs, with a ramp and a roof under snow. Faces +Z. */
export function henhouse() {
  const group = new Group();
  for (const [x, z] of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]]) box(group, 0x5d4330, x, 0.2, z, 0.08, 0.4, 0.08);
  box(group, 0xa0522d, 0, 0.75, 0, 1.2, 0.7, 1.0);
  box(group, 0x3a2a1e, 0, 0.62, 0.51, 0.3, 0.35, 0.02);
  const roof = box(group, 0x6b3a26, 0, 1.2, 0, 1.4, 0.08, 1.25);
  roof.rotation.x = 0.12;
  box(group, snowWhite, 0, 1.27, 0, 1.4, 0.07, 1.2).rotation.x = 0.12;
  const ramp = box(group, 0x8a6747, 0, 0.3, 0.85, 0.3, 0.04, 0.8);
  ramp.rotation.x = 0.55;
  castShadows(group);
  return group;
}

/** A villager to stand by the road: the neighbour with her hen, an apron over the coat. */
export function neighbour() {
  const lady = villager(0x7a3e6a, 0x3a3340, 0xd84a4a, 0.97);
  box(lady.body, 0xf3eee4, 0, 0.95, 0.15, 0.32, 0.45, 0.02);
  return lady;
}

// ---------------------------------------------------------------- The washing line

export type LaundryKind = 'sheet' | 'shirt' | 'trenky' | 'socks' | 'sweater';

const laundryTexture = (kind: LaundryKind) =>
  canvasMaterial(128, 128, (ctx) => {
    if (kind === 'sheet') {
      ctx.fillStyle = '#f6f3ec';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 26; i++) {
        const x = (i * 37) % 128,
          y = (i * 53) % 128;
        ctx.fillStyle = i % 2 ? '#7aa7e0' : '#e07a9a';
        for (let p = 0; p < 5; p++) {
          ctx.beginPath();
          ctx.arc(x + Math.cos((p / 5) * Math.PI * 2) * 4, y + Math.sin((p / 5) * Math.PI * 2) * 4, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#f2d04a';
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'shirt') {
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'rgba(30,30,30,0.45)';
      for (let i = 0; i < 128; i += 16) {
        ctx.fillRect(i, 0, 6, 128);
        ctx.fillRect(0, i, 128, 6);
      }
    } else if (kind === 'trenky') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#e02a3c';
      for (let i = 0; i < 14; i++) {
        const x = 10 + ((i * 41) % 110),
          y = 10 + ((i * 29) % 110);
        ctx.beginPath();
        ctx.moveTo(x, y + 6);
        ctx.bezierCurveTo(x - 9, y - 2, x - 3, y - 9, x, y - 3);
        ctx.bezierCurveTo(x + 3, y - 9, x + 9, y - 2, x, y + 6);
        ctx.fill();
      }
    } else if (kind === 'socks') {
      ctx.fillStyle = '#2e7d4f';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#f5f5f5';
      for (let y = 8; y < 128; y += 24) ctx.fillRect(0, y, 128, 8);
    } else {
      // A Christmas sweater: red with a white band of reindeer-ish zigzags and a star.
      ctx.fillStyle = '#b3202a';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 50, 128, 24);
      ctx.fillStyle = '#1d6b3a';
      for (let x = 0; x < 128; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, 70);
        ctx.lineTo(x + 8, 54);
        ctx.lineTo(x + 16, 70);
        ctx.fill();
      }
      ctx.fillStyle = '#ffd34d';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('★', 48, 40);
    }
  });

/** One piece of laundry hanging from the line at its top edge (origin), its face across local X, hanging down −Y. */
export function laundry(kind: LaundryKind) {
  const group = new Group();
  const cloth = laundryTexture(kind);
  const peg = 0xd8b46a;
  let width = 1;
  if (kind === 'sheet') {
    width = 1.35;
    box(group, cloth, 0, -0.5, 0, 1.35, 1.0, 0.02);
    for (const x of [-0.6, 0, 0.6]) box(group, peg, x, 0, 0, 0.03, 0.09, 0.04);
  } else if (kind === 'shirt') {
    width = 0.9;
    box(group, cloth, 0, -0.35, 0, 0.55, 0.7, 0.03);
    for (const s of [-1, 1]) {
      const sleeve = box(group, cloth, s * 0.38, -0.25, 0, 0.18, 0.5, 0.03);
      sleeve.rotation.z = s * 0.5;
    }
    box(group, 0xf2f2f2, 0, -0.04, 0.02, 0.2, 0.08, 0.02);
    for (const x of [-0.24, 0.24]) box(group, peg, x, 0, 0, 0.03, 0.09, 0.04);
  } else if (kind === 'trenky') {
    // Grandad's big underpants.
    width = 0.8;
    box(group, cloth, 0, -0.22, 0, 0.78, 0.44, 0.04);
    for (const s of [-1, 1]) box(group, cloth, s * 0.22, -0.52, 0, 0.34, 0.24, 0.04);
    box(group, 0xdedede, 0, -0.02, 0.02, 0.8, 0.06, 0.03);
    for (const x of [-0.34, 0.34]) box(group, peg, x, 0, 0, 0.03, 0.09, 0.04);
  } else if (kind === 'socks') {
    width = 0.5;
    for (const x of [-0.12, 0.12]) {
      box(group, cloth, x, -0.2, 0, 0.1, 0.4, 0.04);
      box(group, cloth, x + 0.05, -0.42, 0, 0.18, 0.09, 0.04);
      box(group, peg, x, 0, 0, 0.03, 0.09, 0.04);
    }
  } else {
    width = 1;
    box(group, cloth, 0, -0.33, 0, 0.62, 0.66, 0.05);
    for (const s of [-1, 1]) {
      const sleeve = box(group, cloth, s * 0.42, -0.3, 0, 0.2, 0.55, 0.05);
      sleeve.rotation.z = s * 0.35;
    }
    for (const x of [-0.26, 0.26]) box(group, peg, x, 0, 0, 0.03, 0.09, 0.04);
  }
  castShadows(group);
  return { group, width };
}

/** A clothes-line pole with a cross-bar, `height` m tall. */
export function linePole(height: number) {
  const group = new Group();
  drum(group, 0x6d6d6d, 0, height / 2, 0, 0.05, height);
  box(group, 0x6d6d6d, 0, height - 0.05, 0, 0.06, 0.06, 0.7);
  oval(group, snowWhite, 0, height + 0.01, 0, 0.06, 0.03, 0.36);
  castShadows(group);
  return group;
}

// ---------------------------------------------------------------- The narrow lane

/** One section of a wooden picket fence between two posts at `a` and `b` (world), with snow on top. */
export function fenceSection(parent: Group, a: Vector3, b: Vector3, height = 1.05) {
  const posts = [a, b];
  for (const p of posts) {
    box(parent, 0x5e4430, p.x, p.y + height / 2, p.z, 0.1, height, 0.1);
    oval(parent, snowWhite, p.x, p.y + height + 0.02, p.z, 0.08, 0.04, 0.08);
  }
  for (const y of [0.3, height - 0.2]) rod(parent, 0x7d5a3d, [a.x, a.y + y, a.z], [b.x, b.y + y, b.z], 0.035);
  const span = b.clone().sub(a);
  const pickets = Math.max(1, Math.round(span.length() / 0.18));
  for (let i = 1; i < pickets; i++) {
    const p = a.clone().addScaledVector(span, i / pickets);
    const picket = box(parent, 0x8a6747, p.x, p.y + height * 0.45, p.z, 0.06, height * 0.85, 0.06);
    picket.rotation.y = Math.atan2(span.x, span.z);
  }
  rod(parent, snowWhite, [a.x, a.y + height - 0.1, a.z], [b.x, b.y + height - 0.1, b.z], 0.045);
}

/** A hand-painted sign on a post. */
export function postSign(text: string, width = 1.4) {
  const group = new Group();
  rod(group, 0x5e4430, [0, 0, 0], [0, 1.55, 0], 0.045);
  box(group, signMaterial(text), 0, 1.45, 0.05, width, 0.4, 0.03);
  castShadows(group);
  return group;
}

// ---------------------------------------------------------------- The puddle's thin ice

type Crack = { points: [number, number][]; at: number };

/**
 * A frozen puddle: an ellipse of ice (1 × 1 in its local X/Z, scale it to size) with cracks drawn onto it as it is
 * crossed, and open water under a hole where someone broke through.
 */
export class ThinIce {
  readonly group = new Group();
  private readonly canvas = document.createElement('canvas');
  private readonly texture: CanvasTexture;
  private readonly cracks: Crack[] = [];
  private readonly holes: { u: number; v: number; r: number }[] = [];
  private dirty = true;

  constructor() {
    this.canvas.width = this.canvas.height = 256;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    const geometry = new CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    // Muddy water under it, seen through the holes; the ice on top.
    const water = new Mesh(geometry.clone(), new MeshStandardMaterial({ color: 0x24394a, roughness: 0.15, metalness: 0.2 }));
    water.position.y = 0.05;
    water.scale.setScalar(0.98);
    const ice = new Mesh(
      geometry.clone(),
      // Lit from within a little, so it reads at night away from the sleds' lamps.
      new MeshStandardMaterial({ map: this.texture, transparent: true, roughness: 0.22, metalness: 0, emissive: 0xffffff, emissiveMap: this.texture, emissiveIntensity: 0.3 }),
    );
    ice.position.y = 0.07;
    ice.receiveShadow = true;
    // A rim of trodden snow round the puddle.
    const rim = new Mesh(geometry.clone(), new MeshStandardMaterial({ color: 0xe9eef3, roughness: 0.95, emissive: 0x9fb3c8, emissiveIntensity: 0.18 }));
    rim.scale.setScalar(1.12);
    rim.position.y = 0.04;
    this.group.add(rim, water, ice);
    this.draw();
  }

  /** Lays the puddle onto the ground: every vertex at `ground(x, z)` (world) plus its layer's height. Call once placed. */
  drape(ground: (x: number, z: number) => number) {
    this.group.updateWorldMatrix(true, true);
    for (const mesh of this.group.children) {
      if (!(mesh instanceof Mesh)) continue;
      const position = mesh.geometry.getAttribute('position');
      const v = new Vector3();
      for (let i = 0; i < position.count; i++) {
        v.set(position.getX(i), 0, position.getZ(i));
        const world = mesh.localToWorld(v.clone());
        position.setY(i, ground(world.x, world.z) + mesh.position.y - world.y);
      }
      position.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingSphere();
    }
  }

  /** Cracks spreading from (u, v), both −1…1 across the ellipse; `size` 0–1. */
  crack(u: number, v: number, size: number) {
    const arms = 2 + Math.round(size * 3);
    for (let i = 0; i < arms; i++) {
      let angle = Math.random() * Math.PI * 2;
      let [x, y] = [u, v];
      const points: [number, number][] = [[x, y]];
      const length = 0.15 + size * 0.45 + Math.random() * 0.15;
      for (let s = 0; s < 5; s++) {
        angle += (Math.random() - 0.5) * 0.9;
        x += (Math.cos(angle) * length) / 5;
        y += (Math.sin(angle) * length) / 5;
        points.push([x, y]);
      }
      this.cracks.push({ points, at: 0 });
    }
    this.dirty = true;
  }

  /** Breaks a hole at (u, v), radius `r` in the ellipse's units. */
  hole(u: number, v: number, r: number) {
    this.holes.push({ u, v, r });
    this.crack(u, v, 1);
    this.crack(u, v, 1);
    this.dirty = true;
  }

  update() {
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
  }

  private draw() {
    const ctx = this.canvas.getContext('2d')!;
    const c = 128;
    ctx.clearRect(0, 0, 256, 256);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.clip();
    const gradient = ctx.createRadialGradient(c, c, 10, c, c, c);
    gradient.addColorStop(0, 'rgba(150,200,225,0.88)');
    gradient.addColorStop(0.75, 'rgba(195,228,245,0.92)');
    gradient.addColorStop(1, 'rgba(235,246,252,0.98)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    // Frosty streaks.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.moveTo(30 + i * 30, 40 + ((i * 47) % 160));
      ctx.lineTo(60 + i * 28, 60 + ((i * 47) % 160));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2.2;
    for (const crack of this.cracks) {
      ctx.beginPath();
      crack.points.forEach(([x, y], i) => (i ? ctx.lineTo(c + x * c, c + y * c) : ctx.moveTo(c + x * c, c + y * c)));
      ctx.stroke();
    }
    // Holes: transparent, so the water shows; jagged edges.
    ctx.globalCompositeOperation = 'destination-out';
    for (const hole of this.holes) {
      ctx.beginPath();
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = hole.r * c * (0.8 + ((i * 7) % 5) * 0.08);
        const x = c + hole.u * c + Math.cos(a) * r,
          y = c + hole.v * c + Math.sin(a) * r;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.fill();
    }
    ctx.restore();
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}

/** A floating shard of broken ice. */
export function iceShard() {
  const group = new Group();
  const shard = box(group, new MeshStandardMaterial({ color: 0xcfeaf8, transparent: true, opacity: 0.85, roughness: 0.05 }), 0, 0, 0, 0.35, 0.04, 0.25);
  shard.rotation.y = Math.random() * Math.PI;
  return group;
}
