// Builds assets/mayor.glb: a rigged, full-body model of the mayoral candidate from his election poster
// (pictures/mayor.png). It is derived from tools/build-neighbor.mjs: the head is sculpted procedurally and
// carries a face texture projected from the poster photo, fitted to facial landmarks with a yaw/pitch-aware
// camera. He wears a navy blazer over a white shirt with navy trim, dark trousers and black shoes.
// The body is one SkinnedMesh bound to the neighbour's humanoid skeleton and ships with Idle and Walk clips.
// With --cartoon it writes assets/mayor-cartoon.glb for the cartoon theme.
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

const photo = decodePng(await readFile(new URL('../pictures/mayor.png', import.meta.url)));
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

// ---------------------------------------------------------------- Skeleton (bind pose, metres, +Z forward)
// Person's left is +X. Bones carry no rest rotation, so animation rotations act in model axes.
const boneLayout = [
  ['Hips', null, [0, 0.96, 0]],
  ['Spine', 'Hips', [0, 1.08, -0.005]],
  ['Chest', 'Spine', [0, 1.26, -0.01]],
  ['Neck', 'Chest', [0, 1.47, -0.008]],
  ['Head', 'Neck', [0, 1.565, 0.0]],
  ['HeadEnd', 'Head', [0, 1.78, 0.01]],
];
for (const [side, s] of [
  ['Left', 1],
  ['Right', -1],
]) {
  boneLayout.push(
    [`${side}Shoulder`, 'Chest', [s * 0.04, 1.43, -0.012]],
    [`${side}UpperArm`, `${side}Shoulder`, [s * 0.185, 1.412, -0.016]],
    [`${side}LowerArm`, `${side}UpperArm`, [s * 0.243, 1.13, -0.036]],
    [`${side}Hand`, `${side}LowerArm`, [s * 0.272, 0.872, -0.008]],
    [`${side}HandEnd`, `${side}Hand`, [s * 0.276, 0.7, 0.002]],
    [`${side}UpperLeg`, 'Hips', [s * 0.095, 0.92, 0.0]],
    [`${side}LowerLeg`, `${side}UpperLeg`, [s * 0.1, 0.505, 0.012]],
    [`${side}Foot`, `${side}LowerLeg`, [s * 0.105, 0.088, -0.014]],
    [`${side}Toes`, `${side}Foot`, [s * 0.108, 0.028, 0.12]],
    [`${side}ToesEnd`, `${side}Toes`, [s * 0.108, 0.025, 0.205]],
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
function tube(material, nodes, { columns = 24, segments = 6, forward = [0, 0, 1], shape = 2, color, roll = 0 } = {}) {
  const curve = new CatmullRomCurve3(
    nodes.map((n) => new Vector3(...n.p)),
    false,
    'catmullrom',
    0.5,
  );
  const rows = (nodes.length - 1) * segments;
  const fwd = new Vector3(...forward).normalize();
  return surface(material, rows, columns, (u, v) => {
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
    const c = typeof color === 'function' ? color(u, v, p) : color;
    return { p: p.toArray(), c, w: mixWeights(a.w, b.w, t) };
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
const faceMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', roughness: 0.72 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.3 });
const skinMaterial = new MeshStandardMaterial({ name: 'Skin', vertexColors: true, roughness: 0.68, side: DoubleSide });
const fleeceMaterial = new MeshStandardMaterial({
  name: 'Maroon fleece pullover',
  vertexColors: true,
  roughness: 0.98,
  side: DoubleSide,
});
const trouserMaterial = new MeshStandardMaterial({
  name: 'Charcoal trousers',
  vertexColors: true,
  roughness: 0.9,
  side: DoubleSide,
});
const shoeMaterial = new MeshStandardMaterial({ name: 'Brown leather shoes', vertexColors: true, roughness: 0.5 });
const trimMaterial = new MeshStandardMaterial({ name: 'Piping, zipper and soles', vertexColors: true, roughness: 0.65 });
const metalMaterial = new MeshStandardMaterial({
  name: 'Zipper pull',
  vertexColors: true,
  roughness: 0.3,
  metalness: 0.85,
});
faceMaterial.vertexColors = true; // white vertex colours keep one attribute layout for every primitive

// ---------------------------------------------------------------- Colours (sampled from the photo)
const fleeceTone = srgb(30, 36, 58);
const fleeceShade = srgb(22, 26, 44);
const shirtTone = srgb(240, 242, 246);
const trimTone = srgb(36, 52, 104);
const pipingTone = srgb(178, 170, 168);
const zipperTone = srgb(34, 22, 24);
const buttonTone = srgb(92, 28, 32);
const trouserTone = srgb(40, 44, 56);
const shoeTone = srgb(26, 24, 24);
const soleTone = srgb(30, 27, 25);
const metalTone = srgb(206, 206, 210);
const white = new Color(1, 1, 1);

// ---------------------------------------------------------------- Head
const HEAD_ORIGIN = new Vector3(0, 1.625, 0.016);
// Horizontal head sections from under the chin to the crown: height, half-width, back, front.

// ---------------------------------------------------------------- Cartoon mode (--cartoon)
// Writes assets/neighbor-cartoon.glb: the same rig and clips with a yellow cartoon head (big eyes,
// muzzle, sausage nose), yellow skin and three-fingered hands, for the cartoon theme.
const CARTOON = process.argv.includes('--cartoon');
const CARTOON_YELLOW = [255, 214, 26];
const CARTOON_MALE = true;
const CARTOON_EYE = 0.026;
function cartoonRelief(x, y) {
  let r = 0;
  r += (CARTOON_MALE ? 0.024 : 0.015) * gauss2(x, y + 0.05, CARTOON_MALE ? 0.05 : 0.04, 0.032);
  if (CARTOON_MALE) r += 0.012 * gauss2(x, y + 0.075, 0.035, 0.02);
  r += (CARTOON_MALE ? 0.03 : 0.022) * gauss2(x, y - 0.004, 0.0115, 0.013);
  return r;
}
function cartoonHeadColor(angle, y, local) {
  let color = [...CARTOON_YELLOW];
  const front = Math.cos(angle);
  const muzzle = (local.x / 0.056) ** 2 + ((y + 0.052) / 0.036) ** 2;
  if (CARTOON_MALE && front > 0.2 && muzzle < 1) color = [214, 188, 128];
  const smileY = -0.05 + 0.012 * (local.x / 0.03) ** 2;
  if (front > 0.5 && Math.abs(local.x) < 0.03 && Math.abs(y - smileY) < 0.0028) color = [92, 46, 38];
  if (y > hairline(angle)) color = valueNoise(angle * 3 + y * 20, 1) > 0.55 ? [64, 48, 38] : [50, 38, 30];
  return color;
}
const profile = [
  [-0.118, 0.004, -0.03, 0.04],
  [-0.112, 0.022, -0.04, 0.06],
  [-0.104, 0.036, -0.05, 0.07],
  [-0.095, 0.049, -0.058, 0.075],
  [-0.08, 0.062, -0.068, 0.078],
  [-0.06, 0.071, -0.077, 0.08],
  [-0.035, 0.077, -0.085, 0.083],
  [-0.01, 0.08, -0.091, 0.086],
  [0.015, 0.081, -0.095, 0.087],
  [0.04, 0.081, -0.098, 0.086],
  [0.065, 0.079, -0.099, 0.086],
  [0.09, 0.074, -0.096, 0.084],
  [0.11, 0.065, -0.087, 0.077],
  [0.128, 0.051, -0.071, 0.063],
  [0.141, 0.032, -0.047, 0.042],
  [0.149, 0.012, -0.018, 0.016],
  [0.152, 0.002, -0.003, 0.002],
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
  eye: [0.031, 0.022],
  brow: [0.033, 0.04],
  bridge: [0, 0.026],
  tip: [0, -0.013],
  wing: [0.018, -0.018],
  cheek: [0.05, -0.012],
  mouth: [0, -0.05],
  chin: [0, -0.098],
};
function faceRelief(x, y) {
  if (CARTOON) return cartoonRelief(x, y);
  const side = Math.abs(x);
  let r = 0;
  // Broad nose: ridge from bridge to tip, a bulbous tip and fleshy wings.
  const ridgeT = clamp((L.bridge[1] - y) / (L.bridge[1] - L.tip[1]), 0, 1);
  const overshoot = y > L.bridge[1] ? (y - L.bridge[1]) / 0.008 : y < L.tip[1] ? (L.tip[1] - y) / 0.011 : 0;
  r += (0.006 + 0.01 * ridgeT ** 1.4) * gaussian(x, 0.0105 + 0.007 * ridgeT) * Math.exp(-(overshoot ** 2));
  // The tip rounds off slowly underneath so the nose blends into the upper lip.
  const tipY = y - L.tip[1] - 0.001;
  r += 0.0105 * gauss2(x, tipY, 0.0165, tipY < 0 ? 0.02 : 0.015);
  r += 0.0085 * gauss2(side - L.wing[0], y - L.wing[1], 0.0105, 0.0115);
  r += 0.0085 * gauss2(x, y - (L.tip[1] - 0.019), 0.022, 0.012); // upper lip and philtrum
  // Eyes: sockets, heavy lids and a soft brow ridge.
  r -= 0.0075 * gauss2(side - L.eye[0], y - L.eye[1], 0.019, 0.0115);
  r += 0.0026 * gauss2(side - L.eye[0], y - L.eye[1] - 0.001, 0.0115, 0.0055);
  r += 0.0045 * gauss2(side - L.brow[0], y - L.brow[1], 0.024, 0.009);
  // Full cheeks and jowls.
  r += 0.0105 * gauss2(side - L.cheek[0], y - L.cheek[1], 0.026, 0.024);
  r += 0.006 * gauss2(side - 0.048, y - (L.mouth[1] - 0.02), 0.022, 0.02);
  // Mouth and chin.
  r += 0.0075 * gauss2(x, y - (L.mouth[1] - 0.004), 0.036, 0.03); // muzzle
  r += 0.0068 * gauss2(x, y - (L.mouth[1] + 0.003), 0.024, 0.0105);
  r -= 0.0022 * gauss2(x, y - L.mouth[1], 0.022, 0.0026);
  r -= 0.002 * gauss2(x, y - (L.mouth[1] - 0.017), 0.02, 0.005);
  r += 0.009 * gauss2(x, y - (L.chin[1] + 0.017), 0.026, 0.018);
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
  [[-L.eye[0], L.eye[1]], [474, 157]],
  [[L.eye[0], L.eye[1]], [524, 157]],
  [[L.tip[0], L.tip[1]], [501, 190]],
  [[0, L.mouth[1]], [500, 217]],
  [[-0.026, L.mouth[1] + 0.001], [481, 219]],
  [[0.026, L.mouth[1] + 0.001], [520, 217]],
  [[0, L.chin[1]], [502, 252]],
];
const markPoints = photoMarks.map(([[x, y]]) => new Vector3(x, y, faceZ(x, y)));
function solveLinear(A, b) {
  // Gaussian elimination for the small normal equations.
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
    // px = tx + a X - b Y ; py = ty - b X - a Y   (similarity: scale + roll)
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

// Face area of the photo (skin only: no hair, background or collar), in photo pixels.
const faceOutline = [
  [500, 93],
  [530, 101],
  [538, 125],
  [545, 152],
  [549, 185],
  [545, 215],
  [535, 238],
  [520, 252],
  [503, 257],
  [485, 254],
  [466, 245],
  [450, 228],
  [440, 205],
  [441, 180],
  [445, 152],
  [449, 125],
  [454, 100],
];
function outlineDistance(px, py) {
  // Signed distance: positive inside the polygon.
  let inside = false,
    best = Infinity;
  for (let i = 0, j = faceOutline.length - 1; i < faceOutline.length; j = i++) {
    const [xi, yi] = faceOutline[i],
      [xj, yj] = faceOutline[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    const dx = xj - xi,
      dy = yj - yi;
    const t = clamp(((px - xi) * dx + (py - yi) * dy) / (dx * dx + dy * dy), 0, 1);
    best = Math.min(best, Math.hypot(px - (xi + t * dx), py - (yi + t * dy)));
  }
  return inside ? best : -best;
}
// Hairline height (head space) around the head; angle 0 faces forward.
function hairline(angle) {
  const a = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
  const front = 0.1 + 0.004 * Math.cos(angle * 3);
  if (a < 0.7) return front - 0.004 * smoothstep(a, 0.3, 0.7);
  if (a < 1.2) return lerp(front - 0.004, 0.03, smoothstep(a, 0.7, 1.2));
  if (a < 1.75) return lerp(0.03, 0.018, smoothstep(a, 1.2, 1.75)) - 0.012 * gaussian(a - 1.3, 0.08);
  return lerp(0.018, -0.072, smoothstep(a, 1.75, 2.55));
}

// --- Texture atlas: head in the top 1024×768 (cylindrical), chest badge strip underneath.
const ATLAS_W = 1024,
  ATLAS_H = 1024,
  HEAD_ROWS = 768;
const atlas = new Uint8Array(ATLAS_W * ATLAS_H * 4);
function correctSkin([r, g, b], px = 0, py = 0) {
  // The photo is lit by a cool screen; warm it slightly toward the rest of the body.
  // Soften the darkest nostril shadow, the engine adds its own shading under the nose.
  const lift = 0;
  const k = (c) => c + (255 - c) * lift * (1 - c / 255) * 0.9;
  return [k(r) * 1.05 + 4, k(g) + 2, k(b) * 0.93];
}
// Masked blur of the face: lets plain skin around the face pick up the photo's local tone.
const BLUR_R = 18;
const blurMask = new Float32Array(photo.width * photo.height);
const blurColor = new Float32Array(photo.width * photo.height * 3);
const lit = [];
for (let py = 0; py < photo.height; py++) {
  for (let px = 0; px < photo.width; px++) {
    const m = smoothstep(outlineDistance(px, py), 2, 10);
    const i = py * photo.width + px;
    if (m <= 0) continue;
    const c = correctSkin(samplePhoto(px, py), px, py);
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
          const at = (j) => ((horizontal ? line * width + j : j * width + line) * channels + k);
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
// Typical lit skin tone: the brighter 60 % of the face pixels.
lit.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
const litSkin = lit.slice(Math.floor(lit.length * 0.4));
const skinSrgb = CARTOON
  ? CARTOON_YELLOW
  : [0, 1, 2].map((k) => litSkin.reduce((sum, c) => sum + c[k], 0) / litSkin.length);
const skinColor = (dr = 0, dg = 0, db = 0) => srgb(skinSrgb[0] + dr, skinSrgb[1] + dg, skinSrgb[2] + db);
const earTone = skinColor(-10, -14, -9);
const neckTone = skinColor(-12, -14, -12);
const handTone = skinColor(-2, -8, -12);
console.log(`Skin tone from photo: rgb(${skinSrgb.map(Math.round).join(', ')})`);
for (let row = 0; row < HEAD_ROWS; row++) {
  const v = (row + 0.5) / HEAD_ROWS;
  const y = lerp(HEAD_TOP, HEAD_BOTTOM, v);
  for (let col = 0; col < ATLAS_W; col++) {
    const u = (col + 0.5) / ATLAS_W;
    const angle = (u - 0.5) * TAU;
    const local = headLocal(angle, y);
    const normal = headNormal(angle, y);
    const facing = normal.dot(photoView);
    if (CARTOON) {
      atlas.set([...cartoonHeadColor(angle, y, local).map((c) => clamp(Math.round(c), 0, 255)), 255], (row * ATLAS_W + col) * 4);
      continue;
    }
    // Surfaces facing down (under the nose and chin) would smear a thin band of the photo.
    const downward = smoothstep(-normal.y, 0.3, 0.65);
    // Synthetic skin with gentle mottling; ruddier cheeks and ears.
    const mottling = (valueNoise(u * 180, v * 90) - 0.5) * 10;
    const ruddy = 14 * gaussian(Math.abs(Math.abs(angle) - 1.4), 0.35) * gaussian(y + 0.005, 0.04);
    let color = [skinSrgb[0] + mottling + ruddy, skinSrgb[1] + mottling * 0.8 - ruddy * 0.6, skinSrgb[2] + mottling * 0.8 - ruddy * 0.4];
    // Photo face, faded out at its outline, the top edge of the picture and at grazing angles.
    const [px, py] = toPhoto(local);
    const inside = outlineDistance(px, py);
    let photoWeight = smoothstep(facing, 0.28, 0.55) * smoothstep(inside, 0, 9) * (1 - 0.85 * downward);
    const around = facing > 0.05 ? blurredSkin(px, Math.max(py, 4)) : null;
    if (around) {
      const k = around.coverage * smoothstep(facing, 0.05, 0.35) * (1 - smoothstep(-py, 10, 70));
      // Downward-facing skin takes the plain lit tone; the renderer adds the shadow.
      const tone = around.color.map((c, i) => lerp(c, skinSrgb[i] * 0.97, downward));
      color = color.map((c, i) => lerp(c, tone[i] + mottling * 0.5, k));
    }
    if (photoWeight > 0 || (py < 8 && inside > -20 && facing > 0.2)) {
      let sample = correctSkin(samplePhoto(px, Math.max(py, 5)), px, Math.max(py, 5));
      // Under the nose the photo only has deep shadow: repaint it as skin with two small nostrils.
      const nose = 0;
      if (nose > 0.01) {
        const nostril = Math.max(gauss2(px - 344, py - 124, 7, 3.6), gauss2(px - 379, py - 121, 7, 3.6));
        const soft = skinSrgb.map((c) => c * (0.97 - 0.5 * nostril));
        sample = sample.map((c, i) => lerp(c, soft[i], Math.max(nose, nostril * 0.85)));
      }
      // Above the picture we extend its top rows upward, easing into plain skin.
      const above = smoothstep(-py, -6, 55);
      const extended = sample.map((c, i) => lerp(c, skinSrgb[i] + mottling, above));
      const weight = py < 8 ? smoothstep(facing, 0.28, 0.55) * smoothstep(inside, -10, 9) : photoWeight;
      color = color.map((c, i) => lerp(c, extended[i], weight));
    }
    // Short dark brown hair.
    const line = hairline(angle) + (valueNoise(angle * 40, 3) - 0.5) * 0.008 + (valueNoise(angle * 260, y * 90) - 0.5) * 0.012;
    const coverage = smoothstep(y - line, -0.006, 0.016) * (0.84 + 0.16 * smoothstep(y - line, 0.01, 0.04));
    if (coverage > 0) {
      const streak = valueNoise(angle * 160, y * 55) * 0.6 + valueNoise(angle * 420, y * 140) * 0.4;
      const hair = [lerp(42, 78, streak), lerp(34, 62, streak), lerp(28, 52, streak)];
      const density = coverage * (0.82 + 0.18 * valueNoise(angle * 300, y * 300));
      color = color.map((c, i) => lerp(c, hair[i], density));
    }
    const o = (row * ATLAS_W + col) * 4;
    atlas[o] = clamp(Math.round(color[0]), 0, 255);
    atlas[o + 1] = clamp(Math.round(color[1]), 0, 255);
    atlas[o + 2] = clamp(Math.round(color[2]), 0, 255);
    atlas[o + 3] = 255;
  }
}
// Chest badge, copied from the photo (with a little fleece around it).
const BADGE = { x0: 210, y0: 417, x1: 294, y1: 449, w: 384, h: 128 };
for (let row = 0; row < ATLAS_H - HEAD_ROWS; row++) {
  for (let col = 0; col < ATLAS_W; col++) {
    const o = ((HEAD_ROWS + row) * ATLAS_W + col) * 4;
    let color = [30, 36, 56];
    if (false) {
      const px = lerp(BADGE.x0, BADGE.x1, (col + 0.5) / BADGE.w);
      const py = lerp(BADGE.y0, BADGE.y1, (row + 0.5) / BADGE.h);
      color = samplePhoto(px, py).map((c) => c * 1.25);
    }
    atlas[o] = clamp(Math.round(color[0]), 0, 255);
    atlas[o + 1] = clamp(Math.round(color[1]), 0, 255);
    atlas[o + 2] = clamp(Math.round(color[2]), 0, 255);
    atlas[o + 3] = 255;
  }
}
const atlasPng = encodePng(ATLAS_W, ATLAS_H, atlas);

function headToWorld(local) {
  return local.clone().add(HEAD_ORIGIN);
}
function makeHead() {
  const headWeights = { Head: 1 };
  if (CARTOON) {
    // Big round eyeballs with black pupils.
    for (const s of [-1, 1]) {
      const y = 0.03;
      const [width, , frontZ] = headSection(y);
      const x = s * 0.029;
      const z = frontZ * Math.max(0, 1 - (x / width) ** 2) ** 0.31 + 0.004;
      const eye = HEAD_ORIGIN.clone().add(new Vector3(x, y, z));
      const r = CARTOON_EYE;
      blob(eyeMaterial, eye.toArray(), [r, r * 1.16, r * 0.82], { color: srgb(255, 255, 255), w: headWeights });
      blob(eyeMaterial, eye.clone().add(new Vector3(-s * 0.003, -0.001, r * 0.77)).toArray(), [0.0055, 0.0065, 0.003], {
        color: srgb(15, 15, 18),
        w: headWeights,
        rows: 8,
        columns: 12,
      });
      if (!CARTOON_MALE) {
        // Three lashes on the outer edge of each eye.
        for (let k = 0; k < 3; k++) {
          const a = 0.5 + k * 0.32;
          const root = eye.clone().add(new Vector3(s * Math.cos(a) * r * 0.9, Math.sin(a) * r * 1.1, r * 0.35));
          const tip = root.clone().add(new Vector3(s * Math.cos(a) * 0.012, Math.sin(a) * 0.012, 0.002));
          blob(eyeMaterial, root.clone().lerp(tip, 0.5).toArray(), [0.0022, 0.0062, 0.0022], {
            rotation: [0, 0, -s * (Math.PI / 2 - a)],
            color: srgb(20, 18, 20),
            w: headWeights,
            rows: 5,
            columns: 8,
          });
        }
      }
    }
  }
  // Skull and face, sharing the cylindrical UV layout of the atlas.
  surface(faceMaterial, 100, 136, (r, c) => {
    const y = lerp(HEAD_BOTTOM, HEAD_TOP, r);
    const angle = (c - 0.5) * TAU;
    const p = headToWorld(headLocal(angle, y));
    const v = ((HEAD_TOP - y) / (HEAD_TOP - HEAD_BOTTOM)) * (HEAD_ROWS / ATLAS_H);
    return { p: p.toArray(), c: white, uv: [c, v], w: headWeights };
  });
  // Ears: a lens-shaped shell with a thick rim, a hollow bowl and a fleshy lobe.
  for (const s of [-1, 1]) {
    const earY = -0.006;
    const [width] = headSection(earY);
    const base = HEAD_ORIGIN.clone().add(new Vector3(s * (width - 0.004), earY, -0.014));
    const q = new Quaternion().setFromEuler(new Euler(-0.2, -s * 0.32, s * 0.06));
    const outline = (theta) => {
      // Taller than wide, narrowing into the lobe at the bottom.
      const lobe = smoothstep(-Math.cos(theta), 0.3, 1);
      return [0.019 * (1 - 0.25 * lobe), 0.034];
    };
    surface(skinMaterial, 24, 36, (t, c) => {
      const theta = c * TAU;
      const front = t < 0.5;
      const r = front ? t * 2 : (1 - t) * 2;
      const [rz, ry] = outline(theta);
      // The helix rim is strong around the top and back, and fades where the ear meets the cheek.
      const helix = 0.3 + 0.7 * smoothstep(-Math.sin(theta), -0.5, 0.4);
      const rim = smoothstep(r, 0.62, 0.9) * (1 - smoothstep(r, 0.93, 1)) * helix;
      const bowl = gaussian(r, 0.45);
      const antihelix = 0.0025 * gaussian(r - 0.6, 0.1) * smoothstep(Math.cos(theta), -0.6, 0.2);
      const thickness = front ? 0.005 + 0.008 * rim + antihelix - 0.004 * bowl + 0.002 * (1 - r) : -0.0015;
      const local = new Vector3(s * thickness, -Math.cos(theta) * ry * r, Math.sin(theta) * rz * r * s);
      const p = local.applyQuaternion(q).add(base);
      const color = earTone.clone().lerp(srgb(140, 96, 96), front ? 0.55 * bowl * (1 - rim) : 0);
      return { p: p.toArray(), c: color, w: headWeights };
    });
  }
}

// ---------------------------------------------------------------- Torso, collar and details
// Torso sections: height, half-width, front depth, back depth.
const torsoProfile = [
  [0.885, 0.178, 0.118, 0.112],
  [0.92, 0.18, 0.128, 0.112],
  [1.0, 0.182, 0.145, 0.11],
  [1.08, 0.18, 0.152, 0.108],
  [1.16, 0.175, 0.146, 0.11],
  [1.24, 0.173, 0.134, 0.116],
  [1.32, 0.182, 0.124, 0.118],
  [1.38, 0.198, 0.11, 0.112],
  [1.415, 0.19, 0.096, 0.1],
  [1.45, 0.146, 0.081, 0.085],
  [1.475, 0.098, 0.069, 0.072],
  [1.495, 0.07, 0.063, 0.066],
];
function torsoSection(y) {
  let i = torsoProfile.findIndex((row) => row[0] >= y);
  if (i < 1) i = i === 0 ? 1 : torsoProfile.length - 1;
  const a = torsoProfile[i - 1],
    b = torsoProfile[i];
  const t = smoothstep(y, a[0], b[0]);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
const TORSO_SHAPE = 2.5;
function torsoPoint(angle, y) {
  const [w, f, k] = torsoSection(y);
  const c = superCos(angle, TORSO_SHAPE);
  return new Vector3(superSin(angle, TORSO_SHAPE) * w, y, c >= 0 ? c * f : c * k);
}
/** Point on the front of the torso at a given x, pushed out by `lift`. */
function torsoFront(x, y, lift = 0) {
  let lo = -Math.PI / 2,
    hi = Math.PI / 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (torsoPoint(mid, y).x < x) lo = mid;
    else hi = mid;
  }
  const a = (lo + hi) / 2;
  const p = torsoPoint(a, y);
  const n = torsoPoint(a + 0.01, y).sub(torsoPoint(a - 0.01, y)).cross(new Vector3(0, 1, 0)).normalize();
  return p.addScaledVector(n, lift);
}
function torsoWeights(p) {
  const y = p.y;
  let w;
  if (y < 0.98) w = { Hips: 1 };
  else if (y < 1.1) w = mixWeights({ Hips: 1 }, { Spine: 1 }, smoothstep(y, 0.98, 1.1));
  else if (y < 1.25) w = mixWeights({ Spine: 1 }, { Chest: 1 }, smoothstep(y, 1.1, 1.25));
  else w = { Chest: 1 };
  const shoulder = smoothstep(Math.abs(p.x), 0.11, 0.175) * smoothstep(y, 1.3, 1.4) * 0.6;
  if (shoulder > 0) w = mixWeights(w, { [p.x > 0 ? 'LeftShoulder' : 'RightShoulder']: 1 }, shoulder);
  const neck = smoothstep(y, 1.47, 1.5) * 0.3;
  if (neck > 0) w = mixWeights(w, { Neck: 1 }, neck);
  return w;
}
// The blazer stands open over the shirt in a V from the collar to the button.
const shirtOpening = (y) => (y > 1.1 ? lerp(0.008, 0.074, smoothstep(y, 1.1, 1.46)) : 0);
function fleeceColor(p, extra = 0) {
  const n = valueNoise(p.x * 160 + p.z * 90, p.y * 160) * 0.06 + valueNoise(p.x * 900, p.y * 900 + p.z * 700) * 0.05;
  const blazer = fleeceTone.clone().lerp(fleeceShade, clamp(0.35 - n * 3 + extra, 0, 1));
  // Only the front shows the shirt; fade at the sides so the edge stays smooth.
  const frontness = smoothstep(p.z, 0.0, 0.045);
  if (frontness <= 0) return blazer;
  const open = shirtOpening(p.y) * frontness;
  const x = Math.abs(p.x);
  // White shirt with a navy-trimmed placket and small buttons, inside dark lapels.
  const placket = Math.abs(p.x - 0.004) < 0.0045;
  const button = Math.abs(p.x - 0.004) < 0.004 && Math.abs(((p.y - 1.15) / 0.075) % 1) < 0.08;
  const shirt = button || placket ? trimTone.clone() : shirtTone.clone();
  const lapel = fleeceShade.clone().multiplyScalar(0.85);
  const outside = open > 0 ? lapel.lerp(blazer, smoothstep(x, open + 0.028, open + 0.036)) : blazer;
  return shirt.lerp(outside, smoothstep(x, open - 0.003, open + 0.003));
}
function makeTorso() {
  const bottom = torsoProfile[0][0],
    top = torsoProfile[torsoProfile.length - 1][0];
  surface(fleeceMaterial, 110, 160, (r, c) => {
    const y = lerp(bottom, top, r);
    const p = torsoPoint((c - 0.5) * TAU, y);
    // Ribbed hem band.
    const hem = 0;
    return { p: p.toArray(), c: fleeceColor(p, hem), w: torsoWeights(p) };
  });
  // Rolled hem edge.
  tube(
    fleeceMaterial,
    Array.from({ length: 33 }, (_, i) => {
      const p = torsoPoint((i / 32 - 0.5) * TAU, bottom + 0.004);
      p.multiply(new Vector3(1.012, 1, 1.012));
      return { p: p.toArray(), rx: 0.006, rz: 0.006, w: { Hips: 1 } };
    }),
    { columns: 8, segments: 3, forward: [0, 1, 0], color: fleeceShade },
  );
  // Stand-up collar: lower at the front, taller at the back, with an inner face.
  // An open shirt collar: low, round the back of the neck, open at the front.
  const COLLAR_GAP = 0.62;
  const collarAngle = (c) => Math.PI + (c - 0.5) * (TAU - 2 * COLLAR_GAP);
  const collarRing = (angle, t, inset) => {
    const back = (1 - Math.cos(angle)) / 2;
    const yTop = lerp(1.488, 1.53, back ** 0.8);
    const y = lerp(1.448, yTop, t);
    const r = lerp(0.079, 0.085, t) - inset;
    return new Vector3(Math.sin(angle) * r, y, 0.004 + Math.cos(angle) * (r - 0.003) + t * 0.004);
  };
  const collarWeights = (t) => mixWeights({ Chest: 1 }, { Neck: 1 }, 0.55 * t);
  surface(
    fleeceMaterial,
    10,
    64,
    (r, c) => {
      const p = collarRing(collarAngle(c), r, 0);
      return { p: p.toArray(), c: shirtTone, w: collarWeights(r) };
    },
    { wrap: false },
  );
  surface(
    fleeceMaterial,
    10,
    64,
    (r, c) => {
      const p = collarRing(collarAngle(c), r, 0.006);
      return { p: p.toArray(), c: shirtTone.clone().multiplyScalar(0.85), w: collarWeights(r) };
    },
    { flip: true, wrap: false },
  );
  tube(
    fleeceMaterial,
    Array.from({ length: 33 }, (_, i) => {
      const p = collarRing(collarAngle(i / 32), 1, 0.003);
      return { p: p.toArray(), rx: 0.0042, rz: 0.0042, w: collarWeights(1) };
    }),
    { columns: 8, segments: 3, forward: [0, 1, 0], color: trimTone },
  );
  // Two blazer buttons where the lapels meet.
  for (const y of [1.085, 1.0]) {
    const at = torsoFront(0.004, y, 0.004);
    blob(trimMaterial, at.toArray(), [0.008, 0.008, 0.003], { color: srgb(18, 20, 30), w: torsoWeights(at) });
  }
  if (false) {
  // Zipper running from the collar down the chest, with a silver pull.
  const zipX = 0.006;
  const zipPoints = [
    [zipX, 1.503, collarRing(0, 0.97, 0).z + 0.003],
    [zipX, 1.475, collarRing(0, 0.2, 0).z + 0.004],
    ...[1.44, 1.4, 1.36, 1.32, 1.28, 1.245].map((y) => torsoFront(zipX, y, 0.003).toArray()),
  ];
  stroke(trimMaterial, zipPoints, 0.0042, zipperTone, (p) => torsoWeights(new Vector3(...p)));
  stroke(
    trimMaterial,
    zipPoints.map(([x, y, z]) => [x - 0.006, y, z - 0.0015]),
    0.0022,
    fleeceShade,
    (p) => torsoWeights(new Vector3(...p)),
  );
  const slider = new Vector3(zipX, 1.488, collarRing(0, 0.4, 0).z + 0.007);
  blob(metalMaterial, slider.toArray(), [0.0042, 0.006, 0.0026], { color: metalTone, w: { Chest: 0.6, Neck: 0.4 } });
  blob(metalMaterial, slider.clone().add(new Vector3(0, -0.019, 0.003)).toArray(), [0.0036, 0.011, 0.0016], {
    rotation: [-0.12, 0, 0],
    color: metalTone,
    w: { Chest: 1 },
  });
  // Light grey piping across the shoulder yoke, as on the photo.
  for (const s of [-1, 1]) {
    const pipe = [
      [0.072, 1.462],
      [0.095, 1.45],
      [0.118, 1.432],
      [0.138, 1.426],
      [0.155, 1.414],
      [0.17, 1.4],
    ].map(([x, y]) => {
      const p = y > 1.455 ? collarRing(s * 0.95, 0.05, -0.004) : torsoFront(s * x, y, 0.003);
      return p.toArray();
    });
    stroke(trimMaterial, pipe, 0.0034, pipingTone, (p) => torsoWeights(new Vector3(...p)));
  }
  // Badge on the right chest, textured with the patch from the photo.
  const badgeCenter = [-0.1, 1.255],
    badgeSize = [0.064, 0.021];
  surface(
    faceMaterial,
    2,
    10,
    (r, c) => {
      const x = badgeCenter[0] + (c - 0.5) * badgeSize[0];
      const y = badgeCenter[1] + (0.5 - r) * badgeSize[1];
      const p = torsoFront(x, y, 0.0025);
      return {
        p: p.toArray(),
        c: white,
        uv: [(c * BADGE.w) / ATLAS_W, (HEAD_ROWS + r * BADGE.h) / ATLAS_H],
        w: torsoWeights(p),
      };
    },
    { wrap: false, flip: true },
  );
  // Chest pocket flap seam and its button.
  stroke(
    trimMaterial,
    [-0.152, -0.125, -0.1, -0.075, -0.05].map((x) => torsoFront(x, 1.222 + (x + 0.1) * 0.04, 0.0015).toArray()),
    0.0018,
    fleeceShade.clone().multiplyScalar(0.6),
    (p) => torsoWeights(new Vector3(...p)),
  );
  stroke(
    trimMaterial,
    [1.222, 1.19, 1.15, 1.12].map((y) => torsoFront(-0.152, y, 0.0015).toArray()),
    0.0016,
    fleeceShade.clone().multiplyScalar(0.6),
    (p) => torsoWeights(new Vector3(...p)),
  );
  const button = torsoFront(-0.105, 1.204, 0.003);
  blob(trimMaterial, button.toArray(), [0.0085, 0.0085, 0.0035], { color: buttonTone, w: torsoWeights(button) });
  }
}

// ---------------------------------------------------------------- Neck, arms, hands
function makeNeck() {
  tube(
    skinMaterial,
    [
      { p: [0, 1.4, -0.006], rx: 0.062, rz: 0.06, w: { Chest: 1 } },
      { p: [0, 1.47, -0.004], rx: 0.06, rz: 0.058, w: { Neck: 1 } },
      { p: [0, 1.545, 0.004], rx: 0.058, rz: 0.058, w: { Neck: 0.5, Head: 0.5 } },
      { p: [0, 1.6, 0.008], rx: 0.052, rz: 0.054, w: { Head: 1 } },
    ],
    { columns: 24, segments: 5, forward: [0, 0, 1], color: neckTone },
  );
}
function makeArm(side, s) {
  const bone = (name) => `${side}${name}`;
  const sleeveColor = (u, v, p) => fleeceColor(p, u > 0.9 ? 0.3 + 0.12 * Math.sin(v * 140) : 0);
  tube(
    fleeceMaterial,
    [
      { p: [s * 0.145, 1.428, -0.016], rx: 0.004, rz: 0.004, w: { [bone('Shoulder')]: 1 } },
      { p: [s * 0.16, 1.412, -0.016], rx: 0.036, rz: 0.04, w: { [bone('Shoulder')]: 0.6, [bone('UpperArm')]: 0.4 } },
      { p: [s * 0.188, 1.375, -0.016], rx: 0.058, rz: 0.061, w: { [bone('Shoulder')]: 0.2, [bone('UpperArm')]: 0.8 } },
      { p: [s * 0.212, 1.27, -0.026], rx: 0.058, rz: 0.06, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.236, 1.165, -0.034], rx: 0.053, rz: 0.055, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.243, 1.13, -0.036], rx: 0.052, rz: 0.054, w: { [bone('UpperArm')]: 0.5, [bone('LowerArm')]: 0.5 } },
      { p: [s * 0.249, 1.095, -0.033], rx: 0.051, rz: 0.052, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.262, 0.97, -0.02], rx: 0.047, rz: 0.049, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.27, 0.905, -0.012], rx: 0.043, rz: 0.045, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.273, 0.878, -0.009], rx: 0.038, rz: 0.04, w: { [bone('LowerArm')]: 0.75, [bone('Hand')]: 0.25 } },
    ],
    { columns: 26, segments: 6, forward: [0, 0, 1], color: sleeveColor },
  );
  // Wrist and hand (palm faces the thigh, thumb forward).
  const hand = { [bone('Hand')]: 1 };
  tube(
    skinMaterial,
    [
      { p: [s * 0.27, 0.92, -0.01], rx: 0.03, rz: 0.032, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.274, 0.875, -0.006], rx: 0.026, rz: 0.03, w: { [bone('LowerArm')]: 0.5, [bone('Hand')]: 0.5 } },
      { p: [s * 0.277, 0.845, -0.003], rx: 0.02, rz: 0.037, w: hand },
    ],
    { columns: 18, segments: 4, color: handTone },
  );
  blob(skinMaterial, [s * 0.279, 0.807, 0.0], [0.019, 0.047, 0.043], { color: handTone, w: hand });
  const fingers = [
    [0.029, 0.071],
    [0.01, 0.081],
    [-0.009, 0.077],
    [-0.026, 0.062],
  ];
  for (const [z, length] of fingers) {
    const top = 0.772;
    tube(
      skinMaterial,
      [
        { p: [s * 0.279, top + 0.014, z], rx: 0.0095, rz: 0.0098, w: hand },
        { p: [s * 0.281, top - length * 0.35, z + 0.001], rx: 0.0092, rz: 0.0094, w: hand },
        { p: [s * 0.276, top - length * 0.72, z + 0.002], rx: 0.0084, rz: 0.0086, w: hand },
        { p: [s * 0.266, top - length * 0.96, z + 0.001], rx: 0.0074, rz: 0.0076, w: hand },
        { p: [s * 0.262, top - length * 1.02, z], rx: 0.0001, rz: 0.0001, w: hand },
      ],
      { columns: 10, segments: 4, forward: [s, 0, 0], color: handTone },
    );
  }
  tube(
    skinMaterial,
    [
      { p: [s * 0.272, 0.84, 0.028], rx: 0.013, rz: 0.012, w: hand },
      { p: [s * 0.268, 0.805, 0.05], rx: 0.0105, rz: 0.0105, w: hand },
      { p: [s * 0.263, 0.775, 0.056], rx: 0.0088, rz: 0.009, w: hand },
      { p: [s * 0.261, 0.764, 0.054], rx: 0.0001, rz: 0.0001, w: hand },
    ],
    { columns: 10, segments: 4, forward: [s, 0, 0], color: handTone },
  );
}

// ---------------------------------------------------------------- Trousers and shoes
const pelvisProfile = [
  [1.0, 0.17, 0.115, 0.102],
  [0.93, 0.171, 0.112, 0.104],
  [0.88, 0.166, 0.104, 0.108],
  [0.855, 0.14, 0.088, 0.098],
  [0.838, 0.08, 0.06, 0.07],
  [0.83, 0.03, 0.025, 0.03],
  [0.827, 0.002, 0.002, 0.002],
];
function trouserColor(p, angle = 0) {
  const n = valueNoise(p.x * 400, p.y * 260 + p.z * 300) * 0.05;
  const crease = 0.06 * gaussian(Math.atan2(Math.sin(angle), Math.cos(angle)), 0.08);
  return trouserTone.clone().multiplyScalar(0.96 + n + crease);
}
function makeTrousers() {
  surface(trouserMaterial, 24, 64, (r, c) => {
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
      cs >= 0 ? cs * lerp(f0, f1, t) : cs * lerp(k0, k1, t),
    );
    return { p: p.toArray(), c: trouserColor(p), w: { Hips: 1 } };
  });
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    const up = `${side}UpperLeg`,
      low = `${side}LowerLeg`,
      foot = `${side}Foot`;
    tube(
      trouserMaterial,
      [
        { p: [s * 0.086, 0.98, 0.0], rx: 0.078, rz: 0.084, w: { Hips: 0.7, [up]: 0.3 } },
        { p: [s * 0.092, 0.86, 0.004], rx: 0.088, rz: 0.09, w: { Hips: 0.15, [up]: 0.85 } },
        { p: [s * 0.097, 0.7, 0.008], rx: 0.073, rz: 0.076, w: { [up]: 1 } },
        { p: [s * 0.1, 0.55, 0.012], rx: 0.063, rz: 0.065, w: { [up]: 1 } },
        { p: [s * 0.1, 0.505, 0.013], rx: 0.061, rz: 0.064, w: { [up]: 0.5, [low]: 0.5 } },
        { p: [s * 0.101, 0.46, 0.011], rx: 0.06, rz: 0.063, w: { [low]: 1 } },
        { p: [s * 0.103, 0.32, 0.002], rx: 0.058, rz: 0.061, w: { [low]: 1 } },
        { p: [s * 0.104, 0.16, -0.006], rx: 0.054, rz: 0.058, w: { [low]: 1 } },
        { p: [s * 0.105, 0.072, -0.008], rx: 0.057, rz: 0.064, w: { [low]: 0.75, [foot]: 0.25 } },
      ],
      { columns: 28, segments: 6, color: (u, v, p) => trouserColor(p, v * TAU) },
    );
    makeShoe(side, s);
  }
}
function makeShoe(side, s) {
  const foot = `${side}Foot`,
    toes = `${side}Toes`;
  const x = s * 0.106;
  const w = (z) =>
    z < 0.08 ? { [foot]: 1 } : z < 0.14 ? mixWeights({ [foot]: 1 }, { [toes]: 1 }, smoothstep(z, 0.08, 0.14)) : { [toes]: 1 };
  const shoeNodes = [
    [-0.088, 0.056, 0.004, 0.006],
    [-0.08, 0.06, 0.03, 0.04],
    [-0.06, 0.064, 0.044, 0.054],
    [-0.02, 0.066, 0.05, 0.059],
    [0.04, 0.058, 0.053, 0.05],
    [0.1, 0.045, 0.052, 0.036],
    [0.155, 0.038, 0.047, 0.029],
    [0.19, 0.034, 0.036, 0.024],
    [0.205, 0.033, 0.018, 0.016],
    [0.209, 0.033, 0.002, 0.002],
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
        return shoeTone.clone().multiplyScalar(0.9 + 0.25 * top ** 3 + valueNoise(p.x * 500, p.z * 500) * 0.06);
      },
    },
  );
  tube(
    trimMaterial,
    [
      [-0.092, 0.0, 0.004],
      [-0.085, 0.034, 0.045],
      [-0.03, 0.053, 0.06],
      [0.05, 0.058, 0.06],
      [0.13, 0.055, 0.052],
      [0.185, 0.042, 0.04],
      [0.212, 0.022, 0.02],
      [0.216, 0.0, 0.004],
    ].map(([z, rx, , ]) => ({ p: [x, 0.012, z], rx: rx + 0.001, rz: 0.012, w: w(z) })),
    { columns: 28, segments: 5, forward: [0, 1, 0], shape: 5, color: soleTone },
  );
  // Laces.
  for (let i = 0; i < 4; i++) {
    const z = -0.005 + i * 0.022;
    const y = lerp(0.124, 0.102, i / 3) + 0.001;
    stroke(
      trimMaterial,
      [
        [x - 0.018, y - 0.007, z],
        [x, y + 0.001, z + 0.004],
        [x + 0.018, y - 0.007, z],
      ],
      0.0024,
      srgb(40, 30, 26),
      w(z),
      5,
    );
  }
}

