// Builds assets/patrik.glb: a rigged, full-body model of Patrik, after pictures/patrik.png (face, short dark
// hair, moustache) in an ankle-length black robe with a shoulder cape, purple velvet shawl collar and trims,
// a white shirt in the V, dark trousers and black shoes. It is a drop-in
// replacement for the scooter driver (assets/driver-2.glb): the same skeleton, the same Idle, Walk and Ride
// clips, and the same `Face and hair (photo)` material for everything the helmet hides. It started as a copy
// of tools/build-driver-2.mjs; the head is sculpted procedurally with a face texture projected from the photo.
// The robe hangs straight from the chest to the ankles; below the hips it is skinned to the legs at the front
// and mostly to the hips at the back, so it drapes over the knees in the Ride pose and swings with the Walk.
// With --cartoon it writes assets/patrik-cartoon.glb instead: the same rig and clips, but a yellow cartoon
// head (big eyes, muzzle, moustache, sausage nose, flat dark hair), yellow skin and three-fingered hands.
import { readFile, writeFile } from 'node:fs/promises';
import { deflateSync, inflateSync } from 'node:zlib';
import {
  AnimationClip,
  Bone,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  Uint8BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { lerp, clamp, smoothstep } = MathUtils;
const TAU = Math.PI * 2;
const gaussian = (value, spread) => Math.exp(-((value / spread) ** 2));
const gauss2 = (dx, dy, sx, sy) => Math.exp(-((dx / sx) ** 2) - (dy / sy) ** 2);
const srgb = (r, g, b) => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
// Deterministic hash noise so every build produces the same file.
const hash = (x, y = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function valueNoise(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}

// ---------------------------------------------------------------- PNG in / out
function decodePng(buffer) {
  let offset = 8,
    width,
    height,
    colorType;
  const chunks = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
      if (data[8] !== 8 || data[12] !== 0 || (colorType !== 6 && colorType !== 2))
        throw new Error('Only 8-bit, non-interlaced RGB(A) PNGs are supported');
    } else if (type === 'IDAT') chunks.push(data);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  const bpp = colorType === 6 ? 4 : 3,
    stride = width * bpp;
  const raw = inflateSync(Buffer.concat(chunks));
  const pixels = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const current = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? current[i - bpp] : 0,
        b = previous[i],
        c = i >= bpp ? previous[i - bpp] : 0;
      let value = line[i];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c,
          pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      current[i] = value & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      pixels[o] = current[x * bpp];
      pixels[o + 1] = current[x * bpp + 1];
      pixels[o + 2] = current[x * bpp + 2];
      pixels[o + 3] = bpp === 4 ? current[x * bpp + 3] : 255;
    }
    previous = current;
  }
  return { width, height, data: pixels };
}
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    // Up filter compresses the smooth texture noticeably better than no filter.
    raw[y * (stride + 1)] = 2;
    for (let i = 0; i < stride; i++) {
      const above = y > 0 ? rgba[(y - 1) * stride + i] : 0;
      raw[y * (stride + 1) + 1 + i] = (rgba[y * stride + i] - above) & 255;
    }
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const photo = decodePng(await readFile(new URL('../pictures/patrik.png', import.meta.url)));
function samplePhoto(px, py) {
  const x = clamp(px, 0, photo.width - 1.001),
    y = clamp(py, 0, photo.height - 1.001);
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  const at = (xx, yy, c) => photo.data[(yy * photo.width + xx) * 4 + c];
  return [0, 1, 2].map((c) =>
    lerp(lerp(at(x0, y0, c), at(x0 + 1, y0, c), fx), lerp(at(x0, y0 + 1, c), at(x0 + 1, y0 + 1, c), fx), fy),
  );
}
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function valueNoise3(x, y, z) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi),
    v = f(y - yi),
    w = f(z - zi);
  const plane = (zz) =>
    lerp(
      lerp(hash3(xi, yi, zz), hash3(xi + 1, yi, zz), u),
      lerp(hash3(xi, yi + 1, zz), hash3(xi + 1, yi + 1, zz), u),
      v,
    );
  return lerp(plane(zi), plane(zi + 1), w);
}

// ---------------------------------------------------------------- Skeleton (bind pose, metres, +Z forward)
// Person's left is +X. Bones carry no rest rotation, so animation rotations act in model axes.
// Every finger has two bones so hands can grip the handlebar, wave or point.
const boneLayout = [
  ['Hips', null, [0, 0.98, 0]],
  ['Spine', 'Hips', [0, 1.1, -0.006]],
  ['Chest', 'Spine', [0, 1.28, -0.014]],
  ['Neck', 'Chest', [0, 1.49, -0.022]],
  ['Head', 'Neck', [0, 1.572, -0.01]],
  ['HeadEnd', 'Head', [0, 1.775, 0.0]],
];
const KNUCKLE_Y = 0.794,
  HAND_Z = -0.014;
// name, z offset across the palm, length
const CARTOON = process.argv.includes('--cartoon');
const CARTOON_YELLOW = [255, 214, 26];
const FINGERS = [
  ['Index', 0.02, 0.074],
  ['Middle', 0.002, 0.082],
  ['Ring', -0.016, 0.077],
  ['Little', -0.032, 0.062],
];
for (const [side, s] of [
  ['Left', 1],
  ['Right', -1],
]) {
  boneLayout.push(
    [`${side}Shoulder`, 'Chest', [s * 0.042, 1.462, -0.022]],
    [`${side}UpperArm`, `${side}Shoulder`, [s * 0.19, 1.445, -0.026]],
    [`${side}LowerArm`, `${side}UpperArm`, [s * 0.236, 1.15, -0.046]],
    [`${side}Hand`, `${side}LowerArm`, [s * 0.262, 0.886, -0.02]],
  );
  for (const [name, z, length] of FINGERS) {
    boneLayout.push(
      [`${side}${name}1`, `${side}Hand`, [s * 0.267, KNUCKLE_Y, HAND_Z + z]],
      [`${side}${name}2`, `${side}${name}1`, [s * 0.267, KNUCKLE_Y - length * 0.5, HAND_Z + z]],
      [`${side}${name}End`, `${side}${name}2`, [s * 0.267, KNUCKLE_Y - length, HAND_Z + z]],
    );
  }
  boneLayout.push(
    [`${side}Thumb1`, `${side}Hand`, [s * 0.257, 0.862, 0.004]],
    [`${side}Thumb2`, `${side}Thumb1`, [s * 0.25, 0.822, 0.03]],
    [`${side}ThumbEnd`, `${side}Thumb2`, [s * 0.247, 0.787, 0.04]],
    [`${side}UpperLeg`, 'Hips', [s * 0.092, 0.94, 0.0]],
    [`${side}LowerLeg`, `${side}UpperLeg`, [s * 0.097, 0.515, 0.012]],
    [`${side}Foot`, `${side}LowerLeg`, [s * 0.1, 0.09, -0.02]],
    [`${side}Toes`, `${side}Foot`, [s * 0.104, 0.028, 0.12]],
    [`${side}ToesEnd`, `${side}Toes`, [s * 0.104, 0.025, 0.215]],
  );
}
const boneIndex = new Map(boneLayout.map(([name], i) => [name, i]));
const boneWorld = new Map(boneLayout.map(([name, , p]) => [name, new Vector3(...p)]));

