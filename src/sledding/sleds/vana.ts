// „Turbo Vaňa“ – grandma's old cast-iron slipper bathtub (white enamel, chipped down to the black iron, a rolled
// rim, brass claw feet) bolted onto two wooden skis. The chrome taps at the front double as the handlebar, the
// shower hose runs along the side to a shower head mounted at the back like a jet nozzle, a rubber duck rides
// the rim as a hood ornament, and there is soap, a sponge, a bath brush, a striped towel, the plug on its chain
// and a little bath foam inside. Heavy and fast once it gets going. Forward is +z, up +y, origin on the snow
// under the middle (see types.ts).
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { SledDesign, SledRig, SledTheme } from './types';

type V2 = [number, number];

// ---------------------------------------------------------------- the tub's shape

/** Half-length (z) and half-width (x) of the tub at the outside of the wall just under the rim. */
const A0 = 0.68;
const B0 = 0.3;
/** Superellipse exponent of the tub's plan outline (2 = ellipse, higher = boxier). */
const N = 2.8;
/** Height of the top of the rim at the front (it rises towards the back: a slipper tub). */
const RIM_Y = 0.638;

const se = (c: number) => Math.sign(c) * Math.pow(Math.abs(c), 2 / N);
const smoothstep = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** How much the rim rises at `z` (the back end is higher for leaning against). */
const slipper = (z: number) => 0.075 * smoothstep(0.2, 1, -z / A0);

/** Point on top of the rim at plan angle `a` (0 = +x side, π/2 = front). */
function rimAt(a: number, inset = -0.018) {
  const z = (A0 - inset) * se(Math.sin(a));
  return new Vector3((B0 - inset) * se(Math.cos(a)), RIM_Y + slipper(z), z);
}

// Wall profile: [inset from the rim outline, height]. Up the outside, over the rolled rim, down the inside.
const PROFILE: V2[] = [
  [B0, 0.205], [0.17, 0.205], [0.12, 0.215], [0.085, 0.245], [0.055, 0.31], [0.03, 0.4],
  [0.0, 0.56], [-0.008, 0.59],
  [-0.026, 0.598], [-0.036, 0.612], [-0.034, 0.628], [-0.018, 0.638], [0.0, 0.637], [0.014, 0.628], [0.02, 0.612],
  [0.028, 0.56], [0.05, 0.42], [0.09, 0.31], [0.125, 0.272], [0.17, 0.256], [B0, 0.256],
];
/** Profile index ranges, for placing the enamel texture's decorations. */
const OUTER_TOP = 7;
const RIM_END = 14;

/** The cast-iron tub as one lathe-like sweep of PROFILE around the superellipse; uv = (around, along profile). */
function tubGeometry(seg: number) {
  // Resample the outline by equal arc length, starting at the back so the texture seam hides behind the shower.
  const fine: [number, number, number][] = [];
  let len = 0;
  for (let k = 0; k <= 720; k++) {
    const a = -Math.PI / 2 + (k / 720) * Math.PI * 2;
    const cx = se(Math.cos(a)), cz = se(Math.sin(a));
    if (k) len += Math.hypot((cx - fine[k - 1][0]) * B0, (cz - fine[k - 1][1]) * A0);
    fine.push([cx, cz, len]);
  }
  const ring: V2[] = [];
  for (let j = 0, k = 0; j <= seg; j++) {
    const target = (j / seg) * len;
    while (k < 720 && fine[k + 1][2] < target) k++;
    const f = k < 720 ? (target - fine[k][2]) / (fine[k + 1][2] - fine[k][2] || 1) : 0;
    const nxt = fine[Math.min(720, k + 1)];
    ring.push([fine[k][0] + (nxt[0] - fine[k][0]) * f, fine[k][1] + (nxt[1] - fine[k][1]) * f]);
  }
  // Texture v follows the profile's arc length.
  const vs = [0];
  for (let i = 1; i < PROFILE.length; i++)
    vs.push(vs[i - 1] + Math.hypot(PROFILE[i][0] - PROFILE[i - 1][0], PROFILE[i][1] - PROFILE[i - 1][1]) + (i === 1 || i === PROFILE.length - 1 ? 0 : 0));
  const total = vs[vs.length - 1];
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  PROFILE.forEach(([d, y], i) => {
    for (let j = 0; j <= seg; j++) {
      const x = (B0 - d) * ring[j][0], z = (A0 - d) * ring[j][1];
      pos.push(x, y + slipper(z) * smoothstep(0.33, 0.56, y), z);
      uv.push(1 - j / seg, vs[i] / total);
    }
  });
  const w = seg + 1;
  for (let i = 0; i < PROFILE.length - 1; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * w + j, b = (i + 1) * w + j;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Weld the shading across the texture seam.
  const n = g.attributes.normal;
  for (let i = 0; i < PROFILE.length; i++) {
    const a = i * w, b = i * w + seg;
    const v = new Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return { geo: g, v: (i: number) => vs[i] / total };
}

// ---------------------------------------------------------------- shared geometry (built once, lazily)

function smooth(geo: BufferGeometry) {
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const welded = mergeVertices(geo, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

/** A side-profile shape (z → shape x, y → shape y) extruded across x, centred on x = 0, with rounded edges. */
function profileSlab(outline: V2[], thickness: number, bevel: number, curveSegments = 6) {
  const shape = new Shape();
  shape.moveTo(outline[0][0], outline[0][1]);
  shape.splineThru(outline.slice(1).map(([a, b]) => new Vector2(a, b)));
  shape.closePath();
  const geo = new ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 1, curveSegments,
  });
  geo.translate(0, 0, -thickness / 2);
  geo.rotateY(-Math.PI / 2);
  return smooth(geo);
}

const tube = (pts: number[][], segs: number, r: number, radial = 6) =>
  new TubeGeometry(new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y, z))), segs, r, radial);

