import {
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { box, oval } from '../art';

// Models of the Christmas presents on the sled course and of what comes out of them (./gifts.ts).

/** Wrapping paper and ribbon: red with gold, green with red, gold with green, white with red. */
const PAPERS: [paper: number, ribbon: number, dots: number][] = [
  [0xc8262f, 0xf3c65a, 0xffe7a0],
  [0x1f7a3d, 0xd8323a, 0xf6f1e4],
  [0xe2b23a, 0x1f7a3d, 0xfff3c4],
  [0xf1eee6, 0xc8262f, 0x2f8a4e],
];

const paperMaterials = PAPERS.map(([paper, ribbon, dots]) => ({
  paper: new MeshStandardMaterial({ color: paper, roughness: 0.55, emissive: paper, emissiveIntensity: 0.12 }),
  ribbon: new MeshStandardMaterial({ color: ribbon, roughness: 0.3, metalness: 0.25, emissive: ribbon, emissiveIntensity: 0.18 }),
  dots: new MeshStandardMaterial({ color: dots, roughness: 0.5 }),
}));
const loopGeometry = new TorusGeometry(0.1, 0.035, 6, 14);

/**
 * A wrapped Christmas present, bobbing over the snow: patterned paper, a ribbon round both ways and a bow
 * of two loops on top. `variant` picks the paper; `inner` is what bobs and turns.
 */
export function giftMesh(variant: number) {
  const group = new Group();
  const inner = new Group();
  group.add(inner);
  const m = paperMaterials[((variant % PAPERS.length) + PAPERS.length) % PAPERS.length];
  // A little taller or flatter from present to present.
  const tall = [0.62, 0.7, 0.54, 0.66][variant % 4];
  const wide = [0.66, 0.58, 0.72, 0.62][variant % 4];
  const body = box(inner, m.paper, 0, 0, 0, wide, tall, wide);
  body.castShadow = true;
  // The lid overhangs a little.
  box(inner, m.paper, 0, tall / 2 - 0.05, 0, wide + 0.05, 0.1, wide + 0.05);
  // Dots on the paper.
  for (let i = 0; i < 4; i++) {
    for (const face of [0, 1, 2, 3]) {
      const angle = (face * Math.PI) / 2;
      const u = ((i % 2) - 0.5) * wide * 0.5;
      const v = (Math.floor(i / 2) - 0.5) * tall * 0.45;
      const dot = oval(inner, m.dots, 0, v - 0.04, 0, 0.05, 0.05, 0.012);
      dot.position.set(Math.sin(angle) * (wide / 2 + 0.004) + Math.cos(angle) * u, v - 0.04, Math.cos(angle) * (wide / 2 + 0.004) - Math.sin(angle) * u);
      dot.rotation.y = angle;
    }
  }
  // The ribbon, both ways round.
  box(inner, m.ribbon, 0, 0, 0, wide + 0.07, tall + 0.02, 0.12);
  box(inner, m.ribbon, 0, 0, 0, 0.12, tall + 0.02, wide + 0.07);
  // The bow: two loops and two tails.
  for (const side of [-1, 1]) {
    const loop = new Mesh(loopGeometry, m.ribbon);
    loop.position.set(side * 0.1, tall / 2 + 0.1, 0);
    loop.rotation.set(0, Math.PI / 2, side * 0.55);
    loop.scale.set(1, 1.25, 1);
    inner.add(loop);
    const tail = box(inner, m.ribbon, side * 0.08, tall / 2 + 0.02, side * 0.1, 0.07, 0.02, 0.2);
    tail.rotation.y = side * 0.6;
  }
  oval(inner, m.ribbon, 0, tall / 2 + 0.06, 0, 0.07, 0.06, 0.07);
  // A soft golden glow on the snow under it, so it reads as something to pick up.
  const halo = new Mesh(
    new TorusGeometry(0.58, 0.03, 6, 32),
    new MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.55, toneMapped: false, side: DoubleSide }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.5;
  group.add(halo);
  return { group, inner };
}

const butter = new MeshStandardMaterial({ color: 0xf7dc6f, roughness: 0.32, emissive: 0x5a4300, emissiveIntensity: 0.18 });
const smear = new MeshStandardMaterial({ color: 0xfff1a8, roughness: 0.05, emissive: 0x8a6a10, emissiveIntensity: 0.45, transparent: true, opacity: 0.7 });
const foil = new MeshStandardMaterial({ color: 0xe9eef2, roughness: 0.25, metalness: 0.6 });
const label = new MeshStandardMaterial({ color: 0xd3202a, roughness: 0.5 });
const cream = new MeshStandardMaterial({ color: 0xfff7dc, roughness: 0.5 });

/**
 * A slab of butter from the shop on the road: the half-opened foil wrapper with a red label, the yellow block
 * and greasy smears round it.
 */
export function butterMesh() {
  const group = new Group();
  for (const [x, z, w, d, turn] of [
    [0, 0, 1.5, 0.95, 0],
    [0.75, 0.35, 0.6, 0.4, 0.6],
    [-0.8, -0.3, 0.5, 0.35, -0.4],
    [0.2, -0.55, 0.4, 0.25, 0.2],
  ]) {
    const puddle = oval(group, smear, x, 0.006, z, w / 2, 0.01, d / 2);
    puddle.rotation.y = turn;
  }
  // The wrapper, opened out flat, with its red stripe.
  box(group, foil, 0, 0.02, 0, 0.82, 0.015, 0.5).receiveShadow = true;
  box(group, label, 0, 0.03, -0.17, 0.82, 0.012, 0.1);
  box(group, label, 0, 0.03, 0.17, 0.82, 0.012, 0.1);
  // The block, a corner bitten off by the road.
  const block = box(group, butter, -0.04, 0.12, 0, 0.56, 0.18, 0.32);
  block.castShadow = true;
  block.rotation.y = 0.12;
  box(group, butter, 0.3, 0.07, 0.08, 0.14, 0.08, 0.12).rotation.y = 0.7;
  // A paper band round the block, white with red letters' worth of stripe.
  box(group, cream, -0.04, 0.125, 0, 0.2, 0.19, 0.33).rotation.y = 0.12;
  box(group, label, -0.04, 0.125, 0, 0.06, 0.195, 0.335).rotation.y = 0.12;
  return group;
}

const noteMaterial = new MeshBasicMaterial({ color: 0x1b1530, toneMapped: false });
const goldNote = new MeshBasicMaterial({ color: 0xffd24a, toneMapped: false });
const headGeometry = new SphereGeometry(0.09, 10, 8);
const stemGeometry = new CylinderGeometry(0.016, 0.016, 0.34, 6);
const flagGeometry = new BoxGeometry(0.12, 0.045, 0.03);

/** One music note (♪, or ♫ when `double`), facing along z. */
export function noteMesh(double: boolean, gold = false) {
  const group = new Group();
  const material = gold ? goldNote : noteMaterial;
  const heads = double ? [-0.11, 0.11] : [0];
  for (const x of heads) {
    const head = new Mesh(headGeometry, material);
    head.scale.set(1.25, 0.9, 0.6);
    head.rotation.z = 0.35;
    head.position.set(x, 0, 0);
    group.add(head);
    const stem = new Mesh(stemGeometry, material);
    stem.position.set(x + 0.09, 0.17, 0);
    group.add(stem);
  }
  const flag = new Mesh(flagGeometry, material);
  if (double) {
    flag.position.set(0, 0.32, 0);
    flag.scale.set(2, 1, 1);
    flag.rotation.z = -0.15;
  } else {
    flag.position.set(0.15, 0.27, 0);
    flag.rotation.z = -0.8;
  }
  group.add(flag);
  return group;
}