// ---------------------------------------------------------------- Geometry builder
const geometryByMaterial = new Map();
function normalizeWeights(weights) {
  const entries = Object.entries(weights)
    .filter(([, w]) => w > 1e-4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  const index = [0, 0, 0, 0],
    weight = [0, 0, 0, 0];
  entries.forEach(([name, w], i) => {
    if (!boneIndex.has(name)) throw new Error(`Unknown bone ${name}`);
    index[i] = boneIndex.get(name);
    weight[i] = w / total;
  });
  return { index, weight };
}
function mixWeights(a, b, t) {
  const out = {};
  for (const [k, v] of Object.entries(a)) out[k] = (out[k] ?? 0) + v * (1 - t);
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v * t;
  return out;
}
function addGeometry(material, geometry) {
  const list = geometryByMaterial.get(material) ?? [];
  list.push(geometry);
  geometryByMaterial.set(material, list);
}
/** Grid surface; point(u, v) returns { p, c, uv?, w }. Columns wrap when `wrap` is set. */
function surface(material, rows, columns, point, { wrap = true, flip = false } = {}) {
  const positions = [],
    colors = [],
    uvs = [],
    skinIndex = [],
    skinWeight = [],
    indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const { p, c, uv = [0, 0], w } = point(row / rows, col / columns);
      positions.push(...p);
      colors.push(...[c.r, c.g, c.b].map((x) => Math.round(clamp(x, 0, 1) * 65535)));
      uvs.push(...uv);
      const { index, weight } = normalizeWeights(w);
      skinIndex.push(...index);
      // 16-bit normalized weights that sum to exactly one.
      const units = weight.map((x) => Math.round(x * 65535));
      units[0] += 65535 - units.reduce((sum, x) => sum + x, 0);
      skinWeight.push(...units);
      if (row < rows && col < columns) {
        const a = row * (columns + 1) + col,
          b = a + 1,
          c2 = a + columns + 1,
          d = a + columns + 2;
        if (flip) indices.push(a, c2, b, b, c2, d);
        else indices.push(a, b, c2, b, d, c2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Uint16BufferAttribute(colors, 3, true));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('skinIndex', new Uint8BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new Uint16BufferAttribute(skinWeight, 4, true));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  if (wrap) {
    const normals = geometry.getAttribute('normal');
    const n = new Vector3(),
      m = new Vector3();
    for (let row = 0; row <= rows; row++) {
      const first = row * (columns + 1),
        last = first + columns;
      n.fromBufferAttribute(normals, first).add(m.fromBufferAttribute(normals, last)).normalize();
      normals.setXYZ(first, n.x, n.y, n.z);
      normals.setXYZ(last, n.x, n.y, n.z);
    }
  }
  addGeometry(material, geometry);
  return geometry;
}
const superSin = (a, e) => Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** (2 / e);
const superCos = (a, e) => Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** (2 / e);
/**
 * Tube through nodes { p, rx, rz, w } (rx across the side axis, rz along `forward`).
 * Node weights are interpolated along the tube, which gives smooth joint blending.
 */
/** Evaluates the tube surface at (u along the nodes, v around), so textures can be painted to match. */
function tubeEvaluator(nodes, { forward = [0, 0, 1], shape = 2, roll = 0 } = {}) {
  const curve = new CatmullRomCurve3(
    nodes.map((n) => new Vector3(...n.p)),
    false,
    'catmullrom',
    0.5,
  );
  const fwd = new Vector3(...forward).normalize();
  return (u, v) => {
    const f = u * (nodes.length - 1);
    const i = Math.min(nodes.length - 2, Math.floor(f)),
      t = f - i;
    const ts = t * t * (3 - 2 * t);
    const a = nodes[i],
      b = nodes[i + 1];
    const rx = lerp(a.rx, b.rx, ts),
      rz = lerp(a.rz ?? a.rx, b.rz ?? b.rx, ts);
    const center = curve.getPoint(u);
    const tangent = curve.getTangent(u).normalize();
    const normal = fwd
      .clone()
      .sub(tangent.clone().multiplyScalar(fwd.dot(tangent)))
      .normalize();
    const side = tangent.clone().cross(normal);
    const angle = v * TAU + roll;
    const p = center
      .clone()
      .addScaledVector(side, superSin(angle, shape) * rx)
      .addScaledVector(normal, superCos(angle, shape) * rz);
    return { p, w: mixWeights(a.w, b.w, t) };
  };
}
function tube(material, nodes, { columns = 24, segments = 6, forward = [0, 0, 1], shape = 2, color, roll = 0, uv } = {}) {
  const rows = (nodes.length - 1) * segments;
  const evaluate = tubeEvaluator(nodes, { forward, shape, roll });
  return surface(material, rows, columns, (u, v) => {
    const { p, w } = evaluate(u, v);
    const c = typeof color === 'function' ? color(u, v, p) : color;
    return { p: p.toArray(), c, uv: uv ? uv(u, v) : [0, 0], w };
  });
}
/** Ellipsoid with optional rotation (Euler) and position-dependent colour/weights. */
function blob(material, center, radii, { rotation = [0, 0, 0], color, w, rows = 14, columns = 22 }) {
  const q = new Quaternion().setFromEuler(new Euler(...rotation));
  const c0 = new Vector3(...center);
  return surface(material, rows, columns, (u, v) => {
    const polar = u * Math.PI,
      angle = v * TAU;
    const p = new Vector3(
      Math.sin(polar) * Math.sin(angle) * radii[0],
      -Math.cos(polar) * radii[1],
      Math.sin(polar) * Math.cos(angle) * radii[2],
    )
      .applyQuaternion(q)
      .add(c0);
    return {
      p: p.toArray(),
      c: typeof color === 'function' ? color(p) : color,
      w: typeof w === 'function' ? w(p) : w,
    };
  });
}
/** A thin stroke (piping, zipper, strands): a tube with a fixed radius and single colour. */
function stroke(material, points, radius, color, w, columns = 6) {
  return tube(
    material,
    points.map((p) => ({ p, rx: radius, rz: radius, w: typeof w === 'function' ? w(p) : w })),
    { columns, segments: 3, color, forward: [0, 1, 0.3] },
  );
}


// ---------------------------------------------------------------- Materials
const faceMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.7 });
const skinMaterial = new MeshStandardMaterial({ name: 'Skin', vertexColors: true, roughness: 0.66, side: DoubleSide });
const shirtMaterial = new MeshStandardMaterial({
  name: 'Black gown',
  vertexColors: true,
  roughness: 0.96,
  side: DoubleSide,
});
const camoMaterial = new MeshStandardMaterial({
  name: 'Black gown legs (atlas)',
  vertexColors: true,
  roughness: 0.93,
  side: DoubleSide,
});
const seatMaterial = new MeshStandardMaterial({
  name: 'Black gown seat',
  vertexColors: true,
  roughness: 0.93,
  side: DoubleSide,
});
const shoeMaterial = new MeshStandardMaterial({ name: 'Black shoes', vertexColors: true, roughness: 0.4 });
const trimMaterial = new MeshStandardMaterial({
  name: 'White collar, cuffs and soles',
  vertexColors: true,
  roughness: 0.8,
  side: DoubleSide,
});
const nailMaterial = new MeshStandardMaterial({ name: 'Nails', vertexColors: true, roughness: 0.35 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.3 });
const white = new Color(1, 1, 1);

// ---------------------------------------------------------------- Colours (sampled from the photos)
const shirtTone = srgb(36, 34, 35);
const shirtShade = srgb(22, 21, 22);
const gownSrgb = [44, 44, 48];
const velvetTone = srgb(74, 34, 122);
const velvetShade = srgb(50, 22, 88);
const collarTone = srgb(240, 240, 236);
const collarShade = srgb(206, 208, 206);
const shoeTone = srgb(24, 24, 26);
const soleTone = srgb(18, 18, 19);

// ---------------------------------------------------------------- Head
const HEAD_ORIGIN = new Vector3(0, 1.636, 0.004);
// Horizontal head sections from under the chin to the crown: height, half-width, back, front.
const profile = [
  [-0.095, 0.004, -0.03, 0.03],
  [-0.09, 0.016, -0.036, 0.05],
  [-0.083, 0.027, -0.045, 0.062],
  [-0.073, 0.035, -0.055, 0.068],
  [-0.06, 0.046, -0.064, 0.072],
  [-0.035, 0.058, -0.074, 0.076],
  [-0.005, 0.065, -0.084, 0.08],
  [0.024, 0.067, -0.091, 0.082],
  [0.05, 0.069, -0.096, 0.083],
  [0.072, 0.068, -0.098, 0.081],
  [0.09, 0.064, -0.096, 0.077],
  [0.104, 0.057, -0.088, 0.068],
  [0.115, 0.046, -0.074, 0.054],
  [0.123, 0.03, -0.052, 0.035],
  [0.127, 0.012, -0.022, 0.013],
  [0.129, 0.002, -0.003, 0.002],
];
if (CARTOON) {
  // A taller, rounder cartoon head: the cranium rises and everything widens a little.
  for (const row of profile) {
    if (row[0] > 0.02) row[0] = 0.02 + (row[0] - 0.02) * 1.32;
    row[1] *= 1.12;
    row[2] *= 1.1;
    row[3] *= 1.04;
  }
}
const HEAD_BOTTOM = profile[0][0],
  HEAD_TOP = profile[profile.length - 1][0];
