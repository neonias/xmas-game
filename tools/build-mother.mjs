// Builds assets/mother.glb: a rigged, full-body model of the mother, after pictures/mother.png
// (face, curly auburn hair, yellow-green s.Oliver T-shirt). It is a drop-in replacement for the scooter
// driver (assets/driver-2.glb): same skeleton layout (scaled to her height), the same Idle, Walk and Ride
// clips, and the same `Face and hair (photo)` material for everything the helmet hides.
// The head is sculpted procedurally and carries a face texture projected from the photo
// (fitted to the sculpt with a yaw/pitch-aware camera); her phone and hand cover her left cheek in the
// photo, so that part of the face is filled in from the mirrored right cheek. Her shoulder-length curls are
// built from spiralling locks over a hair shell, all in the face material so the helmet hides them.
// The body is one SkinnedMesh bound to a humanoid skeleton with two-bone fingers. It stands in a
// neutral pose and ships with Idle, Walk and Ride clips; Ride seats her on assets/yamaha-xmax.glb.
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

const photo = decodePng(await readFile(new URL('../pictures/mother.png', import.meta.url)));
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
    // Nodes may carry their own facing direction `n` (the surface a hair lock lies on).
    const facing = a.n && b.n ? new Vector3(...a.n).lerp(new Vector3(...b.n), ts).normalize() : fwd;
    const normal = facing
      .clone()
      .sub(tangent.clone().multiplyScalar(facing.dot(tangent)))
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
// Everything the helmet must hide (face, scalp and all the curls) uses this one material.
const faceMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.72, side: DoubleSide });
const eyeMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.3 });
const skinMaterial = new MeshStandardMaterial({ name: 'Skin', vertexColors: true, roughness: 0.62, side: DoubleSide });
const shirtMaterial = new MeshStandardMaterial({
  name: 'Yellow-green T-shirt',
  vertexColors: true,
  roughness: 0.95,
  side: DoubleSide,
});
const jeansMaterial = new MeshStandardMaterial({ name: 'Blue jeans', vertexColors: true, roughness: 0.9, side: DoubleSide });
const shoeMaterial = new MeshStandardMaterial({ name: 'White trainers', vertexColors: true, roughness: 0.55 });
const trimMaterial = new MeshStandardMaterial({
  name: 'Print, laces and soles',
  vertexColors: true,
  roughness: 0.8,
  side: DoubleSide,
});
const nailMaterial = new MeshStandardMaterial({ name: 'Nails', vertexColors: true, roughness: 0.35 });
const necklaceMaterial = new MeshStandardMaterial({ name: 'Necklace', vertexColors: true, roughness: 0.3, metalness: 0.8 });
const white = new Color(1, 1, 1);

// ---------------------------------------------------------------- Colours (sampled from the photo)
const shirtTone = srgb(212, 202, 108);
const shirtShade = srgb(184, 174, 88);
const printTone = srgb(118, 118, 104);
const jeansTone = srgb(74, 94, 128);
const jeansShade = srgb(52, 66, 94);
const shoeTone = srgb(232, 230, 226);
const soleTone = srgb(206, 204, 198);
const laceTone = srgb(244, 244, 242);
// Curly auburn hair: brown roots, coppery lengths with lighter, warmer ends.
const HAIR = {
  dark: [80, 58, 44],
  root: [106, 77, 60],
  copper: [136, 92, 62],
  light: [164, 118, 84],
};
function hairSrgb(t, streak = 0.5) {
  const mix = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
  const base = mix(HAIR.root, HAIR.copper, smoothstep(t, 0.15, 0.8));
  return streak < 0.5 ? mix(HAIR.dark, base, streak * 2) : mix(base, HAIR.light, (streak - 0.5) * 1.4);
}

// ---------------------------------------------------------------- Head
const HEAD_ORIGIN = new Vector3(0, 1.636, 0.004);
// Horizontal head sections from under the chin to the crown: height, half-width, back, front.

