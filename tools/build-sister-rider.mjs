// Builds assets/sister-rider.glb: the sister as a scooter rider (a drop-in for assets/driver-2.glb),
// after pictures/sister-1.png. Her look is copied from tools/build-sister.mjs (the NPC version);
// the rider parts (Ride clip and scooter contact points) follow tools/build-driver-2.mjs.
// Rider contract (src/driver.ts): the head, the glasses and every bit of hair that the helmet covers
// use materials named 'Face and hair (photo)', so they hide under the helmet; the long lengths that
// hang out below the helmet stay visible. The Head bone sits at the same height below the skull
// centre as on driver-2, so the helmet (fixed offset from Head) fits her head.
//
// Original NPC header:
// Builds assets/sister.glb: a rigged, full-body model of the sister, after pictures/sister-1.png.
// The head is sculpted procedurally and carries a face texture projected from the photo
// (fitted to the sculpt with a yaw/pitch-aware camera), so the face stays recognizable; her round
// glasses are real geometry and her long ombre hair is built from wavy locks. The penguin on her
// Christmas jumper is taken from the photo, the rest of the knit pattern is painted procedurally.
// The body is one SkinnedMesh bound to a humanoid skeleton with two-bone fingers. It stands in a
// neutral pose and ships with Idle, Walk and Ride clips.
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

const photo = decodePng(await readFile(new URL('../pictures/sister-1.png', import.meta.url)));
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
// Every finger has two bones so hands can play the keyboard, wave or point.
const boneLayout = [
  ['Hips', null, [0, 0.92, 0]],
  ['Spine', 'Hips', [0, 1.03, -0.006]],
  ['Chest', 'Spine', [0, 1.19, -0.012]],
  ['Neck', 'Chest', [0, 1.385, -0.02]],
  // Head pivot 0.064 m below the skull centre (as on driver-2) so the helmet offset lines up.
  ['Head', 'Neck', [0, 1.476, -0.008]],
  ['HeadEnd', 'Head', [0, 1.65, 0.0]],
];
const WRIST = [0.228, 0.825, -0.018];
const KNUCKLE_Y = 0.742,
  HAND_Z = -0.013,
  FINGER_X = 0.232;
// name, z offset across the palm, length
const FINGERS = [
  ['Index', 0.017, 0.066],
  ['Middle', 0.001, 0.073],
  ['Ring', -0.014, 0.069],
  ['Little', -0.028, 0.055],
];
const THUMB = [
  [0.222, 0.803, 0.004],
  [0.216, 0.768, 0.026],
  [0.213, 0.738, 0.035],
];
for (const [side, s] of [
  ['Left', 1],
  ['Right', -1],
]) {
  boneLayout.push(
    [`${side}Shoulder`, 'Chest', [s * 0.038, 1.355, -0.02]],
    [`${side}UpperArm`, `${side}Shoulder`, [s * 0.168, 1.338, -0.024]],
    [`${side}LowerArm`, `${side}UpperArm`, [s * 0.205, 1.07, -0.04]],
    [`${side}Hand`, `${side}LowerArm`, [s * WRIST[0], WRIST[1], WRIST[2]]],
  );
  for (const [name, z, length] of FINGERS) {
    boneLayout.push(
      [`${side}${name}1`, `${side}Hand`, [s * FINGER_X, KNUCKLE_Y, HAND_Z + z]],
      [`${side}${name}2`, `${side}${name}1`, [s * FINGER_X, KNUCKLE_Y - length * 0.5, HAND_Z + z]],
      [`${side}${name}End`, `${side}${name}2`, [s * FINGER_X, KNUCKLE_Y - length, HAND_Z + z]],
    );
  }
  boneLayout.push(
    [`${side}Thumb1`, `${side}Hand`, [s * THUMB[0][0], THUMB[0][1], THUMB[0][2]]],
    [`${side}Thumb2`, `${side}Thumb1`, [s * THUMB[1][0], THUMB[1][1], THUMB[1][2]]],
    [`${side}ThumbEnd`, `${side}Thumb2`, [s * THUMB[2][0], THUMB[2][1], THUMB[2][2]]],
    [`${side}UpperLeg`, 'Hips', [s * 0.085, 0.875, 0.0]],
    [`${side}LowerLeg`, `${side}UpperLeg`, [s * 0.088, 0.48, 0.012]],
    [`${side}Foot`, `${side}LowerLeg`, [s * 0.09, 0.08, -0.018]],
    [`${side}Toes`, `${side}Foot`, [s * 0.093, 0.025, 0.108]],
    [`${side}ToesEnd`, `${side}Toes`, [s * 0.093, 0.022, 0.188]],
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
    // Nodes may carry their own facing direction `n` (e.g. the surface a hair lock lies on).
    const facing = a.n && b.n ? new Vector3(...a.n).lerp(new Vector3(...b.n), ts).normalize() : fwd;
    const normal = facing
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
const faceMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.68 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.3 });
const skinMaterial = new MeshStandardMaterial({ name: 'Skin', vertexColors: true, roughness: 0.62, side: DoubleSide });
const hairMaterial = new MeshStandardMaterial({
  name: 'Long ombre hair',
  vertexColors: true,
  roughness: 0.72,
  side: DoubleSide,
});
const sweaterMaterial = new MeshStandardMaterial({
  name: 'Red penguin Christmas jumper (atlas)',
  vertexColors: true,
  roughness: 0.97,
  side: DoubleSide,
});
const joggerMaterial = new MeshStandardMaterial({
  name: 'Grey joggers',
  vertexColors: true,
  roughness: 0.95,
  side: DoubleSide,
});
const shoeMaterial = new MeshStandardMaterial({ name: 'White trainers', vertexColors: true, roughness: 0.55 });
const trimMaterial = new MeshStandardMaterial({
  name: 'Ribbing, laces and soles',
  vertexColors: true,
  roughness: 0.85,
  side: DoubleSide,
});
// Named like the face so the game hides the glasses under the helmet.
const glassesMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.28 });
// Hair under the helmet: same look as the long hair, but hidden with the face.
const hairUnderHelmetMaterial = new MeshStandardMaterial({
  name: 'Face and hair (photo)',
  vertexColors: true,
  roughness: 0.72,
  side: DoubleSide,
});
const nailMaterial = new MeshStandardMaterial({ name: 'Nails', vertexColors: true, roughness: 0.35 });
const white = new Color(1, 1, 1);

// ---------------------------------------------------------------- Colours (sampled from the photo)
const joggerTone = srgb(118, 122, 134);
const joggerShade = srgb(96, 100, 112);
const ribTone = srgb(160, 26, 32);
const shoeTone = srgb(232, 230, 226);
const soleTone = srgb(206, 204, 198);
const laceTone = srgb(244, 244, 242);
const frameTone = srgb(58, 36, 26);
const HAIR = {
  root: [112, 78, 50],
  golden: [172, 134, 92],
  light: [204, 184, 150],
  tip: [210, 214, 196],
};
/** Ombre along a lock: brown roots, golden lengths, pale mint-blonde ends. */
function hairSrgb(t, streak = 1) {
  const mix = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
  let c;
  if (t < 0.35) c = mix(HAIR.root, HAIR.golden, smoothstep(t, 0, 0.35));
  else if (t < 0.7) c = mix(HAIR.golden, HAIR.light, smoothstep(t, 0.35, 0.7));
  else c = mix(HAIR.light, HAIR.tip, smoothstep(t, 0.7, 1));
  return c.map((x) => x * streak);
}

// ---------------------------------------------------------------- Head
const HEAD_ORIGIN = new Vector3(0, 1.54, 0.006);
// Horizontal head sections from under the chin to the crown: height, half-width, back, front.