let shared: ReturnType<typeof makeShared> | undefined;
let towelGeo: BufferGeometry | undefined;
function makeShared() {
  const tub = tubGeometry(36);
  // Wooden ski with an upturned, slightly curled tip at the front.
  const ski = profileSlab(
    [[-0.8, 0.034], [-0.78, 0.0], [0.55, 0.0], [0.74, 0.02], [0.86, 0.075], [0.93, 0.155], [0.9, 0.18], [0.84, 0.12], [0.72, 0.06], [0.52, 0.045], [-0.78, 0.046]],
    0.085,
    0.008,
    3,
  );
  // Claw foot: a lion's leg flaring into the mounting plate, a knee, an ankle and a paw on a ball.
  const leg = new LatheGeometry(
    ([[0.0, 0.0], [0.042, 0.0], [0.046, -0.012], [0.03, -0.035], [0.022, -0.065], [0.025, -0.085], [0.02, -0.105], [0.018, -0.12], [0.026, -0.135], [0.03, -0.148], [0.0, -0.152]] as V2[]).map(
      ([r, y]) => new Vector2(r, y),
    ),
    7,
  );
  const cylinder = new CylinderGeometry(1, 1, 1, 8);
  const cylinderHi = new CylinderGeometry(1, 1, 1, 10);
  const cone = new CylinderGeometry(0.036, 0.09, 0.08, 20, 1, true);
  const disc = new CircleGeometry(0.09, 24);
  const sphere = new SphereGeometry(1, 11, 7);
  const lowSphere = new SphereGeometry(1, 7, 5);
  const tiny = new SphereGeometry(1, 5, 4);
  const puff = new SphereGeometry(1, 7, 5);
  const bubble = puff;
  const box = new BoxGeometry(1, 1, 1);
  const rounded = new RoundedBoxGeometry(1, 1, 1, 1, 0.25);
  const torus = new TorusGeometry(1, 0.22, 5, 14);
  const link = new TorusGeometry(0.011, 0.0026, 3, 6);
  const hookArc = new TorusGeometry(0.03, 0.008, 6, 14, Math.PI * 1.35);
  const plate = new PlaneGeometry(0.2, 0.06);
  // The flexible shower hose: from the shower head along the +x side, sagging under the rim, up to the taps.
  const hose = tube(
    [[0.03, 0.47, -0.76], [0.14, 0.5, -0.74], [0.27, 0.46, -0.58], [0.325, 0.4, -0.3], [0.33, 0.37, 0.0], [0.32, 0.41, 0.3], [0.27, 0.5, 0.56], [0.17, 0.6, 0.69], [0.105, 0.655, 0.71]],
    32, 0.011, 5,
  );
  // Gooseneck spout over the front rim into the tub.
  const spout = tube([[0, 0.69, 0.71], [0, 0.75, 0.7], [0, 0.78, 0.66], [0, 0.765, 0.615], [0, 0.735, 0.6]], 10, 0.013, 6);
  // The steering bar: a chrome bar bent back towards the rider, held on a stem from the tap deck.
  const bar = tube([[-0.21, -0.005, -0.215], [-0.17, 0.0, -0.13], [-0.08, 0.0, -0.075], [0, 0.0, -0.065], [0.08, 0.0, -0.075], [0.17, 0.0, -0.13], [0.21, -0.005, -0.215]], 20, 0.012, 6);
  // Plug chain path: from the tap deck down the inside of the front wall to the plug on the floor.
  const chainCurve = new CatmullRomCurve3(
    [[-0.1, 0.645, 0.69], [-0.105, 0.615, 0.66], [-0.1, 0.5, 0.64], [-0.085, 0.36, 0.6], [-0.065, 0.275, 0.53], [-0.05, 0.262, 0.47]].map(([x, y, z]) => new Vector3(x, y, z)),
  );
  return { tub, bubble, ski, leg, cylinder, cylinderHi, cone, disc, sphere, lowSphere, tiny, puff, box, rounded, torus, link, hookArc, plate, hose, spout, bar, chainCurve };
}

// ---------------------------------------------------------------- textures (DOM canvas, built once)