// ---------------------------------------------------------------- Cartoon mode (--cartoon)
// Writes assets/mother-cartoon.glb: the same rig and clips with a yellow cartoon head (big eyes,
// muzzle, sausage nose), yellow skin and three-fingered hands, for the cartoon theme.
const CARTOON = process.argv.includes('--cartoon');
const CARTOON_YELLOW = [255, 214, 26];
const CARTOON_MALE = false;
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
  if (y > hairline(angle)) color = valueNoise(angle * 3 + y * 20, 1) > 0.55 ? [146, 96, 60] : [118, 76, 48];
  return color;
}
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
  mouth: [0, -0.039],
  corner: [0.029, -0.037],
  chin: [0, -0.079],
};
function segmentDistance(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax,
    dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
function faceRelief(x, y) {
  if (CARTOON) return cartoonRelief(x, y);
  const side = Math.abs(x);
  let r = 0;
  // Straight, softer nose.
  const ridgeT = clamp((L.bridge[1] - y) / (L.bridge[1] - L.tip[1]), 0, 1);
  const overshoot = y > L.bridge[1] ? (y - L.bridge[1]) / 0.008 : y < L.tip[1] ? (L.tip[1] - y) / 0.009 : 0;
  r += (0.006 + 0.01 * ridgeT ** 1.3) * gaussian(x, 0.0075 + 0.005 * ridgeT) * Math.exp(-(overshoot ** 2));
  const tipY = y - L.tip[1];
  r += 0.009 * gauss2(x, tipY, 0.012, tipY < 0 ? 0.016 : 0.012);
  r += 0.0065 * gauss2(side - L.wing[0], y - L.wing[1], 0.009, 0.01);
  r += 0.006 * gauss2(x, y - (L.tip[1] - 0.017), 0.02, 0.01); // upper lip
  // Open eyes under a soft brow.
  r -= 0.006 * gauss2(side - L.eye[0], y - L.eye[1], 0.018, 0.012);
  r += 0.003 * gauss2(side - L.eye[0], y - L.eye[1], 0.011, 0.006);
  r += 0.0025 * gauss2(side - L.brow[0], y - L.brow[1], 0.022, 0.008);
  // Cheekbones, slight hollows below, and smile folds.
  r += 0.009 * gauss2(side - L.cheekbone[0], y - L.cheekbone[1], 0.02, 0.016);
  r -= 0.004 * gauss2(side - 0.045, y + 0.035, 0.018, 0.018);
  const fold = segmentDistance(side, y, [0.02, -0.016], [0.035, -0.042]);
  r -= 0.0025 * gaussian(fold, 0.0028);
  r += 0.002 * gaussian(fold - 0.006, 0.004) * smoothstep(side, 0.025, 0.035);
  // Slight smile and a rounded chin.
  r += 0.006 * gauss2(x, y - (L.mouth[1] - 0.002), 0.03, 0.025);
  r += 0.005 * gauss2(x, y - (L.mouth[1] + 0.003), 0.022, 0.009);
  const smileY = L.mouth[1] + 0.004 * (x / L.corner[0]) ** 2;
  r -= 0.0022 * gauss2(x, y - smileY, 0.027, 0.0024);
  r -= 0.002 * gauss2(x, y - (L.mouth[1] - 0.016), 0.018, 0.004);
  r += 0.007 * gauss2(x, y - (L.chin[1] + 0.014), 0.022, 0.016);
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
  [[-L.eye[0], L.eye[1]], [211.5, 286]],
  [[L.eye[0], L.eye[1]], [287, 283]],
  [[L.tip[0], L.tip[1]], [250, 329]],
  [[0, L.mouth[1]], [248, 363]],
  [[-L.corner[0], L.corner[1]], [223, 362]],
  [[L.corner[0], L.corner[1]], [281, 358]],
  [[0, L.chin[1]], [250, 406]],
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

// Face and the hair just above the forehead (no side curls, background, phone or T-shirt), in photo pixels.
const faceOutline = [
  [178, 250],
  [182, 215],
  [200, 185],
  [230, 168],
  [262, 166],
  [292, 178],
  [312, 200],
  [322, 230],
  [318, 252],
  [315, 290],
  [313, 330],
  [309, 365],
  [295, 386],
  [272, 401],
  [250, 408],
  [228, 402],
  [207, 390],
  [192, 370],
  [183, 340],
  [179, 300],
];
// Hair part of the photo (everything above the hairline).
const hairOutline = [
  [150, 120],
  [360, 120],
  [360, 262],
  [322, 236],
  [305, 212],
  [285, 203],
  [260, 199],
  [235, 203],
  [215, 212],
  [200, 228],
  [188, 250],
  [178, 280],
  [150, 280],
];
// Her phone and the hand holding it cover her left cheek.
const occluderOutline = [
  [318, 238],
  [345, 238],
  [420, 330],
  [430, 560],
  [300, 560],
  [303, 420],
  [305, 356],
  [309, 322],
  [315, 300],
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
  smoothstep(polygonDistance(faceOutline, px, py), 2, 10) *
  (1 - smoothstep(polygonDistance(hairOutline, px, py), -6, 4)) *
  (1 - smoothstep(polygonDistance(occluderOutline, px, py), -10, -2));
/** How much a photo point is hidden behind the phone and hand (0 = clear, 1 = covered). */
const occluded = (px, py) => smoothstep(polygonDistance(occluderOutline, px, py), -9, 0);

// The photo is lit strongly from the left; fit a luminance plane over the skin and divide most of it out,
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
  return { a, b, c, mean: a + b * 250 + c * 300 };
})();
function photoColor(px, py) {
  const expected = plane.a + plane.b * px + plane.c * py;
  const gain = clamp((plane.mean / expected) ** 0.75, 0.7, 1.5);
  return samplePhoto(px, py).map((c) => c * gain);
}

// Hairline height (head space) around the head; angle 0 faces forward.
const hairlinePoints = [
  [0, 0.071],
  [0.5, 0.066],
  [0.9, 0.046],
  [1.2, 0.022],
  [1.4, 0.004],
  [1.75, -0.01],
  [2.2, -0.045],
  [2.6, -0.065],
  [Math.PI + 0.01, -0.07],
];
function hairline(angle) {
  const a = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
  let i = hairlinePoints.findIndex(([x]) => x >= a);
  if (i < 1) i = 1;
  const [a0, y0] = hairlinePoints[i - 1],
    [a1, y1] = hairlinePoints[i];
  return lerp(y0, y1, smoothstep(a, a0, a1));
}
function scalpHair(angle, y) {
  // Curly texture: blotchy curls rather than straight streaks, darker at the roots near the parting.
  const curl = valueNoise(angle * 22 + y * 40, y * 120) * 0.6 + valueNoise(angle * 70, y * 300 + angle * 20) * 0.4;
  return hairSrgb(0.2 + 0.4 * smoothstep(-y, -0.1, 0.06), curl);
}

// --- Texture atlas: head in the top 1024×768 (cylindrical layout).
const ATLAS_W = 1024,
  ATLAS_H = 1024,
  HEAD_ROWS = 768;
const atlas = new Uint8Array(ATLAS_W * ATLAS_H * 4);
// Masked blur of the skin: lets plain skin around the face pick up the photo's local tone.
const BLUR_R = 10;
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
const neckTone = CARTOON ? srgb(...CARTOON_YELLOW) : srgb(200, 150, 124);
const armTone = CARTOON ? srgb(...CARTOON_YELLOW) : srgb(204, 154, 128);
console.log(`Skin tone from photo: rgb(${skinSrgb.map(Math.round).join(', ')})`);

/** Photo colour for a point on the face, with the part behind the phone filled from the mirrored cheek. */
function faceSample(local, sample) {
  const [px, py] = toPhoto(local);
  const hidden = occluded(px, py);
  if (hidden <= 0) return sample(px, py);
  const [mx, my] = toPhoto(new Vector3(-local.x, local.y, local.z));
  const own = hidden < 1 ? sample(px, py) : null;
  const mirrored = sample(mx, my);
  if (!own || !mirrored) return mirrored ?? own;
  return own.map((c, i) => lerp(c, mirrored[i], hidden));
}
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
    const downward = smoothstep(-normal.y, 0.3, 0.65);
    const mottling = (valueNoise(u * 180, v * 90) - 0.5) * 6;
    let color = [skinSrgb[0] + mottling, skinSrgb[1] + mottling * 0.8, skinSrgb[2] + mottling * 0.8];
    const around = facing > 0.05 ? faceSample(local, (x, yy) => blurredSkin(x, yy)?.color ?? null) : null;
    if (around) {
      const [px, py] = toPhoto(local);
      const coverage = blurredSkin(px, py)?.coverage ?? 1;
      const k = coverage * smoothstep(facing, 0.05, 0.35);
      const tone = around.map((c, i) => lerp(c, skinSrgb[i] * 0.97, downward));
      color = color.map((c, i) => lerp(c, tone[i] + mottling * 0.5, k));
    }
    // Synthetic hair above the hairline (sides, top and back).
    const line = hairline(angle) + (valueNoise(angle * 40, 3) - 0.5) * 0.006 + (valueNoise(angle * 260, y * 90) - 0.5) * 0.008;
    const coverage = smoothstep(y - line, -0.004, 0.01);
    if (coverage > 0) color = color.map((c, i) => lerp(c, scalpHair(angle, y)[i], coverage));
    // The photo itself: face and the hair just above the forehead.
    const [px, py] = toPhoto(local);
    const [mx, my] = toPhoto(new Vector3(-local.x, local.y, local.z));
    const inside = lerp(polygonDistance(faceOutline, px, py), polygonDistance(faceOutline, mx, my), occluded(px, py));
    const photoWeight = smoothstep(facing, 0.3, 0.6) * smoothstep(inside, 0, 6) * (1 - 0.85 * downward);
    if (photoWeight > 0) {
      const sample = faceSample(local, photoColor);
      color = color.map((c, i) => lerp(c, sample[i], photoWeight));
    }
    atlas.set([...color.map((c) => clamp(Math.round(c), 0, 255)), 255], (row * ATLAS_W + col) * 4);
  }
}
// Bottom of the atlas: plain white, for the curls (their vertex colours carry the hair colour).
atlas.fill(255, HEAD_ROWS * ATLAS_W * 4);
const PLAIN_UV = [0.5, (HEAD_ROWS + (ATLAS_H - HEAD_ROWS) / 2) / ATLAS_H];
const atlasPng = encodePng(ATLAS_W, ATLAS_H, atlas);