function headSection(y) {
  let i = profile.findIndex((row) => row[0] >= y);
  if (i < 1) i = i === 0 ? 1 : profile.length - 1;
  const from = profile[i - 1],
    to = profile[i];
  const before = profile[Math.max(0, i - 2)],
    after = profile[Math.min(profile.length - 1, i + 1)];
  const u = clamp((y - from[0]) / (to[0] - from[0]), 0, 1);
  return from.slice(1).map((value, j) => {
    const dest = to[j + 1],
      m = (dest - before[j + 1]) * 0.5,
      n = (after[j + 1] - value) * 0.5;
    return (
      (2 * u ** 3 - 3 * u * u + 1) * value +
      (u ** 3 - 2 * u * u + u) * m +
      (-2 * u ** 3 + 3 * u * u) * dest +
      (u ** 3 - u * u) * n
    );
  });
}
// Symmetric facial landmarks in head space; the photo projection is fitted to these.
const L = {
  eye: [0.031, 0.024],
  brow: [0.033, 0.042],
  bridge: [0, 0.03],
  tip: [0, -0.013],
  wing: [0.016, -0.017],
  cheekbone: [0.047, 0.0],
  mouth: [0, -0.037],
  corner: [0.03, -0.033],
  chin: [0, -0.081],
};
function segmentDistance(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax,
    dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
// Cartoon face: a long rounded nose and a big protruding muzzle around the mouth and chin.
function cartoonRelief(x, y) {
  let r = 0;
  r += 0.024 * gauss2(x, y + 0.05, 0.05, 0.032);
  r += 0.012 * gauss2(x, y + 0.075, 0.035, 0.02);
  const noseY = y - 0.004;
  r += 0.03 * gauss2(x, noseY, 0.0125, 0.0135);
  return r;
}
function faceRelief(x, y) {
  if (CARTOON) return cartoonRelief(x, y);
  const side = Math.abs(x);
  let r = 0;
  // Straight, well-defined nose.
  const ridgeT = clamp((L.bridge[1] - y) / (L.bridge[1] - L.tip[1]), 0, 1);
  const overshoot = y > L.bridge[1] ? (y - L.bridge[1]) / 0.008 : y < L.tip[1] ? (L.tip[1] - y) / 0.009 : 0;
  r += (0.007 + 0.012 * ridgeT ** 1.3) * gaussian(x, 0.0075 + 0.005 * ridgeT) * Math.exp(-(overshoot ** 2));
  const tipY = y - L.tip[1];
  r += 0.009 * gauss2(x, tipY, 0.012, tipY < 0 ? 0.016 : 0.012);
  r += 0.0065 * gauss2(side - L.wing[0], y - L.wing[1], 0.009, 0.01);
  r += 0.006 * gauss2(x, y - (L.tip[1] - 0.017), 0.02, 0.01); // upper lip
  // Deep-set eyes under a firm brow.
  r -= 0.009 * gauss2(side - L.eye[0], y - L.eye[1], 0.018, 0.012);
  r += 0.003 * gauss2(side - L.eye[0], y - L.eye[1], 0.011, 0.006);
  r += 0.005 * gauss2(side - L.brow[0], y - L.brow[1], 0.022, 0.008);
  // High cheekbones with lean hollows below, and smile folds.
  r += 0.009 * gauss2(side - L.cheekbone[0], y - L.cheekbone[1], 0.02, 0.016);
  r -= 0.006 * gauss2(side - 0.045, y + 0.035, 0.018, 0.018);
  const fold = segmentDistance(side, y, [0.02, -0.016], [0.035, -0.042]);
  r -= 0.0025 * gaussian(fold, 0.0028);
  r += 0.002 * gaussian(fold - 0.006, 0.004) * smoothstep(side, 0.025, 0.035);
  // Smiling mouth and a firm chin.
  r += 0.006 * gauss2(x, y - (L.mouth[1] - 0.002), 0.03, 0.025);
  r += 0.005 * gauss2(x, y - (L.mouth[1] + 0.003), 0.022, 0.009);
  const smileY = L.mouth[1] + 0.004 * (x / L.corner[0]) ** 2;
  r -= 0.0022 * gauss2(x, y - smileY, 0.027, 0.0024);
  r -= 0.002 * gauss2(x, y - (L.mouth[1] - 0.016), 0.018, 0.004);
  r += 0.009 * gauss2(x, y - (L.chin[1] + 0.014), 0.02, 0.016);
  return r;
}
function headLocal(angle, y) {
  const [width, back, front] = headSection(y);
  const x = Math.sin(angle) * width,
    cosine = Math.cos(angle);
  const center = (front + back) * 0.5;
  let z;
  if (cosine < 0) z = center + (center - back) * cosine;
  else {
    const flatten = Math.max(0, 1 - (x / width) ** 2) ** 0.31;
    z = center + (front - center) * flatten + faceRelief(x, y) * smoothstep(cosine, 0.15, 0.78);
  }
  return new Vector3(x, y, z);
}
function headNormal(angle, y) {
  const da = 0.004,
    dy = 0.0015;
  const ta = headLocal(angle + da, y).sub(headLocal(angle - da, y));
  const ty = headLocal(angle, y + dy).sub(headLocal(angle, y - dy));
  const n = ta.cross(ty).normalize();
  return n.lengthSq() > 0 ? n : new Vector3(Math.sin(angle), 0, Math.cos(angle));
}
const faceZ = (x, y) => {
  const [width] = headSection(y);
  return headLocal(Math.asin(clamp(x / width, -1, 1)), y).z;
};

// --- Fit an orthographic photo camera (yaw, pitch, roll, scale, offset) to the landmarks.
const photoMarks = [
  [[-L.eye[0], L.eye[1]], [470, 302]],
  [[L.eye[0], L.eye[1]], [587, 306]],
  [[L.tip[0], L.tip[1]], [530, 362]],
  [[0, L.mouth[1]], [526, 416]],
  [[-L.corner[0], L.corner[1]], [462, 414]],
  [[L.corner[0], L.corner[1]], [600, 415]],
  [[0, L.chin[1]], [522, 526]],
];
const markPoints = photoMarks.map(([[x, y]]) => new Vector3(x, y, faceZ(x, y)));
function solveLinear(A, b) {
  const n = b.length,
    M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pivot][c])) pivot = r;
    [M[c], M[pivot]] = [M[pivot], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
let photoCamera = null;
for (let yaw = -0.45; yaw <= 0.45; yaw += 0.005) {
  for (let pitch = -0.45; pitch <= 0.45; pitch += 0.005) {
    const q = new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ'));
    const projected = markPoints.map((p) => p.clone().applyQuaternion(q));
    const ATA = Array.from({ length: 4 }, () => [0, 0, 0, 0]),
      ATb = [0, 0, 0, 0];
    projected.forEach((P, i) => {
      const [px, py] = photoMarks[i][1];
      for (const [row, value] of [
        [[P.x, -P.y, 1, 0], px],
        [[-P.y, -P.x, 0, 1], py],
      ]) {
        for (let r = 0; r < 4; r++) {
          ATb[r] += row[r] * value;
          for (let c = 0; c < 4; c++) ATA[r][c] += row[r] * row[c];
        }
      }
    });
    const [a, b, tx, ty] = solveLinear(ATA, ATb);
    let error = 0;
    projected.forEach((P, i) => {
      const [px, py] = photoMarks[i][1];
      error += (tx + a * P.x - b * P.y - px) ** 2 + (ty - b * P.x - a * P.y - py) ** 2;
    });
    if (!photoCamera || error < photoCamera.error) photoCamera = { yaw, pitch, q, a, b, tx, ty, error };
  }
}
const photoView = new Vector3(0, 0, 1).applyQuaternion(photoCamera.q.clone().invert());
function toPhoto(local) {
  const P = local.clone().applyQuaternion(photoCamera.q);
  const { a, b, tx, ty } = photoCamera;
  return [tx + a * P.x - b * P.y, ty - b * P.x - a * P.y];
}
console.log(
  `Photo fit: yaw ${MathUtils.radToDeg(photoCamera.yaw).toFixed(1)}°, pitch ${MathUtils.radToDeg(
    photoCamera.pitch,
  ).toFixed(1)}°, roll ${MathUtils.radToDeg(Math.atan2(photoCamera.b, photoCamera.a)).toFixed(1)}°, rms ${Math.sqrt(
    photoCamera.error / photoMarks.length,
  ).toFixed(1)} px`,
);

// Face and hair area of the photo (no ears, background or T-shirt), in photo pixels.
const faceOutline = [
  [380, 230],
  [410, 180],
  [440, 125],
  [490, 100],
  [540, 97],
  [600, 115],
  [640, 155],
  [662, 210],
  [664, 270],
  [656, 320],
  [650, 380],
  [643, 430],
  [628, 480],
  [600, 518],
  [555, 538],
  [522, 541],
  [485, 534],
  [442, 505],
  [412, 460],
  [397, 405],
  [390, 340],
  [383, 290],
];
// Hair part of the photo (everything above the hairline, and the short sides).
const hairOutline = [
  [350, 60],
  [710, 60],
  [710, 318],
  [668, 318],
  [660, 250],
  [648, 205],
  [622, 184],
  [588, 174],
  [540, 171],
  [492, 174],
  [452, 182],
  [424, 198],
  [404, 232],
  [394, 280],
  [390, 318],
  [350, 318],
];
function polygonDistance(polygon, px, py) {
  // Signed distance: positive inside the polygon.
  let inside = false,
    best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i],
      [xj, yj] = polygon[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    const dx = xj - xi,
      dy = yj - yi;
    const t = clamp(((px - xi) * dx + (py - yi) * dy) / (dx * dx + dy * dy), 0, 1);
    best = Math.min(best, Math.hypot(px - (xi + t * dx), py - (yi + t * dy)));
  }
  return inside ? best : -best;
}
const skinMask = (px, py) =>
  smoothstep(polygonDistance(faceOutline, px, py), 2, 10) * (1 - smoothstep(polygonDistance(hairOutline, px, py), -6, 4));

// Fit a luminance plane over the skin and divide most of it out,
// the game lighting adds its own shading.
const lumOf = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
const plane = (() => {
  const ATA = Array.from({ length: 3 }, () => [0, 0, 0]),
    ATb = [0, 0, 0];
  for (let py = 0; py < photo.height; py += 2) {
    for (let px = 0; px < photo.width; px += 2) {
      if (skinMask(px, py) < 0.99) continue;
      const row = [1, px, py],
        l = lumOf(samplePhoto(px, py));
      for (let r = 0; r < 3; r++) {
        ATb[r] += row[r] * l;
        for (let c = 0; c < 3; c++) ATA[r][c] += row[r] * row[c];
      }
    }
  }
  const [a, b, c] = solveLinear(ATA, ATb);
  return { a, b, c, mean: a + b * 525 + c * 340 };
})();
function photoColor(px, py) {
  const expected = plane.a + plane.b * px + plane.c * py;
  const gain = clamp((plane.mean / expected) ** 0.75, 0.7, 1.5);
  return samplePhoto(px, py).map((c) => c * gain);
}

// Hairline height (head space) around the head; angle 0 faces forward, negative angles are his right.
const hairlinePoints = [
  [0, 0.086],
  [0.45, 0.083],
  [0.8, 0.068],
  [1.0, 0.04],
  [1.12, 0.008],
  [1.24, 0.03],
  [1.38, 0.044],
  [1.66, 0.044],
  [1.84, 0.018],
  [2.2, -0.032],
  [2.6, -0.056],
  [Math.PI + 0.01, -0.06],
];
function hairline(angle) {
  const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
  const a = Math.abs(wrapped);
  let i = hairlinePoints.findIndex(([x]) => x >= a);
  if (i < 1) i = 1;
  const [a0, y0] = hairlinePoints[i - 1],
    [a1, y1] = hairlinePoints[i];
  return lerp(y0, y1, smoothstep(a, a0, a1));
}

// Flat cartoon colours: yellow skin, a stubbly muzzle, a smiling mouth line and two-tone hair.
function cartoonHeadColor(angle, y, local) {
  let color = [...CARTOON_YELLOW];
  const front = Math.cos(angle);
  const muzzle = (local.x / 0.056) ** 2 + ((y + 0.052) / 0.036) ** 2;
  if (front > 0.2 && muzzle < 1) color = [214, 188, 128];
  const smileY = -0.05 + 0.012 * (local.x / 0.03) ** 2;
  if (front > 0.5 && Math.abs(local.x) < 0.032 && Math.abs(y - smileY) < 0.0028) color = [92, 46, 38];
  // A thick dark moustache over the smile.
  const tache = -0.036 + 0.006 * (local.x / 0.036) ** 2;
  if (front > 0.45 && Math.abs(local.x) < 0.038 && Math.abs(y - tache) < 0.0065 - 0.003 * (local.x / 0.038) ** 2)
    color = [38, 30, 26];
  const line = hairline(angle);
  if (y > line) {
    const sweep = valueNoise(angle * 3 + y * 20, 1) > 0.55;
    color = sweep ? [34, 28, 25] : [52, 44, 39];
  }
  return color;
}

// --- Texture atlas: head in the top 1024×768 (cylindrical layout).
const ATLAS_W = 1024,
  ATLAS_H = 1024,
  HEAD_ROWS = 768;