let textures: ReturnType<typeof makeTextures> | undefined;
function makeTextures(v: (i: number) => number) {
  const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d')!);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const W = 2048, H = 1024;
  const enamel = canvasTex(W, H, (g) => {
    const Y = (vv: number) => (1 - vv) * H;
    g.fillStyle = '#f5f2ea';
    g.fillRect(0, 0, W, H);
    // A faint warm grime line along the inside where the water stood.
    g.fillStyle = 'rgba(190,170,120,0.18)';
    g.fillRect(0, Y(v(17)) - 6, W, 12);
    // „TURBO“ with speed stripes on both long sides (u = 0.75 is the +x side, 0.25 the −x side).
    const yMid = Y((v(4) + v(6)) / 2);
    for (const uc of [0.25, 0.75]) {
      const cx = uc * W;
      const stripes: [string, number][] = [['#d8231e', 0], ['#f07a12', 22], ['#f4c21c', 40]];
      for (const [col, dy] of stripes) {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(cx - 300, yMid + 38 + dy);
        g.lineTo(cx + 330, yMid + 38 + dy);
        g.lineTo(cx + 300, yMid + 52 + dy - (dy ? 4 : 0));
        g.lineTo(cx - 300, yMid + 52 + dy - (dy ? 4 : 0));
        g.closePath();
        g.fill();
      }
      g.font = 'italic 900 92px "DejaVu Sans", Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 10;
      g.strokeStyle = '#1b2a5a';
      g.strokeText('TURBO', cx, yMid - 18);
      g.fillStyle = '#ffd12a';
      g.fillText('TURBO', cx, yMid - 18);
    }
    // Chipped enamel: black iron showing, with a grey bruise around each chip; most on the rim and outside.
    const chip = (x: number, y: number, r: number) => {
      g.fillStyle = 'rgba(120,115,110,0.35)';
      g.beginPath();
      g.ellipse(x, y, r * 1.6, r * 1.3, rnd() * 3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#151414';
      g.beginPath();
      const n = 7;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, rr = r * (0.55 + rnd() * 0.6);
        g.lineTo(x + Math.cos(a) * rr * 1.3, y + Math.sin(a) * rr);
      }
      g.closePath();
      g.fill();
    };
    const rimA = Y(v(OUTER_TOP)), rimB = Y(v(RIM_END));
    for (let k = 0; k < 46; k++) chip(rnd() * W, Math.min(rimA, rimB) + rnd() * Math.abs(rimA - rimB), 2 + rnd() * 7);
    for (let k = 0; k < 22; k++) chip(rnd() * W, Y(v(OUTER_TOP)) + rnd() * (Y(v(2)) - Y(v(OUTER_TOP))), 3 + rnd() * 11);
    for (let k = 0; k < 14; k++) chip(rnd() * W, Y(v(RIM_END)) + rnd() * (Y(v(18)) - Y(v(RIM_END))), 2 + rnd() * 6);
    // A rust streak under the tap end (u = 0.5) inside.
    const grd = g.createLinearGradient(0, Y(v(RIM_END)), 0, Y(v(18)));
    grd.addColorStop(0, 'rgba(160,90,30,0.5)');
    grd.addColorStop(1, 'rgba(160,90,30,0)');
    g.fillStyle = grd;
    g.fillRect(0.5 * W - 10, Y(v(RIM_END)), 20, Y(v(18)) - Y(v(RIM_END)));
  });

  // Striped terry towel: blue with white and red stripes near both ends.
  const towel = canvasTex(256, 512, (g) => {
    g.fillStyle = '#2f6fc0';
    g.fillRect(0, 0, 256, 512);
    for (const y0 of [40, 440]) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, y0, 256, 14);
      g.fillRect(0, y0 + 22, 256, 6);
      g.fillStyle = '#e03a3a';
      g.fillRect(0, y0 + 32, 256, 10);
    }
    // terry speckle
    for (let k = 0; k < 2500; k++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,40,0.12)';
      g.fillRect(rnd() * 256, rnd() * 512, 2, 2);
    }
    // fringe
    g.fillStyle = '#e8eef8';
    for (let x = 0; x < 256; x += 6) {
      g.fillRect(x, 0, 3, 10);
      g.fillRect(x, 502, 3, 10);
    }
  });

  // Shower rose: chrome face with rings of nozzle holes.
  const rose = canvasTex(256, 256, (g) => {
    const grd = g.createRadialGradient(110, 100, 10, 128, 128, 128);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(1, '#9aa1aa');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#2b3036';
    for (const [r, n] of [[0, 1], [30, 8], [58, 14], [86, 20], [110, 26]] as V2[])
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + r;
        g.beginPath();
        g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 5, 0, Math.PI * 2);
        g.fill();
      }
  });

  // Number plate for the back: „VAŇA 1“.
  const plate = canvasTex(256, 64, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#1a3fa0';
    g.fillRect(0, 0, 34, 64);
    g.fillStyle = '#ffd400';
    g.font = 'bold 14px "DejaVu Sans", Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('SK', 17, 52);
    g.fillStyle = '#111';
    g.font = 'bold 42px "DejaVu Sans Mono", "DejaVu Sans", monospace';
    g.fillText('VAŇA 1', 146, 47);
    g.strokeStyle = '#111';
    g.lineWidth = 4;
    g.strokeRect(2, 2, 252, 60);
  });

  // Soap-bubble film: soft rainbow bands with a bright window highlight.
  const bubble = canvasTex(128, 128, (g) => {
    for (let y = 0; y < 128; y++) {
      g.fillStyle = `hsl(${(y * 5.5 + 180) % 360}, 70%, 80%)`;
      g.fillRect(0, y, 128, 1);
    }
    const grd = g.createRadialGradient(40, 40, 2, 40, 40, 30);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  });
  return { enamel, towel, rose, plate, bubble };
}

