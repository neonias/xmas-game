// Builds assets/penny.glb: a rigged model of Penny, the black dog on the right of
// pictures/luky-mato-ela-penny.png. She is a slender, short-haired black mixed breed (about 45 cm at the
// withers, 65 cm from breast to buttock) with a glossy coat, a greying muzzle and chin, grey brows, a
// small white blaze on the chest, white toes (white socks in front), warm amber eyes, a long narrow
// muzzle with the mouth a little open and the tongue showing, and big ears: her right ear stands up wide
// and pointed, her left one is half-erect and folds outwards. Long thin tail, deep chest, tucked belly.
// The body is one SkinnedMesh swept from cross-sections (vertex colours, no textures) and bound to a
// quadruped skeleton: spine, neck, head, jaw, two-bone ears, a four-bone tail and four legs. Clips: Idle
// (breathing, panting, tail wag, an ear twitch), Walk, Run (a rotary gallop), Sit and Lie (as in the
// photo, front paws forward). All clips key every bone and loop seamlessly. Penny faces +z, y is up,
// metres. With --cartoon it writes assets/penny-cartoon.glb instead: the same rig and clips, flat colours,
// a bigger head and big cartoon eyes.
// Run with: node tools/build-penny.mjs && node tools/build-penny.mjs --cartoon
import { writeFile } from 'node:fs/promises';
import {
  AnimationClip,
  Bone,
  BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  Group,
  MathUtils,
  MeshStandardMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CARTOON = process.argv.includes('--cartoon');
const { lerp, clamp, smoothstep } = MathUtils;
const TAU = Math.PI * 2;
const srgb = (hex) => new Color().setHex(hex, SRGBColorSpace);
const hash = (x, y = 0, z = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
// Deterministic 3D value noise in [0, 1].
function noise3(x, y, z) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const fx = x - xi,
    fy = y - yi,
    fz = z - zi;
  const u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy),
    w = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash(xi + a, yi + b, zi + c);
  const x00 = lerp(h(0, 0, 0), h(1, 0, 0), u),
    x10 = lerp(h(0, 1, 0), h(1, 1, 0), u),
    x01 = lerp(h(0, 0, 1), h(1, 0, 1), u),
    x11 = lerp(h(0, 1, 1), h(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}
const fbm = (p, f) => noise3(p.x * f, p.y * f, p.z * f) * 0.6 + noise3(p.x * f * 2.7, p.y * f * 2.7, p.z * f * 2.7) * 0.4;

// ---------------------------------------------------------------- Head transform
// The cartoon head is bigger; everything on the head is scaled about the head joint.
const HEAD_PIVOT = new Vector3(0, 0.555, 0.292);
const HEAD_SCALE = CARTOON ? 1.24 : 1;
const hx = (p) => {
  const v = Array.isArray(p) ? new Vector3(...p) : p.clone();
  return v.sub(HEAD_PIVOT).multiplyScalar(HEAD_SCALE).add(HEAD_PIVOT);
};
const unhx = (p) => p.clone().sub(HEAD_PIVOT).divideScalar(HEAD_SCALE).add(HEAD_PIVOT);

// ---------------------------------------------------------------- Skeleton
// [name, parent, rest position in model space].
const LEG_X = 0.056;
const HIND_X = 0.062;
const boneLayout = [
  ['Root', null, [0, 0, 0]],
  ['Hips', 'Root', [0, 0.4, -0.2]],
  ['Spine', 'Hips', [0, 0.39, -0.03]],
  ['Chest', 'Spine', [0, 0.38, 0.12]],
  ['Neck', 'Chest', [0, 0.43, 0.22]],
  ['Head', 'Neck', HEAD_PIVOT.toArray()],
  ['Jaw', 'Head', hx([0, 0.535, 0.335]).toArray()],
  ['EarR1', 'Head', hx([-0.036, 0.6, 0.3]).toArray()],
  ['EarR2', 'EarR1', hx([-0.057, 0.662, 0.293]).toArray()],
  ['EarL1', 'Head', hx([0.036, 0.6, 0.3]).toArray()],
  ['EarL2', 'EarL1', hx([0.078, 0.637, 0.299]).toArray()],
  ['Tail1', 'Hips', [0, 0.43, -0.325]],
  ['Tail2', 'Tail1', [0, 0.405, -0.385]],
  ['Tail3', 'Tail2', [0, 0.33, -0.435]],
  ['Tail4', 'Tail3', [0, 0.235, -0.452]],
];
for (const [side, s] of [
  ['L', 1],
  ['R', -1],
]) {
  const x = LEG_X * s,
    xh = HIND_X * s;
  boneLayout.push(
    [`FrontUpper${side}`, 'Chest', [x, 0.36, 0.165]],
    [`FrontLower${side}`, `FrontUpper${side}`, [x, 0.235, 0.125]],
    [`FrontPaw${side}`, `FrontLower${side}`, [x, 0.06, 0.148]],
    [`HindUpper${side}`, 'Hips', [xh, 0.38, -0.235]],
    [`HindLower${side}`, `HindUpper${side}`, [xh, 0.255, -0.175]],
    [`HindHock${side}`, `HindLower${side}`, [xh, 0.112, -0.29]],
    [`HindPaw${side}`, `HindHock${side}`, [xh, 0.032, -0.272]],
  );
}
const boneIndex = new Map(boneLayout.map(([name], i) => [name, i]));
const boneWorld = new Map(boneLayout.map(([name, , p]) => [name, new Vector3(...p)]));

// ---------------------------------------------------------------- Materials and colours
const coatMaterial = new MeshStandardMaterial({
  name: 'Penny coat',
  vertexColors: true,
  roughness: CARTOON ? 0.75 : 0.48,
  metalness: 0,
});
const noseMaterial = new MeshStandardMaterial({ name: 'Nose and mouth', vertexColors: true, roughness: CARTOON ? 0.5 : 0.3 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Eyes', vertexColors: true, roughness: 0.1, metalness: 0 });
const geometryByMaterial = new Map();

const C = CARTOON
  ? {
      coat: srgb(0x2b2830),
      sheen: srgb(0x3a3540),
      grey: srgb(0x8f8a90),
      greyLight: srgb(0xd8d4d4),
      white: srgb(0xf6f3ee),
      earInner: srgb(0xe0a3aa),
      nose: srgb(0x141216),
      mouth: srgb(0x5a2028),
      tongue: srgb(0xf07f94),
      iris: srgb(0xc27a22),
      irisDark: srgb(0x7a4210),
      pupil: srgb(0x0c0a0a),
      sclera: srgb(0xffffff),
      pad: srgb(0x2a2228),
    }
  : {
      coat: srgb(0x121013),
      sheen: srgb(0x2c241f), // the brownish tint the black coat shows in the sun
      grey: srgb(0x6e6a68),
      greyLight: srgb(0xb8b2ac),
      white: srgb(0xe8e4de),
      earInner: srgb(0x9c7a78),
      nose: srgb(0x0e0d0e),
      mouth: srgb(0x3a181c),
      tongue: srgb(0xd8707e),
      iris: srgb(0xa8641c),
      irisDark: srgb(0x4a2a0c),
      pupil: srgb(0x070505),
      sclera: srgb(0x2a1a12),
      pad: srgb(0x1e1a1c),
    };

// The black coat: a little glossy variation and a brown cast on the back, as in the sunlight.
function coatColor(p, up = 0) {
  const c = C.coat.clone();
  if (CARTOON) return c.lerp(C.sheen, smoothstep(up, 0.2, 0.9) * 0.6);
  const n = fbm(p, 38);
  c.lerp(C.sheen, clamp(0.25 + 0.5 * smoothstep(up, -0.2, 0.9) * n, 0, 0.75));
  return c;
}
// Grey hairs sprinkled over a black base, densest where amount is 1.
function grizzle(base, p, amount, light = false) {
  if (amount <= 0) return base;
  if (CARTOON) return base.clone().lerp(light ? C.greyLight : C.grey, smoothstep(amount, 0.35, 0.6));
  // A frosting of grey hairs: graded, with a gentle mottle so it does not look painted on.
  const n = fbm(p, 90);
  const k = clamp(amount * (0.7 + 0.6 * n), 0, 1);
  return base.clone().lerp(light ? C.greyLight : C.grey, k * k * (3 - 2 * k));
}

// ---------------------------------------------------------------- Geometry builders
function pushWeights(skinIndex, skinWeight, w) {
  const entries = Object.entries(w)
    .filter(([, v]) => v > 1e-4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  for (let k = 0; k < 4; k++) {
    const entry = entries[k];
    if (entry && !boneIndex.has(entry[0])) throw new Error(`Unknown bone ${entry[0]}`);
    skinIndex.push(entry ? boneIndex.get(entry[0]) : 0);
    skinWeight.push(entry ? entry[1] / total : 0);
  }
}
const blend = (a, b, t) => {
  const w = {};
  for (const [k, v] of Object.entries(a)) w[k] = (w[k] ?? 0) + v * (1 - t);
  for (const [k, v] of Object.entries(b)) w[k] = (w[k] ?? 0) + v * t;
  return w;
};

// A parametric surface: rows u = 0..1 (nu + 1 rows), columns v = 0..1 wrapping around (nv columns).
// fn(u, v) returns { p, c, w }. Caps close the first and last rows. The winding is fixed afterwards so
// the outside faces out (the parts are all roughly convex around their own centroid).
function surface(material, nu, nv, fn, { caps = [true, true], orient = true } = {}) {
  const positions = [],
    colors = [],
    skinIndex = [],
    skinWeight = [],
    indices = [];
  const add = ({ p, c, w }) => {
    positions.push(p.x, p.y, p.z);
    colors.push(c.r, c.g, c.b);
    pushWeights(skinIndex, skinWeight, w);
  };
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j < nv; j++) {
      add(fn(i / nu, j / nv));
      if (i < nu) {
        const a0 = i * nv + j,
          a1 = i * nv + ((j + 1) % nv);
        indices.push(a0, a1, a0 + nv, a1, a1 + nv, a0 + nv);
      }
    }
  }
  const cap = (row, flip) => {
    const center = new Vector3();
    for (let j = 0; j < nv; j++) center.add(new Vector3().fromArray(positions, (row * nv + j) * 3));
    center.divideScalar(nv);
    const s = fn(row / nu, 0);
    const index = positions.length / 3;
    add({ p: center, c: s.c, w: s.w });
    for (let j = 0; j < nv; j++) {
      const a = row * nv + j,
        b = row * nv + ((j + 1) % nv);
      if (flip) indices.push(index, b, a);
      else indices.push(index, a, b);
    }
  };
  if (caps[0]) cap(0, false);
  if (caps[1]) cap(nu, true);
  if (orient) {
    // Signed volume about the centroid: negative means the faces point inwards.
    const centroid = new Vector3();
    for (let k = 0; k < positions.length; k += 3) centroid.add(new Vector3(positions[k], positions[k + 1], positions[k + 2]));
    centroid.divideScalar(positions.length / 3);
    let volume = 0;
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    for (let k = 0; k < indices.length; k += 3) {
      a.fromArray(positions, indices[k] * 3).sub(centroid);
      b.fromArray(positions, indices[k + 1] * 3).sub(centroid);
      c.fromArray(positions, indices[k + 2] * 3).sub(centroid);
      volume += a.dot(b.clone().cross(c));
    }
    if (volume < 0) for (let k = 0; k < indices.length; k += 3) [indices[k + 1], indices[k + 2]] = [indices[k + 2], indices[k + 1]];
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  if (!geometryByMaterial.has(material)) geometryByMaterial.set(material, []);
  geometryByMaterial.get(material).push(geometry);
  return geometry;
}

function catmull(points, t) {
  const n = points.length - 1;
  const f = clamp(t, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const u = f - i;
  const P = (k) => new Vector3(...points[clamp(k, 0, n)]);
  const p0 = P(i - 1),
    p1 = P(i),
    p2 = P(i + 1),
    p3 = P(i + 2);
  const u2 = u * u,
    u3 = u2 * u;
  return new Vector3()
    .addScaledVector(p0, -0.5 * u3 + u2 - 0.5 * u)
    .addScaledVector(p1, 1.5 * u3 - 2.5 * u2 + 1)
    .addScaledVector(p2, -1.5 * u3 + 2 * u2 + 0.5 * u)
    .addScaledVector(p3, 0.5 * u3 - 0.5 * u2);
}
// Interpolates a table of rows [key, ...values] smoothly at key k.
function profileAt(table, k) {
  let i = 0;
  while (i < table.length - 2 && table[i + 1][0] < k) i++;
  const [k0, ...a] = table[i],
    [k1, ...b] = table[i + 1];
  const t = clamp((k - k0) / (k1 - k0), 0, 1);
  const s = t * t * (3 - 2 * t) * 0.5 + t * 0.5;
  return a.map((v, j) => lerp(v, b[j], s));
}

// A superellipse ring point: half width rx, top / bottom half heights, exponent e (2 = ellipse).
function ringOffset(angle, rx, top, bottom, e = 2) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const sc = Math.sign(c) * Math.abs(c) ** (2 / e),
    ss = Math.sign(s) * Math.abs(s) ** (2 / e);
  return [sc * rx, ss * (s >= 0 ? top : bottom)];
}

// A tube along a path with rings perpendicular to it. ring(u) gives { rx, top, bottom, e?, w, color(angle, p) }.
// The ring's "up" is the reference vector projected off the tangent.
function sweep(material, path, nu, nv, ring, { up = [0, 1, 0], caps = [true, true], transform } = {}) {
  const ref = new Vector3(...up);
  return surface(
    material,
    nu,
    nv,
    (u, v) => {
      const c = catmull(path, u);
      const t = catmull(path, Math.min(1, u + 0.01)).sub(catmull(path, Math.max(0, u - 0.01))).normalize();
      let y = ref.clone().addScaledVector(t, -ref.dot(t));
      if (y.lengthSq() < 1e-6) y = new Vector3(0, 0, 1).addScaledVector(t, -t.z);
      y.normalize();
      const x = new Vector3().crossVectors(y, t).normalize();
      const r = ring(u);
      const angle = v * TAU;
      const [ox, oy] = ringOffset(angle, r.rx, r.top, r.bottom, r.e ?? 2);
      let p = c.clone().addScaledVector(x, ox).addScaledVector(y, oy);
      if (transform) p = transform(p);
      return { p, c: r.color(angle, p, u), w: typeof r.w === 'function' ? r.w(angle, p) : r.w };
    },
    { caps },
  );
}
// An ellipsoid with radii [rx, ry, rz], optionally rotated so its z axis points along dir.
function ellipsoid(material, center, radii, color, w, { nu = 10, nv = 16, dir, transform } = {}) {
  const q = new Quaternion();
  if (dir) q.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(...dir).normalize());
  return surface(
    material,
    nu,
    nv,
    (u, v) => {
      const theta = u * Math.PI,
        phi = v * TAU;
      const local = new Vector3(
        Math.sin(theta) * Math.cos(phi) * radii[0],
        Math.sin(theta) * Math.sin(phi) * radii[1],
        -Math.cos(theta) * radii[2],
      );
      let p = local.clone().applyQuaternion(q).add(new Vector3(...center));
      if (transform) p = transform(p);
      return { p, c: color(local, p), w };
    },
    { caps: [false, false] },
  );
}

// ---------------------------------------------------------------- Torso
// [z, centre y, half width, top, bottom] from the buttocks to the breast.
// The seat is a dome: behind z = -0.28 every half size follows an ellipse down to the point of the
// buttocks, so the croup slopes round into the tail set instead of ending in a flat face.
const rumpRows = [];
for (let k = 8; k >= 1; k--) {
  const z = -0.28 - 0.087 * Math.sin((k / 8) * (Math.PI / 2));
  const f = Math.sqrt(Math.max(0, 1 - ((z + 0.28) / 0.087) ** 2));
  const g = Math.max(f, 0.06);
  rumpRows.push([z, 0.398 - 0.022 * (1 - f), 0.096 * g, 0.056 * g, 0.088 * g]);
}
const torsoProfile = [
  ...rumpRows,
  [-0.28, 0.398, 0.096, 0.056, 0.088],
  [-0.25, 0.4, 0.099, 0.058, 0.09],
  [-0.2, 0.4, 0.093, 0.056, 0.08],
  [-0.13, 0.396, 0.083, 0.052, 0.066],
  [-0.05, 0.388, 0.087, 0.058, 0.088],
  [0.02, 0.382, 0.093, 0.064, 0.12],
  [0.1, 0.38, 0.095, 0.07, 0.134],
  [0.17, 0.383, 0.089, 0.068, 0.13],
  [0.23, 0.39, 0.077, 0.06, 0.11],
  [0.275, 0.398, 0.057, 0.048, 0.082],
  [0.3, 0.405, 0.032, 0.03, 0.05],
  [0.312, 0.41, 0.008, 0.008, 0.012],
];
const torsoWeights = (z, p) => {
  let w;
  if (z < -0.22) w = { Hips: 1 };
  else if (z < -0.08) w = blend({ Hips: 1 }, { Spine: 1 }, smoothstep(z, -0.22, -0.08));
  else if (z < 0.03) w = { Spine: 1 };
  else if (z < 0.13) w = blend({ Spine: 1 }, { Chest: 1 }, smoothstep(z, 0.03, 0.13));
  else w = { Chest: 1 };
  // The shoulders and the lower chest follow the front legs a little, the haunches the hind legs.
  if (p) {
    const side = p.x >= 0 ? 'L' : 'R';
    const shoulder = smoothstep(z, 0.06, 0.16) * (1 - smoothstep(z, 0.24, 0.3)) * smoothstep(Math.abs(p.x), 0.03, 0.07) * (1 - smoothstep(p.y, 0.36, 0.44));
    if (shoulder > 0) w = blend(w, { [`FrontUpper${side}`]: 1 }, shoulder * 0.45);
    // Only the flank over the thigh, not the croup or the seat, so the rump stays round when the legs fold.
    const haunch =
      (1 - smoothstep(z, -0.2, -0.14)) * smoothstep(z, -0.33, -0.28) * smoothstep(Math.abs(p.x), 0.05, 0.09) * (1 - smoothstep(p.y, 0.36, 0.42));
    if (haunch > 0) w = blend(w, { [`HindUpper${side}`]: 1 }, haunch * 0.35);
  }
  return w;
};
// The small white blaze on the breast, between the front legs.
function blaze(p) {
  const dx = Math.abs(p.x),
    k = 1 - smoothstep(dx + Math.abs(p.y - 0.29) * 0.55, 0.01, 0.026);
  return p.z > 0.2 ? k * smoothstep(p.z, 0.2, 0.25) : 0;
}
sweep(
  coatMaterial,
  // Sampled evenly in z so the ring centres match the profile rows used for their sizes.
  Array.from({ length: 41 }, (_, k) => {
    const z = lerp(torsoProfile[0][0], torsoProfile[torsoProfile.length - 1][0], k / 40);
    return [0, profileAt(torsoProfile, z)[0], z];
  }),
  72,
  44,
  (u) => {
    const z = lerp(torsoProfile[0][0], torsoProfile[torsoProfile.length - 1][0], u);
    const [, rx, top, bottom] = profileAt(torsoProfile, z);
    return {
      rx,
      top,
      bottom,
      e: 2.05,
      w: (angle, p) => torsoWeights(z, p),
      color: (angle, p) => {
        let c = coatColor(p, Math.sin(angle));
        // A faint lighter line of the ribs and the belly.
        c = grizzle(c, p, (1 - smoothstep(Math.sin(angle), -0.95, -0.55)) * 0.35 * smoothstep(z, -0.2, -0.1));
        const b = blaze(p);
        if (b > 0) c = grizzle(c, p, b * 1.4, true).lerp(C.white, smoothstep(b, 0.45, 0.85) * 0.85);
        return c;
      },
    };
  },
  // The torso path runs along z, so rings use x across and y up.
  { up: [0, 1, 0] },
);

// ---------------------------------------------------------------- Neck
const neckPath = [
  [0, 0.385, 0.15],
  [0, 0.44, 0.225],
  [0, 0.49, 0.26],
  [0, 0.535, 0.282],
  [0, 0.565, 0.29],
];
const neckWeights = (u) => {
  if (u < 0.3) return blend({ Chest: 1 }, { Neck: 1 }, smoothstep(u, 0, 0.3));
  if (u < 0.75) return { Neck: 1 };
  return blend({ Neck: 1 }, { Head: 1 }, smoothstep(u, 0.75, 1));
};
sweep(
  coatMaterial,
  neckPath,
  22,
  30,
  (u) => ({
    rx: lerp(0.076, 0.047, u) * HEAD_SCALE ** (u * u),
    top: lerp(0.075, 0.044, u),
    bottom: lerp(0.08, 0.05, u),
    w: neckWeights(u),
    color: (angle, p) => {
      // The underside of the throat greys towards the chest.
      const under = smoothstep(-Math.sin(angle), 0.3, 0.9);
      return grizzle(coatColor(p, Math.sin(angle) * 0.5), p, under * 0.45 * smoothstep(u, 0.1, 0.9));
    },
  }),
  { up: [0, 0.3, -1], caps: [false, true] },
);

// ---------------------------------------------------------------- Head
// [z, centre y, half width, top, bottom]: the skull, the stop and the long narrow upper muzzle.
const headProfile = [
  [0.262, 0.575, 0.015, 0.015, 0.015],
  [0.272, 0.575, 0.04, 0.038, 0.034],
  [0.29, 0.573, 0.055, 0.05, 0.045],
  [0.315, 0.57, 0.06, 0.054, 0.048],
  [0.34, 0.567, 0.056, 0.05, 0.046],
  [0.36, 0.562, 0.047, 0.042, 0.042],
  [0.378, 0.556, 0.036, 0.031, 0.035],
  [0.4, 0.551, 0.031, 0.025, 0.028],
  [0.43, 0.548, 0.028, 0.022, 0.024],
  [0.455, 0.546, 0.025, 0.02, 0.021],
  [0.472, 0.546, 0.021, 0.018, 0.018],
  [0.482, 0.547, 0.013, 0.012, 0.011],
];
const HEAD_Z0 = headProfile[0][0],
  HEAD_Z1 = headProfile[headProfile.length - 1][0];
const EYE = [0.036, 0.584, 0.356];
// Face colours: a grey, greying muzzle with a white rim at the lips, grey brows and sprinkled cheeks.
function headColor(p, angle, z) {
  const up = Math.sin(angle);
  let c = coatColor(p, up * 0.6);
  // Brows: a grey tuft above and inside each eye.
  const brow = Math.hypot(Math.abs(p.x) - (EYE[0] - 0.004), (p.y - (EYE[1] + 0.017)) * 1.3, (p.z - EYE[2]) * 0.9);
  c = grizzle(c, p, (1 - smoothstep(brow, 0.006, 0.02)) * 0.85);
  // Sprinkled grey hairs over the cheeks and the forehead.
  c = grizzle(c, p, smoothstep(z, 0.3, 0.39) * 0.12);
  // The muzzle greys from the stop down, mostly on the sides and below.
  const muzzle = smoothstep(z, 0.38, 0.44) * (1 - smoothstep(up, -0.35, 0.4));
  c = grizzle(c, p, muzzle * 0.95);
  // White rim along the upper lip.
  // Pale grey around the nose leather and down to the lips, as on the photo.
  c = c.lerp(C.greyLight, smoothstep(z, 0.43, 0.47) * (1 - smoothstep(up, 0, 0.6)) * (CARTOON ? 0.8 : 0.45));
  const lip = smoothstep(-up, 0.55, 0.85) * smoothstep(z, 0.4, 0.44);
  if (lip > 0) c = c.lerp(C.greyLight, lip * (CARTOON ? 1 : 0.75));
  return c;
}
sweep(
  coatMaterial,
  headProfile.map(([z, y]) => [0, y, z]),
  44,
  36,
  (u) => {
    const z = lerp(HEAD_Z0, HEAD_Z1, u);
    const [, rx, top, bottom] = profileAt(headProfile, z);
    return {
      rx,
      top,
      bottom,
      e: 2.15,
      w: { Head: 1 },
      color: (angle, p) => headColor(unhx(p), angle, z),
    };
  },
  { transform: hx },
);
// Cheeks: a soft bulge under each eye so the skull reads wider than the muzzle.
for (const s of [-1, 1]) {
  ellipsoid(
    coatMaterial,
    [s * 0.034, 0.553, 0.338],
    [0.022, 0.02, 0.032],
    (local, p) => grizzle(coatColor(p, 0), p, smoothstep(p.y, 0.56, 0.535) * 0.5),
    { Head: 1 },
    { transform: hx, nu: 8, nv: 12 },
  );
}

// Lower jaw: hangs under the muzzle and opens on the Jaw bone.
const jawProfile = [
  [0.325, 0.53, 0.035, 0.012, 0.02],
  [0.36, 0.524, 0.03, 0.01, 0.018],
  [0.4, 0.52, 0.025, 0.009, 0.015],
  [0.44, 0.519, 0.02, 0.008, 0.012],
  [0.465, 0.52, 0.016, 0.007, 0.009],
  [0.477, 0.522, 0.01, 0.005, 0.006],
];
sweep(
  coatMaterial,
  jawProfile.map(([z, y]) => [0, y, z]),
  18,
  22,
  (u) => {
    const z = lerp(jawProfile[0][0], jawProfile[jawProfile.length - 1][0], u);
    const [, rx, top, bottom] = profileAt(jawProfile, z);
    return {
      rx,
      top,
      bottom,
      w: { Jaw: 1 },
      color: (angle, p) => {
        // The chin is grey to white, the lower lip a white rim.
        let c = grizzle(coatColor(p, 0), p, 0.35 + 0.55 * smoothstep(z, 0.37, 0.45));
        const lip = smoothstep(Math.sin(angle), 0.35, 0.8) * smoothstep(z, 0.38, 0.43);
        const chin = smoothstep(z, 0.44, 0.475) * smoothstep(-Math.sin(angle), -0.2, 0.6);
        c = c.lerp(C.greyLight, chin * 0.6).lerp(C.white, lip * 0.75);
        return c;
      },
    };
  },
  { transform: hx },
);
// Inside of the mouth, half on the head and half on the jaw so it stretches when the mouth opens.
sweep(
  noseMaterial,
  [
    [0, 0.527, 0.35],
    [0, 0.527, 0.465],
  ],
  6,
  16,
  (u) => ({
    rx: lerp(0.024, 0.013, u),
    top: 0.008,
    bottom: 0.006,
    w: (angle) => (Math.sin(angle) > 0 ? { Head: 1 } : { Jaw: 1 }),
    color: () => C.mouth,
  }),
  { transform: hx },
);
// The tongue, lying in the jaw with its tip showing between the lips.
sweep(
  noseMaterial,
  [
    [0, 0.526, 0.37],
    [0, 0.527, 0.43],
    [0, 0.525, 0.468],
    [0, 0.52, 0.479],
  ],
  14,
  14,
  (u) => ({
    rx: lerp(0.014, 0.011, u) * (u > 0.85 ? Math.sqrt(Math.max(0, 1 - ((u - 0.85) / 0.15) ** 2)) * 0.6 + 0.4 : 1),
    top: 0.0045,
    bottom: 0.003,
    w: { Jaw: 1 },
    color: (angle) => C.tongue.clone().lerp(C.mouth, Math.sin(angle) > 0.8 && !CARTOON ? 0.15 : 0),
  }),
  { transform: hx },
);
// Nose: a black leather pad with two nostrils, slightly overhanging the muzzle.
ellipsoid(
  noseMaterial,
  [0, 0.552, 0.476],
  [0.0185, 0.0145, 0.0135],
  (local) => {
    const nostril = Math.hypot(Math.abs(local.x) - 0.007, local.y + 0.002) < 0.0035 && local.z > 0.006;
    if (nostril) return C.nose.clone().multiplyScalar(0.25);
    return C.nose.clone().lerp(srgb(0x3a3438), CARTOON ? 0 : smoothstep(local.y, 0.004, 0.013) * 0.6);
  },
  { Head: 1 },
  { transform: hx, nu: 10, nv: 18 },
);

// Eyes: warm amber irises with large pupils and a catch light, set in black lids.
for (const s of [-1, 1]) {
  const gaze = new Vector3(s * 0.42, 0.06, 1).normalize();
  const r = CARTOON ? 0.017 : 0.0125;
  const center = new Vector3(s * (CARTOON ? 0.031 : EYE[0]), EYE[1] + (CARTOON ? 0.004 : 0), EYE[2] - (CARTOON ? 0.004 : 0));
  // Eyelid rim, a little bigger than the eye.
  ellipsoid(coatMaterial, center.toArray(), [r * 1.18, r * 1.05, r * 1.1], () => (CARTOON ? C.coat : C.nose), { Head: 1 }, {
    transform: hx,
    dir: gaze.toArray(),
    nu: 8,
    nv: 14,
  });
  ellipsoid(
    eyeMaterial,
    center.clone().addScaledVector(gaze, r * 0.28).toArray(),
    [r, r, r],
    (local) => {
      const a = Math.acos(clamp(local.z / r, -1, 1));
      if (CARTOON) {
        if (a < 0.38) return C.pupil;
        if (a < 0.62) return C.iris.clone().lerp(C.irisDark, smoothstep(a, 0.5, 0.62));
        return C.sclera;
      }
      if (a < 0.36) return C.pupil;
      if (a < 0.82) return C.iris.clone().lerp(C.irisDark, smoothstep(a, 0.6, 0.82) + 0.25 * noise3(local.x * 900, local.y * 900, 0));
      return C.sclera;
    },
    { Head: 1 },
    { transform: hx, dir: gaze.toArray(), nu: 12, nv: 18 },
  );
  // Catch light up and towards the outside.
  const glint = center
    .clone()
    .addScaledVector(gaze, r * 1.22)
    .add(new Vector3(-s * r * 0.25, r * 0.38, 0));
  ellipsoid(eyeMaterial, glint.toArray(), [r * 0.22, r * 0.22, r * 0.1], () => srgb(0xffffff), { Head: 1 }, {
    transform: hx,
    dir: gaze.toArray(),
    nu: 5,
    nv: 8,
  });
  if (CARTOON) {
    ellipsoid(eyeMaterial, glint.clone().add(new Vector3(s * r * 0.5, -r * 0.55, 0)).toArray(), [r * 0.11, r * 0.11, r * 0.05], () => srgb(0xffffff), { Head: 1 }, {
      transform: hx,
      dir: gaze.toArray(),
      nu: 4,
      nv: 6,
    });
  }
}
// Whiskers: a few thin pale hairs from the muzzle, and the brows' long hairs.
if (!CARTOON) {
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const z = 0.425 + k * 0.014,
        y = 0.535 + (k % 2) * 0.006;
      const root = [s * 0.025, y, z];
      const tip = [s * (0.07 + hash(k, s) * 0.02), y - 0.01 + hash(s, k) * 0.02, z - 0.02];
      sweep(
        noseMaterial,
        [root, [lerp(root[0], tip[0], 0.5), lerp(root[1], tip[1], 0.5) + 0.004, lerp(root[2], tip[2], 0.5)], tip],
        4,
        4,
        (u) => ({ rx: lerp(0.0011, 0.0003, u), top: lerp(0.0011, 0.0003, u), bottom: lerp(0.0011, 0.0003, u), w: { Head: 1 }, color: () => C.grey }),
        { up: [0, 0, 1], transform: hx },
      );
    }
  }
}

// ---------------------------------------------------------------- Ears
// A thin, cupped leaf swept along a path. normals(u) is the direction the inner (pink) face looks;
// widths(u) the half width. Thickness and cupping make it a closed shell.
function ear(path, inner, widthAt, weightsAt) {
  const thick = 0.0032;
  return surface(
    coatMaterial,
    26,
    20,
    (u, v) => {
      const c = catmull(path, u);
      const t = catmull(path, Math.min(1, u + 0.01)).sub(catmull(path, Math.max(0, u - 0.01))).normalize();
      const n = inner(u).normalize();
      const across = new Vector3().crossVectors(t, n).normalize();
      n.crossVectors(across, t).normalize();
      const theta = v * TAU;
      const cv = Math.cos(theta),
        sv = Math.sin(theta);
      const w = widthAt(u);
      // The inner face is concave: its edges come forward, its middle sits back.
      const cup = w * 0.42 * (cv * cv - 0.5);
      const p = c
        .clone()
        .addScaledVector(across, w * cv)
        .addScaledVector(n, cup + thick * sv * (1 - 0.5 * u));
      const innerFace = sv > 0 && Math.abs(cv) < 0.8 && u > 0.04 && u < 0.9;
      let col;
      if (innerFace) {
        const depth = (1 - Math.abs(cv) / 0.8) * smoothstep(u, 0.04, 0.2) * (1 - smoothstep(u, 0.6, 0.9));
        col = C.coat.clone().lerp(C.earInner, smoothstep(depth, 0.05, 0.55));
        // Hair inside the ear along the edges and at the base.
        if (!CARTOON) col = grizzle(col, p, (1 - depth) * 0.7);
      } else col = coatColor(p, 0.3);
      return { p: hx(p), c: col, w: weightsAt(u) };
    },
    { caps: [true, true] },
  );
}
// Her right ear (on the viewer's left in the photo): large, upright, wide at the base, pointed.
ear(
  [
    [-0.034, 0.596, 0.302],
    [-0.046, 0.632, 0.298],
    [-0.06, 0.672, 0.292],
    [-0.073, 0.71, 0.286],
    [-0.083, 0.738, 0.281],
  ],
  (u) => new Vector3(-0.35 - 0.1 * u, 0.0, 1),
  (u) => 0.036 * Math.sqrt(1 - u ** 1.6) * lerp(1, 0.86, u) + 0.002,
  (u) => (u < 0.12 ? blend({ Head: 1 }, { EarR1: 1 }, u / 0.12) : u < 0.4 ? { EarR1: 1 } : blend({ EarR1: 1 }, { EarR2: 1 }, smoothstep(u, 0.4, 0.62))),
);
// Her left ear (viewer's right): half-erect, folding outwards at about a third of its length,
// the flap hanging sideways with the tip a little down.
ear(
  [
    [0.034, 0.596, 0.302],
    [0.052, 0.623, 0.301],
    [0.078, 0.637, 0.299],
    [0.106, 0.634, 0.302],
    [0.133, 0.62, 0.307],
    [0.153, 0.603, 0.311],
  ],
  (u) => new Vector3(0.3, -smoothstep(u, 0.2, 0.6) * 0.75, 1),
  (u) => 0.034 * Math.sqrt(1 - u ** 1.8) * lerp(1, 0.85, u) + 0.002,
  (u) => (u < 0.1 ? blend({ Head: 1 }, { EarL1: 1 }, u / 0.1) : u < 0.25 ? { EarL1: 1 } : blend({ EarL1: 1 }, { EarL2: 1 }, smoothstep(u, 0.25, 0.42))),
);

// ---------------------------------------------------------------- Legs
// joints: [y, z, half width, depth factor, weights]; the paw end is white.
function leg(x, joints, sockTop, front) {
  const path = joints.map(([y, z]) => [x, y, z]);
  const n = joints.length - 1;
  sweep(
    coatMaterial,
    path,
    n * 6,
    20,
    (u) => {
      const f = u * n,
        i = Math.min(n - 1, Math.floor(f)),
        t = f - i;
      const [, , r0, d0, w0] = joints[i],
        [, , r1, d1, w1] = joints[i + 1];
      const s = t * t * (3 - 2 * t);
      const r = lerp(r0, r1, s),
        d = lerp(d0, d1, s);
      return {
        rx: r,
        top: r * d,
        bottom: r * d,
        w: blend(w0, w1, s),
        color: (angle, p) => {
          let c = coatColor(p, 0.1);
          // Front legs: a little grey on the back of the forearm, as in the photo.
          if (front) c = grizzle(c, p, smoothstep(p.y, 0.08, 0.2) * (1 - smoothstep(p.y, 0.22, 0.3)) * 0.3);
          const sock = 1 - smoothstep(p.y, sockTop - 0.015, sockTop + 0.01 + 0.008 * Math.sin(angle * 3 + x * 50));
          if (sock > 0) c = grizzle(c, p, sock * 1.3, true).lerp(C.white, smoothstep(sock, 0.5, 1) * 0.8);
          return c;
        },
      };
    },
    { up: [0, 0, 1], caps: [true, false] },
  );
}
// A paw: a rounded pad with four toes, white, with dark pads underneath.
function paw(x, y, z, bone, size, s) {
  const w = { [bone]: 1 };
  const pawColor = (local, p) => {
    if (p.y < 0.006) return C.pad;
    return grizzle(C.white.clone(), p, CARTOON ? 0 : 0.25, true).lerp(C.white, CARTOON ? 1 : 0.6);
  };
  ellipsoid(coatMaterial, [x, y + 0.012 * size, z], [0.021 * size, 0.014 * size, 0.026 * size], pawColor, w, { nu: 8, nv: 14 });
  for (let k = 0; k < 4; k++) {
    const a = (k - 1.5) * 0.42;
    const tx = x + Math.sin(a) * 0.016 * size + s * 0.001,
      tz = z + Math.cos(a) * 0.02 * size + 0.004 * size - Math.abs(k - 1.5) * 0.003 * size;
    ellipsoid(coatMaterial, [tx, y + 0.009 * size, tz], [0.0085 * size, 0.009 * size, 0.011 * size], pawColor, w, { nu: 6, nv: 10 });
  }
}
for (const [side, s] of [
  ['L', 1],
  ['R', -1],
]) {
  const x = LEG_X * s;
  const FU = `FrontUpper${side}`,
    FL = `FrontLower${side}`,
    FP = `FrontPaw${side}`;
  leg(
    x,
    [
      [0.42, 0.18, 0.012, 1.2, { Chest: 1 }],
      [0.39, 0.175, 0.03, 1.4, { Chest: 0.7, [FU]: 0.3 }],
      [0.34, 0.165, 0.035, 1.5, { Chest: 0.3, [FU]: 0.7 }],
      [0.3, 0.145, 0.032, 1.45, { [FU]: 1 }],
      [0.24, 0.122, 0.024, 1.35, { [FU]: 0.5, [FL]: 0.5 }],
      [0.17, 0.133, 0.019, 1.15, { [FL]: 1 }],
      [0.1, 0.143, 0.015, 1.05, { [FL]: 1 }],
      [0.062, 0.148, 0.016, 1, { [FL]: 0.5, [FP]: 0.5 }],
      [0.035, 0.155, 0.015, 1.05, { [FP]: 1 }],
      [0.02, 0.165, 0.017, 1, { [FP]: 1 }],
    ],
    0.08,
    true,
  );
  paw(x, 0, 0.17, FP, 1.0, s);

  const xh = HIND_X * s;
  const HU = `HindUpper${side}`,
    HL = `HindLower${side}`,
    HH = `HindHock${side}`,
    HP = `HindPaw${side}`;
  leg(
    xh,
    [
      // A round, muscular thigh: it swells out of the haunch and narrows to the stifle.
      [0.445, -0.245, 0.018, 1.2, { Hips: 1 }],
      [0.42, -0.247, 0.036, 1.55, { Hips: 0.65, [HU]: 0.35 }],
      [0.38, -0.24, 0.044, 1.62, { Hips: 0.3, [HU]: 0.7 }],
      [0.33, -0.222, 0.046, 1.55, { Hips: 0.08, [HU]: 0.92 }],
      [0.29, -0.198, 0.038, 1.4, { [HU]: 1 }],
      [0.258, -0.18, 0.03, 1.2, { [HU]: 0.5, [HL]: 0.5 }],
      [0.2, -0.22, 0.021, 1.4, { [HL]: 1 }],
      [0.145, -0.268, 0.016, 1.5, { [HL]: 1 }],
      [0.112, -0.288, 0.015, 1.4, { [HL]: 0.5, [HH]: 0.5 }],
      [0.07, -0.281, 0.013, 1.1, { [HH]: 1 }],
      [0.035, -0.272, 0.014, 1, { [HH]: 0.5, [HP]: 0.5 }],
      [0.02, -0.265, 0.016, 1, { [HP]: 1 }],
    ],
    0.035,
    false,
  );
  paw(xh, 0, -0.258, HP, 0.92, s);
}

// ---------------------------------------------------------------- Tail
const tailPath = [
  [0, 0.418, -0.3],
  [0, 0.43, -0.325],
  [0, 0.41, -0.38],
  [0, 0.33, -0.435],
  [0, 0.235, -0.452],
  [0, 0.14, -0.44],
  [0, 0.09, -0.425],
];
const tailWeights = (u) => {
  const k = u * 6; // the tail bones sit at path points 1..4
  if (k < 1) return { Hips: 1 - k * 0.6, Tail1: k * 0.6 };
  if (k < 2) return blend({ Tail1: 1 }, { Tail2: 1 }, smoothstep(k, 1.3, 2));
  if (k < 3) return blend({ Tail2: 1 }, { Tail3: 1 }, smoothstep(k, 2.3, 3));
  if (k < 4) return blend({ Tail3: 1 }, { Tail4: 1 }, smoothstep(k, 3.3, 4));
  return { Tail4: 1 };
};
sweep(
  coatMaterial,
  tailPath,
  36,
  14,
  (u) => {
    const r = lerp(0.021, 0.005, u ** 0.8);
    return { rx: r, top: r, bottom: r, w: tailWeights(u), color: (angle, p) => coatColor(p, 0.2) };
  },
  { up: [0, 1, -1], caps: [true, true] },
);

// ---------------------------------------------------------------- Assemble
const materials = [],
  merged = [];
for (const [material, geometries] of geometryByMaterial) {
  const geometry = mergeGeometries(geometries);
  if (!geometry) throw new Error(`Could not merge ${material.name}`);
  materials.push(material);
  merged.push(geometry);
}
const bodyGeometry = mergeGeometries(merged, true);
bodyGeometry.computeBoundingBox();
bodyGeometry.computeBoundingSphere();

const bones = boneLayout.map(([name]) => {
  const bone = new Bone();
  bone.name = name;
  return bone;
});
const restPosition = new Map();
boneLayout.forEach(([name, parent], i) => {
  const local = boneWorld.get(name).clone();
  if (parent) {
    local.sub(boneWorld.get(parent));
    bones[boneIndex.get(parent)].add(bones[i]);
  }
  bones[i].position.copy(local);
  restPosition.set(name, local.clone());
});

const model = new Group();
model.name = CARTOON ? 'Penny (cartoon)' : 'Penny';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Penny body';
model.add(bones[0], mesh);
model.updateMatrixWorld(true);
mesh.bind(new Skeleton(bones));

// ---------------------------------------------------------------- Posing helpers
const bone = (name) => bones[boneIndex.get(name)];
// A rotation is either Euler angles [x, y, z] (XYZ order, in the bone's rest frame) or a Quaternion.
const toQuaternion = (r) => (r instanceof Quaternion ? r.clone() : new Quaternion().setFromEuler(new Euler(...(r ?? [0, 0, 0]), 'XYZ')));
function applyPose({ rotate = {}, move = {} }) {
  for (const b of bones) {
    b.quaternion.copy(toQuaternion(rotate[b.name]));
    b.position.copy(restPosition.get(b.name)).add(new Vector3(...(move[b.name] ?? [0, 0, 0])));
  }
  model.updateMatrixWorld(true);
}
const worldOf = (name, offset = [0, 0, 0]) => new Vector3(...offset).applyMatrix4(bone(name).matrixWorld);
const childOf = new Map(boneLayout.filter(([, parent]) => parent).map(([name, parent]) => [parent, name]));
// Gives a bone the world orientation q (bones rest unrotated, so world = rest frame turned by q).
function setWorld(pose, name, q) {
  applyPose(pose);
  const parent = bone(name).parent.getWorldQuaternion(new Quaternion());
  pose.rotate[name] = parent.invert().multiply(q);
}
// Turns a bone so that the joint `child` lies along the world direction dir from it.
function aim(pose, name, child, dir) {
  const rest = restPosition.get(child).clone().normalize();
  setWorld(pose, name, new Quaternion().setFromUnitVectors(rest, dir.clone().normalize()));
}
// Two-bone IK: upper -> mid -> low, putting the joint `low` at target with the middle joint bending
// towards pole (a world direction).
function reach(pose, upper, mid, low, target, pole) {
  applyPose(pose);
  const a = worldOf(upper);
  const l1 = restPosition.get(mid).length(),
    l2 = restPosition.get(low).length();
  const toTarget = target.clone().sub(a);
  const d = clamp(toTarget.length(), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const dir = toTarget.normalize();
  const angle = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const knee = a.clone().addScaledVector(dir, l1 * Math.cos(angle)).addScaledVector(bend, l1 * Math.sin(angle));
  aim(pose, upper, mid, knee.clone().sub(a));
  aim(pose, mid, low, a.clone().addScaledVector(dir, d).sub(knee));
}
// Lays the tail chain down towards the ground and along the given world headings (one per bone).
function tailOnGround(pose, headings) {
  ['Tail1', 'Tail2', 'Tail3', 'Tail4'].forEach((name, i) => {
    applyPose(pose);
    const from = worldOf(name);
    const child = childOf.get(name);
    const length = child ? restPosition.get(child).length() : 0.1;
    const h = headings[i].clone().setY(0).normalize();
    // Slope down to rest on the grass about 1.5 cm up, then lie flat.
    const drop = clamp((0.015 - from.y) / length, -0.95, 0);
    const dir = h.multiplyScalar(Math.sqrt(1 - drop * drop)).setY(drop);
    if (child) aim(pose, name, child, dir);
    else setWorld(pose, name, new Quaternion().setFromUnitVectors(new Vector3(0, -1, -0.18).normalize(), dir));
  });
}
// The lowest point of the paws (their soles sit about 1 cm below the paw joints' children).
// The lowest skinned vertex of the given paws (every paw vertex skinned mostly to its paw bone).
const pawVertices = new Map();
{
  const skin = bodyGeometry.getAttribute('skinIndex'),
    weight = bodyGeometry.getAttribute('skinWeight');
  for (const name of ['FrontPawL', 'FrontPawR', 'HindPawL', 'HindPawR']) {
    const b = boneIndex.get(name);
    const list = [];
    for (let i = 0; i < skin.count; i++) for (let k = 0; k < 4; k++) if (skin.getComponent(i, k) === b && weight.getComponent(i, k) > 0.5) list.push(i);
    pawVertices.set(name, list);
  }
}
function lowestPaw(pose, names = ['FrontPawL', 'FrontPawR', 'HindPawL', 'HindPawR']) {
  applyPose(pose);
  mesh.skeleton.update();
  const v = new Vector3();
  let min = Infinity;
  for (const name of names) for (const i of pawVertices.get(name)) min = Math.min(min, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y);
  return min;
}
// The lowest skinned vertex of the trunk (torso and neck, not the legs or tail) in a pose.
const trunkBones = new Set(['Hips', 'Spine', 'Chest', 'Neck'].map((name) => boneIndex.get(name)));
const trunkVertices = [];
{
  const skin = bodyGeometry.getAttribute('skinIndex'),
    weight = bodyGeometry.getAttribute('skinWeight');
  for (let i = 0; i < skin.count; i += 3) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (trunkBones.has(skin.getComponent(i, k))) w += weight.getComponent(i, k);
    if (w > 0.999) trunkVertices.push(i);
  }
}
function lowestBody(pose) {
  applyPose(pose);
  mesh.skeleton.update();
  const v = new Vector3();
  let min = Infinity;
  for (const i of trunkVertices) min = Math.min(min, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y);
  return min;
}
// Shifts Hips vertically so the lowest of the given paws touches the ground.
function grounded(pose, names) {
  pose.move ??= {};
  const hips = pose.move.Hips ?? [0, 0, 0];
  pose.move.Hips = hips;
  hips[1] -= lowestPaw(pose, names);
  return pose;
}

// ---------------------------------------------------------------- Animations
// pose(phase) returns { rotate: { bone: [x, y, z] }, move: { bone: [dx, dy, dz] } } for phase 0..2π.
// Every bone gets a rotation track and Hips also a position track, so switching clips never leaves a
// bone where a previous clip put it.
function clip(name, duration, frames, poseAt) {
  const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * duration);
  const rotations = new Map(bones.map((b) => [b.name, []]));
  const hips = [];
  for (const t of times) {
    const pose = poseAt((t / duration) * TAU);
    for (const name of Object.keys(pose.rotate ?? {})) if (!boneIndex.has(name)) throw new Error(`Unknown bone ${name}`);
    for (const b of bones) {
      rotations.get(b.name).push(...toQuaternion(pose.rotate?.[b.name]).toArray());
    }
    hips.push(...restPosition.get('Hips').clone().add(new Vector3(...(pose.move?.Hips ?? [0, 0, 0]))).toArray());
  }
  // Make the loop exact: the last key repeats the first.
  for (const values of [...rotations.values(), hips]) {
    const stride = values === hips ? 3 : 4;
    for (let k = 0; k < stride; k++) values[values.length - stride + k] = values[k];
  }
  const tracks = [...rotations].map(([b, values]) => new QuaternionKeyframeTrack(`${b}.quaternion`, times, values));
  tracks.push(new VectorKeyframeTrack('Hips.position', times, hips));
  return new AnimationClip(name, duration, tracks);
}
const bump = (phase, at, width) => {
  // A smooth pulse centred at phase 'at' (0..1 of the loop), zero outside +-width.
  let d = Math.abs(phase / TAU - at);
  d = Math.min(d, 1 - d);
  return d < width ? 0.5 + 0.5 * Math.cos((d / width) * Math.PI) : 0;
};