const atlas = new Uint8Array(ATLAS_W * ATLAS_H * 4);
// Masked blur of the skin: lets plain skin around the face pick up the photo's local tone.
const BLUR_R = 16;
const blurMask = new Float32Array(photo.width * photo.height);
const blurColor = new Float32Array(photo.width * photo.height * 3);
const lit = [];
for (let py = 0; py < photo.height; py++) {
  for (let px = 0; px < photo.width; px++) {
    const m = skinMask(px, py);
    if (m <= 0) continue;
    const i = py * photo.width + px;
    const c = photoColor(px, py);
    blurMask[i] = m;
    for (let k = 0; k < 3; k++) blurColor[i * 3 + k] = c[k] * m;
    if (m > 0.99) lit.push(c);
  }
}
function boxBlur(data, channels) {
  const { width, height } = photo,
    tmp = new Float32Array(data.length);
  for (let pass = 0; pass < 3; pass++) {
    for (const [src, dst, horizontal] of [
      [data, tmp, true],
      [tmp, data, false],
    ]) {
      const lines = horizontal ? height : width,
        length = horizontal ? width : height;
      for (let line = 0; line < lines; line++) {
        for (let k = 0; k < channels; k++) {
          const at = (j) => (horizontal ? line * width + j : j * width + line) * channels + k;
          let sum = 0;
          for (let j = -BLUR_R; j <= BLUR_R; j++) sum += j >= 0 && j < length ? src[at(j)] : 0;
          for (let j = 0; j < length; j++) {
            dst[at(j)] = sum / (2 * BLUR_R + 1);
            const add = j + BLUR_R + 1,
              drop = j - BLUR_R;
            if (add < length) sum += src[at(add)];
            if (drop >= 0) sum -= src[at(drop)];
          }
        }
      }
    }
  }
}
boxBlur(blurMask, 1);
boxBlur(blurColor, 3);
function blurredSkin(px, py) {
  const x = clamp(Math.round(px), 0, photo.width - 1),
    y = clamp(Math.round(py), 0, photo.height - 1),
    i = y * photo.width + x;
  const m = blurMask[i];
  if (m < 0.01) return null;
  return { color: [0, 1, 2].map((k) => blurColor[i * 3 + k] / m), coverage: smoothstep(m, 0.01, 0.3) };
}
lit.sort((a, b) => lumOf(a) - lumOf(b));
const litSkin = lit.slice(Math.floor(lit.length * 0.35), Math.floor(lit.length * 0.9));
const skinSrgb = CARTOON
  ? CARTOON_YELLOW
  : [0, 1, 2].map((k) => litSkin.reduce((sum, c) => sum + c[k], 0) / litSkin.length);
const skinColor = (dr = 0, dg = 0, db = 0) => srgb(skinSrgb[0] + dr, skinSrgb[1] + dg, skinSrgb[2] + db);
const earTone = skinColor(-4, -14, -10);
const neckTone = skinColor(-12, -8, -2);
// The hands in the photo are a little more tanned than the face.
const armTone = CARTOON ? srgb(...CARTOON_YELLOW) : srgb(202, 142, 114);
console.log(`Skin tone from photo: rgb(${skinSrgb.map(Math.round).join(', ')})`);

const hairBase = [30, 25, 22],
  hairLight = [62, 52, 46],
  hairDark = [16, 13, 12],
  hairGrey = [30, 25, 22];
for (let row = 0; row < HEAD_ROWS; row++) {
  const v = (row + 0.5) / HEAD_ROWS;
  const y = lerp(HEAD_TOP, HEAD_BOTTOM, v);
  for (let col = 0; col < ATLAS_W; col++) {
    const u = (col + 0.5) / ATLAS_W;
    const angle = (u - 0.5) * TAU;
    const local = headLocal(angle, y);
    const normal = headNormal(angle, y);
    const facing = normal.dot(photoView);
    const downward = smoothstep(-normal.y, 0.3, 0.65);
    if (CARTOON) {
      const o = (row * ATLAS_W + col) * 4;
      atlas.set([...cartoonHeadColor(angle, y, local).map((c) => clamp(Math.round(c), 0, 255)), 255], o);
      continue;
    }
    const mottling = (valueNoise(u * 180, v * 90) - 0.5) * 9;
    let color = [skinSrgb[0] + mottling, skinSrgb[1] + mottling * 0.8, skinSrgb[2] + mottling * 0.8];
    // Dark stubble on the jaw, painted where the photo does not reach.
    const jaw = smoothstep(-y, 0.03, 0.07) * smoothstep(Math.abs(Math.sin(angle)), 0.0, 0.5) * (1 - smoothstep(Math.abs(angle), 1.4, 1.7));
    if (jaw > 0) {
      const dots = valueNoise(u * 900, v * 700) * 0.8 + 0.2;
      color = color.map((c, i) => lerp(c, [86, 64, 56][i], jaw * dots * 0.5));
    }
    const [px, py] = toPhoto(local);
    const around = facing > 0.05 ? blurredSkin(px, py) : null;
    if (around) {
      const k = around.coverage * smoothstep(facing, 0.05, 0.35);
      const tone = around.color.map((c, i) => lerp(c, skinSrgb[i] * 0.97, downward));
      color = color.map((c, i) => lerp(c, tone[i] + mottling * 0.5, k));
    }
    // Synthetic hair above the hairline (sides, top and back).
    const line = hairline(angle) + (valueNoise(angle * 40, 3) - 0.5) * 0.006 + (valueNoise(angle * 260, y * 90) - 0.5) * 0.01;
    const coverage = smoothstep(y - line, -0.005, 0.012);
    if (coverage > 0) {
      // Short hair combed back.
      const sweep = angle * 0.3 + y * 6;
      const streak = valueNoise(sweep * 60, y * 30 + angle * 8) * 0.55 + valueNoise(sweep * 170, y * 90) * 0.45;
      const grey = smoothstep(Math.abs(Math.sin(angle)), 0.55, 1) * 0.55 + 0.1;
      const hair = hairBase.map((c, i) => lerp(lerp(hairDark[i], hairLight[i], streak), hairGrey[i], grey));
      color = color.map((c, i) => lerp(c, hair[i], coverage));
    }
    // The photo itself: face and the front of the hair.
    const inside = polygonDistance(faceOutline, px, py);
    const photoWeight = smoothstep(facing, 0.3, 0.6) * smoothstep(inside, 0, 10) * (1 - 0.85 * downward);
    if (photoWeight > 0) {
      const sample = photoColor(px, py);
      color = color.map((c, i) => lerp(c, sample[i], photoWeight));
    }
    const o = (row * ATLAS_W + col) * 4;
    atlas[o] = clamp(Math.round(color[0]), 0, 255);
    atlas[o + 1] = clamp(Math.round(color[1]), 0, 255);
    atlas[o + 2] = clamp(Math.round(color[2]), 0, 255);
    atlas[o + 3] = 255;
  }
}
// Gown legs: bottom quarter of the atlas, left leg in the left half, right leg in the right half.
const LEG_ROWS = ATLAS_H - HEAD_ROWS;
// Two texel rows of margin keep the head texture from bleeding into the top of the legs.
const legUv = (s, u, v) => [(s > 0 ? 0 : 0.5) + v * 0.5, (HEAD_ROWS + 2 + u * (LEG_ROWS - 4)) / ATLAS_H];
for (const s of [1, -1]) {
  const evaluate = tubeEvaluator(legNodes(s > 0 ? 'Left' : 'Right', s));
  for (let row = 0; row < LEG_ROWS; row++) {
    for (let col = 0; col < ATLAS_W / 2; col++) {
      const { p } = evaluate((row + 0.5) / LEG_ROWS, (col + 0.5) / (ATLAS_W / 2));
      const c = gownSharp((col + 0.5) / (ATLAS_W / 2));
      const o = ((HEAD_ROWS + row) * ATLAS_W + col + (s > 0 ? 0 : ATLAS_W / 2)) * 4;
      atlas.set([...c, 255], o);
    }
  }
}
const atlasPng = encodePng(ATLAS_W, ATLAS_H, atlas);

