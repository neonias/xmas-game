// Species for the traced village tree cover (src/world.ts): fruit trees and walnuts in the yards, spruces,
// columnar thujas and birches, next to the generic broadleaf tree() from src/art.ts. Low-poly meshes on shared
// geometries, each variant baked into one vertex-coloured mesh so the scenery bake can instance it cheaply.
import { BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint } from './art';

const lump = new IcosahedronGeometry(1, 1);
const rough = new IcosahedronGeometry(1, 0);
const tierCone = new ConeGeometry(1, 1, 7, 1);
const trunk = new CylinderGeometry(0.62, 1, 1, 6, 1);
const stick = new CylinderGeometry(1, 1, 1, 5, 1);
const up = new Vector3(0, 1, 0);

const SNOW = 0xf2f6fa;

function put(g: Group, geo: BufferGeometry, color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY = 0) {
  const mesh = new Mesh(geo, paint(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.y = rotY;
  g.add(mesh);
  return mesh;
}
function branch(g: Group, color: number, a: [number, number, number], b: [number, number, number], r: number, geo: BufferGeometry = stick) {
  const from = new Vector3(...a), d = new Vector3(...b).sub(from);
  const len = d.length();
  const mesh = new Mesh(geo, paint(color));
  mesh.position.copy(from.addScaledVector(d, 0.5));
  mesh.scale.set(r, len, r);
  mesh.quaternion.copy(new Quaternion().setFromUnitVectors(up, d.divideScalar(len)));
  g.add(mesh);
}
const rnd = (seed: number, k: number) => {
  const s = Math.sin(seed * 91.7 + k * 12.31) * 43758.5453;
  return s - Math.floor(s);
};
/** Leafless limbs from (0, y0, 0) up to h within radius r, with a fork each and snow along them in winter. */
function bare(g: Group, bark: number, y0: number, h: number, r: number, n: number, seed: number, thick: number, winter: boolean) {
  for (let k = 0; k < n; k++) {
    const a = seed + (k * Math.PI * 2) / n + rnd(seed, k) * 0.6;
    const reach = r * (0.6 + rnd(seed, k + 9) * 0.4);
    const from: [number, number, number] = [0, y0 + (k % 3) * (h - y0) * 0.1, 0];
    const tip: [number, number, number] = [Math.cos(a) * reach, y0 + (h - y0) * (0.4 + rnd(seed, k + 20) * 0.5), Math.sin(a) * reach];
    branch(g, bark, from, tip, thick);
    const mid: [number, number, number] = [tip[0] * 0.55, from[1] + (tip[1] - from[1]) * 0.55, tip[2] * 0.55];
    const side = a + (k % 2 ? 0.8 : -0.8);
    branch(g, bark, mid, [mid[0] + Math.cos(side) * r * 0.4, tip[1] + (h - y0) * 0.12, mid[2] + Math.sin(side) * r * 0.4], thick * 0.55);
    if (winter) branch(g, SNOW, [mid[0], mid[1] + thick * 0.9, mid[2]], [tip[0], tip[1] + thick * 0.8, tip[2]], thick * 0.7);
  }
}

/** An orchard tree (apple, plum, cherry): short trunk, wide low crown; bare in winter. */
export function fruitTree(h: number, seed: number, winter: boolean) {
  const g = new Group();
  const bark = 0x5e4c3c, r = h * 0.45;
  branch(g, bark, [0, 0, 0], [0.1, h * 0.42, 0], 0.09 + h * 0.014, trunk);
  if (winter) {
    bare(g, bark, h * 0.4, h, r, 5, seed, 0.05 + h * 0.008, true);
    return g;
  }
  const greens = [0x5f8040, 0x6a8a45, 0x587a3e];
  for (let k = 0; k < 4; k++) {
    const a = seed + k * 2.1, d = k === 3 ? 0 : r * 0.42;
    const y = h * (k === 3 ? 0.76 : 0.62 + (k % 2) * 0.06);
    if (d > 0) branch(g, bark, [0.1, h * 0.4, 0], [Math.cos(a) * d, y, Math.sin(a) * d], 0.05 + h * 0.006);
    put(g, lump, greens[(k + Math.round(seed)) % 3], Math.cos(a) * d, y, Math.sin(a) * d, r * (k === 3 ? 0.68 : 0.58), h * 0.22, r * (k === 3 ? 0.64 : 0.52), a);
  }
  return g;
}

/** A big walnut or linden: thick trunk, broad round crown; bare in winter. */
export function walnutTree(h: number, seed: number, winter: boolean) {
  const g = new Group();
  const bark = 0x5b4c40, r = h * 0.4, tr = 0.22 + h * 0.02;
  put(g, trunk, bark, 0, h * 0.25, 0, tr, h * 0.5, tr, seed);
  if (winter) {
    branch(g, bark, [0, h * 0.45, 0], [0.3, h * 0.85, 0], tr * 0.5, trunk);
    bare(g, bark, h * 0.36, h, r, 8, seed, tr * 0.42, true);
    return g;
  }
  const greens = [0x4f7338, 0x55783c, 0x4a6c36];
  put(g, lump, greens[0], 0, h * 0.64, 0, r * 0.82, h * 0.27, r * 0.82, seed);
  for (let k = 0; k < 4; k++) {
    const a = seed + k * 1.57 + rnd(seed, k) * 0.5;
    put(g, lump, greens[(k % 2) + 1], Math.cos(a) * r * 0.48, h * (0.56 + (k % 2) * 0.12), Math.sin(a) * r * 0.48, r * 0.58, h * 0.2, r * 0.55, a);
  }
  put(g, rough, greens[1], 0, h * 0.86, 0, r * 0.55, h * 0.15, r * 0.55, seed);
  return g;
}

/** A broad, shaggy, layered spruce; snow on its tiers in winter. */
export function spruceTree(h: number, seed: number, winter: boolean, blue = false) {
  const g = new Group();
  const r = h * 0.3;
  const greens = blue ? [0x4f6b6e, 0x58767a] : [0x2e4a32, 0x34523a];
  put(g, trunk, 0x4a3a2e, 0, h * 0.1, 0, 0.2 + h * 0.012, h * 0.2, 0.2 + h * 0.012);
  const tiers = 5;
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers;
    const y0 = h * (0.05 + t * 0.74);
    const th = k === tiers - 1 ? h - y0 : h * (0.34 - t * 0.06);
    const rr = r * (1 - t * 0.74) * (0.9 + rnd(seed, k) * 0.2);
    const dx = (rnd(seed, k + 5) - 0.5) * r * 0.12, dz = (rnd(seed, k + 7) - 0.5) * r * 0.12;
    put(g, tierCone, greens[k % 2], dx, y0 + th / 2, dz, rr, th, rr, seed + k * 0.9);
    if (winter) {
      // Snow over the cone above 30 % of the tier: a white shelf over a green fringe below the next tier.
      const s = 0.7 * 1.04;
      put(g, tierCone, SNOW, dx, y0 + th - (th * s) / 2 + 0.02, dz, rr * s, th * s, rr * s, seed + k * 0.9);
    }
  }
  return g;
}

/** A columnar thuja / cypress; a little snow on its tip in winter. */
export function thujaTree(h: number, seed: number, winter: boolean) {
  const g = new Group();
  const r = Math.max(0.45, h * 0.15);
  put(g, lump, 0x35552c, 0, h * 0.42, 0, r, h * 0.44, r, seed);
  put(g, tierCone, 0x3a5c30, 0, h * 0.75, 0, r * 0.78, h * 0.5, r * 0.78, seed);
  if (winter) put(g, tierCone, SNOW, 0, h - h * 0.1 + 0.02, 0, r * 0.78 * 0.4, h * 0.2, r * 0.78 * 0.4, seed);
  return g;
}

/** A birch: slim leaning white trunk with dark marks, light airy crown; bare in winter. */
export function birchTree(h: number, seed: number, winter: boolean) {
  const g = new Group();
  const r = h * 0.22, tr = 0.09 + h * 0.008;
  const lx = (rnd(seed, 1) - 0.5) * 0.12 * h, top = h * 0.88;
  branch(g, 0xe6e2d8, [0, 0, 0], [lx, top, 0], tr, trunk);
  for (const t of [0.12, 0.27, 0.41]) put(g, stick, 0x34302c, lx * t, top * t, 0, tr * 1.05 * (1 - 0.38 * t), 0.14, tr * 1.05 * (1 - 0.38 * t));
  if (winter) {
    const crown = new Group();
    crown.position.x = lx * 0.45;
    bare(crown, 0x6e625a, h * 0.4, h, r, 6, seed, 0.05 + h * 0.003, true);
    g.add(crown);
    return g;
  }
  for (let k = 0; k < 4; k++) {
    const a = seed + k * 1.7, t = 0.55 + k * 0.12;
    put(g, rough, k % 2 ? 0x8aa853 : 0x7d9c4c, lx * t + Math.cos(a) * r * 0.45, h * t, Math.sin(a) * r * 0.45, r * (0.62 - k * 0.06), h * 0.15, r * (0.55 - k * 0.05), a);
  }
  return g;
}

export type VillageSpecies = 'fruit' | 'walnut' | 'spruce' | 'thuja' | 'birch';

const barkMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.87 });
/**
 * Bakes a tree's parts into one vertex-coloured mesh: the scenery bake instances by geometry and material per
 * ground cell, so each variant then costs one draw call per cell instead of one per colour and part.
 */