// Legs. Positive x rotation swings a bone's lower end backwards.
// phase: the leg is furthest forward at sin = 1 and moves back on the ground while cos < 0.
function frontLeg(rotate, side, phase, reach, fold) {
  const lift = Math.max(0, Math.cos(phase - 0.35)) ** 1.3;
  rotate[`FrontUpper${side}`] = [-reach * Math.sin(phase) - 0.15 * fold * lift, 0, 0];
  rotate[`FrontLower${side}`] = [0.25 * fold * lift, 0, 0];
  rotate[`FrontPaw${side}`] = [1.4 * fold * Math.max(0, Math.cos(phase - 0.05)) ** 1.6 - 0.15 * reach * Math.max(0, -Math.sin(phase)), 0, 0];
}
function hindLeg(rotate, side, phase, reach, fold) {
  const lift = Math.max(0, Math.cos(phase - 0.3)) ** 1.3;
  rotate[`HindUpper${side}`] = [-reach * Math.sin(phase) - 0.3 * fold * lift, 0, 0];
  rotate[`HindLower${side}`] = [0.75 * fold * lift, 0, 0];
  rotate[`HindHock${side}`] = [-0.7 * fold * lift, 0, 0];
  rotate[`HindPaw${side}`] = [0.35 * fold * lift, 0, 0];
}
// lift raises the tail backwards from hanging; curl bends its lower half further up (negative: in).
function tail(rotate, wag, wagPhase, lift = 0, curl = 0) {
  rotate.Tail1 = [lift, wag * 0.35 * Math.sin(wagPhase), 0];
  rotate.Tail2 = [lift * 0.3 + curl, wag * 0.45 * Math.sin(wagPhase - 0.6), 0];
  rotate.Tail3 = [curl * 0.7, wag * 0.5 * Math.sin(wagPhase - 1.2), 0];
  rotate.Tail4 = [0, wag * 0.5 * Math.sin(wagPhase - 1.8), 0];
}
// Ears: her right ear stands, the left one flops. Twitch adds a flick back and out.
function ears(rotate, twitchR = 0, twitchL = 0, flop = 0) {
  rotate.EarR1 = [0.35 * twitchR, 0, 0.25 * twitchR];
  rotate.EarR2 = [0.15 * twitchR + 0.1 * flop, 0, 0];
  rotate.EarL1 = [0.2 * twitchL, 0, -0.2 * twitchL];
  rotate.EarL2 = [0, 0, -0.3 * flop - 0.25 * twitchL];
}