const headToWorld = (local) => local.clone().add(HEAD_ORIGIN);
const headUv = (angle, y) => [
  angle / TAU + 0.5,
  ((HEAD_TOP - y) / (HEAD_TOP - HEAD_BOTTOM)) * (HEAD_ROWS / ATLAS_H),
];
function makeHead() {
  const headWeights = { Head: 1 };
  surface(faceMaterial, 92, 128, (r, c) => {
    const y = lerp(HEAD_BOTTOM, HEAD_TOP, r);
    const angle = (c - 0.5) * TAU;
    return { p: headToWorld(headLocal(angle, y)).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
  // Hair volume: a shell over the scalp, thin at the hairline and fuller on top, using the same texture.
  surface(faceMaterial, 24, 128, (r, c) => {
    const angle = (c - 0.5) * TAU;
    const start = hairline(angle) + 0.004;
    const y = lerp(start, HEAD_TOP, r);
    const front = Math.max(0, Math.cos(angle));
    const thickness =
      (0.0045 + 0.0055 * smoothstep(y, 0.05, 0.11) + 0.003 * front * smoothstep(y, 0.07, 0.11)) *
      smoothstep(y - start, 0, 0.02);
    const p = headLocal(angle, y).addScaledVector(headNormal(angle, y), thickness);
    return { p: headToWorld(p).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
  if (CARTOON) {
    // Big round eyeballs with black pupils; named like the face so the helmet hides them.
    for (const s of [-1, 1]) {
      const y = 0.03;
      const [width, , frontZ] = headSection(y);
      const x = s * 0.029;
      const z = frontZ * Math.max(0, 1 - (x / width) ** 2) ** 0.31 + 0.004;
      const eye = HEAD_ORIGIN.clone().add(new Vector3(x, y, z));
      blob(eyeMaterial, eye.toArray(), [0.024, 0.028, 0.02], { color: srgb(255, 255, 255), w: headWeights });
      blob(eyeMaterial, eye.clone().add(new Vector3(-s * 0.003, -0.001, 0.0185)).toArray(), [0.0055, 0.0065, 0.003], {
        color: srgb(15, 15, 18),
        w: headWeights,
        rows: 8,
        columns: 12,
      });
    }
  }
  // Ears: a lens-shaped shell with a rim, a hollow bowl and a lobe.
  for (const s of [-1, 1]) {
    const earY = 0.012;
    const [width] = headSection(earY);
    const base = HEAD_ORIGIN.clone().add(new Vector3(s * (width - 0.004), earY, -0.016));
    const q = new Quaternion().setFromEuler(new Euler(-0.18, -s * 0.38, s * 0.06));
    surface(skinMaterial, 24, 36, (t, c) => {
      const theta = c * TAU;
      const front = t < 0.5;
      const r = front ? t * 2 : (1 - t) * 2;
      const lobe = smoothstep(-Math.cos(theta), 0.3, 1);
      const rz = 0.018 * (1 - 0.25 * lobe),
        ry = 0.031;
      const helix = 0.3 + 0.7 * smoothstep(-Math.sin(theta), -0.5, 0.4);
      const rim = smoothstep(r, 0.62, 0.9) * (1 - smoothstep(r, 0.93, 1)) * helix;
      const bowl = gaussian(r, 0.45);
      const antihelix = 0.0025 * gaussian(r - 0.6, 0.1) * smoothstep(Math.cos(theta), -0.6, 0.2);
      const thickness = front ? 0.005 + 0.008 * rim + antihelix - 0.004 * bowl + 0.002 * (1 - r) : -0.0015;
      const local = new Vector3(s * thickness, -Math.cos(theta) * ry * r, Math.sin(theta) * rz * r * s);
      const color = earTone.clone().lerp(srgb(150, 96, 84), front ? 0.5 * bowl * (1 - rim) : 0);
      return { p: local.applyQuaternion(q).add(base).toArray(), c: color, w: headWeights };
    });
  }
}

// ---------------------------------------------------------------- Gown (upper part)
// Sections: height, half-width, front depth, back depth. Above the shoulders a yoke closes in to the collar.
// The gown hangs loose and flares a little below the hips.
const torsoProfile = [
  [0.9, 0.176, 0.11, 0.11],
  [0.96, 0.166, 0.104, 0.104],
  [1.05, 0.162, 0.106, 0.102],
  [1.15, 0.165, 0.112, 0.104],
  [1.25, 0.176, 0.122, 0.11],
  [1.33, 0.186, 0.124, 0.114],
  [1.4, 0.2, 0.112, 0.112],
  [1.44, 0.198, 0.098, 0.104],
];
function torsoSection(y) {
  let i = torsoProfile.findIndex((row) => row[0] >= y);
  if (i < 1) i = i === 0 ? 1 : torsoProfile.length - 1;
  const a = torsoProfile[i - 1],
    b = torsoProfile[i];
  const t = smoothstep(y, a[0], b[0]);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
const TORSO_SHAPE = 2.5,
  YOKE_Y = 1.44;
function sectionPoint(angle, y) {
  const [w, f, k] = torsoSection(y);
  const c = superCos(angle, TORSO_SHAPE);
  return new Vector3(superSin(angle, TORSO_SHAPE) * w, y, (c >= 0 ? c * f : c * k) - 0.012);
}
const neckline = (angle) => {
  const front = ((1 + Math.cos(angle)) / 2) ** 2;
  return new Vector3(Math.sin(angle) * 0.074, 1.52 - 0.028 * front, -0.02 + Math.cos(angle) * (0.07 + 0.012 * front));
};
/** Shirt surface: r in [0, 1] from hem to collar. */
function shirtPoint(angle, r) {
  const split = 0.82;
  if (r <= split) return sectionPoint(angle, lerp(torsoProfile[0][0], YOKE_Y, r / split));
  const t = (r - split) / (1 - split);
  const from = sectionPoint(angle, YOKE_Y),
    to = neckline(angle);
  const p = from.clone().lerp(to, t);
  p.y = lerp(from.y, to.y, 1 - (1 - t) ** 1.7);
  return p;
}
function torsoWeights(p) {
  const y = p.y;
  let w;
  if (y < 1.0) w = { Hips: 1 };
  else if (y < 1.12) w = mixWeights({ Hips: 1 }, { Spine: 1 }, smoothstep(y, 1.0, 1.12));
  else if (y < 1.27) w = mixWeights({ Spine: 1 }, { Chest: 1 }, smoothstep(y, 1.12, 1.27));
  else w = { Chest: 1 };
  const shoulder = smoothstep(Math.abs(p.x), 0.11, 0.18) * smoothstep(y, 1.33, 1.43) * 0.6;
  if (shoulder > 0) w = mixWeights(w, { [p.x > 0 ? 'LeftShoulder' : 'RightShoulder']: 1 }, shoulder);
  const neck = smoothstep(y, 1.49, 1.52) * 0.3;
  if (neck > 0) w = mixWeights(w, { Neck: 1 }, neck);
  return w;
}
function shirtColor(p, extra = 0) {
  // Soft vertical pleats below the yoke, darker in the creases.
  const angle = Math.atan2(p.x, p.z);
  const fold = 0.5 + 0.5 * Math.sin(angle * 18 + (valueNoise(p.y * 6, angle * 3) - 0.5) * 2.4);
  const pleats = smoothstep(1.34 - p.y, 0, 0.14);
  return shirtTone.clone().lerp(shirtShade, clamp(0.15 + fold * 0.55 * pleats + extra, 0, 1));
}
/** Point on the front of the gown at a given x and height, pushed out by `lift`. */
function shirtFront(x, y, lift = 0) {
  let lo = -Math.PI / 2,
    hi = Math.PI / 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (shirtPointAt(mid, y).x < x) lo = mid;
    else hi = mid;
  }
  const a = (lo + hi) / 2;
  const p = shirtPointAt(a, y);
  const n = shirtPointAt(a + 0.01, y).sub(shirtPointAt(a - 0.01, y)).cross(new Vector3(0, 1, 0)).normalize();
  return p.addScaledVector(n, lift);
}
/** The gown surface at an angle and height, through the yoke up to the collar. */
function shirtPointAt(angle, y) {
  if (y <= YOKE_Y) return sectionPoint(angle, y);
  const top = neckline(angle).y;
  const t = 1 - (1 - clamp((y - YOKE_Y) / (top - YOKE_Y), 0, 1)) ** (1 / 1.7);
  return sectionPoint(angle, YOKE_Y).lerp(neckline(angle), t).setY(y);
}
function makeShirt() {
  surface(shirtMaterial, 60, 76, (r, c) => {
    const p = shirtPoint((c - 0.5) * TAU, r);
    return { p: p.toArray(), c: shirtColor(p), w: torsoWeights(p) };
  });
  // Dark binding round the neck opening.
  tube(
    shirtMaterial,
    Array.from({ length: 41 }, (_, i) => {
      const p = neckline((i / 40 - 0.5) * TAU);
      return { p: p.toArray(), rx: 0.0065, rz: 0.0065, w: mixWeights(torsoWeights(p), { Neck: 1 }, 0.2) };
    }),
    { columns: 8, segments: 3, forward: [0, 1, 0], color: shirtShade },
  );
  // The white shirt collar standing up around the neck, with its two points over the V.
  tube(
    trimMaterial,
    [
      { p: [0, 1.495, -0.02], rx: 0.07, rz: 0.07, w: { Chest: 0.7, Neck: 0.3 } },
      { p: [0, 1.53, -0.018], rx: 0.062, rz: 0.064, w: { Chest: 0.3, Neck: 0.7 } },
      { p: [0, 1.555, -0.016], rx: 0.06, rz: 0.062, w: { Neck: 1 } },
    ],
    { columns: 32, segments: 3, forward: [0, 0, 1], color: (u) => collarTone.clone().lerp(collarShade, u > 0.85 ? 0.5 : 0) },
  );
  for (const side of [-1, 1]) {
    surface(
      trimMaterial,
      2,
      2,
      (r, c) => {
        const corners = [
          [side * 0.012, 1.548],
          [side * 0.052, 1.535],
          [side * 0.018, 1.49],
          [side * 0.03, 1.47],
        ];
        const bottom = [lerp(corners[0][0], corners[1][0], c), lerp(corners[0][1], corners[1][1], c)];
        const topEdge = [lerp(corners[2][0], corners[3][0], c), lerp(corners[2][1], corners[3][1], c)];
        const x = lerp(bottom[0], topEdge[0], r),
          y = lerp(bottom[1], topEdge[1], r);
        const z = 0.048 + 0.012 * r - Math.abs(x) * 0.25;
        return { p: [x, y, z], c: collarTone, w: { Chest: 0.5, Neck: 0.5 } };
      },
      { wrap: false, flip: side < 0 },
    );
  }
}

// ---------------------------------------------------------------- Cape, collar and skirt
const CAPE_HEM = 1.16;
/** The shoulder cape: angle around the body (0 = front), t from the collar (0) to the hem (1). */
function capePoint(angle, t) {
  const c = Math.cos(angle),
    sn = Math.sin(angle);
  const p0 = neckline(angle).add(new Vector3(0, 0.006, 0));
  const p1 = new Vector3(sn * 0.31, 1.565, c * (c >= 0 ? 0.15 : 0.155) - 0.02);
  const p2 = new Vector3(sn * 0.36, CAPE_HEM + 0.015 * c, c * (c >= 0 ? 0.215 : 0.205) - 0.02);
  const u = 1 - t;
  return p0
    .multiplyScalar(u * u)
    .addScaledVector(p1, 2 * u * t)
    .addScaledVector(p2, t * t);
}
function capeNormal(angle, t) {
  const da = capePoint(angle + 0.004, t).sub(capePoint(angle - 0.004, t));
  const dt = capePoint(angle, Math.min(1, t + 0.004)).sub(capePoint(angle, Math.max(0, t - 0.004)));
  const n = dt.cross(da).normalize();
  const p = capePoint(angle, t);
  return n.dot(new Vector3(p.x, 0, p.z + 0.02)) < 0 ? n.negate() : n;
}
const capeAt = (angle, t, lift = 0) => capePoint(angle, t).addScaledVector(capeNormal(angle, t), lift);
function capeWeights(p) {
  let w = torsoWeights(p);
  // The cape's sides lie on the upper arms and follow them a little.
  const arm = smoothstep(Math.abs(p.x), 0.2, 0.32) * smoothstep(1.42 - p.y, 0, 0.18) * 0.45;
  if (arm > 0) w = mixWeights(w, { [p.x > 0 ? 'LeftUpperArm' : 'RightUpperArm']: 1 }, arm);
  return w;
}
// The V of the shawl collar: half-angle at the collar and where it closes.
const V_ANGLE = 0.5,
  V_CLOSE = 0.56;
const vEdge = (t) => V_ANGLE * Math.max(0, 1 - t / V_CLOSE);
function makeCape() {
  const rows = 40,
    hemRow = 36;
  surface(shirtMaterial, rows, 120, (r, c) => {
    const angle = (c - 0.5) * TAU;
    const p = capePoint(angle, r);
    // A purple velvet band along the hem.
    const band = r * rows >= hemRow - 0.01;
    const fold = 0.5 + 0.5 * Math.sin(angle * 14);
    const color = band
      ? velvetTone.clone().lerp(velvetShade, fold * 0.4)
      : shirtTone.clone().lerp(shirtShade, 0.12 + fold * 0.35 * r);
    return { p: p.toArray(), c: color, w: capeWeights(p) };
  });
  // White shirt in the V opening.
  surface(
    trimMaterial,
    14,
    10,
    (r, c) => {
      const t = r * V_CLOSE;
      const angle = lerp(-vEdge(t), vEdge(t), c);
      const p = capeAt(angle, t, 0.003);
      return { p: p.toArray(), c: collarTone.clone().lerp(collarShade, 0.3 * (1 - Math.abs(c - 0.5) * 2)), w: capeWeights(p) };
    },
    { wrap: false },
  );
  for (let i = 0; i < 2; i++) {
    const p = capeAt(0, 0.22 + i * 0.16, 0.006);
    blob(trimMaterial, p.toArray(), [0.004, 0.004, 0.002], { color: collarShade, w: capeWeights(p), rows: 6, columns: 10 });
  }
  // Purple velvet shawl lapels along both edges of the V, crossing where it closes.
  for (const side of [-1, 1]) {
    surface(
      trimMaterial,
      18,
      6,
      (r, c) => {
        const t = r * (V_CLOSE + 0.06);
        const width = lerp(0.62, 0.14, t / (V_CLOSE + 0.06));
        const edge = vEdge(t);
        const angle = side * (edge - 0.02 + (width + 0.02) * c);
        const p = capeAt(angle, t, 0.006 + 0.004 * Math.sin(Math.PI * c));
        return { p: p.toArray(), c: velvetTone.clone().lerp(velvetShade, 0.5 * c), w: capeWeights(p) };
      },
      { wrap: false, flip: side < 0 },
    );
  }
}
// The robe itself hangs straight from the chest (under the cape) to the ankles: no waist, barely flared.
const SKIRT_TOP = 1.3,
  SKIRT_HEM = 0.1;
function skirtPoint(angle, r) {
  const y = lerp(SKIRT_TOP, SKIRT_HEM, r);
  const width = lerp(0.205, 0.245, r),
    front = lerp(0.132, 0.17, r),
    back = lerp(0.128, 0.165, r);
  const c = superCos(angle, 2.6);
  return new Vector3(superSin(angle, 2.6) * width, y, (c >= 0 ? c * front : c * back) - 0.012);
}
/** Above the hips the robe moves with the body; below, it follows the legs at the front and hangs at the back. */
function skirtWeights(p, angle) {
  const depth = smoothstep(1.0 - p.y, 0, 0.22);
  const follow = depth * lerp(0.7, 1, smoothstep(Math.cos(angle), -0.4, 0.5));
  const left = smoothstep(p.x, -0.05, 0.05);
  const knee = smoothstep(0.56 - p.y, 0, 0.1);
  const leg = (side) => ({ [`${side}UpperLeg`]: 1 - knee, [`${side}LowerLeg`]: knee });
  const legs = mixWeights(leg('Right'), leg('Left'), left);
  return mixWeights(torsoWeights(p), legs, follow);
}
function makeSkirt() {
  const columns = 96;
  surface(shirtMaterial, 46, columns, (r, c) => {
    const angle = (c - 0.5) * TAU;
    const p = skirtPoint(angle, r);
    const fold = 0.5 + 0.5 * Math.sin(angle * 9 + (valueNoise(p.y * 3, angle * 2) - 0.5) * 1.5);
    // The robe closes down the front: a dark seam line.
    const seam = Math.abs(c - 0.5) < 0.6 / columns;
    const color = seam ? shirtShade.clone().multiplyScalar(0.55) : shirtTone.clone().lerp(shirtShade, 0.1 + fold * 0.22);
    return { p: p.toArray(), c: color, w: skirtWeights(p, angle) };
  });
}

// ---------------------------------------------------------------- Neck, arms, hands
function makeNeck() {
  tube(
    skinMaterial,
    [
      { p: [0, 1.42, -0.02], rx: 0.075, rz: 0.068, w: { Chest: 1 } },
      { p: [0, 1.49, -0.02], rx: 0.058, rz: 0.056, w: { Chest: 0.5, Neck: 0.5 } },
      { p: [0, 1.535, -0.016], rx: 0.053, rz: 0.054, w: { Neck: 1 } },
      { p: [0, 1.575, -0.01], rx: 0.052, rz: 0.054, w: { Neck: 0.5, Head: 0.5 } },
      { p: [0, 1.615, -0.004], rx: 0.048, rz: 0.05, w: { Head: 1 } },
    ],
    { columns: 24, segments: 5, color: neckTone },
  );
  blob(skinMaterial, [0, 1.528, 0.031], [0.008, 0.012, 0.0075], { color: neckTone, w: { Neck: 1 } });
}
function armColor(p, s) {
  // Tanned skin with fine arm hair, darker on the outer forearm.
  const hair = valueNoise(p.x * 1400 + p.z * 900, p.y * 500) * smoothstep(p.y, 1.2, 0.95);
  const outer = smoothstep(s * p.x, 0.24, 0.29);
  return armTone.clone().multiplyScalar(1 - 0.1 * hair * (0.4 + outer));
}
function makeArm(side, s) {
  const bone = (name) => `${side}${name}`;
  // Long, wide gown sleeve down to the wrist.
  tube(
    shirtMaterial,
    [
      { p: [s * 0.16, 1.458, -0.026], rx: 0.004, rz: 0.004, w: { [bone('Shoulder')]: 1 } },
      { p: [s * 0.175, 1.444, -0.026], rx: 0.04, rz: 0.044, w: { [bone('Shoulder')]: 0.6, [bone('UpperArm')]: 0.4 } },
      { p: [s * 0.196, 1.41, -0.027], rx: 0.066, rz: 0.07, w: { [bone('Shoulder')]: 0.2, [bone('UpperArm')]: 0.8 } },
      { p: [s * 0.207, 1.3, -0.033], rx: 0.064, rz: 0.068, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.224, 1.2, -0.042], rx: 0.06, rz: 0.064, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.236, 1.15, -0.046], rx: 0.061, rz: 0.065, w: { [bone('UpperArm')]: 0.5, [bone('LowerArm')]: 0.5 } },
      { p: [s * 0.244, 1.08, -0.042], rx: 0.064, rz: 0.068, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.252, 0.99, -0.032], rx: 0.068, rz: 0.072, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.257, 0.94, -0.027], rx: 0.07, rz: 0.074, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.258, 0.932, -0.026], rx: 0.034, rz: 0.038, w: { [bone('LowerArm')]: 1 } },
    ],
    { columns: 28, segments: 6, color: (u, v, p) => shirtColor(p, u > 0.93 ? 0.4 : 0) },
  );
  // Purple velvet band near the end of the sleeve.
  tube(
    trimMaterial,
    [
      { p: [s * 0.25, 1.015, -0.034], rx: 0.071, rz: 0.075, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.253, 0.985, -0.031], rx: 0.073, rz: 0.077, w: { [bone('LowerArm')]: 1 } },
    ],
    { columns: 28, segments: 2, color: velvetTone },
  );
  // White shirt cuff.
  tube(
    trimMaterial,
    [
      { p: [s * 0.256, 0.95, -0.027], rx: 0.031, rz: 0.035, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.26, 0.905, -0.022], rx: 0.031, rz: 0.035, w: { [bone('LowerArm')]: 0.8, [bone('Hand')]: 0.2 } },
      { p: [s * 0.261, 0.893, -0.021], rx: 0.028, rz: 0.032, w: { [bone('LowerArm')]: 0.6, [bone('Hand')]: 0.4 } },
    ],
    { columns: 20, segments: 3, color: (u) => collarTone.clone().lerp(collarShade, u > 0.8 ? 0.6 : 0) },
  );
  // The wrist below the cuff.
  tube(
    skinMaterial,
    [
      { p: [s * 0.258, 0.92, -0.025], rx: 0.026, rz: 0.03, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.262, 0.886, -0.02], rx: 0.027, rz: 0.032, w: { [bone('LowerArm')]: 0.5, [bone('Hand')]: 0.5 } },
      { p: [s * 0.264, 0.858, -0.016], rx: 0.022, rz: 0.036, w: { [bone('Hand')]: 1 } },
    ],
    { columns: 20, segments: 4, color: armTone },
  );
  makeHand(side, s);
}
function makeHand(side, s) {
  const hand = { [`${side}Hand`]: 1 };
  blob(skinMaterial, [s * 0.266, 0.836, HAND_Z + 0.002], [0.0175, 0.05, 0.042], { color: armTone, w: hand });
  const fingers = CARTOON
    ? FINGERS.filter(([name]) => name !== 'Ring').map(([name, z, length]) => [name, z * 1.25, length * 1.05])
    : FINGERS;
  for (const [name, z, length] of fingers) {
    const f1 = `${side}${name}1`,
      f2 = `${side}${name}2`;
    const zf = HAND_Z + z;
    // Knuckle on the back of the hand.
    blob(skinMaterial, [s * 0.2715, KNUCKLE_Y + 0.009, zf], [0.0055, 0.01, 0.0085], {
      color: armTone,
      w: { [`${side}Hand`]: 0.6, [f1]: 0.4 },
    });
    const curl = (t) => s * (0.268 - 0.007 * t * t);
    const nodes = [
      [0.012, 0.0098, { [`${side}Hand`]: 1 }],
      [0, 0.0098, { [`${side}Hand`]: 0.35, [f1]: 0.65 }],
      [0.25, 0.0094, { [f1]: 1 }],
      [0.5, 0.0088, { [f1]: 0.5, [f2]: 0.5 }],
      [0.75, 0.0082, { [f2]: 1 }],
      [0.96, 0.0072, { [f2]: 1 }],
      [1.0, 0.0001, { [f2]: 1 }],
    ].map(([t, r, w], i) => ({
      p: [curl(Math.max(0, t)), KNUCKLE_Y - (i === 0 ? -t : t * length), zf],
      rx: r,
      rz: r * 1.03,
      w,
    }));
    tube(skinMaterial, nodes, { columns: 10, segments: 4, forward: [s, 0, 0], color: armTone });
    // Nail on the back of the fingertip.
    blob(nailMaterial, [curl(0.9) + s * 0.0062, KNUCKLE_Y - length * 0.88, zf], [0.002, 0.0085, 0.0062], {
      color: CARTOON ? srgb(255, 226, 90) : srgb(222, 178, 164),
      w: { [f2]: 1 },
      rows: 6,
      columns: 10,
    });
  }
  const t1 = `${side}Thumb1`,
    t2 = `${side}Thumb2`;
  tube(
    skinMaterial,
    [
      { p: [s * 0.259, 0.872, -0.004], rx: 0.015, rz: 0.014, w: { [`${side}Hand`]: 1 } },
      { p: [s * 0.257, 0.862, 0.004], rx: 0.0135, rz: 0.013, w: { [`${side}Hand`]: 0.4, [t1]: 0.6 } },
      { p: [s * 0.253, 0.842, 0.019], rx: 0.0118, rz: 0.0115, w: { [t1]: 1 } },
      { p: [s * 0.25, 0.822, 0.03], rx: 0.0105, rz: 0.0102, w: { [t1]: 0.5, [t2]: 0.5 } },
      { p: [s * 0.248, 0.802, 0.037], rx: 0.0095, rz: 0.0092, w: { [t2]: 1 } },
      { p: [s * 0.247, 0.79, 0.04], rx: 0.0078, rz: 0.0076, w: { [t2]: 1 } },
      { p: [s * 0.247, 0.786, 0.041], rx: 0.0001, rz: 0.0001, w: { [t2]: 1 } },
    ],
    { columns: 10, segments: 4, forward: [s, 0, 0], color: armTone },
  );
  blob(nailMaterial, [s * 0.2475, 0.795, 0.0445], [0.0055, 0.008, 0.002], {
    rotation: [0.35, 0, 0],
    color: srgb(222, 178, 164),
    w: { [t2]: 1 },
    rows: 6,
    columns: 10,
  });
}