// ---------------------------------------------------------------- Cartoon mode (--cartoon)
// Writes assets/sister-rider-cartoon.glb: the same rig and clips with a yellow cartoon head (big eyes,
// muzzle, sausage nose), yellow skin and three-fingered hands, for the cartoon theme.
const CARTOON = process.argv.includes('--cartoon');
const CARTOON_YELLOW = [255, 214, 26];
const CARTOON_MALE = false;
const CARTOON_EYE = 0.021;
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
  if (y > hairline(angle)) color = valueNoise(angle * 3 + y * 20, 1) > 0.55 ? [128, 92, 56] : [166, 126, 76];
  return color;
}
const profile = [
  [-0.09, 0.004, -0.028, 0.03],
  [-0.085, 0.014, -0.033, 0.046],
  [-0.078, 0.025, -0.042, 0.057],
  [-0.068, 0.034, -0.052, 0.063],
  [-0.055, 0.044, -0.061, 0.067],
  [-0.03, 0.056, -0.071, 0.072],
  [-0.005, 0.064, -0.08, 0.077],
  [0.022, 0.067, -0.087, 0.079],
  [0.05, 0.068, -0.092, 0.08],
  [0.075, 0.066, -0.093, 0.077],
  [0.095, 0.061, -0.09, 0.07],
  [0.11, 0.053, -0.082, 0.059],
  [0.12, 0.041, -0.068, 0.045],
  [0.127, 0.025, -0.046, 0.027],
  [0.131, 0.01, -0.019, 0.01],
  [0.132, 0.002, -0.003, 0.002],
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
  eye: [0.03, 0.022],
  brow: [0.031, 0.038],
  bridge: [0, 0.026],
  tip: [0, -0.011],
  wing: [0.014, -0.015],
  cheek: [0.044, -0.006],
  mouth: [0, -0.035],
  corner: [0.024, -0.034],
  chin: [0, -0.08],
};
function faceRelief(x, y) {
  if (CARTOON) return cartoonRelief(x, y);
  const side = Math.abs(x);
  let r = 0;
  // Small, slightly upturned nose.
  const ridgeT = clamp((L.bridge[1] - y) / (L.bridge[1] - L.tip[1]), 0, 1);
  const overshoot = y > L.bridge[1] ? (y - L.bridge[1]) / 0.008 : y < L.tip[1] ? (L.tip[1] - y) / 0.008 : 0;
  r += (0.004 + 0.009 * ridgeT ** 1.4) * gaussian(x, 0.0065 + 0.0045 * ridgeT) * Math.exp(-(overshoot ** 2));
  const tipY = y - L.tip[1];
  r += 0.0075 * gauss2(x, tipY, 0.011, tipY < 0 ? 0.013 : 0.01);
  r += 0.005 * gauss2(side - L.wing[0], y - L.wing[1], 0.008, 0.009);
  r += 0.005 * gauss2(x, y - (L.tip[1] - 0.016), 0.018, 0.009); // upper lip
  // Soft eyes and brows.
  r -= 0.007 * gauss2(side - L.eye[0], y - L.eye[1], 0.017, 0.011);
  r += 0.0025 * gauss2(side - L.eye[0], y - L.eye[1], 0.011, 0.006);
  r += 0.003 * gauss2(side - L.brow[0], y - L.brow[1], 0.022, 0.008);
  // Round cheeks, full lips and a small chin.
  r += 0.009 * gauss2(side - L.cheek[0], y - L.cheek[1], 0.024, 0.022);
  r += 0.005 * gauss2(x, y - (L.mouth[1] - 0.002), 0.028, 0.022);
  r += 0.0065 * gauss2(x, y - (L.mouth[1] + 0.003), 0.019, 0.008);
  r += 0.005 * gauss2(x, y - (L.mouth[1] - 0.006), 0.016, 0.006);
  r -= 0.002 * gauss2(x, y - L.mouth[1], 0.022, 0.0022);
  r -= 0.0015 * gauss2(x, y - (L.mouth[1] - 0.015), 0.016, 0.004);
  r += 0.007 * gauss2(x, y - (L.chin[1] + 0.013), 0.017, 0.014);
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
/** Least-squares similarity (scale + roll + offset) from projected points to photo pixels. */
function fitSimilarity(points, pixels) {
  const ATA = Array.from({ length: 4 }, () => [0, 0, 0, 0]),
    ATb = [0, 0, 0, 0];
  points.forEach((P, i) => {
    const [px, py] = pixels[i];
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
  points.forEach((P, i) => {
    const [px, py] = pixels[i];
    error += (tx + a * P.x - b * P.y - px) ** 2 + (ty - b * P.x - a * P.y - py) ** 2;
  });
  const project = (P) => [tx + a * P.x - b * P.y, ty - b * P.x - a * P.y];
  return { a, b, tx, ty, error, project };
}

// --- Fit an orthographic photo camera (yaw, pitch, roll, scale, offset) to the face landmarks.
// She looks down and to her left in the photo, so the fit recovers a sizeable yaw.
const photoMarks = [
  [[-L.eye[0], L.eye[1]], [160, 81]],
  [[L.eye[0], L.eye[1]], [194, 80]],
  [[L.tip[0], L.tip[1]], [178, 100]],
  [[0, L.mouth[1]], [177, 114]],
  [[-L.corner[0], L.corner[1]], [163, 115]],
  [[L.corner[0], L.corner[1]], [188, 112]],
  [[0, L.chin[1]], [170, 137]],
];
const markPoints = photoMarks.map(([[x, y]]) => new Vector3(x, y, faceZ(x, y)));
let photoCamera = null;
for (let yaw = -0.7; yaw <= 0.7; yaw += 0.005) {
  for (let pitch = -0.5; pitch <= 0.5; pitch += 0.005) {
    const q = new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ'));
    const fit = fitSimilarity(
      markPoints.map((p) => p.clone().applyQuaternion(q)),
      photoMarks.map(([, px]) => px),
    );
    if (!photoCamera || fit.error < photoCamera.error) photoCamera = { ...fit, yaw, pitch, q };
  }
}
const photoView = new Vector3(0, 0, 1).applyQuaternion(photoCamera.q.clone().invert());
const toPhoto = (local) => photoCamera.project(local.clone().applyQuaternion(photoCamera.q));
console.log(
  `Face fit: yaw ${MathUtils.radToDeg(photoCamera.yaw).toFixed(1)}°, pitch ${MathUtils.radToDeg(
    photoCamera.pitch,
  ).toFixed(1)}°, roll ${MathUtils.radToDeg(Math.atan2(photoCamera.b, photoCamera.a)).toFixed(1)}°, rms ${Math.sqrt(
    photoCamera.error / photoMarks.length,
  ).toFixed(1)} px`,
);

// Face (with the fringe and the top of the hair), in photo pixels.
const faceOutline = [
  [108, 0],
  [218, 0],
  [214, 45],
  [203, 62],
  [199, 85],
  [195, 100],
  [189, 117],
  [181, 132],
  [170, 139],
  [150, 134],
  [133, 121],
  [124, 100],
  [121, 78],
  [114, 45],
];
// Hair part of that area: the top of the head and the fringe across the forehead.
const hairOutline = [
  [100, -5],
  [225, -5],
  [225, 62],
  [205, 60],
  [190, 52],
  [175, 58],
  [160, 62],
  [140, 62],
  [128, 72],
  [118, 90],
  [100, 90],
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
function segmentDistance(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax,
    dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
// Her glasses are real geometry, so their frames are painted out of the face texture.
const LENS = [
  { c: [160.8, 81.7], r: 14 },
  { c: [195, 81], r: 13.5 },
];
function frameMask(px, py) {
  let m = 0;
  for (const { c, r } of LENS) m = Math.max(m, gaussian(Math.hypot(px - c[0], py - c[1]) - r, 2.6));
  m = Math.max(m, gaussian(segmentDistance(px, py, [173, 76], [183, 75]), 2.4));
  m = Math.max(m, gaussian(segmentDistance(px, py, [121, 69], [147, 76]), 2.4));
  return m;
}
const skinMask = (px, py) =>
  smoothstep(polygonDistance(faceOutline, px, py), 1, 5) *
  (1 - smoothstep(polygonDistance(hairOutline, px, py), -3, 2)) *
  (1 - frameMask(px, py));
const lumOf = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;

// --- Texture atlas: head in the top half (cylindrical layout), jumper in the bottom half.
const ATLAS_W = 1024,
  ATLAS_H = 1024,
  HEAD_ROWS = 512,
  SWEATER_ROWS = ATLAS_H - HEAD_ROWS;
const atlas = new Uint8Array(ATLAS_W * ATLAS_H * 4);
// Masked blur of the skin: fills the painted-out frames and the skin around the face.
const BLUR_R = 6;
const blurMask = new Float32Array(photo.width * photo.height);
const blurColor = new Float32Array(photo.width * photo.height * 3);
const lit = [];
for (let py = 0; py < photo.height; py++) {
  for (let px = 0; px < photo.width; px++) {
    const m = skinMask(px, py);
    if (m <= 0) continue;
    const i = py * photo.width + px;
    const c = samplePhoto(px, py);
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
const litSkin = lit.slice(Math.floor(lit.length * 0.35), Math.floor(lit.length * 0.92));
const skinSrgb = CARTOON
  ? CARTOON_YELLOW
  : [0, 1, 2].map((k) => litSkin.reduce((sum, c) => sum + c[k], 0) / litSkin.length);
const skinColor = (dr = 0, dg = 0, db = 0) => srgb(skinSrgb[0] + dr, skinSrgb[1] + dg, skinSrgb[2] + db);
const earTone = skinColor(-2, -12, -10);
const neckTone = skinColor(-6, -8, -6);
const handTone = skinColor(-4, -6, -4);
console.log(`Skin tone from photo: rgb(${skinSrgb.map(Math.round).join(', ')})`);
// Her face is lit from her right; fit a luminance plane over the skin and divide part of it out.
const plane = (() => {
  const ATA = Array.from({ length: 3 }, () => [0, 0, 0]),
    ATb = [0, 0, 0];
  for (let py = 0; py < 150; py++) {
    for (let px = 100; px < 230; px++) {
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
  return { a, b, c, mean: a + b * 168 + c * 100 };
})();
const lightGain = (px, py) => clamp((plane.mean / (plane.a + plane.b * px + plane.c * py)) ** 0.6, 0.8, 1.35);
/** Photo colour with the glasses frames replaced by surrounding skin, and the side lighting evened out. */
function photoColor(px, py) {
  const c = samplePhoto(px, py).map((x) => x * lightGain(px, py));
  const m = frameMask(px, py);
  if (m < 0.05) return c;
  const skin = blurredSkin(px, py);
  if (!skin) return c;
  const dark = smoothstep(lumOf(skin.color) - lumOf(c), 10, 50);
  return c.map((x, i) => lerp(x, skin.color[i], m * dark));
}
// Hairline height (head space) around the head; angle 0 faces forward.
const hairlinePoints = [
  [0, 0.068],
  [0.5, 0.07],
  [0.9, 0.05],
  [1.2, 0.02],
  [1.4, 0.01],
  [1.75, 0.005],
  [2.2, -0.04],
  [2.6, -0.06],
  [Math.PI + 0.01, -0.065],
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
  // Brown roots with golden streaks, swept back from a centre-left parting.
  const sweep = angle * 0.8 + y * 3;
  const streak = valueNoise(sweep * 70, y * 25) * 0.55 + valueNoise(sweep * 190, y * 70) * 0.45;
  const t = 0.12 + 0.25 * smoothstep(-y, -0.05, 0.06) + 0.15 * streak;
  return hairSrgb(t, 0.9 + 0.2 * streak);
}
/** Skin and photo colour of the head surface at (angle, y), before the scalp hair is painted on. */
function facePaint(angle, y, base, mottling) {
  if (CARTOON) return cartoonHeadColor(angle, y, headLocal(angle, y));
  const local = headLocal(angle, y);
  const normal = headNormal(angle, y);
  const facing = normal.dot(photoView);
  const downward = smoothstep(-normal.y, 0.3, 0.65);
  let color = base;
  const [px, py] = toPhoto(local);
  const around = facing > 0.05 ? blurredSkin(px, py) : null;
  if (around) {
    const k = around.coverage * smoothstep(facing, 0.05, 0.35);
    const tone = around.color.map((c, i) => lerp(c, skinSrgb[i] * 0.97, downward));
    color = color.map((c, i) => lerp(c, tone[i] + mottling * 0.5, k));
  }
  const inside = polygonDistance(faceOutline, px, py);
  const photoWeight = smoothstep(facing, 0.3, 0.6) * smoothstep(inside, 0, 5) * (1 - 0.85 * downward);
  if (photoWeight > 0) {
    const sample = photoColor(px, py);
    color = color.map((c, i) => lerp(c, sample[i], photoWeight));
  }
  return color;
}
for (let row = 0; row < HEAD_ROWS; row++) {
  const v = (row + 0.5) / HEAD_ROWS;
  const y = lerp(HEAD_TOP, HEAD_BOTTOM, v);
  for (let col = 0; col < ATLAS_W; col++) {
    const u = (col + 0.5) / ATLAS_W;
    const angle = (u - 0.5) * TAU;
    const mottling = (valueNoise(u * 180, v * 90) - 0.5) * 6;
    const base = [skinSrgb[0] + mottling, skinSrgb[1] + mottling * 0.8, skinSrgb[2] + mottling * 0.8];
    // One cheek of the photo carries a dark mark, so the whole face takes the photo from her clean right
    // side (-X); the head shape is symmetric, so mirroring the angle mirrors the point.
    let color = facePaint(-Math.abs(angle), y, base, mottling);
    const line = hairline(angle) + (valueNoise(angle * 40, 3) - 0.5) * 0.006 + (valueNoise(angle * 260, y * 90) - 0.5) * 0.008;
    const coverage = smoothstep(y - line, -0.004, 0.01);
    if (coverage > 0) color = color.map((c, i) => lerp(c, scalpHair(angle, y)[i], coverage));
    atlas.set([...color.map((c) => clamp(Math.round(c), 0, 255)), 255], (row * ATLAS_W + col) * 4);
  }
}

// ---------------------------------------------------------------- Jumper shape
// Sections: height, half-width, front depth, back depth. Above the shoulders a yoke closes in to the collar.
const torsoProfile = [
  [0.84, 0.165, 0.1, 0.098],
  [0.9, 0.162, 0.1, 0.1],
  [1.0, 0.155, 0.1, 0.098],
  [1.08, 0.152, 0.11, 0.098],
  [1.16, 0.158, 0.13, 0.102],
  [1.23, 0.165, 0.133, 0.105],
  [1.29, 0.172, 0.115, 0.104],
  [1.33, 0.18, 0.098, 0.1],
  [1.36, 0.178, 0.088, 0.094],
];
function torsoSection(y) {
  let i = torsoProfile.findIndex((row) => row[0] >= y);
  if (i < 1) i = i === 0 ? 1 : torsoProfile.length - 1;
  const a = torsoProfile[i - 1],
    b = torsoProfile[i];
  const t = smoothstep(y, a[0], b[0]);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
const TORSO_SHAPE = 2.4,
  YOKE_Y = 1.36,
  YOKE_SPLIT = 0.84;
function sectionPoint(angle, y) {
  const [w, f, k] = torsoSection(y);
  const c = superCos(angle, TORSO_SHAPE);
  return new Vector3(superSin(angle, TORSO_SHAPE) * w, y, (c >= 0 ? c * f : c * k) - 0.012);
}
const neckline = (angle) => {
  const front = ((1 + Math.cos(angle)) / 2) ** 2;
  return new Vector3(Math.sin(angle) * 0.07, 1.42 - 0.025 * front, -0.02 + Math.cos(angle) * (0.064 + 0.01 * front));
};
/** Jumper surface: r in [0, 1] from hem to collar. */
function sweaterPoint(angle, r) {
  if (r <= YOKE_SPLIT) return sectionPoint(angle, lerp(torsoProfile[0][0], YOKE_Y, r / YOKE_SPLIT));
  const t = (r - YOKE_SPLIT) / (1 - YOKE_SPLIT);
  const from = sectionPoint(angle, YOKE_Y),
    to = neckline(angle);
  const p = from.clone().lerp(to, t);
  p.y = lerp(from.y, to.y, 1 - (1 - t) ** 1.7);
  return p;
}
/** Point on the jumper at an angle and height (below the yoke), pushed out along the surface normal. */
function sweaterSurface(angle, y, lift = 0) {
  const yy = Math.min(y, YOKE_Y);
  const p = sectionPoint(angle, yy);
  const n = sectionPoint(angle + 0.01, yy).sub(sectionPoint(angle - 0.01, yy)).cross(new Vector3(0, 1, 0)).normalize();
  return p.addScaledVector(n, lift);
}
function torsoWeights(p) {
  const y = p.y;
  let w;
  if (y < 0.94) w = { Hips: 1 };
  else if (y < 1.05) w = mixWeights({ Hips: 1 }, { Spine: 1 }, smoothstep(y, 0.94, 1.05));
  else if (y < 1.19) w = mixWeights({ Spine: 1 }, { Chest: 1 }, smoothstep(y, 1.05, 1.19));
  else w = { Chest: 1 };
  const shoulder = smoothstep(Math.abs(p.x), 0.1, 0.16) * smoothstep(y, 1.26, 1.34) * 0.6;
  if (shoulder > 0) w = mixWeights(w, { [p.x > 0 ? 'LeftShoulder' : 'RightShoulder']: 1 }, shoulder);
  const neck = smoothstep(y, 1.39, 1.42) * 0.3;
  if (neck > 0) w = mixWeights(w, { Neck: 1 }, neck);
  return w;
}

// --- Jumper texture: red knit with snowflakes and dots, and the penguin taken from the photo.
function knit(U, V) {
  const rib = 0.93 + 0.07 * Math.abs(Math.sin((U / 0.0055) * Math.PI));
  const row = 0.96 + 0.04 * Math.abs(Math.sin((V / 0.0045) * Math.PI));
  let white = false;
  const cell = 0.085,
    ci = Math.floor(U / cell),
    cj = Math.floor(V / cell);
  for (let di = -1; di <= 1 && !white; di++) {
    for (let dj = -1; dj <= 1 && !white; dj++) {
      const i = ci + di,
        j = cj + dj;
      const cx = (i + 0.2 + 0.6 * hash(i, j)) * cell,
        cy = (j + 0.2 + 0.6 * hash(j + 7, i + 3)) * cell;
      const kind = hash(i * 3 + 1, j * 5 + 2);
      const dx = U - cx,
        dy = V - cy,
        d = Math.hypot(dx, dy);
      if (kind < 0.45) {
        const r = 0.018 + 0.008 * hash(i + 11, j);
        if (d > r) continue;
        const phi = Math.atan2(dy, dx) + hash(i, j + 9) + 10;
        const m = phi % (Math.PI / 3);
        const delta = Math.min(m, Math.PI / 3 - m);
        const along = d * Math.cos(delta),
          across = d * Math.sin(delta);
        if (across < 0.0022 || (Math.abs(along - 0.6 * r) < 0.0018 && across < 0.3 * r) || d < 0.004) white = true;
      } else if (kind < 0.85 && d < 0.0055) white = true;
    }
  }
  if (white) return [236, 232, 228].map((c) => c * row);
  return [198, 36, 40].map((c) => c * rib * row);
}
// Body photo fit (orthographic): neckline, hem and the outer shoulders.
const bodyFit = fitSimilarity(
  [
    [0, 1.395],
    [0, 0.845],
    [-0.215, 1.33],
    [0.215, 1.33],
  ].map(([x, y]) => new Vector3(x, y, 0)),
  [
    [182, 156],
    [186, 403],
    [57, 158],
    [253, 146],
  ],
);
console.log(`Body fit: rms ${Math.sqrt(bodyFit.error / 4).toFixed(1)} px`);
const penguinOutline = [
  [112, 270],
  [140, 252],
  [155, 226],
  [190, 216],
  [215, 214],
  [250, 238],
  [262, 300],
  [272, 335],
  [270, 388],
  [108, 390],
  [104, 335],
  [116, 290],
];
// The photo's hair falls over the penguin: find hair-coloured pixels and fill them from their surroundings.
const PENGUIN_BOX = [100, 205, 280, 398];
const penguinPixels = (() => {
  const [x0, y0, x1, y1] = PENGUIN_BOX,
    w = x1 - x0,
    h = y1 - y0;
  const color = new Float32Array(w * h * 3),
    known = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = samplePhoto(x0 + x, y0 + y);
      const [r, g, b] = c;
      // Hair: warm beige/blonde, distinct from the white, black, orange, pink and purple of the design.
      const hair = r > 60 && g > 45 && g >= b && r - b > 15 && r - b < 95 && lumOf(c) < 222 && r - g < 50;
      known[y * w + x] = hair ? 0 : 1;
      color.set(c, (y * w + x) * 3);
    }
  }
  for (let pass = 0; pass < 60; pass++) {
    const next = known.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (known[y * w + x]) continue;
        const sum = [0, 0, 0];
        let n = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h || !known[yy * w + xx]) continue;
          for (let k = 0; k < 3; k++) sum[k] += color[(yy * w + xx) * 3 + k];
          n++;
        }
        if (n >= 2) {
          color.set(sum.map((v) => v / n), (y * w + x) * 3);
          next[y * w + x] = 1;
        }
      }
    }
    known.set(next);
  }
  return (px, py) => {
    const x = clamp(Math.round(px - x0), 0, w - 1),
      y = clamp(Math.round(py - y0), 0, h - 1);
    return [0, 1, 2].map((k) => color[(y * w + x) * 3 + k]);
  };
})();
const sweaterUv = (angle, r) => [angle / TAU + 0.5, (HEAD_ROWS + r * SWEATER_ROWS) / ATLAS_H];
for (let row = 0; row < SWEATER_ROWS; row++) {
  const r = (row + 0.5) / SWEATER_ROWS;
  for (let col = 0; col < ATLAS_W; col++) {
    const angle = ((col + 0.5) / ATLAS_W - 0.5) * TAU;
    const p = sweaterPoint(angle, r);
    const U = (angle + Math.PI) * 0.16,
      V = p.y;
    let color = knit(U, V);
    if (r < 0.075) color = [170, 28, 34].map((c) => c * (0.85 + 0.15 * Math.abs(Math.sin((U / 0.004) * Math.PI))));
    const facing = Math.cos(angle);
    const [px, py] = bodyFit.project(p);
    const weight = smoothstep(facing, 0.45, 0.7) * smoothstep(polygonDistance(penguinOutline, px, py), 0, 4);
    if (weight > 0) {
      const sample = penguinPixels(px, py).map((c) => c * 1.06);
      color = color.map((c, i) => lerp(c, sample[i], weight));
    }
    atlas.set([...color.map((c) => clamp(Math.round(c), 0, 255)), 255], ((HEAD_ROWS + row) * ATLAS_W + col) * 4);
  }
}
const atlasPng = encodePng(ATLAS_W, ATLAS_H, atlas);

// ---------------------------------------------------------------- Head geometry, glasses and hair
const headToWorld = (local) => local.clone().add(HEAD_ORIGIN);
const headUv = (angle, y) => [angle / TAU + 0.5, ((HEAD_TOP - y) / (HEAD_TOP - HEAD_BOTTOM)) * (HEAD_ROWS / ATLAS_H)];
const headPointWorld = (angle, y, lift) => headToWorld(headLocal(angle, y).addScaledVector(headNormal(angle, y), lift));
/** A point on the head or jumper together with its outward normal, for laying hair on it. */
const onHead = (angle, y, lift) => [headPointWorld(angle, y, lift), headNormal(angle, y)];
function onSweater(angle, y, lift) {
  const yy = Math.min(y, YOKE_Y);
  const n = sectionPoint(angle + 0.01, yy).sub(sectionPoint(angle - 0.01, yy)).cross(new Vector3(0, 1, 0)).normalize();
  // Near the top of the shoulders the hair lies on the sloping yoke, so tilt the normal upward.
  n.y += smoothstep(y, YOKE_Y - 0.03, YOKE_Y) * 0.8;
  return [sweaterSurface(angle, y, lift), n.normalize()];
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
  surface(faceMaterial, 92, 128, (r, c) => {
    const y = lerp(HEAD_BOTTOM, HEAD_TOP, r);
    const angle = (c - 0.5) * TAU;
    return { p: headToWorld(headLocal(angle, y)).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
  // Hair volume over the scalp, using the same texture.
  surface(faceMaterial, 24, 128, (r, c) => {
    const angle = (c - 0.5) * TAU;
    const start = hairline(angle) + 0.003;
    const y = lerp(start, HEAD_TOP, r);
    const thickness = (0.006 + 0.006 * smoothstep(y, 0.04, 0.11)) * smoothstep(y - start, 0, 0.018);
    const p = headLocal(angle, y).addScaledVector(headNormal(angle, y), thickness);
    return { p: headToWorld(p).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
  for (const s of [-1, 1]) {
    const earY = 0.008;
    const [width] = headSection(earY);
    const base = HEAD_ORIGIN.clone().add(new Vector3(s * (width - 0.004), earY, -0.014));
    const q = new Quaternion().setFromEuler(new Euler(-0.18, -s * 0.3, s * 0.05));
    surface(skinMaterial, 20, 32, (t, c) => {
      const theta = c * TAU;
      const front = t < 0.5;
      const r = front ? t * 2 : (1 - t) * 2;
      const lobe = smoothstep(-Math.cos(theta), 0.3, 1);
      const rz = 0.016 * (1 - 0.25 * lobe),
        ry = 0.027;
      const helix = 0.3 + 0.7 * smoothstep(-Math.sin(theta), -0.5, 0.4);
      const rim = smoothstep(r, 0.62, 0.9) * (1 - smoothstep(r, 0.93, 1)) * helix;
      const bowl = gaussian(r, 0.45);
      const thickness = front ? 0.0045 + 0.007 * rim - 0.0035 * bowl + 0.002 * (1 - r) : -0.0015;
      const local = new Vector3(s * thickness, -Math.cos(theta) * ry * r, Math.sin(theta) * rz * r * s);
      const color = earTone.clone().lerp(srgb(196, 140, 128), front ? 0.5 * bowl * (1 - rim) : 0);
      return { p: local.applyQuaternion(q).add(base).toArray(), c: color, w: headWeights };
    });
  }
}
function makeGlasses() {
  const w = { Head: 1 };
  const zG = 0.091;
  const at = (x, y, z) => headToWorld(new Vector3(x, y, z)).toArray();
  for (const s of [-1, 1]) {
    const cx = s * L.eye[0],
      cy = L.eye[1] + 0.001;
    // Round frames, slightly wider than tall.
    const ring = Array.from({ length: 37 }, (_, i) => {
      const theta = (i / 36) * TAU;
      const x = cx + superSin(theta, 2.3) * 0.0225;
      const y = cy + superCos(theta, 2.3) * 0.0205;
      const outward = Math.max(0, (x - cx) * s) / 0.0225;
      return { p: at(x, y, zG - 0.005 * outward * outward), rx: 0.0026, rz: 0.0036, w };
    });
    tube(glassesMaterial, ring, { columns: 8, segments: 2, forward: [0, 0, 1], color: frameTone });
    // Temple arm back over the ear.
    stroke(
      glassesMaterial,
      [
        [s * 0.0525, 0.027, zG - 0.006],
        [s * 0.064, 0.028, 0.06],
        [s * 0.0705, 0.027, 0.02],
        [s * 0.0725, 0.022, -0.02],
        [s * 0.071, 0.004, -0.04],
      ].map(([x, y, z]) => at(x, y, z)),
      0.0021,
      frameTone,
      w,
    );
  }
  stroke(
    glassesMaterial,
    [
      [-0.0095, 0.03, zG + 0.0005],
      [0, 0.0335, zG + 0.0015],
      [0.0095, 0.03, zG + 0.0005],
    ].map(([x, y, z]) => at(x, y, z)),
    0.0023,
    frameTone,
    w,
  );
}
function hairWeights(p) {
  if (p.y > 1.45) return { Head: 1 };
  if (p.y > 1.37) return mixWeights({ Chest: 1 }, { Head: 0.6, Neck: 0.4 }, smoothstep(p.y, 1.37, 1.45));
  if (p.y > 1.15) return { Chest: 1 };
  return mixWeights({ Spine: 0.4, Chest: 0.6 }, { Chest: 1 }, smoothstep(p.y, 1.05, 1.15));
}
/** One wavy lock: a flat ribbon through the given points, wider in the middle, tapering to the tip. */
function lock(points, normals, seed, width = 0.026, colorRange = [0, 1]) {
  const n = points.length;
  const nodes = points.map((p, i) => {
    const t = i / (n - 1);
    const normal = normals[i].clone().normalize();
    const tangent = (points[Math.min(n - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)])).normalize();
    const side = tangent.clone().cross(normal).normalize();
    const wave = Math.sin(t * Math.PI * 4.5 + seed * 3) * 0.009 * smoothstep(t, 0.3, 0.7);
    const q = p.clone().addScaledVector(side, wave);
    const rx = width * (0.8 + 0.4 * Math.sin(Math.PI * Math.min(1, t * 1.6))) * (1 - 0.55 * smoothstep(t, 0.7, 1));
    return {
      p: q.toArray(),
      n: normal.toArray(),
      rx: i === n - 1 ? 0.003 : rx,
      rz: 0.0055 * (1 - 0.4 * t),
      w: hairWeights(q),
    };
  });
  const streak = 0.96 + 0.08 * hash(seed, 2);
  const color = (u, v) => {
    const fine = 0.96 + 0.08 * valueNoise(v * 14 + seed * 5, u * 4);
    return srgb(...hairSrgb(lerp(colorRange[0], colorRange[1], u), streak * fine));
  };
  // Split the lock where its centre line leaves the helmet: the part inside hides with the face.
  const evaluate = tubeEvaluator(nodes, { shape: 2.6 });
  const centre = (u) => {
    const p = new Vector3();
    for (let k = 0; k < 8; k++) p.add(evaluate(u, k / 8).p);
    return p.divideScalar(8);
  };
  const STEPS = 200;
  let cut = 1;
  for (let i = 0; i <= STEPS; i++) {
    if (!insideHelmet(centre(i / STEPS))) {
      cut = i / STEPS;
      break;
    }
  }
  const rows = (nodes.length - 1) * 4;
  const part = (material, u0, u1) => {
    const partRows = Math.max(1, Math.round(rows * (u1 - u0)));
    surface(material, partRows, 10, (r, v) => {
      const u = lerp(u0, u1, r);
      const { p, w } = evaluate(u, v);
      return { p: p.toArray(), c: color(u, v), w };
    });
  };
  if (cut > 0) part(hairUnderHelmetMaterial, 0, cut);
  if (cut < 1) part(hairMaterial, cut, 1);
}
// Helmet shell from helmet() in src/art.ts, as src/driver.ts mounts it on the Head bone, shrunk a
// little so the visible part of a lock starts just inside the shell and the cut never shows.
const HELMET = {
  centre: new Vector3(0, 1.476 + 0.058 + 0.002 * 1.08, -0.008 + 0.01),
  radii: new Vector3(0.126 * 1.09, 0.147 * 1.08, 0.125 * 1.12).multiplyScalar(0.93),
};
function insideHelmet(p) {
  const d = p.clone().sub(HELMET.centre).divide(HELMET.radii);
  return d.lengthSq() < 1;
}
function makeHair() {
  // Back curtain: from the crown down the back of the head to the middle of the back.
  const BACK = 15;
  for (let i = 0; i < BACK; i++) {
    const f = i / (BACK - 1);
    const a = Math.PI + (f - 0.5) * 2 * 1.65;
    const ta = Math.PI + (f - 0.5) * 2 * 1.2;
    const endY = 1.08 + 0.05 * hash(i, 5);
    const lift = 0.0015 * (i % 3);
    const path = [
      onHead(a * 0.15 + Math.PI * 0.85, 0.128, 0.012),
      onHead(a, 0.1, 0.014),
      onHead(a, 0.05, 0.016),
      onHead(a, 0.0, 0.018),
      onHead(a, -0.05, 0.021),
      onSweater(ta, YOKE_Y - 0.005, 0.018),
      onSweater(ta, 1.27, 0.017),
      onSweater(ta, 1.18, 0.016),
      onSweater(ta, endY, 0.015),
    ];
    lock(path.map(([p, n]) => p.addScaledVector(n, lift)), path.map(([, n]) => n), i, 0.03);
  }
  // Front locks on both sides: from the parting over the temples and falling in front of the shoulders.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const ta = s * (0.42 + k * 0.13);
      const endY = 1.11 + 0.05 * hash(k, s + 7);
      const path = [
        onHead(s * (0.08 + k * 0.08), 0.128, 0.012),
        onHead(s * (0.45 + k * 0.14), 0.1, 0.014),
        onHead(s * (0.85 + k * 0.12), 0.06, 0.017),
        onHead(s * (1.05 + k * 0.1), 0.015, 0.02),
        onHead(s * (1.18 + k * 0.08), -0.045, 0.025),
        onSweater(ta, YOKE_Y - 0.01, 0.022),
        onSweater(ta - s * 0.03, 1.27, 0.019),
        onSweater(ta - s * 0.05, 1.19, 0.017),
        onSweater(ta - s * 0.06, endY - 0.03, 0.016),
      ];
      const lift = 0.004 + 0.0018 * k;
      lock(path.map(([p, n]) => p.addScaledVector(n, lift)), path.map(([, n]) => n), 20 + k + (s > 0 ? 10 : 0), 0.024);
    }
  }
  // Curtain bangs: short locks from the parting sweeping across the forehead to the sides.
  for (let k = 0; k < 8; k++) {
    const f = k / 7;
    const s = f < 0.5 ? -1 : 1;
    const end = lerp(-0.62, 0.62, f);
    const path = [
      onHead(s * 0.05, 0.127, 0.012),
      onHead(lerp(s * 0.08, end, 0.35), 0.105, 0.012),
      onHead(lerp(s * 0.08, end, 0.7), 0.075, 0.011),
      onHead(end, 0.05 - 0.012 * Math.abs(end), 0.01),
    ];
    const lift = 0.0012 * (k % 2);
    lock(path.map(([p, n]) => p.addScaledVector(n, lift)), path.map(([, n]) => n), 60 + k, 0.017, [0.1, 0.38]);
  }
}

// ---------------------------------------------------------------- Jumper, neck, arms and hands
function makeSweater() {
  surface(sweaterMaterial, 60, 96, (r, c) => {
    const angle = (c - 0.5) * TAU;
    const p = sweaterPoint(angle, r);
    return { p: p.toArray(), c: white, uv: sweaterUv(angle, r), w: torsoWeights(p) };
  });
  tube(
    trimMaterial,
    Array.from({ length: 33 }, (_, i) => {
      const p = sectionPoint((i / 32 - 0.5) * TAU, torsoProfile[0][0] + 0.003);
      p.x *= 1.01;
      p.z = (p.z + 0.012) * 1.01 - 0.012;
      return { p: p.toArray(), rx: 0.005, rz: 0.005, w: { Hips: 1 } };
    }),
    { columns: 8, segments: 3, forward: [0, 1, 0], color: ribTone },
  );
  tube(
    trimMaterial,
    Array.from({ length: 41 }, (_, i) => {
      const p = neckline((i / 40 - 0.5) * TAU);
      return { p: p.toArray(), rx: 0.008, rz: 0.008, w: mixWeights(torsoWeights(p), { Neck: 1 }, 0.2) };
    }),
    { columns: 8, segments: 3, forward: [0, 1, 0], color: ribTone },
  );
}
function makeNeck() {
  tube(
    skinMaterial,
    [
      { p: [0, 1.33, -0.02], rx: 0.066, rz: 0.06, w: { Chest: 1 } },
      { p: [0, 1.4, -0.02], rx: 0.05, rz: 0.048, w: { Chest: 0.5, Neck: 0.5 } },
      { p: [0, 1.44, -0.016], rx: 0.046, rz: 0.047, w: { Neck: 1 } },
      { p: [0, 1.465, -0.01], rx: 0.045, rz: 0.047, w: { Neck: 0.5, Head: 0.5 } },
      { p: [0, 1.5, -0.004], rx: 0.042, rz: 0.045, w: { Head: 1 } },
    ],
    { columns: 24, segments: 5, color: neckTone },
  );
}
function makeArm(side, s) {
  const bone = (name) => `${side}${name}`;
  // Long jumper sleeve; its pattern comes from the back of the jumper texture, the cuff is ribbed.
  tube(
    sweaterMaterial,
    [
      { p: [s * 0.13, 1.372, -0.024], rx: 0.004, rz: 0.004, w: { [bone('Shoulder')]: 1 } },
      { p: [s * 0.145, 1.362, -0.024], rx: 0.036, rz: 0.04, w: { [bone('Shoulder')]: 0.6, [bone('UpperArm')]: 0.4 } },
      { p: [s * 0.172, 1.315, -0.025], rx: 0.056, rz: 0.058, w: { [bone('Shoulder')]: 0.2, [bone('UpperArm')]: 0.8 } },
      { p: [s * 0.19, 1.2, -0.032], rx: 0.05, rz: 0.053, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.202, 1.1, -0.038], rx: 0.046, rz: 0.048, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.205, 1.07, -0.04], rx: 0.045, rz: 0.047, w: { [bone('UpperArm')]: 0.5, [bone('LowerArm')]: 0.5 } },
      { p: [s * 0.209, 1.035, -0.037], rx: 0.044, rz: 0.046, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.221, 0.92, -0.026], rx: 0.04, rz: 0.042, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.225, 0.875, -0.022], rx: 0.033, rz: 0.035, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.228, 0.845, -0.019], rx: 0.03, rz: 0.032, w: { [bone('LowerArm')]: 0.7, [bone('Hand')]: 0.3 } },
    ],
    {
      columns: 28,
      segments: 6,
      color: (u) => white.clone().multiplyScalar(u > 0.86 ? 0.82 : 1),
      uv: (u, v) => [0.02 + v * 0.25, (HEAD_ROWS + (0.85 - u * 0.65) * SWEATER_ROWS) / ATLAS_H],
    },
  );
  tube(
    skinMaterial,
    [
      { p: [s * 0.224, 0.875, -0.022], rx: 0.023, rz: 0.026, w: { [bone('LowerArm')]: 1 } },
      { p: [s * WRIST[0], WRIST[1], WRIST[2]], rx: 0.021, rz: 0.026, w: { [bone('LowerArm')]: 0.5, [bone('Hand')]: 0.5 } },
      { p: [s * (WRIST[0] + 0.001), WRIST[1] - 0.026, WRIST[2] + 0.003], rx: 0.017, rz: 0.031, w: { [bone('Hand')]: 1 } },
    ],
    { columns: 18, segments: 4, color: handTone },
  );
  makeHand(side, s);
}
function makeHand(side, s) {
  const handBone = `${side}Hand`;
  const hand = { [handBone]: 1 };
  blob(skinMaterial, [s * (WRIST[0] + 0.003), WRIST[1] - 0.045, HAND_Z + 0.002], [0.0155, 0.044, 0.037], {
    color: handTone,
    w: hand,
  });
  const nailTone = srgb(236, 196, 186);
  for (const [name, z, length] of CARTOON ? FINGERS.filter(([finger]) => finger !== 'Ring').map(([f, z, l]) => [f, z * 1.25, l * 1.05]) : FINGERS) {
    const f1 = `${side}${name}1`,
      f2 = `${side}${name}2`;
    const zf = HAND_Z + z;
    blob(skinMaterial, [s * (FINGER_X + 0.0035), KNUCKLE_Y + 0.008, zf], [0.0048, 0.009, 0.0075], {
      color: handTone,
      w: { [handBone]: 0.6, [f1]: 0.4 },
    });
    const curl = (t) => s * (FINGER_X - 0.006 * t * t);
    const nodes = [
      [-0.011, 0.0086, hand],
      [0, 0.0086, { [handBone]: 0.35, [f1]: 0.65 }],
      [0.25, 0.0082, { [f1]: 1 }],
      [0.5, 0.0077, { [f1]: 0.5, [f2]: 0.5 }],
      [0.75, 0.0072, { [f2]: 1 }],
      [0.96, 0.0063, { [f2]: 1 }],
      [1.0, 0.0001, { [f2]: 1 }],
    ].map(([t, r, w]) => ({
      p: [curl(Math.max(0, t)), KNUCKLE_Y - (t < 0 ? t : t * length), zf],
      rx: r,
      rz: r * 1.03,
      w,
    }));
    tube(skinMaterial, nodes, { columns: 10, segments: 4, forward: [s, 0, 0], color: handTone });
    blob(nailMaterial, [curl(0.9) + s * 0.0054, KNUCKLE_Y - length * 0.88, zf], [0.0018, 0.0075, 0.0055], {
      color: nailTone,
      w: { [f2]: 1 },
      rows: 6,
      columns: 10,
    });
  }
  const t1 = `${side}Thumb1`,
    t2 = `${side}Thumb2`;
  const T = THUMB.map(([x, y, z]) => new Vector3(s * x, y, z));
  const mid = (a, b) => a.clone().lerp(b, 0.5).toArray();
  const tip = T[2].clone().add(T[2].clone().sub(T[1]).multiplyScalar(0.12));
  tube(
    skinMaterial,
    [
      { p: [s * (THUMB[0][0] + 0.002), THUMB[0][1] + 0.01, THUMB[0][2] - 0.008], rx: 0.013, rz: 0.012, w: hand },
      { p: T[0].toArray(), rx: 0.0118, rz: 0.0112, w: { [handBone]: 0.4, [t1]: 0.6 } },
      { p: mid(T[0], T[1]), rx: 0.0103, rz: 0.01, w: { [t1]: 1 } },
      { p: T[1].toArray(), rx: 0.0093, rz: 0.009, w: { [t1]: 0.5, [t2]: 0.5 } },
      { p: mid(T[1], T[2]), rx: 0.0084, rz: 0.0081, w: { [t2]: 1 } },
      { p: T[2].toArray(), rx: 0.0068, rz: 0.0066, w: { [t2]: 1 } },
      { p: tip.toArray(), rx: 0.0001, rz: 0.0001, w: { [t2]: 1 } },
    ],
    { columns: 10, segments: 4, forward: [s, 0, 0], color: handTone },
  );
}

// ---------------------------------------------------------------- Joggers and trainers
function joggerColor(p, extra = 0) {
  const heather = valueNoise3(p.x * 700, p.y * 900, p.z * 700) * 0.08 + valueNoise3(p.x * 60, p.y * 80, p.z * 60) * 0.05;
  return joggerTone.clone().lerp(joggerShade, clamp(0.3 - heather * 2 + extra, 0, 1));
}
const pelvisProfile = [
  [0.95, 0.15, 0.078, 0.084],
  [0.9, 0.155, 0.08, 0.088],
  [0.86, 0.155, 0.082, 0.096],
  [0.83, 0.135, 0.08, 0.098],
  [0.805, 0.08, 0.055, 0.07],
  [0.795, 0.03, 0.022, 0.028],
  [0.792, 0.002, 0.002, 0.002],
];
function legNodes(side, s) {
  const up = `${side}UpperLeg`,
    low = `${side}LowerLeg`,
    foot = `${side}Foot`;
  return [
    { p: [s * 0.08, 0.93, 0.0], rx: 0.07, rz: 0.075, w: { Hips: 0.7, [up]: 0.3 } },
    { p: [s * 0.084, 0.82, 0.004], rx: 0.078, rz: 0.08, w: { Hips: 0.15, [up]: 0.85 } },
    { p: [s * 0.086, 0.68, 0.008], rx: 0.066, rz: 0.068, w: { [up]: 1 } },
    { p: [s * 0.088, 0.53, 0.012], rx: 0.055, rz: 0.057, w: { [up]: 1 } },
    { p: [s * 0.088, 0.48, 0.013], rx: 0.053, rz: 0.056, w: { [up]: 0.5, [low]: 0.5 } },
    { p: [s * 0.089, 0.44, 0.011], rx: 0.053, rz: 0.056, w: { [low]: 1 } },
    { p: [s * 0.09, 0.3, 0.002], rx: 0.05, rz: 0.054, w: { [low]: 1 } },
    { p: [s * 0.09, 0.14, -0.008], rx: 0.044, rz: 0.046, w: { [low]: 1 } },
    { p: [s * 0.09, 0.1, -0.01], rx: 0.042, rz: 0.044, w: { [low]: 0.9, [foot]: 0.1 } },
    { p: [s * 0.09, 0.066, -0.012], rx: 0.043, rz: 0.045, w: { [low]: 0.7, [foot]: 0.3 } },
  ];
}
function makeJoggers() {
  surface(joggerMaterial, 24, 64, (r, c) => {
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
    return { p: p.toArray(), c: joggerColor(p), w: { Hips: 1 } };
  });
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    const nodes = legNodes(side, s);
    const cuffStart = 1 - 1 / (nodes.length - 1);
    tube(joggerMaterial, nodes, {
      columns: 32,
      segments: 6,
      color: (u, v, p) => joggerColor(p, u > cuffStart ? 0.35 + 0.15 * Math.sin(v * 160) : 0),
    });
    makeShoe(side, s);
  }
}
function makeShoe(side, s) {
  const foot = `${side}Foot`,
    toes = `${side}Toes`;
  const x = s * 0.091;
  const w = (z) =>
    z < 0.07 ? { [foot]: 1 } : z < 0.13 ? mixWeights({ [foot]: 1 }, { [toes]: 1 }, smoothstep(z, 0.07, 0.13)) : { [toes]: 1 };
  const shoeNodes = [
    [-0.082, 0.052, 0.004, 0.006],
    [-0.075, 0.056, 0.027, 0.037],
    [-0.055, 0.06, 0.04, 0.05],
    [-0.018, 0.062, 0.045, 0.054],
    [0.035, 0.054, 0.047, 0.046],
    [0.09, 0.043, 0.046, 0.033],
    [0.145, 0.036, 0.042, 0.026],
    [0.176, 0.033, 0.032, 0.022],
    [0.19, 0.032, 0.016, 0.015],
    [0.194, 0.032, 0.002, 0.002],
  ];
  tube(
    shoeMaterial,
    shoeNodes.map(([z, y, rx, ry]) => ({ p: [x, y, z], rx, rz: ry, w: w(z) })),
    {
      columns: 26,
      segments: 5,
      forward: [0, 1, 0],
      shape: 2.3,
      color: (u, v, p) => shoeTone.clone().multiplyScalar(0.95 + valueNoise(p.x * 500, p.z * 500) * 0.05),
    },
  );
  tube(
    trimMaterial,
    [
      [-0.086, 0.004],
      [-0.079, 0.041],
      [-0.027, 0.05],
      [0.045, 0.053],
      [0.12, 0.05],
      [0.17, 0.039],
      [0.197, 0.02],
      [0.2, 0.004],
    ].map(([z, rx]) => ({ p: [x, 0.012, z], rx: rx + 0.001, rz: 0.012, w: w(z) })),
    { columns: 26, segments: 5, forward: [0, 1, 0], shape: 5, color: soleTone },
  );
  for (let i = 0; i < 4; i++) {
    const z = -0.004 + i * 0.02;
    const y = lerp(0.116, 0.096, i / 3) + 0.001;
    stroke(
      trimMaterial,
      [
        [x - 0.016, y - 0.006, z],
        [x, y + 0.001, z + 0.004],
        [x + 0.016, y - 0.006, z],
      ],
      0.0022,
      laceTone,
      w(z),
      5,
    );
  }
}

// ---------------------------------------------------------------- Assemble
makeHead();
makeGlasses();
makeHair();
makeNeck();
makeSweater();
makeArm('Left', 1);
makeArm('Right', -1);
makeJoggers();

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
texture.name = 'Sister face and jumper atlas';
faceMaterial.map = texture;
sweaterMaterial.map = texture;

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
model.name = 'Sister rider';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Sister body';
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
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(f, p, t));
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
// Scooter contact points, copied from tools/build-driver-2.mjs (scooter space, metres).
const RIDE = {
  hips: new Vector3(0, 0.775, -0.205),
  ankle: (s) => new Vector3(s * 0.19, 0.418, 0.088),
  wrist: (s) => new Vector3(s * 0.272, 1.105, 0.345),
  // Spine and chest pitch (driver-2 uses 0.12).
  lean: 0.26,
};
const rideReach = { leg: 0, arm: 0 };
function ridePose(phase) {
  resetPose();
  const breath = Math.sin(phase);
  bone('Hips').position.copy(RIDE.hips).add(new Vector3(0, 0.002 * Math.sin(phase * 2), 0));
  bone('Hips').quaternion.copy(eulerQ(-0.04, 0, 0));
  // She is shorter than driver-2, so she leans further forward to reach the same grips, and tips
  // her neck and head back to keep looking down the road.
  bone('Spine').quaternion.copy(eulerQ(RIDE.lean + 0.006 * breath, 0, 0));
  bone('Chest').quaternion.copy(eulerQ(RIDE.lean - 0.006 * breath, 0, 0));
  bone('Neck').quaternion.copy(eulerQ(-0.09 - (RIDE.lean - 0.12), 0, 0));
  bone('Head').quaternion.copy(eulerQ(-0.12 - (RIDE.lean - 0.12) + 0.01 * Math.sin(phase * 0.5), 0.04 * Math.sin(phase * 0.5), 0));
  model.updateMatrixWorld(true);
  const quats = {};
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    rideReach.leg = Math.max(
      rideReach.leg,
      twoBoneIK(bone(`${side}UpperLeg`), bone(`${side}LowerLeg`), bone(`${side}Foot`), RIDE.ankle(s), new Vector3(s * 0.45, 0.9, 0.7)),
    );
    setWorldQuat(bone(`${side}Foot`), eulerQ(0, s * 0.1, 0));
    rideReach.arm = Math.max(
      rideReach.arm,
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
const walk = clip('Walk', 1.0, 32, (phase) => {
  const rotate = {},
    sinP = Math.sin(phase);
  for (const [side, s, offset] of [
    ['Left', 1, 0],
    ['Right', -1, Math.PI],
  ]) {
    const p = phase + offset;
    const hip = -0.38 * Math.sin(p);
    const knee = 0.06 + 0.75 * Math.max(0, Math.cos(p + 0.35)) ** 2 + 0.1 * Math.max(0, Math.sin(p - 0.4)) ** 4;
    const ankle = -(hip + knee) * 0.55 + 0.22 * Math.max(0, Math.sin(p + 2.4)) ** 3;
    rotate[`${side}UpperLeg`] = [hip, 0, 0];
    rotate[`${side}LowerLeg`] = [knee, 0, 0];
    rotate[`${side}Foot`] = [ankle, 0, 0];
    rotate[`${side}Toes`] = [-0.25 * Math.max(0, Math.sin(p + 2.0)) ** 2, 0, 0];
    rotate[`${side}UpperArm`] = [0.26 * Math.sin(p), 0, s * 0.06];
    rotate[`${side}LowerArm`] = [-0.25 - 0.15 * Math.max(0, -Math.sin(p)), 0, 0];
    rotate[`${side}Hand`] = [-0.05, 0, 0];
    rotate[`${side}Shoulder`] = [0, 0.03 * Math.sin(p) * s, 0];
    fingerCurl(rotate, side, s, 0.25, 0.3, 0.2);
  }
  rotate.Hips = [0.01, 0.08 * sinP, 0.045 * Math.cos(phase * 2)];
  rotate.Spine = [0.01, -0.045 * sinP, -0.025 * Math.cos(phase * 2)];
  rotate.Chest = [0.01, -0.045 * sinP, 0];
  rotate.Neck = [-0.01, 0.02 * sinP, 0];
  rotate.Head = [0, 0.02 * sinP, 0];
  return { rotate, move: { Hips: [0, 0.02 * Math.cos(phase * 2) - 0.01, 0] } };
});
const idle = clip('Idle', 4, 32, (phase) => {
  const breath = Math.sin(phase * 2);
  const rotate = {
    Hips: [0, 0.015 * Math.sin(phase), 0.012 * Math.sin(phase)],
    Spine: [0.01 * breath, 0, -0.008 * Math.sin(phase)],
    Chest: [-0.012 * breath, 0, 0],
    Neck: [0.01 * breath, 0.05 * Math.sin(phase), 0],
    Head: [0.03 + 0.01 * Math.sin(phase * 3), 0.07 * Math.sin(phase), 0.02 * Math.sin(phase)],
  };
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    rotate[`${side}Shoulder`] = [0, 0, s * 0.012 * breath];
    rotate[`${side}UpperArm`] = [0.02 * Math.sin(phase + s), 0, s * 0.03];
    rotate[`${side}LowerArm`] = [-0.14 - 0.02 * breath, 0, 0];
    rotate[`${side}Hand`] = [-0.06, 0, 0];
    fingerCurl(rotate, side, s, 0.25 + 0.03 * breath, 0.3, 0.2);
  }
  return { rotate, move: { Hips: [0, 0.003 * breath, 0] } };
});
const ride = clip('Ride', 2, 16, ridePose);
console.log(
  `Ride pose: worst IK reach error legs ${(rideReach.leg * 1000).toFixed(1)} mm, arms ${(rideReach.arm * 1000).toFixed(1)} mm`,
);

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
await writeFile(new URL(CARTOON ? '../assets/sister-rider-cartoon.glb' : '../assets/sister-rider.glb', import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `Sister rider GLB written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(3)} m, clips: Idle, Walk, Ride).`,
);