// Idle: standing, breathing, panting with the mouth open, wagging, a twitch of each ear.
const idle = clip('Idle', 4, 120, (phase) => {
  const rotate = {};
  const breath = Math.sin(phase * 2);
  const pant = Math.sin(phase * 12);
  rotate.Spine = [0.012 * breath, 0, 0];
  rotate.Chest = [-0.015 * breath - 0.006 * pant, 0, 0];
  rotate.Neck = [-0.04 + 0.025 * Math.sin(phase + 0.4), 0.05 * Math.sin(phase), 0];
  rotate.Head = [0.05 + 0.04 * Math.sin(phase * 2 + 0.3), 0.08 * Math.sin(phase + 0.6), 0.05 * Math.sin(phase)];
  rotate.Jaw = [0.11 + 0.04 * pant, 0, 0];
  ears(rotate, bump(phase, 0.3, 0.05), bump(phase, 0.72, 0.06), 0.15 * Math.sin(phase * 2) + 0.1 * Math.sin(phase * 12) * 0.3);
  tail(rotate, 0.9, phase * 8, 0.45, 0.1);
  for (const side of ['L', 'R']) {
    frontLeg(rotate, side, 0, 0, 0);
    hindLeg(rotate, side, 0, 0, 0);
  }
  return grounded({ rotate, move: { Hips: [0, 0.002 * breath, 0] } });
});