const headToWorld = (local) => local.clone().add(HEAD_ORIGIN);
const headUv = (angle, y) => [
  angle / TAU + 0.5,
  ((HEAD_TOP - y) / (HEAD_TOP - HEAD_BOTTOM)) * (HEAD_ROWS / ATLAS_H),
];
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
  surface(faceMaterial, 84, 112, (r, c) => {
    const y = lerp(HEAD_BOTTOM, HEAD_TOP, r);
    const angle = (c - 0.5) * TAU;
    return { p: headToWorld(headLocal(angle, y)).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
  // Hair volume: a shell over the scalp, thin at the hairline and fuller on top, using the same texture.
  // No ears: her curls cover them.
  surface(faceMaterial, 24, 128, (r, c) => {
    const angle = (c - 0.5) * TAU;
    const start = hairline(angle) + 0.003;
    const y = lerp(start, HEAD_TOP, r);
    const thickness = (0.007 + 0.007 * smoothstep(y, 0.04, 0.11)) * smoothstep(y - start, 0, 0.018);
    const p = headLocal(angle, y).addScaledVector(headNormal(angle, y), thickness);
    return { p: headToWorld(p).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
}

// ---------------------------------------------------------------- T-shirt
// Sections: height, half-width, front depth, back depth. Above the shoulders a yoke closes in to the collar.
// A softer female shape: fuller hips, a narrower waist and slightly narrower shoulders; the back stays
// within driver-2's so the rucksack still sits on it.
const torsoProfile = [
  [0.895, 0.18, 0.11, 0.108],
  [0.96, 0.172, 0.106, 0.104],
  [1.05, 0.152, 0.098, 0.096],
  [1.15, 0.154, 0.1, 0.098],
  [1.25, 0.166, 0.106, 0.104],
  [1.33, 0.178, 0.108, 0.108],
  [1.4, 0.19, 0.104, 0.108],
  [1.44, 0.19, 0.094, 0.102],
];
/** Bust: extra front depth over the chest, smoothed so the T-shirt drapes over and below it. */
function bust(x, y) {
  const lobes = gauss2(Math.abs(x) - 0.072, y - 1.275, 0.058, 0.062);
  const drape = 0.55 * gauss2(x, y - 1.25, 0.1, 0.07) * smoothstep(y, 1.16, 1.25);
  return 0.032 * Math.max(lobes, drape) + 0.012 * gauss2(Math.abs(x) - 0.06, y - 1.2, 0.07, 0.05);
}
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
  const x = superSin(angle, TORSO_SHAPE) * w;
  return new Vector3(x, y, (c >= 0 ? c * f + bust(x, y) * smoothstep(c, 0.1, 0.6) : c * k) - 0.012);
}
const neckline = (angle) => {
  const front = ((1 + Math.cos(angle)) / 2) ** 2;
  // Rounded crew neck, a little wider and lower than a man's.
  return new Vector3(Math.sin(angle) * 0.078, 1.517 - 0.03 * front, -0.02 + Math.cos(angle) * (0.068 + 0.012 * front));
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
/** Point on the front of the shirt at a given x and height, pushed out by `lift`. */
function shirtFront(x, y, lift = 0) {
  let lo = -Math.PI / 2,
    hi = Math.PI / 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (sectionPoint(mid, y).x < x) lo = mid;
    else hi = mid;
  }
  const a = (lo + hi) / 2;
  const p = sectionPoint(a, y);
  const n = sectionPoint(a + 0.01, y).sub(sectionPoint(a - 0.01, y)).cross(new Vector3(0, 1, 0)).normalize();
  return p.addScaledVector(n, lift);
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
  // Heathered jersey.
  const heather = valueNoise(p.x * 700 + p.z * 300, p.y * 900) * 0.07 + valueNoise(p.x * 90, p.y * 120 + p.z * 60) * 0.05;
  return shirtTone.clone().lerp(shirtShade, clamp(0.25 - heather * 2 + extra, 0, 1));
}
// Simple block letters for the s.Oliver print (quads in a unit cell, x right, y up).
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const GLYPHS = {
  E: [rect(0, 0, 0.32, 1), rect(0, 0.83, 1, 1), rect(0, 0.42, 0.85, 0.58), rect(0, 0, 1, 0.17)],
  V: [
    [
      [0.34, 0],
      [0.66, 0],
      [0.3, 1],
      [0, 1],
    ],
    [
      [0.34, 0],
      [0.66, 0],
      [1, 1],
      [0.7, 1],
    ],
  ],
  R: [
    rect(0, 0, 0.32, 1),
    rect(0, 0.83, 0.85, 1),
    rect(0.68, 0.5, 1, 0.9),
    rect(0, 0.42, 0.9, 0.58),
    [
      [0.66, 0],
      [1, 0],
      [0.7, 0.45],
      [0.38, 0.45],
    ],
  ],
  L: [rect(0, 0, 0.32, 1), rect(0, 0, 1, 0.17)],
  A: [
    [
      [0, 0],
      [0.32, 0],
      [0.62, 1],
      [0.38, 1],
    ],
    [
      [0.68, 0],
      [1, 0],
      [0.62, 1],
      [0.38, 1],
    ],
    rect(0.18, 0.3, 0.82, 0.45),
  ],
  S: [rect(0, 0.83, 1, 1), rect(0, 0.5, 0.32, 0.92), rect(0, 0.42, 1, 0.58), rect(0.68, 0.08, 1, 0.5), rect(0, 0, 1, 0.17)],
  T: [rect(0, 0.83, 1, 1), rect(0.34, 0, 0.66, 0.9)],
  O: [rect(0, 0, 0.3, 1), rect(0.7, 0, 1, 1), rect(0, 0.83, 1, 1), rect(0, 0, 1, 0.17)],
  I: [rect(0.34, 0, 0.66, 1)],
  '.': [rect(0.3, 0, 0.7, 0.2)],
};
function makeShirt() {
  surface(shirtMaterial, 60, 80, (r, c) => {
    const p = shirtPoint((c - 0.5) * TAU, r);
    const hem = p.y < 0.92 ? 0.3 : 0;
    return { p: p.toArray(), c: shirtColor(p, hem), w: torsoWeights(p) };
  });
  // Hem fold and ribbed crew neck.
  tube(
    shirtMaterial,
    Array.from({ length: 33 }, (_, i) => {
      const p = sectionPoint((i / 32 - 0.5) * TAU, torsoProfile[0][0] + 0.003);
      p.x *= 1.01;
      p.z = p.z * 1.01 - 0.0001;
      return { p: p.toArray(), rx: 0.005, rz: 0.005, w: { Hips: 1 } };
    }),
    { columns: 8, segments: 3, forward: [0, 1, 0], color: shirtShade },
  );
  tube(
    shirtMaterial,
    Array.from({ length: 41 }, (_, i) => {
      const p = neckline((i / 40 - 0.5) * TAU);
      return { p: p.toArray(), rx: 0.0065, rz: 0.0065, w: mixWeights(torsoWeights(p), { Neck: 1 }, 0.2) };
    }),
    { columns: 8, segments: 3, forward: [0, 1, 0], color: shirtShade.clone().multiplyScalar(0.92) },
  );
  // The grey s.Oliver logo across the front, below the bust as in the photo.
  const text = 'S.OLIVER',
    height = 0.046,
    width = 0.023,
    gap = 0.0045;
  const total = text.length * width + (text.length - 1) * gap;
  [...text].forEach((letter, i) => {
    const x0 = -total / 2 + i * (width + gap);
    for (const quad of GLYPHS[letter]) {
      surface(
        trimMaterial,
        2,
        2,
        (r, c) => {
          // Bilinear point inside the quad.
          const bottom = [lerp(quad[0][0], quad[1][0], c), lerp(quad[0][1], quad[1][1], c)];
          const top = [lerp(quad[3][0], quad[2][0], c), lerp(quad[3][1], quad[2][1], c)];
          const gx = lerp(bottom[0], top[0], r),
            gy = lerp(bottom[1], top[1], r);
          const p = shirtFront(x0 + gx * width, 1.152 + gy * height, 0.0014);
          return { p: p.toArray(), c: printTone, w: torsoWeights(p) };
        },
        { wrap: false },
      );
    }
  });
}

// ---------------------------------------------------------------- Neck, arms, hands
function makeNeck() {
  tube(
    skinMaterial,
    [
      { p: [0, 1.42, -0.02], rx: 0.068, rz: 0.062, w: { Chest: 1 } },
      { p: [0, 1.49, -0.02], rx: 0.052, rz: 0.05, w: { Chest: 0.5, Neck: 0.5 } },
      { p: [0, 1.535, -0.016], rx: 0.05, rz: 0.05, w: { Neck: 1 } },
      { p: [0, 1.575, -0.01], rx: 0.05, rz: 0.051, w: { Neck: 0.5, Head: 0.5 } },
      { p: [0, 1.615, -0.004], rx: 0.045, rz: 0.048, w: { Head: 1 } },
    ],
    { columns: 24, segments: 5, color: neckTone },
  );
  // Fine silver chain around the base of the neck, dipping into the neckline.
  const neckRadius = (y) => lerp(0.068, 0.052, smoothstep(y, 1.42, 1.49));
  stroke(
    necklaceMaterial,
    Array.from({ length: 41 }, (_, i) => {
      const angle = (i / 40) * TAU;
      const front = ((1 + Math.cos(angle)) / 2) ** 3;
      const y = 1.5 - 0.02 * front;
      const r = neckRadius(y) + 0.002 + 0.006 * front;
      return [Math.sin(angle) * r, y, -0.02 + Math.cos(angle) * r * 1.0];
    }),
    0.0011,
    srgb(200, 200, 204),
    (p) => mixWeights({ Chest: 1 }, { Neck: 1 }, 0.3),
    5,
  );
}
function armColor(p) {
  // Lightly freckled skin.
  const freckle = valueNoise(p.x * 900 + p.z * 700, p.y * 700);
  return armTone.clone().multiplyScalar(1 - 0.06 * smoothstep(freckle, 0.6, 0.9));
}
function makeArm(side, s) {
  const bone = (name) => `${side}${name}`;
  // Short T-shirt sleeve.
  tube(
    shirtMaterial,
    [
      { p: [s * 0.16, 1.458, -0.026], rx: 0.004, rz: 0.004, w: { [bone('Shoulder')]: 1 } },
      { p: [s * 0.175, 1.444, -0.026], rx: 0.0324, rz: 0.0360, w: { [bone('Shoulder')]: 0.6, [bone('UpperArm')]: 0.4 } },
      { p: [s * 0.196, 1.41, -0.027], rx: 0.0549, rz: 0.0594, w: { [bone('Shoulder')]: 0.2, [bone('UpperArm')]: 0.8 } },
      { p: [s * 0.207, 1.34, -0.031], rx: 0.0558, rz: 0.0594, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.214, 1.285, -0.034], rx: 0.0540, rz: 0.0576, w: { [bone('UpperArm')]: 1 } },
    ],
    { columns: 28, segments: 6, color: (u, v, p) => shirtColor(p, u > 0.9 ? 0.35 : 0) },
  );
  // Bare arm from inside the sleeve to the wrist.
  tube(
    skinMaterial,
    [
      { p: [s * 0.19, 1.41, -0.028], rx: 0.0414, rz: 0.0440, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.205, 1.3, -0.034], rx: 0.0396, rz: 0.0440, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.224, 1.2, -0.042], rx: 0.0343, rz: 0.0361, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.236, 1.15, -0.046], rx: 0.0334, rz: 0.0343, w: { [bone('UpperArm')]: 0.5, [bone('LowerArm')]: 0.5 } },
      { p: [s * 0.242, 1.1, -0.043], rx: 0.0370, rz: 0.0387, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.25, 1.0, -0.033], rx: 0.0317, rz: 0.0343, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.258, 0.92, -0.025], rx: 0.0255, rz: 0.0290, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.262, 0.886, -0.02], rx: 0.0238, rz: 0.0282, w: { [bone('LowerArm')]: 0.5, [bone('Hand')]: 0.5 } },
      { p: [s * 0.264, 0.858, -0.016], rx: 0.0194, rz: 0.0317, w: { [bone('Hand')]: 1 } },
    ],
    { columns: 26, segments: 6, color: (u, v, p) => armColor(p) },
  );
  makeHand(side, s);
}
function makeHand(side, s) {
  const hand = { [`${side}Hand`]: 1 };
  blob(skinMaterial, [s * 0.266, 0.836, HAND_Z + 0.002], [0.0175, 0.05, 0.042], { color: armTone, w: hand });
  for (const [name, z, length] of CARTOON ? FINGERS.filter(([finger]) => finger !== 'Ring').map(([f, z, l]) => [f, z * 1.25, l * 1.05]) : FINGERS) {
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
      color: srgb(222, 178, 164),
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

// ---------------------------------------------------------------- Jeans and trainers
function denimColor(p, extra = 0) {
  // Twill: fine diagonal weave, a little fading on the thighs and knees.
  const twill = valueNoise3(p.x * 600 + p.y * 600, p.y * 300, p.z * 600 + p.y * 600) * 0.12;
  const fade = valueNoise3(p.x * 14, p.y * 9, p.z * 14) * 0.18;
  return jeansShade.clone().lerp(jeansTone, clamp(0.55 + fade - twill - extra, 0, 1));
}
const pelvisProfile = [
  [1.0, 0.15, 0.09, 0.09],
  [0.94, 0.158, 0.092, 0.098],
  [0.89, 0.158, 0.092, 0.104],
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
    { p: [s * 0.084, 1.0, 0.0], rx: 0.064, rz: 0.064, w: { Hips: 0.7, [up]: 0.3 } },
    { p: [s * 0.09, 0.87, 0.004], rx: 0.074, rz: 0.074, w: { Hips: 0.15, [up]: 0.85 } },
    { p: [s * 0.094, 0.72, 0.008], rx: 0.068, rz: 0.071, w: { [up]: 1 } },
    { p: [s * 0.097, 0.57, 0.012], rx: 0.056, rz: 0.059, w: { [up]: 1 } },
    { p: [s * 0.097, 0.515, 0.013], rx: 0.054, rz: 0.057, w: { [up]: 0.5, [low]: 0.5 } },
    { p: [s * 0.098, 0.47, 0.011], rx: 0.052, rz: 0.055, w: { [low]: 1 } },
    { p: [s * 0.099, 0.33, 0.002], rx: 0.05, rz: 0.054, w: { [low]: 1 } },
    { p: [s * 0.1, 0.17, -0.008], rx: 0.048, rz: 0.052, w: { [low]: 1 } },
    { p: [s * 0.1, 0.075, -0.01], rx: 0.052, rz: 0.058, w: { [low]: 0.75, [foot]: 0.25 } },
  ];
}
function makeTrousers() {
  surface(jeansMaterial, 24, 64, (r, c) => {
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
    return { p: p.toArray(), c: denimColor(p), w: { Hips: 1 } };
  });
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    tube(jeansMaterial, legNodes(side, s), {
      columns: 32,
      segments: 7,
      color: (u, v, p) => denimColor(p, u > 0.97 ? 0.25 : 0),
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
  for (let i = 0; i < 4; i++) {
    const z = -0.004 + i * 0.022;
    const y = lerp(0.128, 0.105, i / 3) + 0.001;
    stroke(
      trimMaterial,
      [
        [x - 0.018, y - 0.007, z],
        [x, y + 0.001, z + 0.004],
        [x + 0.018, y - 0.007, z],
      ],
      0.0024,
      laceTone,
      w(z),
      5,
    );
  }
}

// ---------------------------------------------------------------- Curly hair
// Shoulder-length, voluminous auburn curls: a hair shell hanging from the scalp around the sides and back,
// covered by spiralling locks. Everything uses the face material, so the helmet hides all of it.
function hairWeights(p) {
  if (p.y > 1.56) return { Head: 1 };
  if (p.y > 1.47) return mixWeights({ Chest: 0.6, Neck: 0.4 }, { Head: 1 }, smoothstep(p.y, 1.47, 1.56));
  return mixWeights({ Chest: 1 }, { Chest: 0.6, Neck: 0.4 }, smoothstep(p.y, 1.42, 1.47));
}
const HEAD_CENTER_Z = -0.008;
/** Hair surface in head space at azimuth `a` (0 = front) and height `y`, `extra` metres further out. */
function hairEnvelope(a, y, extra = 0) {
  const sideness = smoothstep(Math.abs(Math.sin(a)), 0.3, 0.95);
  const frontEdge = smoothstep(Math.cos(a), 0.1, 0.55);
  if (y >= 0.05) {
    const lift = 0.013 + 0.012 * smoothstep(-y, -0.11, -0.05) * (1 - 0.4 * frontEdge) + extra;
    return headLocal(a, y).addScaledVector(headNormal(a, y), lift);
  }
  // Below the temples the curls fall straight and spread out towards the shoulders.
  const q = headLocal(a, Math.max(y, 0.0));
  const radial = new Vector3(q.x, 0, q.z - HEAD_CENTER_Z);
  const length = radial.length();
  const top = 0.025 * (1 - 0.4 * frontEdge);
  const bulge = (0.012 + 0.045 * sideness) * smoothstep(-y, -0.05, 0.1) * (1 - 0.75 * frontEdge);
  // Grow outward from the y = 0.05 joint so the shell is continuous with the part over the scalp.
  const joint = headLocal(a, 0.05).addScaledVector(headNormal(a, 0.05), top + extra);
  const joinT = smoothstep(-y, -0.05, 0.0);
  const hanging = radial.multiplyScalar((length + top + bulge + extra) / length);
  const p = new Vector3(hanging.x, y, hanging.z + HEAD_CENTER_Z);
  return joint.lerp(p, joinT).setY(y);
}
/** Outward horizontal direction of the hair surface. */
function hairOut(a, y) {
  const p = hairEnvelope(a, y);
  if (y >= 0.05) return headNormal(a, y);
  return new Vector3(p.x, 0, p.z - HEAD_CENTER_Z).normalize();
}
/** Moves a (world) point out of the T-shirt and shoulders so the curls rest on them. */
function pushOutOfBody(p, margin = 0.012) {
  const top = neckline(Math.atan2(p.x, p.z + 0.02)).y;
  if (p.y > top + 0.01 || p.y < 0.95) return p;
  const center = new Vector3(0, p.y, -0.015);
  const want = Math.atan2(p.x - center.x, p.z - center.z);
  let theta = want;
  let surfacePoint = null;
  for (let iteration = 0; iteration < 4; iteration++) {
    // Height along the shirt at this angle (r from hem to collar).
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (shirtPoint(theta, mid).y < p.y) lo = mid;
      else hi = mid;
    }
    surfacePoint = shirtPoint(theta, (lo + hi) / 2);
    const got = Math.atan2(surfacePoint.x - center.x, surfacePoint.z - center.z);
    theta += Math.atan2(Math.sin(want - got), Math.cos(want - got));
  }
  const reach = Math.hypot(surfacePoint.x - center.x, surfacePoint.z - center.z) + margin;
  const dx = p.x - center.x,
    dz = p.z - center.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= reach) return p;
  return new Vector3(center.x + (dx / distance) * reach, p.y, center.z + (dz / distance) * reach);
}
const FRONT_GAP = 1.02; // half-angle of the face opening below the temples
const hairEnd = (a) => {
  const back = smoothstep(-Math.cos(a), -0.2, 0.9);
  return lerp(-0.165, -0.215, back) + (valueNoise(a * 9, 1.7) - 0.5) * 0.03;
};
const toWorldHair = (local, margin) => pushOutOfBody(headToWorld(local), margin);
function makeHairShell() {
  surface(
    faceMaterial,
    30,
    90,
    (r, c) => {
      const a = lerp(FRONT_GAP + 0.2, TAU - FRONT_GAP - 0.2, c);
      const y = lerp(0.09, hairEnd(a) + 0.025, r);
      const p = toWorldHair(hairEnvelope(a, y, -0.006), 0.006);
      const shade = 0.62 + 0.18 * valueNoise(a * 30, y * 90);
      const color = srgb(...hairSrgb(0.3 + r * 0.5, 0.3).map((x) => x * shade));
      return { p: p.toArray(), c: color, uv: PLAIN_UV, w: hairWeights(p) };
    },
    { wrap: false },
  );
}
/** One spiralling lock through head-space path points [a, y], lying `lift` above the hair surface. */
function curlLock(path, seed, { lift = 0.008, radius = 0.011, width = 0.0095, turns = 5, colorShift = 0 }) {
  const n = path.length;
  const streak = 0.15 + 0.75 * hash(seed, 3);
  const nodes = path.map(([a, y], i) => {
    const t = i / (n - 1);
    const out = hairOut(a, y);
    // Lie flat over the crown; the layers only fan out lower down.
    const flat = (yy) => lift * (0.3 + 0.7 * smoothstep(-yy, -0.09, 0.0));
    const base = hairEnvelope(a, y, flat(y));
    const [na, ny] = path[Math.min(n - 1, i + 1)],
      [pa, py] = path[Math.max(0, i - 1)];
    const next = hairEnvelope(na, ny, flat(ny)),
      prev = hairEnvelope(pa, py, flat(py));
    const tangent = next.sub(prev).normalize();
    const side = tangent.clone().cross(out).normalize();
    // Curls start below the crown and get springier towards the ends.
    const curl = radius * smoothstep(-y, -0.05, 0.04) * (0.8 + 0.4 * hash(seed, 5));
    const phase = t * turns * TAU + seed * 1.7;
    const local = base.addScaledVector(side, Math.cos(phase) * curl).addScaledVector(out, (Math.sin(phase) + 1) * curl * 0.6);
    const p = toWorldHair(local, 0.012 + lift);
    const taper = i === n - 1 ? 0.25 : 1 - 0.45 * smoothstep(t, 0.75, 1);
    return { p: p.toArray(), n: out.toArray(), rx: width * taper, rz: 0.0042 * taper, w: hairWeights(p) };
  });
  tube(faceMaterial, nodes, {
    columns: 4,
    segments: 2,
    shape: 2.2,
    color: (u, v) => {
      const fine = 0.9 + 0.2 * valueNoise(v * 10 + seed * 3, u * 6);
      return srgb(...hairSrgb(clamp(u + colorShift, 0, 1), streak).map((x) => x * fine));
    },
    uv: () => PLAIN_UV,
  });
}
function makeHair() {
  makeHairShell();
  // Hanging locks around the sides and back, in two layers, from the crown to the shoulders.
  let seed = 0;
  for (const [count, lift, offset] of [
    [34, 0.006, 0],
    [28, 0.016, 0.5],
  ]) {
    for (let i = 0; i < count; i++) {
      const f = (i + offset + 0.3 * (hash(i, lift * 100) - 0.5)) / count;
      const a = lerp(FRONT_GAP - 0.06, TAU - FRONT_GAP + 0.06, f);
      const end = hairEnd(a) + (hash(i, 9 + lift) - 0.5) * 0.03 - (lift > 0.01 ? 0.01 : 0);
      const start = 0.126 - 0.01 * hash(i, 4);
      const path = Array.from({ length: 22 }, (_, k) => {
        const t = k / 21;
        // Fall over the scalp near the apex first, then straight down the hair surface.
        const y = lerp(start, end, t ** 1.08);
        const sway = 0.08 * Math.sin(t * 5 + i) * smoothstep(t, 0.3, 1);
        return [a + sway, y];
      });
      curlLock(path, seed++, { lift, turns: 4.5 + 1.5 * hash(i, 7), radius: 0.012 + 0.004 * hash(i, 8), width: 0.012 });
    }
  }
  // Locks framing the face: from the temples down beside the cheeks to the shoulders.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const a0 = s * (FRONT_GAP + 0.02 + k * 0.08);
      const end = -0.15 - 0.03 * hash(k, s + 3);
      const path = Array.from({ length: 22 }, (_, j) => {
        const t = j / 21;
        return [a0 + s * 0.04 * Math.sin(t * 6 + k) * smoothstep(t, 0.3, 1), lerp(0.075, end, t)];
      });
      curlLock(path, 200 + k + (s > 0 ? 20 : 0), { lift: 0.008 + 0.003 * k, turns: 4.5, radius: 0.012, width: 0.012 });
    }
  }
  // Top: smooth locks swept back and sideways from a centre parting, starting at the front hairline.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 11; k++) {
      const f = k / 10;
      const start = [s * 0.08, lerp(0.092, 0.128, f ** 0.8)];
      const end = [s * lerp(1.45, 2.9, f), lerp(0.0, -0.03, f)];
      const path = Array.from({ length: 12 }, (_, j) => {
        const t = j / 11;
        const e = smoothstep(t, 0, 1);
        // Arc up over the head a little before coming down the side.
        return [lerp(start[0], end[0], e) + s * 0.04 * Math.sin(t * 7 + k), lerp(start[1], end[1], t ** 1.3) + 0.006 * Math.sin(Math.PI * t)];
      });
      curlLock(path, 300 + k + (s > 0 ? 20 : 0), { lift: 0.003 + 0.002 * (k % 2), turns: 1, radius: 0, width: 0.014, colorShift: -0.05 });
    }
  }
}

