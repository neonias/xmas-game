// The house kit: builds detailed village houses from small JSON specs (src/houses/specs/*.json, written in the
// building's local frame from src/houses/buildings.json) into a few merged, vertex-coloured meshes.
// The schema is documented in tools/houses/SPEC.md. Local frame: +z faces the street, +x runs along the
// front from left to right as seen from the street, y is up from the ground at the frame's centre.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Vector2,
  Vector3,
} from 'three';

export type Hex = string;
export type Side = 'front' | 'back' | 'left' | 'right';

export interface Opening {
  type?: 'window' | 'door' | 'garage' | 'french' | 'vent';
  /** Centre, in metres from the wall's left end as seen from outside. */
  at: number;
  w: number;
  h: number;
  /** Bottom edge above the block's base (top of the plinth counts as 0 only if you say so). Window default 0.9. */
  sill?: number;
  /** 0 = ground floor; adds floor × floor height to the sill. */
  floor?: number;
  /** Repeat: `count` openings centred on `at`, `gap` metres apart (centre to centre). */
  count?: number;
  gap?: number;
  frame?: Hex;
  /** Leaf colour of a door or garage door. */
  color?: Hex;
  shutters?: Hex;
  /** Width of each shutter leaf (default half the window width). */
  shutterWidth?: number;
  /** A roller-blind box over the window. */
  blind?: Hex | boolean;
  /** Mullions: 1 (single pane), 2 (default for w ≥ 1), 3. */
  panes?: number;
  /** A small roof over a door. */
  canopy?: boolean | Hex;
  /** A window grille / ornament colour. */
  grille?: Hex;
  /** 'arch': a round-headed window or door (semicircular top, w/2 high, inside h); 'round': an oval (w × h). */
  shape?: 'rect' | 'arch' | 'round';
}
export interface Wall {
  color?: Hex;
  openings?: Opening[];
  /** Flat painted or rendered fields on the wall (behind the openings): at/w along the wall, sill/h up from the base. */
  panels?: { at: number; w: number; h: number; sill?: number; color: Hex; count?: number; gap?: number }[];
  /** Pilasters: vertical strips standing out 8 cm, at positions along the wall, from the plinth to the eaves. */
  pilasters?: { at: number[]; w?: number; color?: Hex };
}
export interface Roof {
  type: 'gable' | 'hip' | 'halfhip' | 'flat' | 'shed' | 'pyramid' | 'none';
  /** Ridge along local x (parallel to the street) or z. Default: along the longer side. */
  ridge?: 'x' | 'z';
  pitch?: number;
  color: Hex;
  material?: 'tiles' | 'metal' | 'shingles' | 'plain';
  overhang?: number;
  /** For shed roofs: the low side. */
  slopeTo?: Side;
  /** Gable end walls above the eaves: default the block's wall colour. */
  gableColor?: Hex;
  dormers?: { side: Side; at: number; w: number; h?: number; color?: Hex }[];
  /** Solar panels lying on a roof side: centre along the side, width and height (up the slope). */
  solar?: { side: Side; at: number; w: number; h: number }[];
  /** Ridge and edge trim colour. */
  trim?: Hex;
  gutter?: Hex;
}
export interface Block {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Extra rotation of this block in degrees (positive turns +x towards −z, as yaw). */
  rot?: number;
  floors?: number;
  /** Eave height above the block's base. Default floors × 2.85 + plinth. */
  height?: number;
  /** Base above the frame's ground (a raised floor, or a block on a slope). */
  base?: number;
  plinth?: { height: number; color: Hex };
  /** A band of another colour at the bottom of the walls (stone cladding, darker paint). */
  accent?: { height: number; color: Hex };
  wall: Hex;
  roof: Roof;
  walls?: Partial<Record<Side, Wall>>;
  /** A horizontal cornice line between floors. */
  cornice?: Hex;
  /** A band under the eaves round the block (a classical cornice). */
  eave?: { height: number; color: Hex };
  /**
   * An open structure (porch, carport, pergola, bus shelter): no walls, just a floor slab, posts and the roof.
   * Posts stand at the corners and every `postSpacing` metres along the front and back.
   */
  open?: { postColor?: Hex; postSize?: number; postSpacing?: number; floor?: Hex };
  /** How far the walls reach below the base (default 0.9). 0 for a thin raised slab or canopy. */
  sink?: number;
  /** Balconies on a wall: `at` along the wall as for openings, `floor` 1 = first floor (default). */
  balconies?: { side: Side; at: number; w: number; depth?: number; floor?: number; color?: Hex; rail?: Hex; solid?: boolean }[];
}
export interface Fence {
  /** Polyline in the local frame. */
  points: [number, number][];
  type: 'pillars' | 'wall' | 'mesh' | 'picket' | 'bars' | 'rails' | 'hedge' | 'panels';
  height: number;
  color: Hex;
  pillarColor?: Hex;
  pillarSpacing?: number;
  /** Pillar/post thickness (default 0.34 for pillars/panels or with pillarColor, else 0.06). */
  pillarSize?: number;
  /** Concrete or stone base under the infill. */
  base?: { height: number; color: Hex };
  gates?: { at: number; w: number; color?: Hex; type?: 'bars' | 'solid' | 'mesh' | 'slats' }[];
}
export interface Prop {
  type:
    | 'conifer'
    | 'tree'
    | 'bush'
    | 'spruce'
    | 'pine'
    | 'thuja'
    | 'birch'
    | 'willow'
    | 'juniper'
    | 'fruit'
    | 'linden'
    | 'dish'
    | 'bench'
    | 'lamp'
    | 'cross'
    | 'pole'
    | 'onion'
    | 'crucifix';
  x: number;
  z: number;
  /** Height above ground (or, for a dish, height of its mount). */
  h?: number;
  r?: number;
  color?: Hex;
  /** For a dish: the direction it faces, degrees, 0 = local +z. */
  face?: number;
  /** Rotation in degrees (bench, lamp). */
  rot?: number;
  /** For a fruit tree: the colour of its blossom (spring look; in winter it is bare anyway). */
  blossom?: Hex;
  /** For a deciduous tree (tree, birch, fruit, linden, willow): leafless even in summer (dead or late tree). */
  bare?: boolean;
}

/** Prop types that are trees: they are kept on low-detail houses too. */
export const TREE_PROPS = ['tree', 'conifer', 'spruce', 'pine', 'thuja', 'birch', 'willow', 'fruit', 'linden'];
export interface HouseSpec {
  id: string;
  note?: string;
  photos?: string[];
  /** Do not build anything here (gone, or not a building). */
  skip?: boolean;
  /** This building is the story landmark of that kind (the game may replace its own model with it). */
  landmark?: 'church' | 'hall' | 'pavilion' | 'grandmother' | 'busstop' | 'home';
  /**
   * Only for a building that is not in OpenStreetMap (an id starting with "x-"): its own frame in world
   * metres, yaw in radians with the same convention as src/houses/buildings.json.
   */
  frame?: { x: number; z: number; yaw: number };
  /** Shift and turn the whole frame (metres, degrees), when the OSM footprint is off. */
  shift?: { x?: number; z?: number; rot?: number };
  blocks: Block[];
  chimneys?: { x: number; z: number; w?: number; d?: number; h: number; color?: Hex }[];
  fences?: Fence[];
  props?: Prop[];
}
export interface Building {
  id: string;
  osmId: number;
  number: string | null;
  kind: string;
  name?: string;
  frame: { x: number; z: number; yaw: number; width: number; depth: number };
  area: number;
  streetDistance: number;
  roofHint: string | null;
  polygon: [number, number][];
  local: [number, number][];
}
export type KitOptions = {
  winter?: boolean;
  cartoon?: boolean;
  /** 'low' for houses far from the road: plain windows, no tile courses, gutters, fences or small props. */
  detail?: 'full' | 'low';
  /** Ground height at a world z: fences and garden props follow it, walls reach down to its lowest point. */
  ground?: (z: number) => number;
  /** The roads: fence corners on the asphalt move off it; fence pieces and props still on it are left out. */
  road?: { push: (x: number, z: number) => [number, number] | null; onRoad: (x: number, z: number) => boolean };
  /** Whether a world point lies inside a building: fence pieces and props there are left out. */
  inBuilding?: (x: number, z: number) => boolean;
  /** Notes what had to be fixed, for tools/houses/check-fences.mjs. */
  report?: (id: string, what: 'fence corner moved off the road' | 'fence piece on the road left out' | 'fence piece inside a building left out' | 'prop on the road or in a building left out') => void;
};

/** The footprints a spec's blocks will have in the world (as buildHouse returns them), without building anything. */
export function houseFootprints(spec: HouseSpec, building: Building): KitFootprint[] {
  if (spec.skip) return [];
  const f = building.frame;
  const yaw = f.yaw + ((spec.shift?.rot ?? 0) * Math.PI) / 180;
  const cy = Math.cos(f.yaw), sy = Math.sin(f.yaw);
  const sx = spec.shift?.x ?? 0, sz = spec.shift?.z ?? 0;
  const ox = f.x + sx * cy + sz * sy, oz = f.z - sx * sy + sz * cy;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return spec.blocks.map((b, index) => {
    const grow = index > 0 && Math.min(b.w, b.d) >= 0.5 ? 0.03 * ((index % 3) + 1) : 0;
    return { x: ox + b.x * c + b.z * s, z: oz - b.x * s + b.z * c, halfW: (b.w + grow) / 2, halfD: (b.d + grow) / 2, yaw: yaw + ((b.rot ?? 0) * Math.PI) / 180 };
  });
}

/** Vertex-coloured triangles, gathered into one geometry. */
export class Batch {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly n = new Vector3();