// Walk: lateral sequence (left hind, left fore, right hind, right fore).
const walk = clip('Walk', 0.9, 54, (phase) => {
  const rotate = {};
  frontLeg(rotate, 'L', phase + TAU * 0.25, 0.42, 0.75);
  frontLeg(rotate, 'R', phase + TAU * 0.75, 0.42, 0.75);
  hindLeg(rotate, 'L', phase, 0.36, 0.8);
  hindLeg(rotate, 'R', phase + TAU * 0.5, 0.36, 0.8);
  rotate.Spine = [0, 0.04 * Math.sin(phase), 0.015 * Math.sin(phase)];
  rotate.Chest = [0, -0.04 * Math.sin(phase), -0.015 * Math.sin(phase)];
  rotate.Neck = [0.03 * Math.sin(phase * 2), 0, 0];
  rotate.Head = [0.05 - 0.04 * Math.sin(phase * 2 + 0.5), 0.03 * Math.sin(phase), 0];
  rotate.Jaw = [0.12 + 0.03 * Math.sin(phase * 2), 0, 0];
  ears(rotate, 0, 0, 0.25 * Math.sin(phase * 2 - 0.8));
  tail(rotate, 0.6, phase * 2, 0.4, 0.05);
  return grounded({ rotate, move: { Hips: [0, 0.006 * Math.cos(phase * 2), 0] } });
});