// ---------------------------------------------------------------- materials (one set per theme)

const materialSets = new Map<string, ReturnType<typeof makeMaterials>>();
function makeMaterials(cartoon: boolean, tex: ReturnType<typeof makeTextures>) {
  const std = (color: number, roughness: number, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) =>
    new MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
  return {
    enamel: std(0xffffff, 0.22, { map: tex.enamel, ...(cartoon ? { emissive: 0x202020 } : {}) }),
    chrome: std(cartoon ? 0xe8f0ff : 0xd6dbe1, 0.2, { metalness: 0.65 }),
    brass: std(cartoon ? 0xffcc40 : 0xd9ad4a, 0.3, { metalness: 0.35 }),
    iron: std(0x2a2a2e, 0.6, { metalness: 0.4 }),
    wood: std(cartoon ? 0xd9893a : 0xa8743e, 0.7),
    woodDark: std(cartoon ? 0xa85a20 : 0x6e4423, 0.75),
    duck: std(cartoon ? 0xffe100 : 0xffcf1f, 0.35),
    beak: std(cartoon ? 0xff7a00 : 0xf2780c, 0.4),
    black: std(0x111114, 0.4),
    white: std(0xffffff, 0.35),
    red: std(cartoon ? 0xff2b2b : 0xd42424, 0.35),
    blue: std(cartoon ? 0x2b8bff : 0x2463c8, 0.35),
    rubber: std(0x1c1c1f, 0.8),
    soap: std(cartoon ? 0xff8fc0 : 0xf2a7c3, 0.3),
    sponge: std(cartoon ? 0xffe14a : 0xf0cf45, 0.95),
    scrub: std(cartoon ? 0x2bd45c : 0x2e8f48, 0.95),
    bristle: std(0xe9d8b0, 0.95),
    towel: std(0xffffff, 0.95, { map: tex.towel, side: DoubleSide }),
    rose: std(0xffffff, 0.3, { map: tex.rose, metalness: 0.4 }),
    plate: std(0xffffff, 0.5, { map: tex.plate }),
    foam: std(0xffffff, 0.85, { emissive: 0x2a2e33 }),
    snow: std(0xf6f9ff, 0.9),
    water: std(0x9fd4ff, 0.1, { transparent: true, opacity: 0.75, emissive: 0x16324a }),
    bubble: std(0xffffff, 0.05, {
      map: tex.bubble, emissiveMap: tex.bubble, emissive: 0xffffff, emissiveIntensity: 0.35,
      transparent: true, opacity: 0.35, depthWrite: false, metalness: 0.2,
    }),
  };
}

// ---------------------------------------------------------------- build