// ---------------------------------------------------------------- Assemble
makeHead();
makeNeck();
makeTorso();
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
texture.name = 'Neighbor face atlas';
faceMaterial.map = texture;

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
const model = new Group();
model.name = 'Mayor';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Mayor body';
model.add(bones[0], mesh);
model.updateMatrixWorld(true);
mesh.bind(new Skeleton(bones));

// ---------------------------------------------------------------- Animations
function clip(name, duration, frames, pose) {
  const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * duration);
  const rotations = new Map(),
    positions = new Map();
  for (const t of times) {
    const { rotate = {}, move = {} } = pose((t / duration) * TAU);
    for (const [bone, euler] of Object.entries(rotate)) {
      const q = new Quaternion().setFromEuler(new Euler(...euler, 'YXZ'));
      if (!rotations.has(bone)) rotations.set(bone, []);
      rotations.get(bone).push(...q.toArray());
    }
    for (const [bone, offset] of Object.entries(move)) {
      const rest = bones[boneIndex.get(bone)].position;
      if (!positions.has(bone)) positions.set(bone, []);
      positions.get(bone).push(rest.x + offset[0], rest.y + offset[1], rest.z + offset[2]);
    }
  }
  const tracks = [
    ...[...rotations].map(([bone, values]) => new QuaternionKeyframeTrack(`${bone}.quaternion`, times, values)),
    ...[...positions].map(([bone, values]) => new VectorKeyframeTrack(`${bone}.position`, times, values)),
  ];
  return new AnimationClip(name, duration, tracks);
}
const walk = clip('Walk', 1.1, 32, (phase) => {
  const rotate = {},
    sinP = Math.sin(phase);
  for (const [side, s, offset] of [
    ['Left', 1, 0],
    ['Right', -1, Math.PI],
  ]) {
    const p = phase + offset;
    const hip = -0.4 * Math.sin(p); // negative = leg forward
    const knee = 0.06 + 0.78 * Math.max(0, Math.cos(p + 0.35)) ** 2 + 0.1 * Math.max(0, Math.sin(p - 0.4)) ** 4;
    const ankle = -(hip + knee) * 0.55 + 0.22 * Math.max(0, Math.sin(p + 2.4)) ** 3;
    rotate[`${side}UpperLeg`] = [hip, 0, 0];
    rotate[`${side}LowerLeg`] = [knee, 0, 0];
    rotate[`${side}Foot`] = [ankle, 0, 0];
    rotate[`${side}Toes`] = [-0.25 * Math.max(0, Math.sin(p + 2.0)) ** 2, 0, 0];
    rotate[`${side}UpperArm`] = [0.3 * Math.sin(p), 0, s * 0.04];
    rotate[`${side}LowerArm`] = [-0.18 - 0.16 * Math.max(0, -Math.sin(p)), 0, 0];
    rotate[`${side}Hand`] = [-0.05, 0, 0];
    rotate[`${side}Shoulder`] = [0, 0.04 * Math.sin(p) * s, 0];
  }
  rotate.Hips = [0.03, 0.09 * sinP, 0.03 * Math.cos(phase * 2)];
  rotate.Spine = [0.03, -0.05 * sinP, -0.015 * Math.cos(phase * 2)];
  rotate.Chest = [0.02, -0.05 * sinP, 0];
  rotate.Neck = [-0.02, 0.02 * sinP, 0];
  rotate.Head = [-0.02, 0.025 * sinP, 0];
  return { rotate, move: { Hips: [0, 0.022 * Math.cos(phase * 2) - 0.012, 0] } };
});
const idle = clip('Idle', 4, 32, (phase) => {
  const breath = Math.sin(phase * 2);
  const rotate = {
    Hips: [0, 0.015 * Math.sin(phase), 0.008 * Math.sin(phase)],
    Spine: [0.01 * breath, 0, -0.006 * Math.sin(phase)],
    Chest: [-0.012 * breath, 0, 0],
    Neck: [0.01 * breath, 0.05 * Math.sin(phase), 0],
    Head: [0.03 + 0.01 * Math.sin(phase * 3), 0.07 * Math.sin(phase), 0.015 * Math.sin(phase)],
  };
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    rotate[`${side}Shoulder`] = [0, 0, s * 0.012 * breath];
    rotate[`${side}UpperArm`] = [0.02 * Math.sin(phase + s), 0, s * 0.03];
    rotate[`${side}LowerArm`] = [-0.12 - 0.02 * breath, 0, 0];
    rotate[`${side}Hand`] = [-0.06, 0, 0];
  }
  return { rotate, move: { Hips: [0, 0.003 * breath, 0] } };
});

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

const binary = await new GLTFExporter().parseAsync(model, { binary: true, animations: [idle, walk] });
const glb = Buffer.from(binary);
await writeFile(new URL(CARTOON ? '../assets/mayor-cartoon.glb' : '../assets/mayor.glb', import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `Mayor GLB written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(3)} m, clips: Idle, Walk).`,
);