// Run: a rotary gallop (left hind, right hind, right fore, left fore) with the back bending and
// stretching, two moments of suspension and the ears blown back.
const run = clip('Run', 0.42, 42, (phase) => {
  const rotate = {};
  hindLeg(rotate, 'L', phase, 0.75, 1);
  hindLeg(rotate, 'R', phase - TAU * 0.1, 0.75, 1);
  frontLeg(rotate, 'R', phase - TAU * 0.45, 0.85, 1);
  frontLeg(rotate, 'L', phase - TAU * 0.55, 0.85, 1);
  // The back gathers when the hind legs reach forward and stretches when they push off.
  const flex = Math.sin(phase - 0.3);
  rotate.Hips = [0.12 * flex, 0, 0];
  rotate.Spine = [-0.12 * flex, 0, 0];
  rotate.Chest = [-0.1 * flex, 0, 0];
  rotate.Neck = [0.3 + 0.12 * Math.sin(phase - 0.9), 0, 0];
  rotate.Head = [0.02 - 0.08 * Math.sin(phase - 1.2), 0, 0];
  rotate.Jaw = [0.28 + 0.06 * Math.sin(phase), 0, 0];
  rotate.EarR1 = [0.9 + 0.1 * Math.sin(phase), 0, 0.2];
  rotate.EarR2 = [0.35, 0, 0];
  rotate.EarL1 = [0.6, 0, -0.1];
  rotate.EarL2 = [0.4 + 0.2 * Math.sin(phase - 0.5), 0, -0.3];
  tail(rotate, 0.15, phase, 0.95 + 0.1 * Math.sin(phase), 0.15);
  const pose = { rotate, move: { Hips: [0, 0.03 * Math.sin(phase * 2 + 0.6), 0] } };
  // Keep the stride above the ground and let her float between pushes.
  const low = lowestPaw(pose);
  pose.move.Hips[1] -= Math.min(0, low) + Math.max(0, low) * 0.5;
  return pose;
});