// ---------------------------------------------------------------- Gown (legs) and shoes
/** Pleated gown cloth painted into the leg atlas; v runs around the leg. */
function gownSharp(v) {
  const fold = 0.5 + 0.5 * Math.sin(v * TAU * 7);
  const k = 0.78 + 0.22 * fold;
  return gownSrgb.map((x) => clamp(Math.round(x * k), 0, 255));
}
const pelvisProfile = [
  [1.0, 0.163, 0.105, 0.1],
  [0.94, 0.165, 0.104, 0.105],
  [0.89, 0.16, 0.098, 0.106],
  [0.865, 0.135, 0.085, 0.095],
  [0.85, 0.08, 0.06, 0.068],
  [0.842, 0.03, 0.025, 0.03],
  [0.839, 0.002, 0.002, 0.002],
];
function legNodes(side, s) {
  const up = `${side}UpperLeg`,
    low = `${side}LowerLeg`,
    foot = `${side}Foot`;
  return [
    { p: [s * 0.086, 1.0, 0.0], rx: 0.074, rz: 0.08, w: { Hips: 0.7, [up]: 0.3 } },
    { p: [s * 0.09, 0.87, 0.004], rx: 0.082, rz: 0.085, w: { Hips: 0.15, [up]: 0.85 } },
    { p: [s * 0.094, 0.72, 0.008], rx: 0.075, rz: 0.077, w: { [up]: 1 } },
    { p: [s * 0.097, 0.57, 0.012], rx: 0.064, rz: 0.067, w: { [up]: 1 } },
    { p: [s * 0.097, 0.515, 0.013], rx: 0.062, rz: 0.065, w: { [up]: 0.5, [low]: 0.5 } },
    { p: [s * 0.098, 0.47, 0.011], rx: 0.061, rz: 0.064, w: { [low]: 1 } },
    { p: [s * 0.099, 0.33, 0.002], rx: 0.059, rz: 0.062, w: { [low]: 1 } },
    { p: [s * 0.1, 0.17, -0.008], rx: 0.057, rz: 0.061, w: { [low]: 1 } },
    { p: [s * 0.1, 0.075, -0.01], rx: 0.061, rz: 0.068, w: { [low]: 0.75, [foot]: 0.25 } },
  ];
}
function makeTrousers() {
  surface(seatMaterial, 24, 64, (r, c) => {
    const f = r * (pelvisProfile.length - 1);
    const i = Math.min(pelvisProfile.length - 2, Math.floor(f)),
      t = smoothstep(f - i, 0, 1);
    const [y0, w0, f0, k0] = pelvisProfile[i],
      [y1, w1, f1, k1] = pelvisProfile[i + 1];
    const angle = (c - 0.5) * TAU;
    const cs = superCos(angle, 2.3);
    const p = new Vector3(
      superSin(angle, 2.3) * lerp(w0, w1, t),
      lerp(y0, y1, t),
      (cs >= 0 ? cs * lerp(f0, f1, t) : cs * lerp(k0, k1, t)) - 0.004,
    );
    return { p: p.toArray(), c: shirtColor(p, 0.1), w: { Hips: 1 } };
  });
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    const nodes = legNodes(side, s);
    tube(camoMaterial, nodes, {
      columns: 40,
      segments: 7,
      color: (u) => white.clone().multiplyScalar(u > 0.97 ? 0.8 : 1),
      uv: (u, v) => legUv(s, u, v),
    });
    makeShoe(side, s);
  }
}
function makeShoe(side, s) {
  const foot = `${side}Foot`,
    toes = `${side}Toes`;
  const x = s * 0.101;
  const w = (z) =>
    z < 0.08 ? { [foot]: 1 } : z < 0.14 ? mixWeights({ [foot]: 1 }, { [toes]: 1 }, smoothstep(z, 0.08, 0.14)) : { [toes]: 1 };
  const shoeNodes = [
    [-0.092, 0.058, 0.004, 0.006],
    [-0.084, 0.062, 0.031, 0.042],
    [-0.062, 0.066, 0.045, 0.056],
    [-0.02, 0.068, 0.051, 0.061],
    [0.04, 0.06, 0.054, 0.052],
    [0.1, 0.047, 0.053, 0.037],
    [0.16, 0.04, 0.048, 0.03],
    [0.196, 0.036, 0.037, 0.025],
    [0.212, 0.035, 0.018, 0.017],
    [0.216, 0.035, 0.002, 0.002],
  ];
  tube(
    shoeMaterial,
    shoeNodes.map(([z, y, rx, ry]) => ({ p: [x, y, z], rx, rz: ry, w: w(z) })),
    {
      columns: 28,
      segments: 5,
      forward: [0, 1, 0],
      shape: 2.3,
      color: (u, v, p) => {
        const top = Math.max(0, Math.cos(v * TAU));
        return shoeTone.clone().multiplyScalar(0.9 + 0.22 * top ** 3 + valueNoise(p.x * 500, p.z * 500) * 0.05);
      },
    },
  );
  tube(
    trimMaterial,
    [
      [-0.096, 0.004],
      [-0.088, 0.046],
      [-0.03, 0.056],
      [0.05, 0.06],
      [0.135, 0.057],
      [0.19, 0.044],
      [0.219, 0.022],
      [0.223, 0.004],
    ].map(([z, rx]) => ({ p: [x, 0.013, z], rx: rx + 0.001, rz: 0.013, w: w(z) })),
    { columns: 28, segments: 5, forward: [0, 1, 0], shape: 5, color: soleTone },
  );

}