  triangle(p: Vector3, q: Vector3, r: Vector3, color: Color) {
    this.a.subVectors(q, p);
    this.b.subVectors(r, p);
    this.n.crossVectors(this.a, this.b);
    if (this.n.lengthSq() < 1e-12) return;
    this.n.normalize();
    for (const v of [p, q, r]) {
      this.positions.push(v.x, v.y, v.z);
      this.normals.push(this.n.x, this.n.y, this.n.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }
  /** Adds a geometry's triangles, transformed, in one colour (smooth normals kept). */
  geometry(geometry: BufferGeometry, matrix: Matrix4, color: Color) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
    const normalMatrix = new Matrix4().copy(matrix).invert().transpose();
    const v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      this.positions.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i).transformDirection(normalMatrix);
      this.normals.push(v.x, v.y, v.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }
  get empty() {
    return this.positions.length === 0;
  }
  build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export type Batches = { solid: Batch; glass: Batch };
/** A footprint for collision and tree placement: centre, half extents and yaw, as in src/village.ts. */
export type KitFootprint = { x: number; z: number; halfW: number; halfD: number; yaw: number };
/** Points along front eaves for Christmas lights. */
export type EaveLine = [Vector3, Vector3];

const unitBox = new BoxGeometry(1, 1, 1);
const coneGeo = new ConeGeometry(1, 1, 8, 1);
const cylGeo = new CylinderGeometry(1, 1, 1, 8, 1);
const ballGeo = new IcosahedronGeometry(1, 1);
// Tree parts: a rough low ball for crowns, a tapering trunk and a six-sided cone for spruce tiers.
const lumpGeo = new IcosahedronGeometry(1, 0);
const trunkGeo = new CylinderGeometry(0.62, 1, 1, 6, 1).toNonIndexed();
const tierGeo = new ConeGeometry(1, 1, 7, 1).toNonIndexed();
const twigGeo = new CylinderGeometry(1, 1, 1, 4, 1).toNonIndexed();
const yUp = new Vector3(0, 1, 0);
const dishGeo = new CylinderGeometry(1, 0.7, 0.12, 12, 1);
// An onion dome of radius 1: a neck, the bulb, and a point at y = 1.95.
const onionGeo = new LatheGeometry(
  [[0, 0], [0.42, 0], [0.42, 0.12], [0.62, 0.24], [0.88, 0.45], [1.0, 0.7], [0.97, 0.92], [0.82, 1.15], [0.58, 1.38], [0.34, 1.58], [0.18, 1.75], [0.12, 1.86], [0.0, 1.95]].map(
    ([x, y]) => new Vector2(x, y),
  ),
  14,
);

const cartoonWalls = [0xf2a7c3, 0xb79be0, 0x9fdcb8, 0xf5b06b, 0xf4e38a, 0x8fc3ea, 0xe98a7a, 0xc9e88c];
const cartoonRoofs = [0xc0523b, 0x6b5ca8, 0x3f8f6b, 0x8a5a3a, 0x4f6fb0, 0xb04a6a];
const snow = new Color(0xeef3f8);

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/** Builds one house into the batches. Returns its footprints and front eave lines. */
export function buildHouse(
  spec: HouseSpec,
  building: Building,
  groundY: number,
  batches: Batches,
  options: KitOptions = {},
) {
  const { winter = false, cartoon = false } = options;
  const low = options.detail === 'low';
  const footprints: KitFootprint[] = [];
  const eaves: EaveLine[] = [];
  if (spec.skip) return { footprints, eaves };
  const seed = hashString(spec.id);
  const f = building.frame;
  const yaw = f.yaw + ((spec.shift?.rot ?? 0) * Math.PI) / 180;
  const cy = Math.cos(f.yaw), sy = Math.sin(f.yaw);
  const sx = spec.shift?.x ?? 0, sz = spec.shift?.z ?? 0;
  const origin = new Vector3(f.x + sx * cy + sz * sy, groundY, f.z - sx * sy + sz * cy);
  const frame = new Matrix4().makeRotationY(yaw).setPosition(origin);
  /** Ground at a local point, relative to the frame's ground. */
  const groundAt = (lx: number, lz: number) => {
    if (!options.ground) return 0;
    const wz = origin.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
    return options.ground(wz) - groundY;
  };
  /** How far the ground under the house drops below its centre: walls reach that much deeper. */
  let drop = 0;
  for (const b of spec.blocks) {
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) drop = Math.max(drop, -groundAt(b.x + (cx * b.w) / 2, b.z + (cz * b.d) / 2));
  }

  const colour = (hex: Hex | undefined, fallback: number) => {
    const c = new Color(fallback);
    if (hex) {
      try {
        c.set(hex);
      } catch {
        /* keep the fallback */
      }
    }
    return c;
  };
  const wallTint = (hex: Hex) => (cartoon ? new Color(cartoonWalls[Math.floor(seed * 997) % cartoonWalls.length]) : colour(hex, 0xe8dfcc));
  const roofTint = (hex: Hex) => {
    if (winter) return snow.clone();
    if (cartoon) return new Color(cartoonRoofs[Math.floor(seed * 7919) % cartoonRoofs.length]);
    return colour(hex, 0xa0523a);
  };
  const S = batches.solid, G = batches.glass;

  // ---- primitives in a local matrix -------------------------------------------------------
  const m4 = new Matrix4();
  /** An axis-aligned box in `space`: centre (x, y, z), size (w, h, d). */
  const box = (space: Matrix4, x: number, y: number, z: number, w: number, h: number, d: number, c: Color, rotY = 0) => {
    if (w <= 0 || h <= 0 || d <= 0) return;
    m4.makeRotationY(rotY).setPosition(x, y, z).scale(new Vector3(w, h, d));
    S.geometry(unitBox, new Matrix4().multiplyMatrices(space, m4), c);
  };
  const shape = (geo: BufferGeometry, space: Matrix4, x: number, y: number, z: number, sxs: number, sys: number, szs: number, c: Color, rotY = 0) => {
    m4.makeRotationY(rotY).setPosition(x, y, z).scale(new Vector3(sxs, sys, szs));
    S.geometry(geo, new Matrix4().multiplyMatrices(space, m4), c);
  };
  const P = (space: Matrix4, x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(space);
  /** A rod from a to b (local points) of radius r: branches and leaning trunks. */
  const limb = (space: Matrix4, a: [number, number, number], b: [number, number, number], r: number, c: Color, geo: BufferGeometry = twigGeo) => {
    const from = new Vector3(...a), d = new Vector3(...b).sub(from);
    const len = d.length();
    if (len <= 0 || r <= 0) return;
    const q = new Quaternion().setFromUnitVectors(yUp, d.clone().divideScalar(len));
    S.geometry(geo, new Matrix4().multiplyMatrices(space, new Matrix4().compose(from.addScaledVector(d, 0.5), q, new Vector3(r, len, r))), c);
  };
  const quad = (batch: Batch, a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Color) => {
    batch.triangle(a, b, c, col);
    batch.triangle(a, c, d, col);
  };
  /** A box turned by `angle` about the wall's normal (z): for arches and rings. */
  const boxZ = (space: Matrix4, x: number, y: number, z: number, len: number, thick: number, depth: number, angle: number, c: Color) => {
    const mm = new Matrix4().makeRotationZ(angle).setPosition(x, y, z).scale(new Vector3(len, thick, depth));
    S.geometry(unitBox, new Matrix4().multiplyMatrices(space, mm), c);
  };
  /** A filled elliptic sector in the wall plane, centre (x, y), from angle a0 to a1. */
  const fan = (batch: Batch, space: Matrix4, x: number, y: number, z: number, rx: number, ry: number, a0: number, a1: number, col: Color, segs = 10) => {
    const c = P(space, x, y, z);
    for (let k = 0; k < segs; k++) {
      const u = a0 + ((a1 - a0) * k) / segs, v = a0 + ((a1 - a0) * (k + 1)) / segs;
      batch.triangle(c, P(space, x + Math.cos(u) * rx, y + Math.sin(u) * ry, z), P(space, x + Math.cos(v) * rx, y + Math.sin(v) * ry, z), col);
    }
  };
  /** A ring of bars along an ellipse (a frame). */
  const ring = (space: Matrix4, x: number, y: number, z: number, rx: number, ry: number, a0: number, a1: number, t: number, depth: number, col: Color, segs = 10) => {
    for (let k = 0; k < segs; k++) {
      const u = a0 + ((a1 - a0) * k) / segs, v = a0 + ((a1 - a0) * (k + 1)) / segs;
      const ax = x + Math.cos(u) * rx, ay = y + Math.sin(u) * ry, bx = x + Math.cos(v) * rx, by = y + Math.sin(v) * ry;
      boxZ(space, (ax + bx) / 2, (ay + by) / 2, z, Math.hypot(bx - ax, by - ay) + t * 0.6, t, depth, Math.atan2(by - ay, bx - ax), col);
    }
  };

  for (const [index, raw] of spec.blocks.entries()) {
    // Further blocks grow by a few centimetres, so walls of neighbouring blocks never lie in one plane
    // (coplanar faces flicker). Thin panel blocks keep their size.
    const grow = index > 0 && Math.min(raw.w, raw.d) >= 0.5 ? 0.03 * ((index % 3) + 1) : 0;
    const block = grow ? { ...raw, w: raw.w + grow, d: raw.d + grow } : raw;
    const floors = Math.max(1, block.floors ?? 1);
    const plinthH = block.plinth?.height ?? 0.45;
    const floorH = 2.85;
    const height = block.height ?? floors * floorH + plinthH;
    const base = block.base ?? 0;
    const hw = block.w / 2, hd = block.d / 2;
    const space = new Matrix4().multiplyMatrices(frame, new Matrix4().makeRotationY(((block.rot ?? 0) * Math.PI) / 180).setPosition(block.x, base, block.z));
    const wall = wallTint(block.wall);
    const plinth = colour(block.plinth?.color, 0x8e877b);
    const top = height;
    // Footprint for the world.
    {
      const c = P(space, 0, 0, 0);
      footprints.push({ x: c.x, z: c.z, halfW: hw, halfD: hd, yaw: yaw + ((block.rot ?? 0) * Math.PI) / 180 });
    }

    if (block.open) {
      const pc = colour(block.open.postColor, 0xe8e6e0), ps = block.open.postSize ?? 0.18;
      if (block.open.floor) box(space, 0, 0.06, 0, block.w, 0.24, block.d, colour(block.open.floor, 0xa6a39b));
      const n = Math.max(1, Math.round(block.w / (block.open.postSpacing ?? 3.5)));
      for (const zs of [-hd + ps / 2, hd - ps / 2]) {
        for (let k = 0; k <= n; k++) box(space, -hw + ps / 2 + ((block.w - ps) * k) / n, top / 2, zs, ps, top, ps, pc);
      }
      box(space, 0, top - 0.1, hd - 0.08, block.w, 0.2, 0.16, pc);
      box(space, 0, top - 0.1, -hd + 0.08, block.w, 0.2, 0.16, pc);
      roof(block, space, top, wall);
      continue;
    }
    // Walls reach 0.9 m (plus the slope's drop) below the base so slopes never show a gap; `sink: 0` makes a
    // block start at its base. Layers stand clearly apart (wall, accent +4 cm, plinth +8 cm) so they never flicker.
    const sink = block.sink ?? 0.9 + drop;
    if (plinthH > 0) box(space, 0, (plinthH - sink) / 2, 0, block.w + 0.16, plinthH + sink, block.d + 0.16, plinth);
    if (block.accent) box(space, 0, block.accent.height / 2, 0, block.w + 0.08, block.accent.height, block.d + 0.08, colour(block.accent.color, 0x9a8f80));
    if (block.cornice && floors > 1) {
      for (let k = 1; k < floors; k++) box(space, 0, plinthH + k * floorH - 0.1, 0, block.w + 0.12, 0.14, block.d + 0.12, colour(block.cornice, 0xdedad0));
    }
    if (block.eave) box(space, 0, top - block.eave.height / 2, 0, block.w + 0.14, block.eave.height, block.d + 0.14, wallTint(block.eave.color));
    if (block.roof.type === 'none') quad(S, P(space, -hw, top, -hd), P(space, hw, top, -hd), P(space, hw, top, hd), P(space, -hw, top, hd), wall);

    // ---- walls: per side, a frame where x runs along the wall (left → right from outside) and +z is out.
    const sides: Record<Side, { len: number; m: Matrix4 }> = {
      front: { len: block.w, m: new Matrix4().multiplyMatrices(space, new Matrix4().makeTranslation(-hw, 0, hd)) },
      back: { len: block.w, m: new Matrix4().multiplyMatrices(space, new Matrix4().makeRotationY(Math.PI).setPosition(hw, 0, -hd)) },
      left: { len: block.d, m: new Matrix4().multiplyMatrices(space, new Matrix4().makeRotationY(-Math.PI / 2).setPosition(-hw, 0, -hd)) },
      right: { len: block.d, m: new Matrix4().multiplyMatrices(space, new Matrix4().makeRotationY(Math.PI / 2).setPosition(hw, 0, hd)) },
    };
    for (const side of ['front', 'back', 'left', 'right'] as Side[]) {
      const spec = block.walls?.[side];
      const { len, m } = sides[side];
      // The wall itself, in its own colour if it has one.
      quad(S, P(m, 0, -sink, 0), P(m, len, -sink, 0), P(m, len, top, 0), P(m, 0, top, 0), spec?.color ? wallTint(spec.color) : wall);
      // Painted fields 2 cm out, pilasters 8 cm out; openings stand in front of both (5–11 cm).
      for (const pn of spec?.panels ?? []) {
        const n = Math.max(1, pn.count ?? 1);
        for (let i = 0; i < n; i++) {
          const at = pn.at + (i - (n - 1) / 2) * (pn.gap ?? pn.w + 1);
          quad(S, P(m, at - pn.w / 2, (pn.sill ?? plinthH) , 0.02), P(m, at + pn.w / 2, pn.sill ?? plinthH, 0.02), P(m, at + pn.w / 2, (pn.sill ?? plinthH) + pn.h, 0.02), P(m, at - pn.w / 2, (pn.sill ?? plinthH) + pn.h, 0.02), wallTint(pn.color));
        }
      }
      if (spec?.pilasters) {
        const pw = spec.pilasters.w ?? 0.6, pc = spec.pilasters.color ? wallTint(spec.pilasters.color) : wall.clone().multiplyScalar(1.04);
        for (const at of spec.pilasters.at) box(m, at, (plinthH + top) / 2, 0.04, pw, top - plinthH, 0.08, pc);
      }
      for (const raw of spec?.openings ?? []) {
        const count = Math.max(1, raw.count ?? 1);
        for (let i = 0; i < count; i++) {
          const at = raw.at + (i - (count - 1) / 2) * (raw.gap ?? raw.w + 0.8);
          if (at - raw.w / 2 < -0.05 || at + raw.w / 2 > len + 0.05) continue;
          opening(m, { ...raw, at }, plinthH, floorH, top);
        }
      }
    }

    for (const bal of block.balconies ?? []) {
      const { m } = sides[bal.side];
      const dep = bal.depth ?? 1.3, y = plinthH + (bal.floor ?? 1) * floorH - 0.12;
      const slab = colour(bal.color, 0xd8d5cd), rail = colour(bal.rail, 0xf2f2ee);
      box(m, bal.at, y, dep / 2, bal.w, 0.18, dep, slab);
      if (bal.solid) {
        box(m, bal.at, y + 0.55, dep - 0.04, bal.w, 0.95, 0.06, rail);
        for (const e of [-1, 1]) box(m, bal.at + (e * bal.w) / 2, y + 0.55, dep / 2, 0.06, 0.95, dep, rail);
      } else {
        box(m, bal.at, y + 1.0, dep - 0.03, bal.w, 0.06, 0.06, rail);
        for (const e of [-1, 1]) box(m, bal.at + (e * (bal.w - 0.03)) / 2, y + 1.0, dep / 2, 0.06, 0.06, dep, rail);
        for (let x = -bal.w / 2 + 0.05; x <= bal.w / 2 - 0.05; x += 0.12) box(m, bal.at + x, y + 0.55, dep - 0.03, 0.025, 0.9, 0.025, rail);
      }
    }

    // ---- roof
    roof(block, space, top, wall);
  }

  function opening(wallSpace: Matrix4, o: Opening, plinthH: number, floorH: number, top: number) {
    // Everything of an opening stands 5 cm out, in front of any accent band.
    const m = new Matrix4().multiplyMatrices(wallSpace, new Matrix4().makeTranslation(0, 0, 0.05));
    const type = o.type ?? 'window';
    const floor = o.floor ?? 0;
    const frameC = colour(o.frame, type === 'window' || type === 'french' ? 0xf4f3ef : 0x6b5847);
    const isDoorLike = type === 'door' || type === 'garage' || type === 'french';
    const sill = (o.sill ?? (isDoorLike ? (type === 'garage' ? 0 : plinthH > 0.3 ? plinthH : 0.05) : plinthH + 0.75)) + floor * floorH;
    const h = Math.min(o.h, top - sill - 0.1);
    if (h <= 0.1) return;
    const x = o.at, y0 = sill, y1 = sill + h, w = o.w;
    const t = 0.07; // frame bar
    if (low) {
      if (type === 'vent') return;
      if (type === 'door' || type === 'garage') box(m, x, y0 + h / 2, 0.02, w, h, 0.04, colour(o.color, type === 'garage' ? 0xd9d6cf : 0x7a5638));
      else quad(G, P(m, x - w / 2, y0, 0.03), P(m, x + w / 2, y0, 0.03), P(m, x + w / 2, y1, 0.03), P(m, x - w / 2, y1, 0.03), new Color(1, 1, 1));
      return;
    }
    if (type === 'vent') {
      box(m, x, y0 + h / 2, 0.03, w, h, 0.06, colour(o.color, 0x55524c));
      return;
    }
    if (o.shape === 'arch' || o.shape === 'round') {
      const dark = colour('#2a2724', 0x2a2724), white = new Color(1, 1, 1);
      const isLeaf = type === 'door' || type === 'garage';
      const leaf = colour(o.color, 0x7a5638);
      if (o.shape === 'round') {
        const cyv = y0 + h / 2, rx = w / 2, ry = h / 2;
        fan(S, m, x, cyv, 0.012, rx, ry, 0, Math.PI * 2, dark, 16);
        fan(G, m, x, cyv, 0.04, rx - t, ry - t, 0, Math.PI * 2, white, 16);
        ring(m, x, cyv, 0.06, rx - t / 2, ry - t / 2, 0, Math.PI * 2, t, 0.06, frameC, 16);
        return;
      }
      const rr = w / 2, spring = Math.max(y0 + 0.1, y1 - rr);
      // Recess, then glass or the door leaf, then the frame with its round head.
      quad(S, P(m, x - rr, y0, 0.012), P(m, x + rr, y0, 0.012), P(m, x + rr, spring, 0.012), P(m, x - rr, spring, 0.012), dark);
      fan(S, m, x, spring, 0.012, rr, rr, 0, Math.PI, dark);
      if (isLeaf) {
        quad(S, P(m, x - rr + t, y0, 0.045), P(m, x + rr - t, y0, 0.045), P(m, x + rr - t, spring, 0.045), P(m, x - rr + t, spring, 0.045), leaf);
        // A glazed fanlight over the door.
        fan(G, m, x, spring, 0.045, rr - t, rr - t, 0, Math.PI, white);
        box(m, x, spring, 0.06, w, t, 0.06, frameC);
        box(m, x, y0 + (spring - y0) / 2, 0.06, 0.05, spring - y0, 0.05, leaf.clone().multiplyScalar(0.75));
        box(m, x + rr * 0.55, y0 + (spring - y0) * 0.48, 0.08, 0.04, 0.16, 0.04, colour('#b9b9b4', 0xb9b9b4));
      } else {
        quad(G, P(m, x - rr + t, y0 + t, 0.04), P(m, x + rr - t, y0 + t, 0.04), P(m, x + rr - t, spring, 0.04), P(m, x - rr + t, spring, 0.04), white);
        fan(G, m, x, spring, 0.04, rr - t, rr - t, 0, Math.PI, white);
        const panes = o.panes ?? (w >= 1 ? 2 : 1);
        for (let k = 1; k < panes; k++) box(m, x - rr + (w * k) / panes, (y0 + spring) / 2, 0.06, 0.05, spring - y0, 0.05, frameC);
        box(m, x, spring, 0.06, w, 0.05, 0.05, frameC);
        if (type === 'window') box(m, x, y0 - 0.03, 0.09, w + 0.14, 0.05, 0.18, colour('#c9c8c2', 0xc9c8c2));
        if (o.grille) for (let k = 1; k < 5; k++) box(m, x - rr + (w * k) / 5, (y0 + spring) / 2, 0.08, 0.025, spring - y0, 0.025, colour(o.grille, 0x333333));
        else box(m, x, y0 + t / 2, 0.06, w, t, 0.06, frameC);
      }
      box(m, x - rr + t / 2, (y0 + spring) / 2, 0.06, t, spring - y0, 0.06, frameC);
      box(m, x + rr - t / 2, (y0 + spring) / 2, 0.06, t, spring - y0, 0.06, frameC);
      ring(m, x, spring, 0.06, rr - t / 2, rr - t / 2, 0, Math.PI, t, 0.06, frameC);
      return;
    }
    // Reveal: a dark recess, then the leaf or glass.
    box(m, x, y0 + h / 2, 0.012, w, h, 0.024, colour('#2a2724', 0x2a2724));
    if (type === 'door' || type === 'garage') {
      const leaf = colour(o.color, type === 'garage' ? 0xd9d6cf : 0x7a5638);
      box(m, x, y0 + h / 2, 0.035, w - 2 * t, h - t, 0.03, leaf);
      if (type === 'garage') {
        const dark = leaf.clone().multiplyScalar(0.82);
        for (let k = 1; k < 5; k++) box(m, x, y0 + (h * k) / 5, 0.052, w - 2 * t - 0.02, 0.03, 0.01, dark);
      } else {
        // Glass panel in the upper door, a handle and a step.
        quad(G, P(m, x - w * 0.22, y0 + h * 0.55, 0.052), P(m, x + w * 0.22, y0 + h * 0.55, 0.052), P(m, x + w * 0.22, y0 + h * 0.88, 0.052), P(m, x - w * 0.22, y0 + h * 0.88, 0.052), new Color(1, 1, 1));
        box(m, x + w * 0.34, y0 + h * 0.47, 0.07, 0.04, 0.16, 0.04, colour('#b9b9b4', 0xb9b9b4));
        if (y0 > 0.12 && floor === 0) {
          const steps = Math.max(1, Math.round(y0 / 0.17));
          for (let k = 0; k < steps; k++) box(m, x, (y0 * (k + 0.5)) / steps - y0 / steps / 2 + 0.0, 0.15 + (steps - k) * 0.28, w + 0.5, y0 / steps * (k + 1), 0.3, colour('#a6a39b', 0xa6a39b));
        }
      }
    } else {
      // Glass with mullions.
      const panes = o.panes ?? (w >= 1 ? 2 : 1);
      quad(G, P(m, x - w / 2 + t, y0 + t, 0.03), P(m, x + w / 2 - t, y0 + t, 0.03), P(m, x + w / 2 - t, y1 - t, 0.03), P(m, x - w / 2 + t, y1 - t, 0.03), new Color(1, 1, 1));
      for (let k = 1; k < panes; k++) box(m, x - w / 2 + (w * k) / panes, (y0 + y1) / 2, 0.05, 0.06, h, 0.05, frameC);
      if (type === 'window' && h > 1.0) box(m, x, y0 + h * 0.68, 0.05, w, 0.05, 0.05, frameC);
      // Sill.
      if (type === 'window') box(m, x, y0 - 0.03, 0.09, w + 0.14, 0.05, 0.18, colour('#c9c8c2', 0xc9c8c2));
      if (o.grille) for (let k = 1; k < 5; k++) box(m, x - w / 2 + (w * k) / 5, (y0 + y1) / 2, 0.08, 0.025, h, 0.025, colour(o.grille, 0x333333));
    }
    // Frame.
    box(m, x, y1 - t / 2, 0.05, w, t, 0.06, frameC);
    box(m, x - w / 2 + t / 2, (y0 + y1) / 2, 0.05, t, h, 0.06, frameC);
    box(m, x + w / 2 - t / 2, (y0 + y1) / 2, 0.05, t, h, 0.06, frameC);
    if (type !== 'door' && type !== 'garage') box(m, x, y0 + t / 2, 0.05, w, t, 0.06, frameC);
    if (o.shutters) {
      const sc = colour(o.shutters, 0x3a3a38);
      const sw = o.shutterWidth ?? w / 2;
      box(m, x - w / 2 - sw / 2 - 0.02, (y0 + y1) / 2, 0.05, sw, h, 0.04, sc);
      box(m, x + w / 2 + sw / 2 + 0.02, (y0 + y1) / 2, 0.05, sw, h, 0.04, sc);
    }
    if (o.blind) box(m, x, y1 + 0.12, 0.07, w + 0.06, 0.22, 0.14, colour(typeof o.blind === 'string' ? o.blind : undefined, 0xe5e3dd));
    if (o.canopy) {
      const cc = colour(typeof o.canopy === 'string' ? o.canopy : undefined, 0x6d6a65);
      box(m, x, y1 + 0.35, 0.55, w + 0.9, 0.08, 1.1, cc);
    }
  }

  function roof(block: Block, space: Matrix4, top: number, wallColour: Color) {
    const r = block.roof;
    if (r.type === 'none') return;
    const o = r.overhang ?? (r.type === 'flat' ? 0.15 : 0.45);
    const col = roofTint(r.color);
    const trim = winter ? snow.clone().multiplyScalar(0.97) : colour(r.trim, 0x000000).equals(new Color(0)) ? col.clone().multiplyScalar(0.78) : colour(r.trim, 0x7a3a2a);
    const gableC = r.gableColor ? wallTint(r.gableColor) : wallColour;
    const gutter = colour(r.gutter, 0x8a8781);
    const material = r.material ?? 'tiles';
    const along = r.ridge ?? (block.w >= block.d ? 'x' : 'z');
    // Work in a roof frame where the ridge runs along X: rw is the half length along the ridge.
    const rot = along === 'x' ? 0 : Math.PI / 2;
    const m = new Matrix4().multiplyMatrices(space, new Matrix4().makeRotationY(rot));
    const L = (along === 'x' ? block.w : block.d) / 2; // half length along ridge (walls)
    const D = (along === 'x' ? block.d : block.w) / 2; // half depth across ridge (walls)
    const rl = L + o, rd = D + o;
    const pitch = ((r.pitch ?? (r.type === 'flat' ? 2 : r.type === 'shed' ? 15 : 38)) * Math.PI) / 180;
    const rise = Math.tan(pitch) * rd;
    const y = top;
    const p = (x: number, yy: number, z: number) => P(m, x, yy, z);
    // The slope plane rows: a quad from eave (e0,e1) to ridge (r0,r1), split into courses for tiles.
    const slope = (e0: Vector3, e1: Vector3, r1: Vector3, r0: Vector3) => {
      const rows = material === 'plain' || low ? 1 : Math.max(1, Math.round(e0.distanceTo(r0) / (material === 'metal' ? 99 : 0.42)));
      for (let k = 0; k < rows; k++) {
        const a = k / rows, b = (k + 1) / rows;
        const c = col.clone();
        if (!winter && material !== 'plain') c.multiplyScalar(material === 'metal' ? 1 : k % 2 ? 0.93 : 1.0 + (hash(seed * 100 + k) - 0.5) * 0.05);
        quad(S, e0.clone().lerp(r0, a), e1.clone().lerp(r1, a), e1.clone().lerp(r1, b), e0.clone().lerp(r0, b), c);
      }
      if (material === 'metal' && !winter && !low) {
        const n = Math.max(2, Math.round(e0.distanceTo(e1) / 0.55));
        const up = new Vector3(0, 0.02, 0);
        for (let k = 1; k < n; k++) {
          const t = k / n;
          const a = e0.clone().lerp(e1, t).add(up), b = r0.clone().lerp(r1, t).add(up);
          const side = e1.clone().sub(e0).normalize().multiplyScalar(0.02);
          quad(S, a.clone().sub(side), a.clone().add(side), b.clone().add(side), b.clone().sub(side), col.clone().multiplyScalar(0.85));
        }
      }
    };
    const eaveDrop = o * Math.tan(pitch);
    const ye = y - (r.type === 'flat' ? 0 : eaveDrop);
    // Soffit under the overhang, and gutters on the long eaves.
    const soffit = (zs: number) => quad(S, p(-rl, ye, zs), p(rl, ye, zs), p(rl, ye, 0), p(-rl, ye, 0), gableC);
    const gutterAt = (zs: number) => {
      if (!low) box(m, 0, ye - 0.05, zs, rl * 2, 0.1, 0.12, gutter);
      if (zs > 0 && L > 3) eaves.push([p(-rl, ye - 0.12, zs + 0.06), p(rl, ye - 0.12, zs + 0.06)]);
    };

    if (r.type === 'flat') {
      box(m, 0, y + 0.12, 0, rl * 2, 0.26, rd * 2, trim);
      box(m, 0, y + 0.255, 0, rl * 2 - 0.3, 0.02, rd * 2 - 0.3, col);
      eaves.push([p(-rl, y - 0.02, rd + 0.02), p(rl, y - 0.02, rd + 0.02)]);
    } else if (r.type === 'shed') {
      // Low side towards slopeTo; in roof space choose ±z.
      const toZ = r.slopeTo ?? 'front';
      const lowPositive = along === 'x' ? toZ !== 'back' : toZ === 'right' ? true : toZ === 'left' ? false : true;
      const s = lowPositive ? 1 : -1;
      const hi = y + Math.tan(pitch) * 2 * D;
      const lowE = s * rd, highE = -s * rd;
      const yLow = y - eaveDrop, yHigh = hi + eaveDrop;
      if (s > 0) slope(p(-rl, yLow, lowE), p(rl, yLow, lowE), p(rl, yHigh, highE), p(-rl, yHigh, highE));
      else slope(p(rl, yLow, lowE), p(-rl, yLow, lowE), p(-rl, yHigh, highE), p(rl, yHigh, highE));
      // Side walls up to the slope.
      for (const xs of [-L, L]) {
        const a = p(xs, y, -s * D), b = p(xs, y, s * D), c = p(xs, hi, -s * D);
        if (xs * s > 0) S.triangle(a, b, c, gableC);
        else S.triangle(b, a, c, gableC);
      }
      const back = p(-L, y, -s * D), back2 = p(L, y, -s * D);
      quad(S, s > 0 ? back2 : back, s > 0 ? back : back2, p(s > 0 ? -L : L, hi, -s * D), p(s > 0 ? L : -L, hi, -s * D), gableC);
      gutterAt(lowE);
      // Underside.
      quad(S, p(rl, yLow - 0.01, lowE), p(-rl, yLow - 0.01, lowE), p(-rl, yHigh - 0.01, highE), p(rl, yHigh - 0.01, highE), gableC);
    } else {
      const ry = y + rise;
      // Hip inset along the ridge: hip = rd (45° plan), gable = 0, halfhip = upper part only.
      const type = r.type === 'pyramid' ? 'hip' : r.type;
      const hipIn = type === 'hip' ? Math.min(rd, rl) : type === 'halfhip' ? rd * 0.45 : 0;
      const ridgeL = Math.max(0, rl - hipIn);
      const R0 = p(-ridgeL, ry, 0), R1 = p(ridgeL, ry, 0);
      if (type === 'gable') {
        slope(p(-rl, ye, rd), p(rl, ye, rd), p(rl, ry, 0), p(-rl, ry, 0));
        slope(p(rl, ye, -rd), p(-rl, ye, -rd), p(-rl, ry, 0), p(rl, ry, 0));
        // Gable triangles at ±L.
        S.triangle(p(L, y, D), p(L, y, -D), p(L, ry, 0), gableC);
        S.triangle(p(-L, y, -D), p(-L, y, D), p(-L, ry, 0), gableC);
        // Barge boards.
        for (const xs of [-rl, rl]) {
          const a = p(xs, ye, rd), b = p(xs, ry + 0.02, 0), c = p(xs, ye, -rd);
          const e = new Vector3(0, -0.18, 0);
          quad(S, a, b, b.clone().add(e), a.clone().add(e), trim);
          quad(S, b, c, c.clone().add(e), b.clone().add(e), trim);
          quad(S, a.clone().add(e), b.clone().add(e), b, a, trim);
          quad(S, b.clone().add(e), c.clone().add(e), c, b, trim);
        }
      } else {
        // Hip and half-hip: long slopes end at the hip line; ends are triangles (half-hip: gable below).
        const yh = type === 'halfhip' ? ry - (rise + eaveDrop) * 0.42 : ye;
        const xh = rl;
        if (type === 'hip') {
          slope(p(-rl, ye, rd), p(rl, ye, rd), R1, R0);
          slope(p(rl, ye, -rd), p(-rl, ye, -rd), R0, R1);
          S.triangle(p(rl, ye, rd), p(rl, ye, -rd), R1, col);
          S.triangle(p(-rl, ye, -rd), p(-rl, ye, rd), R0, col);
        } else {
          // Half-hip: the long slopes run full length up to the break line, then in to the shortened ridge.
          const zb = rd * (1 - (yh - ye) / (ry - ye));
          slope(p(-rl, ye, rd), p(rl, ye, rd), p(rl, yh, zb), p(-rl, yh, zb));
          slope(p(rl, ye, -rd), p(-rl, ye, -rd), p(-rl, yh, -zb), p(rl, yh, -zb));
          quad(S, p(-rl, yh, zb), p(rl, yh, zb), R1, R0, col);
          quad(S, p(rl, yh, -zb), p(-rl, yh, -zb), R0, R1, col);
          S.triangle(p(xh, yh, zb), p(xh, yh, -zb), R1, col);
          S.triangle(p(-xh, yh, -zb), p(-xh, yh, zb), R0, col);
          // Gable wall below the break.
          const yw = yh - 0.05;
          const zw = Math.min(D, rd * (1 - (yw - ye) / (ry - ye)));
          quad(S, p(L, y, D), p(L, y, -D), p(L, yw, -zw), p(L, yw, zw), gableC);
          quad(S, p(-L, y, -D), p(-L, y, D), p(-L, yw, zw), p(-L, yw, -zw), gableC);
        }
      }
      // Ridge cap.
      if (ridgeL > 0) box(m, 0, ry + 0.06, 0, ridgeL * 2 + 0.1, 0.14, 0.24, trim);
      soffit(rd);
      soffit(-rd);
      gutterAt(rd + 0.04);
      gutterAt(-rd - 0.04);
      // Dormers on the front/back slopes (roof space ±z).
      for (const dm of r.dormers ?? []) {
        const facing = dm.side;
        const sgn = along === 'x' ? (facing === 'back' ? -1 : 1) : facing === 'left' ? -1 : 1;
        const dx = dm.at - L;
        const dh = dm.h ?? 1.3;
        const zFace = sgn * D * 0.55;
        const yBase = y + rise * (1 - Math.abs(zFace) / rd) - 0.2;
        const dmM = new Matrix4().multiplyMatrices(m, new Matrix4().makeRotationY(sgn > 0 ? 0 : Math.PI).setPosition(sgn > 0 ? dx : -dx, 0, 0));
        box(dmM, 0, yBase + dh / 2, D * 0.55 - 0.5, dm.w, dh, 1.6, dm.color ? wallTint(dm.color) : wallColour);
        box(dmM, 0, yBase + dh + 0.08, D * 0.55 - 0.5, dm.w + 0.3, 0.14, 1.9, col.clone().multiplyScalar(0.9));
        quad(G, new Vector3(-dm.w * 0.35, yBase + 0.2, D * 0.55 + 0.31).applyMatrix4(dmM),
          new Vector3(dm.w * 0.35, yBase + 0.2, D * 0.55 + 0.31).applyMatrix4(dmM),
          new Vector3(dm.w * 0.35, yBase + dh - 0.15, D * 0.55 + 0.31).applyMatrix4(dmM),
          new Vector3(-dm.w * 0.35, yBase + dh - 0.15, D * 0.55 + 0.31).applyMatrix4(dmM), new Color(1, 1, 1));
      }
      // Solar panels.
      for (const sp of winter ? [] : r.solar ?? []) {
        const sgn = along === 'x' ? (sp.side === 'back' ? -1 : 1) : sp.side === 'left' ? -1 : 1;
        const dx = (sgn > 0 ? 1 : -1) * (sp.at - L);
        const slopeLen = Math.hypot(rd, rise + eaveDrop);
        const t0 = Math.max(0.05, 0.5 - sp.h / slopeLen / 2), t1 = Math.min(0.95, t0 + sp.h / slopeLen);
        const z0 = sgn * rd * (1 - t0), z1 = sgn * rd * (1 - t1);
        const y0 = ye + (ry - ye) * t0 + 0.08, y1 = ye + (ry - ye) * t1 + 0.08;
        const pc = new Color(0x1d2a3d);
        const a = p(dx - (sgn * sp.w) / 2, y0, z0), b = p(dx + (sgn * sp.w) / 2, y0, z0), c = p(dx + (sgn * sp.w) / 2, y1, z1), d = p(dx - (sgn * sp.w) / 2, y1, z1);
        quad(S, a, b, c, d, pc);
      }
    }
  }

  // ---- chimneys
  for (const ch of spec.chimneys ?? []) {
    const c = colour(ch.color, 0x8a5b3e);
    const w = ch.w ?? 0.55, d = ch.d ?? 0.55;
    box(frame, ch.x, ch.h / 2, ch.z, w, ch.h, d, c);
    box(frame, ch.x, ch.h + 0.05, ch.z, w + 0.12, 0.1, d + 0.12, winter ? snow : c.clone().multiplyScalar(0.8));
  }

  // ---- fences
  for (const fence of low ? [] : spec.fences ?? []) buildFence(fence);
  function buildFence(fence: Fence) {
    if (fence.points.length < 2) return;
    // Corners that fall on the (wider) game road move off it along the shortest way.
    const inverse = new Matrix4().copy(frame).invert();
    const pts = fence.points.map(([x, z]): [number, number] => {
      if (!options.road) return [x, z];
      const w = P(frame, x, 0, z);
      const move = options.road.push(w.x, w.z);
      if (!move) return [x, z];
      options.report?.(spec.id, 'fence corner moved off the road');
      const l = new Vector3(w.x + move[0], w.y, w.z + move[1]).applyMatrix4(inverse);
      return [l.x, l.z];
    });
    /** A point along a segment that is still on the road or inside a building: nothing is built there. */
    const blocked = (m: Matrix4, x: number, kind: 'piece' | 'pillar') => {
      const w = P(m, x, 0, 0);
      if (options.road?.onRoad(w.x, w.z)) {
        if (kind === 'piece') options.report?.(spec.id, 'fence piece on the road left out');
        return true;
      }
      if (options.inBuilding?.(w.x, w.z)) {
        if (kind === 'piece') options.report?.(spec.id, 'fence piece inside a building left out');
        return true;
      }
      return false;
    };
    const col = fence.type === 'hedge' ? colour(fence.color, 0x3f6a34) : wallTint(fence.color);
    const pillarC = fence.pillarColor ? wallTint(fence.pillarColor) : col.clone().multiplyScalar(0.9);
    const H = fence.height;
    const baseH = fence.base?.height ?? 0;
    const baseC = colour(fence.base?.color, 0xb3aea4);
    const spacing = fence.pillarSpacing ?? (fence.type === 'pillars' ? 2.6 : fence.type === 'wall' ? 4 : 2.4);
    let travelled = 0;
    const gates = fence.gates ?? [];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const rotY = Math.atan2(-(bz - az), bx - ax);
      const seg = new Matrix4().multiplyMatrices(frame, new Matrix4().makeRotationY(rotY).setPosition(ax, 0, az));
      // The segment's frame lifted to the ground at a distance along it.
      const lift = (x: number) => new Matrix4().multiplyMatrices(seg, new Matrix4().makeTranslation(0, groundAt(ax + ((bx - ax) * x) / len, az + ((bz - az) * x) / len), 0));
      // Pieces between gates along this segment, in segment coordinates.
      const cuts: [number, number, (typeof gates)[number] | null][] = [];
      let cursor = 0;
      const local = gates.filter((g) => g.at - g.w / 2 < travelled + len && g.at + g.w / 2 > travelled).sort((a, b) => a.at - b.at);
      for (const g of local) {
        const g0 = Math.max(0, g.at - g.w / 2 - travelled), g1 = Math.min(len, g.at + g.w / 2 - travelled);
        if (g0 > cursor) cuts.push([cursor, g0, null]);
        cuts.push([g0, g1, g]);
        cursor = g1;
      }
      if (cursor < len) cuts.push([cursor, len, null]);
      // Long stretches go in pieces of at most 2 m, each on the ground beneath it.
      const pieces: typeof cuts = [];
      for (const [c0, c1, g] of cuts) {
        const n = g ? 1 : Math.max(1, Math.ceil((c1 - c0) / 2));
        for (let k = 0; k < n; k++) pieces.push([c0 + ((c1 - c0) * k) / n, c0 + ((c1 - c0) * (k + 1)) / n, g]);
      }
      for (const [s0, s1, gate] of pieces) {
        const L = s1 - s0, mid = (s0 + s1) / 2;
        if (L <= 0.01) continue;
        // Left out if any part of it (start, middle, end) is on a road or inside a building.
        if (blocked(seg, mid, 'piece') || blocked(seg, s0 + Math.min(0.15, L / 2), 'pillar') || blocked(seg, s1 - Math.min(0.15, L / 2), 'pillar')) continue;
        const sg = lift(mid);
        if (gate) {
          const gc = gate.color ? wallTint(gate.color) : col.clone().multiplyScalar(0.8);
          const gh = Math.max(1.0, H - 0.05);
          const gt = gate.type ?? 'bars';
          box(sg, mid, 0.06 + gh - 0.04, 0, L - 0.06, 0.06, 0.05, gc);
          box(sg, mid, 0.12, 0, L - 0.06, 0.06, 0.05, gc);
          if (gt === 'solid' || (gt as string) === 'panels') box(sg, mid, gh / 2 + 0.08, 0, L - 0.08, gh - 0.1, 0.04, gc);
          else if (gt === 'slats') for (let y = 0.25; y < gh - 0.1; y += 0.2) box(sg, mid, y, 0, L - 0.08, 0.12, 0.035, gc);
          else for (let x = s0 + 0.08; x < s1 - 0.05; x += gt === 'mesh' ? 0.1 : 0.13) box(sg, x, gh / 2 + 0.06, 0, gt === 'mesh' ? 0.012 : 0.025, gh - 0.06, gt === 'mesh' ? 0.012 : 0.025, gc);
          continue;
        }
        if (baseH > 0) box(sg, mid, (baseH - 0.6) / 2, 0, L, baseH + 0.6, 0.25, baseC);
        const y0 = baseH, h = H - baseH;
        switch (fence.type) {
          case 'wall':
            box(sg, mid, (y0 + H - 0.6) / 2, 0, L, h + 0.6, 0.25, col);
            box(sg, mid, H + 0.03, 0, L + 0.05, 0.06, 0.32, col.clone().multiplyScalar(0.85));
            break;
          case 'hedge': {
            const n = Math.max(1, Math.round(L / 0.9));
            for (let k = 0; k < n; k++) {
              const x = s0 + ((k + 0.5) * L) / n;
              const j = hash(seed * 31 + i * 7 + k);
              shape(ballGeo, sg, x, H * 0.5, 0, L / n * 0.75 + 0.15, H * 0.55, 0.55 + j * 0.15, col.clone().multiplyScalar(0.9 + j * 0.2));
            }
            break;
          }
          case 'panels':
            box(sg, mid, y0 + h / 2, 0, L, h - 0.1, 0.04, col);
            break;
          case 'pillars':
            for (let y = y0 + 0.12; y < H - 0.05; y += 0.19) box(sg, mid, y, 0, L, 0.11, 0.04, col);
            break;
          case 'picket':
            box(sg, mid, y0 + h * 0.25, -0.03, L, 0.07, 0.04, col.clone().multiplyScalar(0.85));
            box(sg, mid, y0 + h * 0.8, -0.03, L, 0.07, 0.04, col.clone().multiplyScalar(0.85));
            for (let x = s0 + 0.06; x < s1; x += 0.16) box(sg, x, y0 + h / 2, 0, 0.09, h, 0.025, col);
            break;
          case 'bars':
            box(sg, mid, y0 + 0.08, 0, L, 0.05, 0.04, col);
            box(sg, mid, H - 0.06, 0, L, 0.05, 0.04, col);
            for (let x = s0 + 0.07; x < s1; x += 0.13) box(sg, x, y0 + h / 2, 0, 0.022, h, 0.022, col);
            break;
          case 'mesh': {
            box(sg, mid, H - 0.03, 0, L, 0.04, 0.04, col);
            const mc = col.clone();
            // A thin see-through look: vertical and horizontal wires.
            for (let x = s0 + 0.08; x < s1; x += 0.2) box(sg, x, y0 + h / 2, 0, 0.012, h, 0.012, mc);
            for (let y = y0 + 0.2; y < H; y += 0.25) box(sg, mid, y, 0, L, 0.012, 0.012, mc);
            break;
          }
          case 'rails':
            box(sg, mid, y0 + h * 0.4, 0, L, 0.06, 0.05, col);
            box(sg, mid, H - 0.05, 0, L, 0.06, 0.05, col);
            break;
        }
      }
      // Pillars at the ends and every `spacing`, and at gate posts.
      if (fence.type !== 'hedge' && fence.type !== 'wall') {
        const n = Math.max(1, Math.round(len / spacing));
        const big = fence.type === 'pillars' || fence.type === 'panels' || !!fence.pillarColor;
        const pw = fence.pillarSize ?? (big ? 0.34 : 0.06);
        for (let k = i === 1 ? 0 : 1; k <= n; k++) if (!blocked(seg, (k * len) / n, 'pillar')) box(lift((k * len) / n), (k * len) / n, (H + 0.12 - 0.6) / 2, 0, pw, H + 0.72, pw, pillarC);
        for (const g of local) {
          for (const e of [g.at - g.w / 2 - travelled, g.at + g.w / 2 - travelled]) {
            if (e > 0.05 && e < len - 0.05 && !blocked(seg, e, 'pillar')) box(lift(e), e, (H + 0.14 - 0.6) / 2, 0, Math.max(pw, 0.12), H + 0.74, Math.max(pw, 0.12), pillarC);
          }
        }
        if (big) for (let k = i === 1 ? 0 : 1; k <= n; k++) if (!blocked(seg, (k * len) / n, 'pillar')) box(lift((k * len) / n), (k * len) / n, H + 0.17, 0, pw + 0.06, 0.06, pw + 0.06, winter ? snow : pillarC.clone().multiplyScalar(0.85));
      }
      travelled += len;
    }
  }

  // ---- trees
  /** Leafless crown: n limbs from the trunk at (x, y0, z) out to radius r and up to height h, each with a fork; snow on top in winter. */
  const bareCrown = (space: Matrix4, x: number, z: number, y0: number, h: number, r: number, n: number, seedA: number, bark: Color, thick: number) => {
    for (let k = 0; k < n; k++) {
      const a = seedA * 6.28 + (k * Math.PI * 2) / n + hash(seedA * 31 + k) * 0.6;
      const reach = r * (0.6 + hash(seedA * 17 + k) * 0.4);
      const from: [number, number, number] = [x, y0 + (k % 3) * (h - y0) * 0.1, z];
      const tip: [number, number, number] = [x + Math.cos(a) * reach, y0 + (h - y0) * (0.4 + hash(seedA * 7 + k) * 0.5), z + Math.sin(a) * reach];
      limb(space, from, tip, thick, bark);
      const mid: [number, number, number] = [from[0] + (tip[0] - from[0]) * 0.55, from[1] + (tip[1] - from[1]) * 0.55, from[2] + (tip[2] - from[2]) * 0.55];
      const side = a + (k % 2 ? 0.8 : -0.8);
      limb(space, mid, [mid[0] + Math.cos(side) * r * 0.4, tip[1] + (h - y0) * 0.12, mid[2] + Math.sin(side) * r * 0.4], thick * 0.55, bark);
      if (winter) limb(space, [mid[0], mid[1] + thick * 0.9, mid[2]], [tip[0], tip[1] + thick * 0.8, tip[2]], thick * 0.75, snow);
    }
  };
  /**
   * A conifer tier: a cone from y0 up to y0 + th. In winter (`snowFrom` set) the cone above that fraction of its
   * height is snowed over, so the shelf between this tier's rim and the next one's shows white over a green fringe.
   */
  const tier = (space: Matrix4, x: number, y0: number, z: number, rr: number, th: number, c: Color, rot: number, snowFrom?: number) => {
    shape(tierGeo, space, x, y0 + th / 2, z, rr, th, rr, c, rot);
    if (snowFrom !== undefined) {
      const k = (1 - snowFrom) * 1.04;
      shape(tierGeo, space, x, y0 + th - (th * k) / 2 + 0.02, z, rr * k, th * k, rr * k, snow, rot);
    }
  };

  // ---- props
  for (const prop of (spec.props ?? []).filter((p) => !low || p.type === 'onion' || TREE_PROPS.includes(p.type))) {
    const j = hash(seed * 13 + prop.x * 3.1 + prop.z * 1.7);
    if (prop.type !== 'dish') {
      const w = P(frame, prop.x, 0, prop.z);
      if ((prop.type !== 'onion' && options.road?.onRoad(w.x, w.z)) || (!['pole', 'onion'].includes(prop.type) && options.inBuilding?.(w.x, w.z))) {
        options.report?.(spec.id, 'prop on the road or in a building left out');
        continue;
      }
    }
    const pf = new Matrix4().multiplyMatrices(frame, new Matrix4().makeTranslation(0, prop.type === 'dish' ? 0 : groundAt(prop.x, prop.z), 0));
    switch (prop.type) {
      case 'conifer': {
        const h = prop.h ?? 7, r = prop.r ?? h * 0.22;
        const c = colour(prop.color, 0x2f4f2c);
        box(pf, prop.x, h * 0.08, prop.z, 0.25, h * 0.16, 0.25, new Color(0x5a4636));
        for (let k = 0; k < 3; k++) {
          const t = k / 3;
          shape(coneGeo, pf, prop.x, h * (0.12 + t * 0.32) + (h * 0.5) / 2, prop.z, r * (1 - t * 0.3), h * 0.5, r * (1 - t * 0.3), winter && k === 2 ? snow : c.clone().multiplyScalar(0.9 + t * 0.15), j * 6);
        }
        break;
      }
      case 'tree': {
        const h = prop.h ?? 8, r = prop.r ?? h * 0.32;
        const c = colour(prop.color, winter ? 0x6b5a48 : 0x56783e);
        shape(cylGeo, pf, prop.x, h * 0.25, prop.z, 0.16 + h * 0.012, h * 0.5, 0.16 + h * 0.012, new Color(0x5b4a3a));
        if (winter) {
          for (let k = 0; k < 4; k++) {
            const a = j * 6 + k * 1.6;
            box(pf, prop.x + Math.cos(a) * r * 0.35, h * 0.62, prop.z + Math.sin(a) * r * 0.35, 0.08, h * 0.4, 0.08, new Color(0x5b4a3a), a);
          }
        } else {
          shape(ballGeo, pf, prop.x, h * 0.68, prop.z, r, h * 0.33, r, c);
          shape(ballGeo, pf, prop.x + r * 0.3, h * 0.8, prop.z - r * 0.2, r * 0.7, h * 0.24, r * 0.7, c.clone().multiplyScalar(1.08));
        }
        break;
      }
      case 'bush': {
        const r = prop.r ?? 0.8;
        shape(ballGeo, pf, prop.x, (prop.h ?? r) * 0.55, prop.z, r, prop.h ?? r, r, winter ? snow : colour(prop.color, 0x4e7038));
        break;
      }
      case 'spruce': {
        // Broad, shaggy, layered: the real spruces here are wide at the bottom, not slim cones.
        const h = prop.h ?? 12, r = prop.r ?? h * 0.3;
        const c = colour(prop.color, 0x2e4a32);
        shape(trunkGeo, pf, prop.x, h * 0.1, prop.z, 0.2 + h * 0.012, h * 0.2, 0.2 + h * 0.012, new Color(0x4a3a2e));
        const tiers = 5;
        for (let k = 0; k < tiers; k++) {
          const t = k / tiers;
          const y0 = h * (0.05 + t * 0.74);
          const th = k === tiers - 1 ? h - y0 : h * (0.34 - t * 0.06);
          const rr = r * (1 - t * 0.74) * (0.9 + hash(j * 50 + k) * 0.2);
          const dx = (hash(j * 70 + k) - 0.5) * r * 0.12, dz = (hash(j * 90 + k) - 0.5) * r * 0.12;
          tier(pf, prop.x + dx, y0, prop.z + dz, rr, th, c.clone().multiplyScalar(0.86 + t * 0.2 + (k % 2) * 0.05), j * 6 + k * 0.9, winter ? 0.3 : undefined);
        }
        break;
      }
      case 'pine': {
        // A tall bare trunk and a high, flat, irregular crown of a few clumps (black or Scots pine).
        const h = prop.h ?? 14, r = prop.r ?? h * 0.24;
        const c = colour(prop.color, 0x35512f);
        const bark = new Color(0x6a4a36);
        const lx = (j - 0.5) * 0.08 * h, lz = (hash(j * 11) - 0.5) * 0.08 * h;
        limb(pf, [prop.x, 0, prop.z], [prop.x + lx, h * 0.84, prop.z + lz], 0.16 + h * 0.012, bark, trunkGeo);
        for (let k = 0; k < 5; k++) {
          const a = j * 6.28 + k * 2.3;
          const d = k === 4 ? 0 : r * (0.35 + hash(j * 13 + k) * 0.35);
          const y = h * (k === 4 ? 0.9 : 0.54 + k * 0.085);
          const t = y / h / 0.84;
          const cx = prop.x + lx * t + Math.cos(a) * d, cz = prop.z + lz * t + Math.sin(a) * d;
          const sx = r * (k === 4 ? 0.5 : 0.62 - k * 0.05), sy = h * (k === 4 ? 0.1 : 0.085);
          if (d > 0) limb(pf, [prop.x + lx * t, y - sy * 1.2, prop.z + lz * t], [cx, y, cz], 0.07 + h * 0.004, bark);
          shape(ballGeo, pf, cx, y, cz, sx, sy, sx * (0.8 + hash(j * 3 + k) * 0.3), c.clone().multiplyScalar(0.88 + (k % 3) * 0.08), a);
          if (winter) shape(ballGeo, pf, cx, y + sy * 0.5, cz, sx * 0.78, sy * 0.55, sx * 0.7, snow, a);
        }
        break;
      }
      case 'thuja': {
        // Columnar arborvitae / cypress: a narrow dense column with a pointed top.
        const h = prop.h ?? 5, r = prop.r ?? Math.max(0.4, h * 0.15);
        const c = colour(prop.color, 0x35552c);
        shape(ballGeo, pf, prop.x, h * 0.42, prop.z, r, h * 0.44, r, c, j * 6);
        tier(pf, prop.x, h * 0.5, prop.z, r * 0.78, h * 0.5, c.clone().multiplyScalar(1.06), j * 6, winter ? 0.62 : undefined);
        break;
      }
      case 'birch': {
        // A slim, slightly leaning white trunk with dark marks and a light, airy crown.
        const h = prop.h ?? 12, r = prop.r ?? h * 0.22;
        const bark = new Color(0xe6e2d8), mark = new Color(0x34302c);
        const lx = (j - 0.5) * 0.12 * h, lz = (hash(j * 9) - 0.5) * 0.08 * h, top = h * 0.88;
        const tr = 0.09 + h * 0.008;
        limb(pf, [prop.x, 0, prop.z], [prop.x + lx, top, prop.z + lz], tr, bark, trunkGeo);
        for (const t of [0.12, 0.27, 0.41]) box(pf, prop.x + lx * t, top * t, prop.z + lz * t, tr * 2.1 * (1 - 0.38 * t), 0.14, tr * 2.1 * (1 - 0.38 * t), mark, j * 6 + t * 9);
        if (winter || prop.bare) bareCrown(pf, prop.x + lx * 0.45, prop.z + lz * 0.45, h * 0.4, h, r, 6, j, new Color(0x6e625a), 0.05 + h * 0.003);
        else {
          const c = colour(prop.color, 0x8aa853);
          for (let k = 0; k < 4; k++) {
            const a = j * 6.28 + k * 1.7, t = 0.55 + k * 0.12;
            const cx = prop.x + lx * t + Math.cos(a) * r * 0.45, cz = prop.z + lz * t + Math.sin(a) * r * 0.45;
            shape(lumpGeo, pf, cx, h * t, cz, r * (0.62 - k * 0.06), h * 0.15, r * (0.55 - k * 0.05), c.clone().multiplyScalar(0.92 + (k % 2) * 0.12), a);
          }
        }
        break;
      }
      case 'willow': {
        // Weeping willow: a short thick trunk, a dome and a curtain of hanging twigs to near the ground.
        const h = prop.h ?? 11, r = prop.r ?? h * 0.42;
        const bark = new Color(0x5a4a3a);
        shape(trunkGeo, pf, prop.x, h * 0.22, prop.z, 0.28 + h * 0.02, h * 0.44, 0.28 + h * 0.02, bark);
        if (winter || prop.bare) {
          bareCrown(pf, prop.x, prop.z, h * 0.4, h * 0.95, r * 0.7, 6, j, bark, 0.09 + h * 0.004);
          const twig = new Color(0xa89a5c);
          for (let k = 0; k < 16; k++) {
            const a = j * 6.28 + (k * Math.PI * 2) / 16, d = r * (0.5 + hash(j * 5 + k) * 0.3);
            limb(pf, [prop.x + Math.cos(a) * d * 0.6, h * 0.86, prop.z + Math.sin(a) * d * 0.6], [prop.x + Math.cos(a) * d, h * (0.28 + hash(j * 8 + k) * 0.12), prop.z + Math.sin(a) * d], 0.03, twig);
          }
        } else {
          const c = colour(prop.color, 0x8fb34e);
          shape(ballGeo, pf, prop.x, h * 0.72, prop.z, r * 0.85, h * 0.28, r * 0.85, c, j * 6);
          // The hanging curtain: long drooping clumps around the dome, ragged at the bottom.
          for (let k = 0; k < 7; k++) {
            const a = j * 6.28 + (k * Math.PI * 2) / 7, len = h * (0.24 + hash(j * 6 + k) * 0.1);
            shape(ballGeo, pf, prop.x + Math.cos(a) * r * 0.68, h * 0.66 - len * 0.6, prop.z + Math.sin(a) * r * 0.68, r * 0.42, len, r * 0.34, c.clone().multiplyScalar(0.84 + (k % 3) * 0.06), -a);
          }
          for (let k = 0; k < 3; k++) {
            const a = j * 6.28 + k * 2.1;
            shape(lumpGeo, pf, prop.x + Math.cos(a) * r * 0.4, h * 0.86, prop.z + Math.sin(a) * r * 0.4, r * 0.45, h * 0.13, r * 0.45, c.clone().multiplyScalar(1.07), a);
          }
        }
        break;
      }
      case 'juniper': {
        // Low spreading juniper: a few flat clumps (blue-grey green; golden ones via color).
        const r = prop.r ?? 1.6, h = prop.h ?? 1.1;
        const c = colour(prop.color, 0x4c6a4c);
        for (let k = 0; k < 3; k++) {
          const a = j * 6.28 + k * 2.1, d = k === 0 ? 0 : r * 0.38;
          shape(ballGeo, pf, prop.x + Math.cos(a) * d, h * 0.42, prop.z + Math.sin(a) * d, r * (0.72 - k * 0.08), h * (0.6 - k * 0.08), r * (0.6 - k * 0.06), c.clone().multiplyScalar(0.92 + k * 0.07), a);
        }
        if (winter) shape(ballGeo, pf, prop.x, h * 0.68, prop.z, r * 0.62, h * 0.35, r * 0.52, snow, j * 6);
        break;
      }
      case 'fruit': {
        // A small orchard tree (apple, plum, cherry): short trunk, wide low crown, optional blossom.
        const h = prop.h ?? 5, r = prop.r ?? h * 0.45;
        const bark = new Color(0x5e4c3c);
        const lx = (j - 0.5) * 0.1 * h;
        limb(pf, [prop.x, 0, prop.z], [prop.x + lx, h * 0.42, prop.z], 0.09 + h * 0.014, bark, trunkGeo);
        if (winter || prop.bare) bareCrown(pf, prop.x + lx, prop.z, h * 0.4, h, r, 5, j, bark, 0.05 + h * 0.008);
        else {
          const green = colour(prop.color, 0x5f8040);
          const bloom = prop.blossom ? colour(prop.blossom, 0xf2eee8) : null;
          for (let k = 0; k < 4; k++) {
            const a = j * 6.28 + k * 2.1, d = k === 3 ? 0 : r * 0.42;
            const cx = prop.x + lx + Math.cos(a) * d, cz = prop.z + Math.sin(a) * d, y = h * (k === 3 ? 0.76 : 0.62 + (k % 2) * 0.06);
            if (d > 0) limb(pf, [prop.x + lx, h * 0.4, prop.z], [cx, y, cz], 0.05 + h * 0.006, bark);
            const col = bloom && k !== 1 ? bloom.clone().multiplyScalar(0.94 + (k % 2) * 0.06) : green.clone().multiplyScalar(0.92 + k * 0.05);
            shape(ballGeo, pf, cx, y, cz, r * (k === 3 ? 0.68 : 0.58), h * 0.22, r * (k === 3 ? 0.64 : 0.52), col, a);
          }
        }
        break;
      }
      case 'linden': {
        // A big old deciduous tree (linden, walnut, chestnut): thick trunk, huge round crown; bare in winter.
        const h = prop.h ?? 15, r = prop.r ?? h * 0.36;
        const bark = new Color(0x5b4c40);
        const tr = 0.28 + h * 0.018;
        shape(trunkGeo, pf, prop.x, h * 0.25, prop.z, tr, h * 0.5, tr, bark, j * 6);
        if (winter || prop.bare) {
          limb(pf, [prop.x, h * 0.45, prop.z], [prop.x + (j - 0.5) * r * 0.3, h * 0.85, prop.z], tr * 0.5, bark, trunkGeo);
          bareCrown(pf, prop.x, prop.z, h * 0.36, h, r, 8, j, bark, tr * 0.42);
        } else {
          const c = colour(prop.color, 0x4f7338);
          shape(ballGeo, pf, prop.x, h * 0.64, prop.z, r * 0.82, h * 0.27, r * 0.82, c, j * 6);
          for (let k = 0; k < 4; k++) {
            const a = j * 6.28 + k * 1.57 + hash(j * 4 + k) * 0.5;
            shape(ballGeo, pf, prop.x + Math.cos(a) * r * 0.48, h * (0.56 + (k % 2) * 0.12), prop.z + Math.sin(a) * r * 0.48, r * 0.58, h * 0.2, r * 0.55, c.clone().multiplyScalar(0.9 + (k % 3) * 0.08), a);
          }
          shape(lumpGeo, pf, prop.x + (j - 0.5) * r * 0.3, h * 0.86, prop.z, r * 0.55, h * 0.15, r * 0.55, c.clone().multiplyScalar(1.1), j * 6);
        }
        break;
      }
      case 'dish': {
        const c = colour(prop.color, 0xe8e8e4);
        const face = ((prop.face ?? 0) * Math.PI) / 180;
        const m = new Matrix4().multiplyMatrices(pf, new Matrix4().makeRotationY(face).setPosition(prop.x, prop.h ?? 3, prop.z));
        const tilt = new Matrix4().multiplyMatrices(m, new Matrix4().makeRotationX(Math.PI / 2 - 0.4).scale(new Vector3(0.4, 1, 0.4)));
        S.geometry(dishGeo, tilt, c);
        break;
      }
      case 'bench': {
        const r = ((prop.rot ?? 0) * Math.PI) / 180;
        box(pf, prop.x, 0.45, prop.z, 1.6, 0.06, 0.4, colour(prop.color, 0x7a5a3a), r);
        box(pf, prop.x, 0.22, prop.z, 1.4, 0.44, 0.06, new Color(0x444444), r);
        break;
      }
      case 'lamp':
        box(pf, prop.x, (prop.h ?? 5) / 2, prop.z, 0.12, prop.h ?? 5, 0.12, colour(prop.color, 0x777a7c));
        box(pf, prop.x, (prop.h ?? 5), prop.z + 0.4, 0.2, 0.1, 0.9, colour(prop.color, 0x777a7c));
        break;
      case 'onion': {
        // An onion dome on a tower: x, z its centre, h the height of its foot, r the bulb's radius.
        const r = prop.r ?? 1.8, y = prop.h ?? 12;
        // Snow does not stay on a steep onion: it keeps its sheet-metal colour in winter too.
        const c = colour(prop.color, 0x8e3b2c);
        const metal = colour(prop.color, 0x8e3b2c).multiplyScalar(0.92);
        shape(cylGeo, pf, prop.x, y + r * 0.12, prop.z, r * 0.62, r * 0.24, r * 0.62, metal);
        shape(onionGeo, pf, prop.x, y + r * 0.2, prop.z, r, r, r, c);
        // The lantern, a second little onion, the spike and the cross.
        const ly = y + r * 0.2 + r * 1.86;
        shape(cylGeo, pf, prop.x, ly + r * 0.22, prop.z, r * 0.2, r * 0.44, r * 0.2, colour('#e9e6df', 0xe9e6df));
        shape(cylGeo, pf, prop.x, ly + r * 0.46, prop.z, r * 0.27, r * 0.06, r * 0.27, metal);
        shape(onionGeo, pf, prop.x, ly + r * 0.48, prop.z, r * 0.34, r * 0.4, r * 0.34, c);
        const top = ly + r * 0.48 + r * 0.4 * 1.95;
        const gold = colour('#b8954a', 0xb8954a);
        shape(cylGeo, pf, prop.x, top + 0.45, prop.z, 0.04, 0.9, 0.04, gold);
        box(pf, prop.x, top + 0.95, prop.z, 0.05, 0.9, 0.05, gold);
        box(pf, prop.x, top + 1.1, prop.z, 0.05, 0.05, 0.55, gold);
        break;
      }
      case 'crucifix': {
        // A wayside cross: a dark post and beam under a little round tin roof, with the figure of Christ.
        const h = prop.h ?? 4.2, rot = ((prop.rot ?? 0) * Math.PI) / 180;
        const cm = new Matrix4().multiplyMatrices(pf, new Matrix4().makeRotationY(rot).setPosition(prop.x, 0, prop.z));
        const wood = colour(prop.color, 0x2e2a26);
        box(cm, 0, h / 2, 0, 0.16, h, 0.12, wood);
        box(cm, 0, h * 0.72, 0, 1.5, 0.14, 0.1, wood);
        ring(cm, 0, h * 0.72, 0.02, 1.0, h * 0.3, 0, Math.PI, 0.08, 0.3, wood, 8);
        const skin = colour('#c9a27a', 0xc9a27a);
        box(cm, 0, h * 0.6, 0.09, 0.16, 0.6, 0.08, skin);
        box(cm, 0, h * 0.71, 0.09, 1.05, 0.07, 0.06, skin);
        box(cm, 0, h * 0.8, 0.1, 0.13, 0.15, 0.1, skin);
        box(cm, 0, h * 0.25, 0.08, 0.45, 0.3, 0.04, colour('#6b5a48', 0x6b5a48));
        break;
      }
      case 'cross':
        box(pf, prop.x, (prop.h ?? 3) / 2, prop.z, 0.14, prop.h ?? 3, 0.14, colour(prop.color, 0x3d3a34));
        box(pf, prop.x, (prop.h ?? 3) * 0.75, prop.z, 1.0, 0.12, 0.12, colour(prop.color, 0x3d3a34));
        break;
      case 'pole':
        shape(cylGeo, pf, prop.x, (prop.h ?? 8) / 2, prop.z, 0.13, prop.h ?? 8, 0.13, colour(prop.color, 0x8f8b82));
        break;
    }
  }
  return { footprints, eaves };
}

/** A plain spec for a building nobody has described yet: one block, hip roof, a few windows. */
export function defaultSpec(b: Building): HouseSpec {
  const seed = hashString(b.id);
  const facades = ['#ece3cf', '#f1ede4', '#dfcfae', '#e9d7b8', '#d3ccbe', '#e8d3c6', '#dedad0', '#e3dcc4'];
  const fill = Math.min(1, b.area / Math.max(1, b.frame.width * b.frame.depth));
  const k = Math.sqrt(Math.max(0.6, fill));
  const w = b.frame.width * k, d = b.frame.depth * k;
  const small = b.area < 40;
  const farm = b.kind === 'farm_auxiliary' || b.kind === 'industrial';
  const big = b.area > 350;
  const roofColour = b.roofHint ?? ['#9c4f36', '#8a4a35', '#6e6a66', '#a3583d'][Math.floor(seed * 4)];
  const windows = (len: number): Opening[] => {
    const n = Math.max(1, Math.floor(len / 3.4));
    return [{ type: 'window', at: len / 2, w: 1.2, h: 1.35, count: n, gap: len / n, frame: '#f4f3ef' }];
  };
  const front: Opening[] = small || farm ? [] : windows(w);
  if (!small && !farm) front.push({ type: 'door', at: w * 0.2 + 0.6, w: 1.0, h: 2.1 });
  return {
    id: b.id,
    blocks: [
      {
        x: 0,
        z: 0,
        w,
        d,
        floors: 1,
        height: small ? 2.5 : farm ? 3.6 : big ? 4.5 : undefined,
        wall: facades[Math.floor(seed * 997) % facades.length],
        roof: {
          type: small ? 'shed' : farm || big ? 'gable' : 'hip',
          pitch: small ? 10 : farm || big ? 22 : 36,
          color: roofColour,
          material: small || farm ? 'metal' : 'tiles',
          slopeTo: 'back',
        },
        walls: small || farm ? {} : { front: { openings: front }, left: { openings: windows(d) }, right: { openings: windows(d) } },
      },
    ],
  };
}