// Sit: the pelvis tips steeply and the loin curls so the seat lands right under and behind the hips;
// the front legs stand straight under the shoulders and the chest rises at about 50 degrees. The hind
// legs fold compactly beside the body with the hocks flat, and the tail lies behind her.
function sitBody(pitch) {
  const pose = { rotate: { Hips: [pitch, 0, 0], Spine: [-0.25 * pitch, 0, 0], Chest: [-0.02 * pitch, 0, 0] }, move: {} };
  pose.move.Hips = [0, -lowestBody(pose) + 0.004, 0.02];
  applyPose(pose);
  return { pose, y: worldOf('FrontUpperL').y };
}
// The pelvis pitch at which the straight front legs (about 0.29 m from shoulder to wrist) reach the ground.
let sitPitch = -1;
for (let lo = -1.8, hi = -0.4, k = 0; k < 24; k++) {
  sitPitch = (lo + hi) / 2;
  // Steeper (more negative) pitch lifts the shoulders.
  if (sitBody(sitPitch).y > 0.06 + 0.3) lo = sitPitch;
  else hi = sitPitch;
}
const sitChest = sitPitch * (1 - 0.25 - 0.02);
console.log(`Sit: pelvis ${((-sitPitch * 180) / Math.PI).toFixed(0)} deg, chest ${((-sitChest * 180) / Math.PI).toFixed(0)} deg`);
const sit = clip('Sit', 3, 60, (phase) => {
  const breath = Math.sin(phase);
  const { pose } = sitBody(sitPitch);
  const rotate = pose.rotate;
  rotate.Chest[0] += 0.01 * breath;
  rotate.Neck = [-sitChest * 0.45 + 0.02 * Math.sin(phase), 0.04 * Math.sin(phase), 0];
  rotate.Head = [-sitChest * 0.5 + 0.05 + 0.03 * Math.sin(phase * 2), 0.06 * Math.sin(phase + 1), 0.04 * Math.sin(phase + 1)];
  rotate.Jaw = [0.12 + 0.04 * Math.sin(phase * 9), 0, 0];
  ears(rotate, bump(phase, 0.55, 0.06), 0, 0.1 * breath);
  for (const [side, s] of [
    ['L', 1],
    ['R', -1],
  ]) {
    applyPose(pose);
    const shoulder = worldOf(`FrontUpper${side}`);
    reach(pose, `FrontUpper${side}`, `FrontLower${side}`, `FrontPaw${side}`, new Vector3(shoulder.x, 0.06, shoulder.z + 0.035), new Vector3(0, 0, -1));
    setWorld(pose, `FrontPaw${side}`, new Quaternion());
    applyPose(pose);
    const hip = worldOf(`HindUpper${side}`);
    // Hock flat on the grass just behind the hip, knee folded up forward beside the belly.
    const hock = new Vector3(hip.x + s * 0.02, 0.036, hip.z - 0.045);
    reach(pose, `HindUpper${side}`, `HindLower${side}`, `HindHock${side}`, hock, new Vector3(s * 0.3, 0.5, 1));
    aim(pose, `HindHock${side}`, `HindPaw${side}`, new Vector3(s * 0.06, -0.1, 1));
    setWorld(pose, `HindPaw${side}`, new Quaternion().setFromEuler(new Euler(0, s * 0.08, 0)));
  }
  const swish = 0.15 * Math.sin(phase * 2);
  tailOnGround(pose, [
    new Vector3(0, 0, -1),
    new Vector3(0.15 + swish, 0, -1),
    new Vector3(0.6 + swish, 0, -0.8),
    new Vector3(1 + swish, 0, -0.2),
  ]);
  return pose;
});