// ---------------------------------------------------------------- Assemble
makeHead();
makeNeck();
makeShirt();
makeCape();
makeSkirt();
makeArm('Left', 1);
makeArm('Right', -1);
makeTrousers();

const materials = [];
const merged = [];
for (const [material, geometries] of geometryByMaterial) {
  const geometry = mergeGeometries(geometries);
  if (!geometry) throw new Error(`Could not merge ${material.name}`);
  materials.push(material);
  merged.push(geometry);
}
const bodyGeometry = mergeGeometries(merged, true);
bodyGeometry.computeBoundingBox();
bodyGeometry.computeBoundingSphere();

const atlasImage = new (class AtlasCanvas {})();
const texture = new Texture();
texture.colorSpace = SRGBColorSpace;
texture.flipY = false;
texture.name = 'Driver face atlas';
faceMaterial.map = texture;
camoMaterial.map = texture;

const bones = boneLayout.map(([name]) => {
  const bone = new Bone();
  bone.name = name;
  return bone;
});
boneLayout.forEach(([name, parent, position], i) => {
  const world = new Vector3(...position);
  if (parent) {
    world.sub(boneWorld.get(parent));
    bones[boneIndex.get(parent)].add(bones[i]);
  }
  bones[i].position.copy(world);
});
const restPositions = bones.map((bone) => bone.position.clone());
const bone = (name) => bones[boneIndex.get(name)];
const model = new Group();
model.name = 'Driver';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Driver body';
model.add(bones[0], mesh);
model.updateMatrixWorld(true);
mesh.bind(new Skeleton(bones));