function merged(tree: Group) {
  tree.updateMatrixWorld(true);
  const parts: BufferGeometry[] = [];
  const colour = new Color();
  tree.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const geo = (node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone()).applyMatrix4(node.matrixWorld);
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name);
    colour.copy((node.material as MeshStandardMaterial).color);
    const n = geo.getAttribute('position').count;
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colours.set([colour.r, colour.g, colour.b], i * 3);
    geo.setAttribute('color', new BufferAttribute(colours, 3));
    parts.push(geo);
  });
  const g = new Group();
  g.add(new Mesh(mergeGeometries(parts), barkMaterial));
  return g;
}

/** A few prebuilt variants of each species, to clone (each one merged mesh). */
export function villageSpecies(winter: boolean): Record<VillageSpecies, Group[]> {
  return {
    fruit: [0, 1].map((i) => merged(fruitTree(4.2 + i * 0.8, i * 2.3, winter))),
    walnut: [merged(walnutTree(8.5, 0.4, winter))],
    spruce: [0, 1].map((i) => merged(spruceTree(8 + i * 2, i * 1.3, winter, i === 1))),
    thuja: [merged(thujaTree(4.8, 0.7, winter))],
    birch: [merged(birchTree(9, 1, winter))],
  };
}

/**
 * Which species a traced tree sample is (null: the generic broadleaf), chosen from a second hash of the sample,
 * its shade (0 dark to 1 light) and how far it is from the road: yards near the road get fruit trees, walnuts and
 * garden conifers, the far cover stays mostly generic with some spruces in the dark patches.
 */
export function villageSpeciesFor(index: number, shade: number, roadDistance: number): VillageSpecies | null {
  const s = Math.sin(index * 78.233 + 1.7) * 43758.5453;
  const h = s - Math.floor(s);
  if (roadDistance < 60) {
    if (h < 0.2) return 'fruit';
    if (h < 0.28) return 'walnut';
    if (h < 0.37 && shade < 0.72) return 'spruce';
    if (h < 0.42) return 'thuja';
    if (h < 0.47 && shade > 0.72) return 'birch';
    return null;
  }
  if (h < 0.09 && shade < 0.7) return 'spruce';
  if (h < 0.15) return 'walnut';
  if (h < 0.19 && shade > 0.75) return 'birch';
  return null;
}