// Lie: as in the photo, belly down, front legs stretched forward with the forearms on the grass, hind legs
// folded beside her, head up with the mouth open in a smile, and the tail lying around her haunch.
const lie = clip('Lie', 4, 80, (phase) => {
  const breath = Math.sin(phase);
  const rotate = {};
  // Lying on her right hip, as in the photo: the pelvis rolls, the chest stays upright.
  rotate.Hips = [0.04, 0.06, 0.45];
  rotate.Spine = [0.012 * breath, -0.03, -0.24];
  rotate.Chest = [-0.05 - 0.01 * breath, -0.02, -0.2];
  rotate.Neck = [-0.3 + 0.02 * Math.sin(phase + 0.5), -0.05, 0];
  rotate.Head = [0.38 + 0.03 * Math.sin(phase * 2), 0.06 + 0.04 * Math.sin(phase), 0.03];
  rotate.Jaw = [0.13 + 0.04 * Math.sin(phase * 8), 0, 0];
  ears(rotate, bump(phase, 0.4, 0.05), bump(phase, 0.85, 0.05), 0.1 * breath);
  const pose = { rotate, move: {} };
  // The chest and belly rest on the ground.
  pose.move.Hips = [0, -lowestBody(pose) + 0.002 * breath, 0];
  for (const [side, s] of [
    ['L', 1],
    ['R', -1],
  ]) {
    applyPose(pose);
    const shoulder = worldOf(`FrontUpper${side}`);
    // Elbow down on the grass just ahead of the shoulder, forearm flat forward along the ground, so the
    // paws reach out well in front of the chest as in the photo.
    const l1 = restPosition.get(`FrontLower${side}`).length(),
      l2 = restPosition.get(`FrontPaw${side}`).length();
    const drop = clamp(shoulder.y - 0.036, 0, l1 * 0.97);
    const elbow = new Vector3(shoulder.x + s * 0.008, shoulder.y - drop, shoulder.z + Math.sqrt(l1 * l1 - drop * drop));
    aim(pose, `FrontUpper${side}`, `FrontLower${side}`, elbow.clone().sub(shoulder));
    const rise = 0.052 - elbow.y;
    aim(pose, `FrontLower${side}`, `FrontPaw${side}`, new Vector3(s * 0.02, rise, Math.sqrt(Math.max(1e-4, l2 * l2 - rise * rise))));
    setWorld(pose, `FrontPaw${side}`, new Quaternion().setFromEuler(new Euler(0, -s * 0.12, 0)));
    applyPose(pose);
    const hip = worldOf(`HindUpper${side}`);
    if (side === 'L') {
      // The upper (left) hind leg lies folded along her flank: knee forward, hock on the grass beside the
      // rump, white toes forward by the belly.
      const hock = new Vector3(hip.x + 0.07, 0.034, hip.z - 0.03);
      reach(pose, 'HindUpperL', 'HindLowerL', 'HindHockL', hock, new Vector3(0.2, -0.15, 1));
      aim(pose, 'HindHockL', 'HindPawL', new Vector3(0.04, -0.05, 1));
      setWorld(pose, 'HindPawL', new Quaternion().setFromEuler(new Euler(0, 0.05, 0)));
    } else {
      // The lower (right) one is tucked under her, the knee out to the right.
      const hock = new Vector3(hip.x - 0.035, 0.03, hip.z - 0.01);
      reach(pose, 'HindUpperR', 'HindLowerR', 'HindHockR', hock, new Vector3(-0.25, -0.3, 1));
      aim(pose, 'HindHockR', 'HindPawR', new Vector3(-0.2, -0.03, 1));
      setWorld(pose, 'HindPawR', new Quaternion().setFromEuler(new Euler(0, -0.2, 0)));
    }
  }
  const swish = 0.06 * Math.sin(phase);
  tailOnGround(pose, [
    new Vector3(0.1, 0, -1),
    new Vector3(0.35 + swish, 0, -1),
    new Vector3(0.9 + swish, 0, -0.6),
    new Vector3(1, 0, 0.1 + swish),
  ]);
  return pose;
});

// ---------------------------------------------------------------- Export
applyPose({});
globalThis.FileReader ??= class FileReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
const clips = [idle, walk, run, sit, lie];
const binary = await new GLTFExporter().parseAsync(model, { binary: true, animations: clips });
const glb = Buffer.from(binary);
const file = CARTOON ? '../assets/penny-cartoon.glb' : '../assets/penny.glb';
await writeFile(new URL(file, import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `${file.slice(10)} written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(3)} m, length ${(box.max.z - box.min.z).toFixed(3)} m, ` +
    `width ${(box.max.x - box.min.x).toFixed(3)} m, clips: ${clips.map((c) => c.name).join(', ')}).`,
);