// ---------------------------------------------------------------- Posing helpers (used for the Ride clip)
function resetPose() {
  bones.forEach((b, i) => {
    b.position.copy(restPositions[i]);
    b.quaternion.identity();
  });
  model.updateMatrixWorld(true);
}
const worldPos = (object) => object.getWorldPosition(new Vector3());
const worldQuat = (object) => object.getWorldQuaternion(new Quaternion());
function setWorldQuat(b, q) {
  b.quaternion.copy(worldQuat(b.parent).invert().multiply(q));
  b.updateMatrixWorld(true);
}
function aimBone(b, from, to) {
  const origin = worldPos(b);
  const delta = new Quaternion().setFromUnitVectors(from.clone().sub(origin).normalize(), to.clone().sub(origin).normalize());
  setWorldQuat(b, delta.multiply(worldQuat(b)));
}
/** Analytic two-bone IK: bends upper/lower so `end` reaches `target`, with the middle joint toward `pole`. */
function twoBoneIK(upper, lower, end, target, pole) {
  model.updateMatrixWorld(true);
  const a = worldPos(upper),
    b = worldPos(lower),
    c = worldPos(end);
  const la = a.distanceTo(b),
    lb = b.distanceTo(c);
  const toTarget = target.clone().sub(a);
  const d = clamp(toTarget.length(), 0.01, (la + lb) * 0.999);
  const dir = toTarget.normalize();
  const cosA = clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1);
  const poleDir = pole.clone().sub(a);
  poleDir.sub(dir.clone().multiplyScalar(poleDir.dot(dir))).normalize();
  const joint = a
    .clone()
    .addScaledVector(dir, cosA * la)
    .addScaledVector(poleDir, Math.sqrt(1 - cosA * cosA) * la);
  aimBone(upper, b, joint);
  aimBone(lower, worldPos(end), target);
  return worldPos(end).distanceTo(target);
}
function basisQuat(f, p) {
  const t = f.clone().cross(p);
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(f, p, t),
  );
}
const eulerQ = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
function fingerCurl(rotate, side, s, amount1, amount2, thumb = 0) {
  for (const [name] of FINGERS) {
    rotate[`${side}${name}1`] = [0, 0, -s * amount1];
    rotate[`${side}${name}2`] = [0, 0, -s * amount2];
  }
  rotate[`${side}Thumb1`] = [thumb * 0.5, 0, -s * thumb * 0.3];
  rotate[`${side}Thumb2`] = [0, 0, -s * thumb * 0.5];
}
// Scooter contact points, matching the riding pose of assets/driver.glb (scooter space, metres).
const RIDE = {
  hips: new Vector3(0, 0.775, -0.205),
  ankle: (s) => new Vector3(s * 0.19, 0.418, 0.088),
  wrist: (s) => new Vector3(s * 0.272, 1.105, 0.345),
};
let rideReach = 0;
function ridePose(phase) {
  resetPose();
  const breath = Math.sin(phase);
  bone('Hips').position.copy(RIDE.hips).add(new Vector3(0, 0.002 * Math.sin(phase * 2), 0));
  bone('Hips').quaternion.copy(eulerQ(-0.04, 0, 0));
  bone('Spine').quaternion.copy(eulerQ(0.12 + 0.006 * breath, 0, 0));
  bone('Chest').quaternion.copy(eulerQ(0.12 - 0.006 * breath, 0, 0));
  bone('Neck').quaternion.copy(eulerQ(-0.09, 0, 0));
  bone('Head').quaternion.copy(eulerQ(-0.12 + 0.01 * Math.sin(phase * 0.5), 0.04 * Math.sin(phase * 0.5), 0));
  model.updateMatrixWorld(true);
  const quats = {};
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    rideReach = Math.max(
      rideReach,
      twoBoneIK(bone(`${side}UpperLeg`), bone(`${side}LowerLeg`), bone(`${side}Foot`), RIDE.ankle(s), new Vector3(s * 0.45, 0.9, 0.7)),
    );
    setWorldQuat(bone(`${side}Foot`), eulerQ(0, s * 0.1, 0));
    rideReach = Math.max(
      rideReach,
      twoBoneIK(bone(`${side}UpperArm`), bone(`${side}LowerArm`), bone(`${side}Hand`), RIDE.wrist(s), new Vector3(s * 0.7, 0.85, -0.25)),
    );
    // Palm down on the grip, fingers forward, then wrap the fingers around the bar.
    const f = new Vector3(s * 0.1, -0.22, 1).normalize();
    const p = new Vector3(-s * 0.25, -1, 0.15);
    p.sub(f.clone().multiplyScalar(p.dot(f))).normalize();
    const rest = basisQuat(new Vector3(0, -1, 0), new Vector3(-s, 0, 0));
    setWorldQuat(bone(`${side}Hand`), basisQuat(f, p).multiply(rest.invert()));
  }
  for (const b of bones) quats[b.name] = b.quaternion.clone();
  const move = { Hips: bone('Hips').position.clone().sub(restPositions[0]).toArray() };
  // Finger grip on top of the IK result.
  const rotate = {};
  fingerCurl(rotate, 'Left', 1, 1.05, 1.1, 0.9);
  fingerCurl(rotate, 'Right', -1, 1.05, 1.1, 0.9);
  for (const [name, e] of Object.entries(rotate)) quats[name] = eulerQ(...e);
  resetPose();
  return { quats, move };
}

// ---------------------------------------------------------------- Animations
function clip(name, duration, frames, pose) {
  const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * duration);
  const rotations = new Map(),
    positions = new Map();
  for (const t of times) {
    const { rotate = {}, quats = {}, move = {} } = pose((t / duration) * TAU);
    const all = { ...quats };
    for (const [b, euler] of Object.entries(rotate)) all[b] = eulerQ(...euler);
    for (const [b, q] of Object.entries(all)) {
      if (!rotations.has(b)) rotations.set(b, []);
      rotations.get(b).push(...q.toArray());
    }
    for (const [b, offset] of Object.entries(move)) {
      const rest = restPositions[boneIndex.get(b)];
      if (!positions.has(b)) positions.set(b, []);
      positions.get(b).push(rest.x + offset[0], rest.y + offset[1], rest.z + offset[2]);
    }
  }
  const tracks = [
    ...[...rotations].map(([b, values]) => new QuaternionKeyframeTrack(`${b}.quaternion`, times, values)),
    ...[...positions].map(([b, values]) => new VectorKeyframeTrack(`${b}.position`, times, values)),
  ];
  return new AnimationClip(name, duration, tracks);
}
const walk = clip('Walk', 1.05, 32, (phase) => {
  const rotate = {},
    sinP = Math.sin(phase);
  for (const [side, s, offset] of [
    ['Left', 1, 0],
    ['Right', -1, Math.PI],
  ]) {
    const p = phase + offset;
    const hip = -0.42 * Math.sin(p);
    const knee = 0.06 + 0.8 * Math.max(0, Math.cos(p + 0.35)) ** 2 + 0.1 * Math.max(0, Math.sin(p - 0.4)) ** 4;
    const ankle = -(hip + knee) * 0.55 + 0.22 * Math.max(0, Math.sin(p + 2.4)) ** 3;
    rotate[`${side}UpperLeg`] = [hip, 0, 0];
    rotate[`${side}LowerLeg`] = [knee, 0, 0];
    rotate[`${side}Foot`] = [ankle, 0, 0];
    rotate[`${side}Toes`] = [-0.25 * Math.max(0, Math.sin(p + 2.0)) ** 2, 0, 0];
    rotate[`${side}UpperArm`] = [0.34 * Math.sin(p), 0, s * 0.05];
    rotate[`${side}LowerArm`] = [-0.2 - 0.2 * Math.max(0, -Math.sin(p)), 0, 0];
    rotate[`${side}Hand`] = [-0.05, 0, 0];
    rotate[`${side}Shoulder`] = [0, 0.04 * Math.sin(p) * s, 0];
    fingerCurl(rotate, side, s, 0.25, 0.3, 0.2);
  }
  rotate.Hips = [0.02, 0.1 * sinP, 0.03 * Math.cos(phase * 2)];
  rotate.Spine = [0.02, -0.055 * sinP, -0.015 * Math.cos(phase * 2)];
  rotate.Chest = [0.02, -0.055 * sinP, 0];
  rotate.Neck = [-0.02, 0.02 * sinP, 0];
  rotate.Head = [-0.02, 0.03 * sinP, 0];
  return { rotate, move: { Hips: [0, 0.024 * Math.cos(phase * 2) - 0.012, 0] } };
});
const idle = clip('Idle', 4, 32, (phase) => {
  const breath = Math.sin(phase * 2);
  const rotate = {
    Hips: [0, 0.015 * Math.sin(phase), 0.008 * Math.sin(phase)],
    Spine: [0.01 * breath, 0, -0.006 * Math.sin(phase)],
    Chest: [-0.012 * breath, 0, 0],
    Neck: [0.01 * breath, 0.05 * Math.sin(phase), 0],
    Head: [0.02 + 0.01 * Math.sin(phase * 3), 0.08 * Math.sin(phase), 0.015 * Math.sin(phase)],
  };
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    rotate[`${side}Shoulder`] = [0, 0, s * 0.012 * breath];
    rotate[`${side}UpperArm`] = [0.02 * Math.sin(phase + s), 0, s * 0.03];
    rotate[`${side}LowerArm`] = [-0.12 - 0.02 * breath, 0, 0];
    rotate[`${side}Hand`] = [-0.06, 0, 0];
    fingerCurl(rotate, side, s, 0.25 + 0.03 * breath, 0.3, 0.2);
  }
  return { rotate, move: { Hips: [0, 0.003 * breath, 0] } };
});
const ride = clip('Ride', 2, 16, ridePose);
console.log(`Ride pose: worst IK reach error ${(rideReach * 1000).toFixed(1)} mm`);

// ---------------------------------------------------------------- Export
// GLTFExporter encodes textures through a canvas. In Node we hand it the PNG we already encoded.
globalThis.FileReader ??= class FileReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
globalThis.OffscreenCanvas = class OffscreenCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    return {
      translate() {},
      scale() {},
      drawImage: (image) => (this.png = image.png),
      putImageData() {
        throw new Error('Unexpected raw texture');
      },
    };
  }
  async convertToBlob({ type }) {
    if (type !== 'image/png') throw new Error(`Unexpected ${type}`);
    return new Blob([this.png], { type });
  }
};
Object.setPrototypeOf(atlasImage, OffscreenCanvas.prototype);
Object.assign(atlasImage, { width: ATLAS_W, height: ATLAS_H, png: atlasPng });
texture.image = atlasImage;

const binary = await new GLTFExporter().parseAsync(model, { binary: true, animations: [idle, walk, ride] });
const glb = Buffer.from(binary);
await writeFile(new URL(CARTOON ? '../assets/patrik-cartoon.glb' : '../assets/patrik.glb', import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `Patrik GLB written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(3)} m, clips: Idle, Walk, Ride).`,
);