// ---------------------------------------------------------------- Assemble
makeHead();
makeNeck();
makeShirt();
makeArm('Left', 1);
makeArm('Right', -1);
makeTrousers();
makeHair();

const materials = [];
const merged = [];
for (const [material, geometries] of geometryByMaterial) {
  const geometry = mergeGeometries(geometries);
  if (!geometry) throw new Error(`Could not merge ${material.name}`);
  materials.push(material);
  merged.push(geometry);
}
const bodyGeometry = mergeGeometries(merged, true);
// She is built on driver-2's proportions and then scaled to her height (about 1.70 m with her hair),
// so the game's fixed body-space hand targets stay within reach.
const SCALE = 0.96;
bodyGeometry.scale(SCALE, SCALE, SCALE);
bodyGeometry.computeBoundingBox();
bodyGeometry.computeBoundingSphere();

const atlasImage = new (class AtlasCanvas {})();
const texture = new Texture();
texture.colorSpace = SRGBColorSpace;
texture.flipY = false;
texture.name = 'Mother face atlas';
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
  bones[i].position.copy(world).multiplyScalar(SCALE);
});
const restPositions = bones.map((bone) => bone.position.clone());
const bone = (name) => bones[boneIndex.get(name)];
const model = new Group();
model.name = 'Mother';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Mother body';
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
  // She is a little shorter than driver-2, so she leans a little further forward to reach the grips.
  bone('Spine').quaternion.copy(eulerQ(0.165 + 0.006 * breath, 0, 0));
  bone('Chest').quaternion.copy(eulerQ(0.165 - 0.006 * breath, 0, 0));
  bone('Neck').quaternion.copy(eulerQ(-0.12, 0, 0));
  bone('Head').quaternion.copy(eulerQ(-0.16 + 0.01 * Math.sin(phase * 0.5), 0.04 * Math.sin(phase * 0.5), 0));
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
await writeFile(new URL(CARTOON ? '../assets/mother-cartoon.glb' : '../assets/mother.glb', import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `Mother GLB written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(3)} m, clips: Idle, Walk, Ride).`,
);