function build(theme: SledTheme = {}): SledRig {
  const geo = (shared ??= makeShared());
  const tex = (textures ??= makeTextures(geo.tub.v));
  const key = theme.cartoon ? 'cartoon' : 'normal';
  let m = materialSets.get(key);
  if (!m) materialSets.set(key, (m = makeMaterials(!!theme.cartoon, tex)));

  const root = new Group();
  root.name = 'Turbo Vaňa';
  type Mat = MeshStandardMaterial;
  const add = (parent: Group, g: BufferGeometry, mat: Mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => {
    const mesh = new Mesh(g, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const rod = (parent: Group, mat: Mat, a: Vector3, b: Vector3, r: number, g: BufferGeometry = geo.cylinder) => {
    const mesh = add(parent, g, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r, a.distanceTo(b), r);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return mesh;
  };
  const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

  // ---- tub
  add(root, geo.tub.geo, m.enamel);

  // ---- skis, cross battens with bolts, the hitch hook
  const SKI_X = 0.215;
  for (const s of [-1, 1]) {
    add(root, geo.ski, m.wood, s * SKI_X, 0, 0);
    // brass tip cap on the curl
    add(root, geo.lowSphere, m.brass, s * SKI_X, 0.17, 0.915, 0.05, 0.016, 0.02);
  }
  for (const z of [-0.6, 0.6]) {
    add(root, geo.box, m.woodDark, 0, 0.062, z, 0.56, 0.032, 0.07);
    for (const s of [-1, 1]) add(root, geo.cylinder, m.iron, s * SKI_X, 0.08, z, 0.009, 0.01, 0.009);
  }
  // Hook under the tap end: an iron strap on the front batten bending into a hook.
  const hitch = v3(0, 0.1, 0.705);
  add(root, geo.box, m.iron, 0, 0.081, 0.63, 0.06, 0.008, 0.05);
  rod(root, m.iron, v3(0, 0.08, 0.65), v3(0, 0.09, 0.69), 0.008);
  const hook = add(root, geo.hookArc, m.iron, 0, 0.12, 0.69);
  hook.rotation.set(0, Math.PI / 2, -Math.PI * 0.55);

  // ---- brass claw feet standing on iron plates bolted to the skis
  for (const sz of [-1, 1])
    for (const s of [-1, 1]) {
      const foot = new Group();
      foot.position.set(s * 0.16, 0.232, sz * 0.4);
      foot.rotation.z = s * 0.28;
      foot.rotation.x = -sz * 0.12;
      root.add(foot);
      add(foot, geo.leg, m.brass);
      add(foot, geo.lowSphere, m.brass, 0, -0.155, 0, 0.026); // ball
      for (const a of [-0.7, 0, 0.7]) {
        const claw = add(foot, geo.tiny, m.brass, Math.sin(a + (s < 0 ? Math.PI : 0)) * 0.026, -0.16, Math.cos(a) * sz * 0.024, 0.011, 0.01, 0.02);
        claw.rotation.y = a;
      }
      add(root, geo.box, m.iron, s * SKI_X, 0.049, sz * 0.4 + 0.0, 0.075, 0.008, 0.09);
      for (const dz of [-0.03, 0.03]) add(root, geo.cylinder, m.iron, s * SKI_X + s * 0.026, 0.056, sz * 0.4 + dz, 0.007, 0.008, 0.007);
    }

  // ---- the plug: chrome drain ring on the floor, black rubber plug on its chain
  add(root, geo.cylinderHi, m.chrome, 0.0, 0.257, 0.42, 0.028, 0.004, 0.028);
  add(root, geo.cylinderHi, m.black, 0.0, 0.259, 0.42, 0.018, 0.002, 0.018);
  const plug = add(root, geo.cylinderHi, m.rubber, -0.045, 0.268, 0.465, 0.02, 0.018, 0.02);
  plug.rotation.set(0.3, 0, 1.2);
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    const p = geo.chainCurve.getPointAt(t), d = geo.chainCurve.getTangentAt(t);
    const l = add(root, geo.link, m.chrome, p.x, p.y, p.z);
    l.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), d);
    l.rotateX(k % 2 ? Math.PI / 2 : 0);
    l.castShadow = false;
  }

  // ---- taps at the front: two pillars with cross handles (hot red, cold blue) and a gooseneck spout
  const deckZ = 0.69;
  for (const s of [-1, 1]) {
    add(root, geo.cylinderHi, m.chrome, s * 0.1, RIM_Y + 0.006, deckZ, 0.026, 0.012, 0.026);
    add(root, geo.cylinderHi, m.chrome, s * 0.1, RIM_Y + 0.04, deckZ, 0.016, 0.07, 0.016);
    const cap = new Group();
    cap.position.set(s * 0.1, RIM_Y + 0.08, deckZ);
    root.add(cap);
    add(cap, geo.lowSphere, m.chrome, 0, 0, 0, 0.018);
    for (const a of [0, Math.PI / 2]) {
      const arm = add(cap, geo.cylinder, m.chrome, 0, 0.004, 0, 0.006, 0.075, 0.006);
      arm.rotation.set(Math.PI / 2, a, 0, 'YXZ');
      for (const e of [-1, 1]) add(cap, geo.tiny, m.chrome, Math.sin(a) * e * 0.038, 0.004, Math.cos(a) * e * 0.038, 0.009);
    }
    add(cap, geo.cylinderHi, s < 0 ? m.red : m.blue, 0, 0.02, 0, 0.011, 0.006, 0.011);
  }
  rod(root, m.chrome, v3(-0.1, RIM_Y + 0.05, deckZ), v3(0.1, RIM_Y + 0.05, deckZ), 0.013);
  add(root, geo.lowSphere, m.chrome, 0, RIM_Y + 0.05, deckZ, 0.022);
  add(root, geo.spout, m.chrome);
  add(root, geo.cylinderHi, m.chrome, 0, 0.725, 0.6, 0.016, 0.02, 0.016);

  // ---- steering: the chrome bar on a stem below the spout, with porcelain grips (HOT / COLD dots)
  const steer = new Group();
  steer.position.set(0, RIM_Y + 0.035, deckZ - 0.01);
  root.add(steer);
  rod(steer, m.chrome, v3(0, 0, 0), v3(0, 0, -0.07), 0.012);
  add(steer, geo.lowSphere, m.chrome, 0, 0, 0, 0.02);
  add(steer, geo.bar, m.chrome);
  for (const s of [-1, 1]) {
    rod(steer, m.white, v3(s * 0.205, -0.005, -0.205), v3(s * 0.235, -0.008, -0.3), 0.017, geo.cylinderHi);
    add(steer, geo.sphere, m.white, s * 0.236, -0.008, -0.3, 0.019);
    add(steer, geo.cylinderHi, s < 0 ? m.red : m.blue, s * 0.237, -0.008, -0.318, 0.008, 0.004, 0.008).rotation.x = Math.PI / 2 - 0.3;
  }

  // ---- shower head at the back, mounted like a jet nozzle, fed by the hose along the side
  const jet = new Group();
  jet.position.set(0, 0.43, -0.79);
  root.add(jet);
  const bell = add(jet, geo.cone, m.chrome, 0, 0, 0);
  bell.rotation.x = Math.PI / 2; // wide end faces −z
  const face = add(jet, geo.disc, m.rose, 0, 0, -0.04);
  face.rotation.y = Math.PI;
  const lip = add(jet, geo.torus, m.chrome, 0, 0, -0.04, 0.09, 0.09, 0.05);
  lip.castShadow = false;
  add(jet, geo.cylinderHi, m.chrome, 0, 0, 0.05, 0.034, 0.03, 0.034).rotation.x = Math.PI / 2;
  // neck up to the hose, bracket straps to the tub
  rod(jet, m.chrome, v3(0, 0, 0.06), v3(0.0, 0.04, 0.03), 0.012);
  for (const s of [-1, 1]) {
    rod(root, m.chrome, v3(s * 0.04, 0.43, -0.74), v3(s * 0.1, 0.43, -0.64), 0.009);
    add(root, geo.cylinder, m.chrome, s * 0.1, 0.43, -0.645, 0.016, 0.01, 0.016).rotation.x = Math.PI / 2;
  }
  add(root, geo.hose, m.chrome);
  // hose clips on the side
  for (const z of [-0.3, 0.3]) add(root, geo.cylinder, m.chrome, 0.317, z === -0.3 ? 0.4 : 0.41, z, 0.016, 0.03, 0.016).rotation.x = Math.PI / 2;
  // number plate under the jet
  const plate = add(root, geo.plate, m.plate, 0, 0.3, -0.7);
  plate.rotation.set(0.12, Math.PI, 0);
  plate.castShadow = false;

  // ---- rubber duck: the hood ornament on the front rim
  const duckPos = rimAt(Math.PI / 2 - 0.62);
  const duck = new Group();
  duck.position.copy(duckPos);
  duck.rotation.y = -0.25;
  root.add(duck);
  add(duck, geo.sphere, m.duck, 0, 0.03, 0, 0.042, 0.032, 0.05);
  add(duck, geo.lowSphere, m.duck, 0, 0.048, -0.042, 0.016, 0.018, 0.016).rotation.x = -0.6; // tail
  for (const s of [-1, 1]) add(duck, geo.lowSphere, m.duck, s * 0.034, 0.038, -0.004, 0.012, 0.018, 0.034).rotation.z = s * 0.3; // wings
  const duckHead = new Group();
  duckHead.position.set(0, 0.062, 0.025);
  duck.add(duckHead);
  add(duckHead, geo.sphere, m.duck, 0, 0.02, 0, 0.027);
  add(duckHead, geo.lowSphere, m.beak, 0, 0.012, 0.028, 0.016, 0.007, 0.016);
  for (const s of [-1, 1]) {
    add(duckHead, geo.tiny, m.white, s * 0.013, 0.028, 0.02, 0.007);
    add(duckHead, geo.tiny, m.black, s * 0.015, 0.029, 0.025, 0.0038);
  }

  // ---- bar of soap, sponge and the bath brush on and over the rim
  const soapAt = rimAt(Math.PI + 0.75);
  const soap = add(root, geo.rounded, m.soap, soapAt.x, soapAt.y + 0.012, soapAt.z, 0.05, 0.022, 0.075);
  soap.rotation.y = 0.4;
  const spongeAt = rimAt(-0.35);
  const sponge = new Group();
  sponge.position.set(spongeAt.x - 0.01, spongeAt.y + 0.016, spongeAt.z);
  sponge.rotation.set(0.05, 0.25, -0.12);
  root.add(sponge);
  add(sponge, geo.rounded, m.sponge, 0, 0, 0, 0.06, 0.032, 0.095);
  add(sponge, geo.rounded, m.scrub, 0, 0.019, 0, 0.058, 0.009, 0.092);
  // brush: leaning in the back right corner, handle up out of the tub
  const brush = new Group();
  brush.position.set(0.16, 0.3, -0.5);
  brush.rotation.set(-0.55, 0.2, -0.35);
  root.add(brush);
  rod(brush, m.wood, v3(0, 0, 0), v3(0, 0.5, 0), 0.012);
  add(brush, geo.rounded, m.woodDark, 0, 0.0, 0.0, 0.06, 0.03, 0.12);
  add(brush, geo.box, m.bristle, 0, -0.03, 0, 0.05, 0.03, 0.105);
  add(brush, geo.link, m.red, 0, 0.51, 0, 1.2, 1.2, 1.2).rotation.x = Math.PI / 2; // hanging loop

  // ---- towel draped over the left side
  const towelAt = rimAt(Math.PI + 0.06);
  if (!towelGeo) {
    const path: V2[] = [[0.1, 0.42], [0.06, 0.53], [0.03, 0.61], [0.012, 0.645], [-0.01, 0.66], [-0.035, 0.65], [-0.05, 0.6], [-0.06, 0.5], [-0.065, 0.38], [-0.06, 0.28]];
    const curve = new CatmullRomCurve3(path.map(([x, y]) => new Vector3(x, y, 0)));
    const rows = 22, cols = 6, Wd = 0.3;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= rows; i++) {
      const p = curve.getPointAt(i / rows);
      for (let j = 0; j <= cols; j++) {
        const zz = (j / cols - 0.5) * Wd;
        const wave = Math.sin(j * 1.9 + i * 0.6) * 0.006 * Math.min(1, Math.abs(i - rows * 0.38) / 4);
        pos.push(p.x + wave, p.y - RIM_Y, zz);
        uv.push(j / cols, 1 - i / rows);
      }
    }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j, b = a + cols + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const tg = new BufferGeometry();
    tg.setAttribute('position', new Float32BufferAttribute(pos, 3));
    tg.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    tg.setIndex(idx);
    tg.computeVertexNormals();
    towelGeo = tg;
  }
  add(root, towelGeo, m.towel, towelAt.x, towelAt.y, towelAt.z);

  // ---- a little bath foam inside (around the rider's legs and in the corners)
  const foam: [number, number, number, number][] = [
    [0.18, 0.33, 0.38, 0.06], [0.12, 0.3, 0.5, 0.05], [0.2, 0.36, 0.22, 0.045], [-0.17, 0.32, 0.33, 0.055], [-0.2, 0.36, 0.15, 0.04],
    [0.05, 0.3, 0.56, 0.045], [0.22, 0.38, -0.1, 0.04], [-0.22, 0.37, -0.2, 0.05], [-0.18, 0.33, -0.42, 0.06],
    [0.03, 0.32, -0.56, 0.055],
  ];
  for (const [x, y, z, r] of foam) add(root, geo.puff, m.foam, x, y, z, r, r * 0.8, r).castShadow = false;
  // a dollop on the rim next to the duck
  const dollop = rimAt(Math.PI / 2 + 0.55);
  add(root, geo.puff, m.foam, dollop.x, dollop.y + 0.012, dollop.z, 0.028, 0.02, 0.028).castShadow = false;

  // ---- winter: snow along the rim, on the towel, the skis' tips, the duck and the shower head
  if (theme.winter) {
    for (let k = 0; k < 22; k++) {
      const a = (k / 22) * Math.PI * 2 + 0.1;
      if (Math.abs(a - Math.PI / 2) < 0.3 || Math.abs(a - (Math.PI + 0.06)) < 0.25) continue;
      const p = rimAt(a, -0.016);
      const big = 0.035 + ((k * 37) % 5) * 0.006;
      const s = add(root, geo.tiny, m.snow, p.x, p.y + 0.004, p.z, big * 0.7, 0.012, big);
      s.rotation.y = -a;
      s.castShadow = false;
    }
    add(root, geo.tiny, m.snow, towelAt.x - 0.01, towelAt.y + 0.03, towelAt.z, 0.04, 0.012, 0.15).castShadow = false;
    add(root, geo.tiny, m.snow, duckPos.x, duckPos.y + 0.102, duckPos.z + 0.022, 0.018, 0.006, 0.018).castShadow = false;
    add(root, geo.tiny, m.snow, 0, 0.51, -0.79, 0.06, 0.012, 0.04).castShadow = false;
    for (const s of [-1, 1]) {
      add(root, geo.tiny, m.snow, s * SKI_X, 0.05, -0.72, 0.04, 0.01, 0.07).castShadow = false;
      add(root, geo.tiny, m.snow, s * SKI_X, 0.075, 0.68, 0.04, 0.012, 0.05).castShadow = false;
    }
    for (const [x, z, r] of [[0.1, -0.2, 0.08], [-0.08, 0.2, 0.06], [0.05, -0.45, 0.07]] as [number, number, number][])
      add(root, geo.tiny, m.snow, x, 0.262, z, r, 0.012, r).castShadow = false;
  }

  // ---- special „Bublinkový kúpeľ“: pooled soap bubbles and a foam cloud; drips from the shower at speed
  const fx = new Group();
  root.add(fx);
  type Bub = { mesh: Mesh; seed: number; fromJet: boolean; dx: number; size: number };
  const bubbles: Bub[] = [];
  for (let k = 0; k < 20; k++) {
    const mesh = add(fx, geo.bubble, m.bubble);
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.visible = false;
    mesh.renderOrder = 2;
    const h = Math.sin(k * 12.9898) * 43758.5453;
    const r = h - Math.floor(h);
    bubbles.push({ mesh, seed: (k * 0.618) % 1, fromJet: k % 5 < 2, dx: r * 2 - 1, size: 0.045 + ((k * 7) % 5) * 0.014 });
  }
  const cloud: Mesh[] = [];
  for (let k = 0; k < 6; k++) {
    const c = add(fx, geo.puff, m.foam);
    c.castShadow = false;
    c.visible = false;
    cloud.push(c);
  }
  const drips: Mesh[] = [];
  for (let k = 0; k < 3; k++) {
    const d = add(fx, geo.lowSphere, m.water);
    d.castShadow = false;
    d.visible = false;
    drips.push(d);
  }

  const animate = (t: number, speed: number, special: number) => {
    const v = Math.min(1, Math.abs(speed) / 14);
    // Duck: wobbles faster and harder with speed, leans back into the wind; goes crazy in the bubble bath.
    const crazy = special > 0 ? 1 : 0;
    const amp = 0.05 + v * 0.3 + crazy * 0.2;
    duck.rotation.z = Math.sin(t * (6 + v * 10)) * amp;
    duck.rotation.x = -v * 0.25 + Math.sin(t * 4.7 + 1) * amp * 0.4;
    duckHead.rotation.y = Math.sin(t * 2.3) * 0.4 + crazy * Math.sin(t * 13) * 0.5;

    // Drips falling off the shower head once it is moving (not during the bubbles).
    drips.forEach((d, k) => {
      const on = speed > 2.5 && special <= 0;
      d.visible = on;
      if (!on) return;
      const ph = (t * (1.6 + v) + k / 3) % 1;
      d.position.set((k - 1) * 0.035, 0.37 - ph * ph * 0.3, -0.83 - ph * (0.1 + v * 0.25));
      const s = 0.008 * (1 - ph * 0.4);
      d.scale.set(s, s * 1.6, s);
    });

    // Bubbles: `special` runs 1 → 0. The first moment is a burst (fast, far), then a steady stream that thins
    // out and shrinks as the trick ends. Jet bubbles shoot back out of the shower head, the rest rise out of
    // the tub and drift back; a foam cloud swells behind the tub and fades.
    const on = special > 0;
    const burst = smoothstep(0.75, 1, special);
    const fade = Math.min(1, special * 5);
    bubbles.forEach((b, k) => {
      b.mesh.visible = on && k < Math.ceil(bubbles.length * Math.min(1, special * 1.6 + 0.2));
      if (!b.mesh.visible) return;
      const ph = (b.seed + t * (0.9 + burst)) % 1;
      const wob = Math.sin(t * 5 + k) * 0.03;
      if (b.fromJet) {
        const reach = 1.6 + burst * 1.2;
        b.mesh.position.set(b.dx * 0.35 * ph + wob, 0.43 + ph * ph * 0.7 + b.dx * 0.1 * ph, -0.86 - ph * reach);
      } else {
        const sx = b.dx * 0.2, sz = -0.3 + ((k * 0.37) % 1) * 0.7;
        b.mesh.position.set(sx * (1 + ph * 1.5) + wob, 0.6 + ph * (1.0 + burst * 0.6), sz - ph * ph * (1.4 + burst));
      }
      const s = b.size * (0.4 + ph * 0.9) * fade * (ph > 0.9 ? (1 - ph) * 10 : 1);
      b.mesh.scale.setScalar(Math.max(0.001, s));
      b.mesh.rotation.set(t * 0.7 + k, t * 0.5, 0);
    });
    const grow = Math.sin(Math.min(1, 1 - special) * Math.PI) * fade + burst * 0.5;
    cloud.forEach((c, k) => {
      c.visible = on;
      if (!on) return;
      const a = (k / cloud.length) * Math.PI * 2;
      c.position.set(Math.sin(a) * 0.3 * grow, 0.35 + 0.2 * grow + Math.cos(a * 2) * 0.06, -1.0 - grow * 0.5 - Math.cos(a) * 0.15);
      c.scale.setScalar(Math.max(0.001, (0.09 + 0.05 * ((k * 3) % 4)) * grow));
    });
  };
  animate(0, 0, 0);

  return {
    root,
    seat: new Vector3(0, 0.29, 0.0),
    grip: new Vector3(0, RIM_Y + 0.03, deckZ - 0.27),
    gripSpread: 0.44,
    hitch,
    steering: [{ node: steer, factor: 0.4 }],
    animate,
  };
}

export const design: Omit<SledDesign, 'id'> & { id: 'vana' } = {
  id: 'vana',
  name: 'Turbo Vaňa',
  tagline: 'Liatinová klasika po babke. Brzdí len zátka – a tú sme stratili.',
  stats: { speed: 4, acceleration: 3, steering: 2, weight: 5 },
  special: {
    name: 'Bublinkový kúpeľ',
    description:
      'Sprcha vzadu vychrlí oblak mydlových bublín. Kto ide za tebou, tri sekundy nevidí ani na krok a dráha za vaňou sa na chvíľu zmení na mydlové klzisko.',
  },
  length: 1.85,
  width: 0.72,
  build,
};
