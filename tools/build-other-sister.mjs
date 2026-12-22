// Builds assets/other-sister.glb: a rigged, full-body model of the other sister, modelled after
// pictures/other-sister.png (face, long auburn hair, cream ditsy-floral sleeveless midi dress, black flats).
// It is a drop-in alternative rider for assets/driver-2.glb: same skeleton names and hierarchy, the same
// Idle, Walk and Ride clips, and the same scooter contact points (see tools/build-driver-2.mjs).
// The head is sculpted procedurally and carries a face texture projected from the photo, fitted to
// facial landmarks with a yaw/pitch-aware camera. All hair uses the 'Face and hair (photo)' material, so the
// game hides it together with the face when the helmet goes on.
// The figure is designed in driver-2's coordinate frame and scaled uniformly by BODY_SCALE at the end.
// The photo is read from pictures/other-sister-small.png: a full-resolution 640×960 crop of
// pictures/other-sister.png at (1440, 720) around the face and hair.
// node tools/build-other-sister.mjs --mima [--cartoon] builds other-sister-alternative
// using the full Mima reference sheet and the longer, split skirt from the boat photo.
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
  RepeatWrapping,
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

const MIMA = process.argv.includes('--mima');
const source = MIMA ? 'for-3d-generation/mima.png' : 'other-sister-small.png';
const photo = decodePng(await readFile(new URL('../pictures/' + source, import.meta.url)));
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
// Same layout as driver-2 (design space); everything is scaled by BODY_SCALE when the bones are created.
const BODY_SCALE = 0.96;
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
const faceMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.66 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.3 });
const skinMaterial = new MeshStandardMaterial({ name: 'Skin', vertexColors: true, roughness: 0.6, side: DoubleSide });
const dressMaterial = new MeshStandardMaterial({
  name: 'Cream floral midi dress (pattern)',
  vertexColors: true,
  roughness: 0.82,
  side: DoubleSide,
});
const shoeMaterial = new MeshStandardMaterial({ name: 'Black flats', vertexColors: true, roughness: 0.42 });
const trimMaterial = new MeshStandardMaterial({ name: 'Buttons and soles', vertexColors: true, roughness: 0.6 });
const goldMaterial = new MeshStandardMaterial({
  name: 'Gold bracelet',
  vertexColors: true,
  roughness: 0.3,
  metalness: 0.85,
});
const nailMaterial = new MeshStandardMaterial({ name: 'Nails', vertexColors: true, roughness: 0.3 });
const white = new Color(1, 1, 1);

// ---------------------------------------------------------------- Colours (sampled from the photo)
// The photo was taken at night under warm lantern light. Photo samples are white-balanced with this gain
// (estimated from the cream dress and her skin) before they go into the face texture.
const WHITE_BALANCE = MIMA ? [1, 1, 1] : [1.1, 1.32, 1.85];
const shoeTone = srgb(30, 29, 31);
const soleTone = srgb(52, 48, 46);
const buttonTone = srgb(96, 52, 44);
const goldTone = srgb(222, 178, 102);
const nailTone = srgb(238, 214, 204);
const DRESS = {
  ground: [240, 234, 214],
  flower: [140, 40, 48],
  flowerDark: [104, 28, 36],
  stem: [104, 72, 50],
  leaf: [118, 108, 62],
};
// Auburn hair: darker roots, copper lengths and lighter strands where the light catches it.
const HAIR = MIMA ? {
  root: [72, 50, 36],
  copper: [118, 82, 56],
  light: [168, 124, 86],
} : {
  root: [74, 36, 26],
  copper: [118, 58, 36],
  light: [152, 82, 50],
};
function hairSrgb(t, streak = 1) {
  const mix = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
  const c = t < 0.4 ? mix(HAIR.root, HAIR.copper, smoothstep(t, 0, 0.4)) : mix(HAIR.copper, HAIR.light, smoothstep(t, 0.4, 1) * 0.6);
  return c.map((x) => x * streak);
}

// ---------------------------------------------------------------- Head
const HEAD_ORIGIN = new Vector3(0, 1.636, 0.004);
// Horizontal head sections from under the chin to the crown: height, half-width, back, front.
// A female head; the lower face is a little longer to match her open smile.

// ---------------------------------------------------------------- Cartoon mode (--cartoon)
// Writes assets/other-sister-cartoon.glb: the same rig and clips with a yellow cartoon head (big eyes,
// muzzle, sausage nose), yellow skin and three-fingered hands, for the cartoon theme.
const CARTOON = process.argv.includes('--cartoon');
const CARTOON_YELLOW = [255, 214, 26];
const CARTOON_MALE = false;
const CARTOON_EYE = 0.025;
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
  if (MIMA) {
    const smile = 1 - (local.x / 0.034) ** 2;
    if (front > 0.5 && smile > 0 && Math.abs(y - smileY) < 0.011 * Math.sqrt(smile)) {
      color = Math.abs(y - smileY - 0.001) < 0.0075 * smile ? [255, 253, 245] : [149, 49, 54];
    }
    return y > hairline(angle) ? scalpHair(angle, y) : color;
  }
  if (front > 0.5 && Math.abs(local.x) < 0.03 && Math.abs(y - smileY) < 0.0028) color = [92, 46, 38];
  if (y > hairline(angle)) color = valueNoise(angle * 3 + y * 20, 1) > 0.55 ? [142, 68, 40] : [114, 54, 32];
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
].map(([y, ...rest]) => [y < 0 ? y * 1.1 : y, ...rest]);
if (MIMA) {
  for (const section of profile) section[1] += 0.005 * gaussian(section[0] + 0.073, 0.03);
}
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
  brow: [0.032, 0.04],
  bridge: [0, 0.026],
  tip: [0, -0.014],
  wing: [0.015, -0.018],
  cheek: [0.045, -0.01],
  mouth: [0, -0.044],
  corner: [0.032, -0.04],
  chin: [0, -0.088],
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
  // Small, straight nose with a rounded tip.
  const ridgeT = clamp((L.bridge[1] - y) / (L.bridge[1] - L.tip[1]), 0, 1);
  const overshoot = y > L.bridge[1] ? (y - L.bridge[1]) / 0.008 : y < L.tip[1] ? (L.tip[1] - y) / 0.008 : 0;
  r += (0.004 + 0.01 * ridgeT ** 1.4) * gaussian(x, 0.0065 + 0.0045 * ridgeT) * Math.exp(-(overshoot ** 2));
  const tipY = y - L.tip[1];
  r += 0.008 * gauss2(x, tipY, 0.011, tipY < 0 ? 0.013 : 0.01);
  r += 0.005 * gauss2(side - L.wing[0], y - L.wing[1], 0.008, 0.009);
  r += 0.005 * gauss2(x, y - (L.tip[1] - 0.016), 0.02, 0.009); // upper lip
  // Soft eyes and brows.
  r -= 0.007 * gauss2(side - L.eye[0], y - L.eye[1], 0.017, 0.011);
  r += 0.0025 * gauss2(side - L.eye[0], y - L.eye[1], 0.011, 0.006);
  r += 0.003 * gauss2(side - L.brow[0], y - L.brow[1], 0.022, 0.008);
  // Round, raised smiling cheeks; a wide open smile and a small chin.
  r += 0.011 * gauss2(side - L.cheek[0], y - L.cheek[1], 0.022, 0.02);
  const fold = segmentDistance(side, y, [0.02, -0.02], [0.036, -0.044]);
  r -= 0.002 * gaussian(fold, 0.003);
  r += 0.005 * gauss2(x, y - (L.mouth[1] + 0.002), 0.032, 0.022);
  const lip = MIMA ? 0.002 : 0.005;
  r += lip * gauss2(x, y - (L.mouth[1] + 0.008), 0.022, 0.006);
  r += lip * gauss2(x, y - (L.mouth[1] - 0.009), 0.019, 0.006);
  if (!MIMA) r -= 0.0025 * gauss2(x, y - L.mouth[1], 0.026, 0.004);
  r -= 0.0015 * gauss2(x, y - (L.mouth[1] - 0.02), 0.016, 0.004);
  r += 0.007 * gauss2(x, y - (L.chin[1] + 0.013), 0.018, 0.014);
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
// Pixel coordinates in the lower-right portrait of the Mima sheet or the original face crop.
const photoMarks = MIMA ? [
  [[-L.eye[0], L.eye[1]], [885, 853]],
  [[L.eye[0], L.eye[1]], [992, 848]],
  [[L.tip[0], L.tip[1]], [940, 906]],
  [[0, L.mouth[1]], [945, 961]],
  [[-L.corner[0], L.corner[1]], [897, 955]],
  [[L.corner[0], L.corner[1]], [996, 950]],
  [[0, L.chin[1]], [945, 1034]],
] : [
  [[-L.eye[0], L.eye[1]], [161.7, 348.3]],
  [[L.eye[0], L.eye[1]], [290, 318.3]],
  [[L.tip[0], L.tip[1]], [225, 415]],
  [[0, L.mouth[1]], [250, 476.7]],
  [[-L.corner[0], L.corner[1]], [190, 480]],
  [[L.corner[0], L.corner[1]], [328.3, 450.7]],
  [[0, L.chin[1]], [256, 576]],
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
if (process.env.DEBUG_DIR)
  photoMarks.forEach(([, px], i) => {
    const [x, y] = toPhoto(markPoints[i]);
    console.log(`  landmark ${i}: photo ${px.join(', ')} fitted ${x.toFixed(1)}, ${y.toFixed(1)}`);
  });
console.log(
  `Face fit: yaw ${MathUtils.radToDeg(photoCamera.yaw).toFixed(1)}°, pitch ${MathUtils.radToDeg(
    photoCamera.pitch,
  ).toFixed(1)}°, roll ${MathUtils.radToDeg(Math.atan2(photoCamera.b, photoCamera.a)).toFixed(1)}°, rms ${Math.sqrt(
    photoCamera.error / photoMarks.length,
  ).toFixed(1)} px`,
);

// Face area of the photo, bounded by her hairline and the hair falling beside her cheeks (photo pixels).
const faceOutline = MIMA ? [
  [846, 774],
  [864, 736],
  [904, 716],
  [944, 713],
  [984, 720],
  [1012, 744],
  [1027, 784],
  [1037, 834],
  [1045, 884],
  [1044, 934],
  [1036, 974],
  [1021, 1004],
  [998, 1023],
  [970, 1035],
  [945, 1038],
  [916, 1033],
  [886, 1019],
  [862, 995],
  [847, 960],
  [839, 914],
  [835, 864],
  [838, 814],
] : [
  [110, 190],
  [120, 150],
  [150, 135],
  [190, 127],
  [240, 126],
  [280, 135],
  [315, 160],
  [338, 210],
  [346, 270],
  [352, 320],
  [355, 380],
  [348, 430],
  [334, 480],
  [320, 520],
  [280, 560],
  [250, 580],
  [210, 560],
  [165, 520],
  [135, 460],
  [122, 390],
  [116, 320],
  [113, 245],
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
const skinMask = (px, py) => smoothstep(polygonDistance(faceOutline, px, py), 4, 14);
const lumOf = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
const balanced = (px, py) => samplePhoto(px, py).map((c, k) => c * WHITE_BALANCE[k]);

// --- Texture atlas: head in the top 1024×768 and space below for strand detail.
const ATLAS_W = 1024,
  ATLAS_H = 1024,
  HEAD_ROWS = 768;
const HAIR_UV = [0.5, (HEAD_ROWS + 128) / ATLAS_H];
const atlas = new Uint8Array(ATLAS_W * ATLAS_H * 4).fill(255);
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
    const c = balanced(px, py);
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
const neckTone = skinColor(-8, -8, -4);
const bodyTone = skinColor(-2, 0, 2);
console.log(`Skin tone from photo (white-balanced): rgb(${skinSrgb.map(Math.round).join(', ')})`);
// Even out the light across the face a little; the game lighting adds its own shading.
const plane = (() => {
  const ATA = Array.from({ length: 3 }, () => [0, 0, 0]),
    ATb = [0, 0, 0];
  for (let py = 0; py < photo.height; py += 2) {
    for (let px = 0; px < photo.width; px += 2) {
      if (skinMask(px, py) < 0.99) continue;
      const row = [1, px, py],
        l = lumOf(balanced(px, py));
      for (let r = 0; r < 3; r++) {
        ATb[r] += row[r] * l;
        for (let c = 0; c < 3; c++) ATA[r][c] += row[r] * row[c];
      }
    }
  }
  const [a, b, c] = solveLinear(ATA, ATb);
  return { a, b, c, mean: MIMA ? a + b * 940 + c * 884 : a + b * 235 + c * 360 };
})();
const lightGain = (px, py) => clamp((plane.mean / (plane.a + plane.b * px + plane.c * py)) ** 0.6, 0.8, 1.3);
const photoColor = (px, py) => balanced(px, py).map((x) => x * lightGain(px, py));

// Hairline height (head space) around the head; angle 0 faces forward. Long hair covers the sides.
const hairlinePoints = [
  [0, 0.108],
  [0.4, 0.096],
  [0.75, 0.07],
  [1.0, 0.04],
  [1.2, 0.0],
  [1.45, -0.04],
  [1.8, -0.07],
  [Math.PI + 0.01, -0.08],
];
function hairline(angle) {
  const a = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
  let i = hairlinePoints.findIndex(([x]) => x >= a);
  if (i < 1) i = 1;
  const [a0, y0] = hairlinePoints[i - 1],
    [a1, y1] = hairlinePoints[i];
  return lerp(y0, y1, smoothstep(a, a0, a1));
}
const PARTING = MIMA ? -0.19 : -0.08;
function scalpHair(angle, y) {
  // Strands run from the parting (slightly to her right) down and back.
  const away = Math.abs(angle - PARTING);
  const sweep = away * 1.4 - y * 6;
  const streak = valueNoise(angle * 70, sweep * 12) * 0.55 + valueNoise(angle * 190, sweep * 30) * 0.45;
  const parting = 1 - 0.35 * gaussian(angle - PARTING, 0.025) * smoothstep(y, 0.09, 0.125);
  return hairSrgb(MIMA ? 0.04 + 0.19 * streak : 0.15 + 0.45 * streak, (0.88 + 0.22 * streak) * parting);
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
    const [px, py] = toPhoto(local);
    const around = facing > 0.05 ? blurredSkin(px, py) : null;
    if (around) {
      const k = around.coverage * smoothstep(facing, 0.05, 0.35);
      const tone = around.color.map((c, i) => lerp(c, skinSrgb[i] * 0.97, downward));
      color = color.map((c, i) => lerp(c, tone[i] + mottling * 0.5, k));
    }
    const line = hairline(angle) + (valueNoise(angle * 40, 3) - 0.5) * 0.005 + (valueNoise(angle * 260, y * 90) - 0.5) * 0.006;
    const coverage = smoothstep(y - line, -0.004, 0.008);
    if (coverage > 0) color = color.map((c, i) => lerp(c, scalpHair(angle, y)[i], coverage));
    const inside = polygonDistance(faceOutline, px, py);
    const photoWeight = smoothstep(facing, 0.3, 0.6) * smoothstep(inside, 0, 8) * (1 - (MIMA ? 0.15 : 0.85) * downward);
    if (photoWeight > 0) {
      const sample = photoColor(px, py);
      color = color.map((c, i) => lerp(c, sample[i], photoWeight));
    }
    atlas.set([...color.map((c) => clamp(Math.round(c), 0, 255)), 255], (row * ATLAS_W + col) * 4);
  }
}
// Fine strands in the lower quarter of the atlas follow the curvature of each lock.
if (MIMA) {
  for (let y = HEAD_ROWS + 4; y < ATLAS_H; y++) {
    for (let x = 0; x < ATLAS_W; x++) {
      const strand = y + 1.7 * Math.sin(x * 0.014 + y * 0.06);
      const light = 172 + 55 * valueNoise(strand * 0.62, x / 150) + 28 * valueNoise(strand * 0.16, x / 280);
      const i = (y * ATLAS_W + x) * 4;
      atlas.fill(Math.round(light), i, i + 3);
    }
  }
}
const atlasPng = encodePng(ATLAS_W, ATLAS_H, atlas);
if (process.env.DEBUG_DIR) await writeFile(`${process.env.DEBUG_DIR}/atlas.png`, atlasPng);
// Where the photo's forehead hairline lands on the sculpt (to keep the synthetic hairline consistent).
{
  let best = null;
  for (let y = 0; y < HEAD_TOP; y += 0.001) {
    const [, py] = toPhoto(headLocal(0, y));
    if (!best || Math.abs(py - 126) < best.d) best = { y, d: Math.abs(py - 126) };
  }
  console.log(`Photo hairline at the centre maps to head height ${best.y.toFixed(3)} m`);
}

// ---------------------------------------------------------------- Dress pattern (a seamless tile)
// Ditsy print from the photo: small burgundy five-petal flowers with thin brown stems and olive leaves
// on a cream ground. One tile covers DRESS_TILE metres of fabric.
const DRESS_TILE = MIMA ? 0.089 : 0.11,
  TILE_PX = 256;
const dressTile = (() => {
  const shapes = [];
  const rand = (i, k) => hash(i * 7.31 + 1.7, k * 3.17 + 0.3);
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const i = gy * 4 + gx;
      const cx = (gx + 0.5 + (rand(i, 1) - 0.5) * 0.6 + (gy % 2) * 0.5) * 64,
        cy = (gy + 0.5 + (rand(i, 2) - 0.5) * 0.6) * 64;
      const r = (MIMA ? 10 : 8) + rand(i, 3) * 4;
      shapes.push({ kind: 'flower', cx, cy, r, turn: rand(i, 4) * TAU });
      // A stem curling away from the flower with two leaves.
      const dir = rand(i, 5) * TAU;
      const pts = Array.from({ length: 6 }, (_, k) => {
        const t = k / 5;
        const a = dir + Math.sin(t * 3 + i) * 0.6;
        return [cx + Math.cos(a) * (r * 0.8 + t * 26), cy + Math.sin(a) * (r * 0.8 + t * 26)];
      });
      shapes.push({ kind: 'stem', pts });
      for (const t of [0.45, 0.85]) {
        const k = Math.round(t * 5);
        const [lx, ly] = pts[k];
        const a = dir + (t < 0.6 ? 1.2 : -1.1);
        shapes.push({ kind: 'leaf', cx: lx + Math.cos(a) * 4, cy: ly + Math.sin(a) * 4, a, len: MIMA ? 8 : 5.5, wid: MIMA ? 3.8 : 2.2 });
      }
    }
  }
  const wrapD = (d) => d - TILE_PX * Math.round(d / TILE_PX);
  const pixels = new Uint8Array(TILE_PX * TILE_PX * 4);
  const SS = 3;
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = x + (sx + 0.5) / SS,
            Y = y + (sy + 0.5) / SS;
          let c = DRESS.ground;
          for (const s of shapes) {
            if (s.kind === 'stem') {
              let d = Infinity;
              for (let k = 1; k < s.pts.length; k++) {
                const [ax, ay] = s.pts[k - 1],
                  [bx, by] = s.pts[k];
                const ox = wrapD(X - ax),
                  oy = wrapD(Y - ay);
                d = Math.min(d, segmentDistance(ox, oy, [0, 0], [bx - ax, by - ay]));
              }
              if (d < 1.0) c = DRESS.stem;
            } else if (s.kind === 'leaf') {
              const dx = wrapD(X - s.cx),
                dy = wrapD(Y - s.cy);
              const u = dx * Math.cos(s.a) + dy * Math.sin(s.a),
                v = -dx * Math.sin(s.a) + dy * Math.cos(s.a);
              if ((u / s.len) ** 2 + (v / s.wid) ** 2 < 1) c = DRESS.leaf;
            } else {
              const dx = wrapD(X - s.cx),
                dy = wrapD(Y - s.cy);
              const d = Math.hypot(dx, dy),
                a = Math.atan2(dy, dx) + s.turn;
              const petal = s.r * (0.62 + 0.38 * Math.abs(Math.cos(a * 2.5)));
              if (d < petal) c = d < s.r * 0.22 ? DRESS.flowerDark : DRESS.flower;
            }
          }
          for (let k = 0; k < 3; k++) acc[k] += c[k];
        }
      }
      const o = (y * TILE_PX + x) * 4;
      pixels.set([...acc.map((v) => Math.round(v / (SS * SS))), 255], o);
    }
  }
  return encodePng(TILE_PX, TILE_PX, pixels);
})();
if (process.env.DEBUG_DIR) await writeFile(`${process.env.DEBUG_DIR}/dress-tile.png`, dressTile);
/** Dress texture coordinates: `repeats` tiles around the body, one tile per DRESS_TILE metres in height. */
const dressUv = (angle, y, repeats) => [(angle / TAU + 0.5) * repeats, -y / DRESS_TILE];

// ---------------------------------------------------------------- Torso: dress bodice and bare shoulders
// Sections: height, half-width, front depth, back depth. Above the shoulders a yoke closes in to the neck.
const torsoProfile = [
  [0.895, 0.174, 0.108, 0.11],
  [0.96, 0.162, 0.1, 0.104],
  [1.05, 0.146, 0.09, 0.094],
  [1.12, 0.142, 0.092, 0.092],
  [1.2, 0.152, 0.106, 0.096],
  [1.26, 0.162, 0.124, 0.102],
  [1.31, 0.17, 0.12, 0.104],
  [1.37, 0.18, 0.104, 0.104],
  [1.44, 0.186, 0.092, 0.098],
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
  YOKE_Y = 1.44,
  YOKE_SPLIT = 0.82;
function sectionPoint(angle, y) {
  const [w, f, k] = torsoSection(y);
  const c = superCos(angle, TORSO_SHAPE);
  const x = superSin(angle, TORSO_SHAPE) * w;
  // Two soft lobes for the bust.
  const bust = c > 0 ? 0.012 * gaussian(Math.abs(x) - 0.068, 0.045) * gaussian(y - 1.27, 0.045) * c : 0;
  return new Vector3(x, y, (c >= 0 ? c * f + bust : c * k) - 0.012);
}
const neckline = (angle) => {
  const front = ((1 + Math.cos(angle)) / 2) ** 2;
  if (MIMA) return new Vector3(Math.sin(angle) * 0.043, 1.53 - 0.022 * front, -0.017 + Math.cos(angle) * 0.045);
  return new Vector3(Math.sin(angle) * 0.066, 1.52 - 0.026 * front, -0.02 + Math.cos(angle) * (0.062 + 0.01 * front));
};
/** Torso surface: r in [0, 1] from the hips to the base of the neck. */
function torsoPoint(angle, r) {
  if (r <= YOKE_SPLIT) return sectionPoint(angle, lerp(torsoProfile[0][0], YOKE_Y, r / YOKE_SPLIT));
  const t = (r - YOKE_SPLIT) / (1 - YOKE_SPLIT);
  const from = sectionPoint(angle, YOKE_Y),
    to = neckline(angle);
  const p = from.clone().lerp(to, t);
  p.y = lerp(from.y, to.y, 1 - (1 - t) ** 1.7);
  return p;
}
const torsoR = (y) => ((y - torsoProfile[0][0]) / (YOKE_Y - torsoProfile[0][0])) * YOKE_SPLIT;
/** Top edge of the bodice: straight across the bust with a slight sweetheart dip, higher under the arms. */
function bodiceTop(angle) {
  const side = Math.abs(Math.sin(angle));
  const front = Math.cos(angle) > 0;
  return 1.3 + 0.03 * smoothstep(side, 0.55, 0.97) - (front ? 0.012 * gaussian(Math.sin(angle), 0.12) : 0.01 * (1 - side));
}
/** Point on the torso (below the yoke) pushed out along the horizontal surface normal. */
function torsoSurface(angle, y, lift = 0) {
  const yy = Math.min(y, YOKE_Y);
  const p = sectionPoint(angle, yy);
  const n = sectionPoint(angle + 0.01, yy).sub(sectionPoint(angle - 0.01, yy)).cross(new Vector3(0, 1, 0)).normalize();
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
const BODICE_REPEATS = MIMA ? 11 : 9;
function makeTorso() {
  // Dress bodice from the hips up to its top edge, then bare skin up to the neck.
  surface(dressMaterial, 48, 96, (t, c) => {
    const angle = (c - 0.5) * TAU;
    const p = torsoPoint(angle, t * torsoR(bodiceTop(angle)));
    if (MIMA && Math.cos(angle) > 0) {
      const gather = gaussian(p.x, 0.075) * gaussian(p.y - 1.254, 0.048);
      p.z += gather * (0.003 * Math.cos(390 * p.y - Math.abs(p.x) * 60) - 0.004 * gaussian(p.x, 0.009));
    }
    return { p: p.toArray(), c: white, uv: dressUv(angle, p.y, BODICE_REPEATS), w: torsoWeights(p) };
  });
  surface(skinMaterial, 24, 96, (t, c) => {
    const angle = (c - 0.5) * TAU;
    const r0 = torsoR(bodiceTop(angle));
    const p = torsoPoint(angle, lerp(r0, 1, t));
    return { p: p.toArray(), c: bodyTone, w: torsoWeights(p) };
  });
  // Finished top edge of the bodice.
  tube(
    dressMaterial,
    Array.from({ length: 65 }, (_, i) => {
      const angle = (i / 64 - 0.5) * TAU;
      const p = torsoSurface(angle, bodiceTop(angle) - 0.002, 0.001);
      return { p: p.toArray(), rx: 0.0035, rz: 0.0035, w: torsoWeights(p) };
    }),
    { columns: 8, segments: 2, forward: [0, 1, 0], color: white, uv: () => [0.02, 0.02] },
  );
  // Thin shoulder straps over the bare shoulders.
  for (const s of [-1, 1]) {
    const points = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      const angle = s * lerp(0.42, Math.PI - 0.5, t);
      const r0 = torsoR(bodiceTop(angle)) - 0.005;
      const r = lerp(r0, 0.94, Math.sin(Math.PI * t) ** 0.6);
      const p = torsoPoint(angle, r);
      const n = new Vector3(p.x, 0, p.z + 0.012).normalize();
      n.y = smoothstep(r, 0.8, 0.94) * 1.2;
      return p.addScaledVector(n.normalize(), 0.003);
    });
    tube(
      dressMaterial,
      points.map((p) => ({ p: p.toArray(), rx: MIMA ? 0.007 : 0.0055, rz: 0.0022, w: torsoWeights(p) })),
      { columns: 8, segments: 3, forward: [0, 1, 0], color: white, uv: () => [0.02, 0.02] },
    );
  }
  // A row of small buttons down the front of the bodice.
  for (let i = 0; i < 5; i++) {
    const y = 1.275 - i * 0.042;
    const p = torsoSurface(0, y, 0.002);
    blob(trimMaterial, p.toArray(), [0.0048, 0.0048, 0.0025], { color: buttonTone, w: torsoWeights(p), rows: 6, columns: 10 });
  }
}

// ---------------------------------------------------------------- Neck, arms, hands
function makeNeck() {
  tube(
    skinMaterial,
    [
      { p: [0, 1.42, -0.02], rx: 0.066, rz: 0.06, w: { Chest: 1 } },
      { p: [0, 1.49, -0.02], rx: 0.05, rz: 0.049, w: { Chest: 0.5, Neck: 0.5 } },
      { p: [0, 1.535, -0.016], rx: 0.046, rz: 0.048, w: { Neck: 1 } },
      { p: [0, 1.575, -0.01], rx: 0.045, rz: 0.048, w: { Neck: 0.5, Head: 0.5 } },
      { p: [0, 1.615, -0.004], rx: 0.042, rz: 0.045, w: { Head: 1 } },
    ],
    { columns: 24, segments: 5, color: neckTone },
  );
}
function armColor(p, s) {
  const outer = smoothstep(s * p.x, 0.24, 0.29);
  const fine = valueNoise(p.x * 400 + p.z * 300, p.y * 300) * 0.04;
  return bodyTone.clone().multiplyScalar(1 - 0.05 * outer - fine);
}
const ARM_NODES = [
  [0.13, 1.44, -0.03, 0.04, 0.045, { Shoulder: 1 }],
  [0.172, 1.432, -0.028, 0.047, 0.052, { Shoulder: 0.45, UpperArm: 0.55 }],
  [0.196, 1.37, -0.03, 0.043, 0.047, { Shoulder: 0.1, UpperArm: 0.9 }],
  [0.208, 1.29, -0.035, 0.038, 0.042, { UpperArm: 1 }],
  [0.224, 1.2, -0.042, 0.033, 0.035, { UpperArm: 1 }],
  [0.236, 1.15, -0.046, 0.032, 0.033, { UpperArm: 0.5, LowerArm: 0.5 }],
  [0.242, 1.1, -0.043, 0.035, 0.037, { LowerArm: 1 }],
  [0.25, 1.0, -0.033, 0.03, 0.033, { LowerArm: 1 }],
  [0.258, 0.92, -0.025, 0.024, 0.028, { LowerArm: 1 }],
  [0.262, 0.886, -0.02, 0.023, 0.027, { LowerArm: 0.5, Hand: 0.5 }],
  [0.264, 0.858, -0.016, 0.019, 0.031, { Hand: 1 }],
];
function makeArm(side, s) {
  const named = (w) => Object.fromEntries(Object.entries(w).map(([k, v]) => [`${side}${k}`, v]));
  tube(
    skinMaterial,
    ARM_NODES.map(([x, y, z, rx, rz, w]) => ({ p: [s * x, y, z], rx, rz, w: named(w) })),
    { columns: 24, segments: 6, color: (u, v, p) => armColor(p, s) },
  );
  makeHand(side, s);
  // Thin gold bangle on her left wrist (photo).
  if (s > 0) {
    const c = new Vector3(s * 0.2595, 0.902, -0.0225);
    tube(
      goldMaterial,
      Array.from({ length: 25 }, (_, i) => {
        const a = (i / 24) * TAU;
        return { p: [c.x + Math.sin(a) * 0.03, c.y + Math.sin(a) * 0.004, c.z + Math.cos(a) * 0.034], rx: 0.0016, rz: 0.0016, w: { LeftLowerArm: 0.8, LeftHand: 0.2 } };
      }),
      { columns: 6, segments: 2, forward: [0, 1, 0], color: goldTone },
    );
  }
}
function makeHand(side, s) {
  const hand = { [`${side}Hand`]: 1 };
  const tone = bodyTone;
  blob(skinMaterial, [s * 0.266, 0.838, HAND_Z + 0.002], [0.0155, 0.047, 0.038], { color: tone, w: hand });
  for (const [name, z, length] of CARTOON ? FINGERS.filter(([finger]) => finger !== 'Ring').map(([f, z, l]) => [f, z * 1.25, l * 1.05]) : FINGERS) {
    const f1 = `${side}${name}1`,
      f2 = `${side}${name}2`;
    const zf = HAND_Z + z * 0.92;
    blob(skinMaterial, [s * 0.2705, KNUCKLE_Y + 0.009, zf], [0.005, 0.0095, 0.0078], {
      color: tone,
      w: { [`${side}Hand`]: 0.6, [f1]: 0.4 },
    });
    const curl = (t) => s * (0.268 - 0.007 * t * t);
    const nodes = [
      [0.012, 0.0088, { [`${side}Hand`]: 1 }],
      [0, 0.0088, { [`${side}Hand`]: 0.35, [f1]: 0.65 }],
      [0.25, 0.0083, { [f1]: 1 }],
      [0.5, 0.0077, { [f1]: 0.5, [f2]: 0.5 }],
      [0.75, 0.0071, { [f2]: 1 }],
      [0.96, 0.0062, { [f2]: 1 }],
      [1.0, 0.0001, { [f2]: 1 }],
    ].map(([t, r, w], i) => ({
      p: [curl(Math.max(0, t)), KNUCKLE_Y - (i === 0 ? -t : t * length), zf],
      rx: r,
      rz: r * 1.03,
      w,
    }));
    tube(skinMaterial, nodes, { columns: 10, segments: 4, forward: [s, 0, 0], color: tone });
    // Long, pale manicured nails.
    blob(nailMaterial, [curl(0.92) + s * 0.0056, KNUCKLE_Y - length * 0.92, zf], [0.0019, 0.011, 0.0058], {
      color: nailTone,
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
      { p: [s * 0.259, 0.872, -0.004], rx: 0.0135, rz: 0.0125, w: { [`${side}Hand`]: 1 } },
      { p: [s * 0.257, 0.862, 0.004], rx: 0.012, rz: 0.0115, w: { [`${side}Hand`]: 0.4, [t1]: 0.6 } },
      { p: [s * 0.253, 0.842, 0.019], rx: 0.0105, rz: 0.0102, w: { [t1]: 1 } },
      { p: [s * 0.25, 0.822, 0.03], rx: 0.0095, rz: 0.0092, w: { [t1]: 0.5, [t2]: 0.5 } },
      { p: [s * 0.248, 0.802, 0.037], rx: 0.0086, rz: 0.0083, w: { [t2]: 1 } },
      { p: [s * 0.247, 0.79, 0.04], rx: 0.007, rz: 0.0068, w: { [t2]: 1 } },
      { p: [s * 0.247, 0.786, 0.041], rx: 0.0001, rz: 0.0001, w: { [t2]: 1 } },
    ],
    { columns: 10, segments: 4, forward: [s, 0, 0], color: tone },
  );
  blob(nailMaterial, [s * 0.2475, 0.793, 0.0442], [0.005, 0.009, 0.0019], {
    rotation: [0.35, 0, 0],
    color: nailTone,
    w: { [t2]: 1 },
    rows: 6,
    columns: 10,
  });
}

// ---------------------------------------------------------------- Skirt, legs and shoes
const HEM_Y = MIMA ? 0.35 : 0.47,
  SKIRT_TOP = 1.0,
  SKIRT_REPEATS = MIMA ? 13 : 11;
// Position the seam over her left thigh and gradually part the two edges towards the hem.
function skirtAngle(c, y) {
  if (!MIMA) return (c - 0.5) * TAU;
  const gap = 0.19 * smoothstep(0.76 - y, 0, 0.76 - HEM_Y);
  return 0.48 + gap + c * (TAU - 2 * gap);
}
/** Skirt cross-section below the bodice: half-width, front, back. Gently A-line to just below the knee
 * (the photo's dress is a little longer; this length stays clean when she sits astride the scooter). */
function skirtSection(y) {
  const t = smoothstep(0.895 - y, 0, 0.895 - HEM_Y);
  const hip = gaussian(y - 0.8, 0.07) * smoothstep(0.895 - y, 0, 0.04);
  return [lerp(0.176, 0.212, t) + 0.01 * hip, lerp(0.11, 0.148, t) + 0.006 * hip, lerp(0.112, 0.156, t) + 0.014 * hip];
}
function skirtPoint(angle, y) {
  if (y >= 0.895) return sectionPoint(angle, y).multiply(new Vector3(1.012, 1, 1.012)).add(new Vector3(0, 0, -0.0002));
  const [w, f, k] = skirtSection(y);
  const folds = 1 + smoothstep(0.85 - y, 0, 0.35) * (MIMA
    ? 0.05 + 0.052 * Math.sin(angle * 13 + y * 2) + 0.022 * Math.sin(angle * 21 - y * 3)
    : 0.03 * Math.sin(angle * 13 + 0.5));
  const c = superCos(angle, 2.3);
  return new Vector3(superSin(angle, 2.3) * w * folds, y, (c >= 0 ? c * f : c * k) * folds - 0.012);
}
function skirtWeights(angle, p) {
  const body = p.y >= 0.895 ? torsoWeights(p) : { Hips: 1 };
  // Seated, the front of the skirt lies on her lap (follows the thighs from just below the waist) while
  // the back stays with the hips and is sat on; below the knee the back hangs down with the calves.
  const front = smoothstep(Math.cos(angle), -0.3, 0.5);
  const legness = lerp(smoothstep(0.9 - p.y, 0, 0.2), smoothstep(0.97 - p.y, 0, 0.07), front);
  if (legness <= 0) return body;
  // Left half follows the left leg, right half the right one; the middle is shared.
  const blend = MIMA ? 0.4 : 0.45;
  const left = smoothstep(Math.sin(angle), -blend, blend);
  const knee = MIMA
    ? smoothstep(0.63 - p.y, 0, 0.19) * lerp(0.88, 0.13, front)
    : smoothstep(0.56 - p.y, 0, 0.08) * lerp(0.85, 0.15, front);
  const lower = MIMA ? lerp(knee, 1, smoothstep(0.5 - p.y, 0, 0.15)) : knee;
  const leg = (side) => mixWeights({ [`${side}UpperLeg`]: 1 }, { [`${side}LowerLeg`]: 1 }, lower);
  return mixWeights(body, mixWeights(leg('Right'), leg('Left'), left), legness);
}
const pelvisProfile = [
  [1.0, 0.155, 0.096, 0.1],
  [0.94, 0.16, 0.098, 0.106],
  [0.89, 0.158, 0.096, 0.108],
  [0.865, 0.135, 0.085, 0.098],
  [0.85, 0.08, 0.06, 0.068],
  [0.842, 0.03, 0.025, 0.03],
  [0.839, 0.002, 0.002, 0.002],
];
function legNodes(side, s) {
  const up = `${side}UpperLeg`,
    low = `${side}LowerLeg`,
    foot = `${side}Foot`;
  return [
    { p: [s * 0.08, 0.98, -0.006], rx: 0.058, rz: 0.062, w: { Hips: 0.7, [up]: 0.3 } },
    { p: [s * 0.088, 0.87, 0.0], rx: 0.068, rz: 0.07, w: { Hips: 0.15, [up]: 0.85 } },
    { p: [s * 0.094, 0.72, 0.008], rx: 0.062, rz: 0.064, w: { [up]: 1 } },
    { p: [s * 0.097, 0.575, 0.014], rx: 0.05, rz: 0.053, w: { [up]: 1 } },
    { p: [s * 0.097, 0.515, 0.016], rx: 0.046, rz: 0.049, w: { [up]: 0.5, [low]: 0.5 } },
    { p: [s * 0.098, 0.46, 0.01], rx: 0.045, rz: 0.049, w: { [low]: 1 } },
    { p: [s * 0.099, 0.36, -0.004], rx: 0.048, rz: 0.054, w: { [low]: 1 } },
    { p: [s * 0.1, 0.22, -0.01], rx: 0.035, rz: 0.04, w: { [low]: 1 } },
    { p: [s * 0.1, 0.12, -0.014], rx: 0.026, rz: 0.031, w: { [low]: 1 } },
    { p: [s * 0.1, 0.075, -0.014], rx: 0.029, rz: 0.038, w: { [low]: 0.6, [foot]: 0.4 } },
  ];
}
function makeSkirtAndLegs() {
  // Lining over the hips (only seen from below, e.g. when she sits astride the scooter).
  surface(dressMaterial, 24, 64, (r, c) => {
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
    return { p: p.toArray(), c: white, uv: dressUv(angle, p.y, 8), w: { Hips: 1 } };
  });
  surface(dressMaterial, 56, 112, (r, c) => {
    const y = lerp(SKIRT_TOP, HEM_Y, r);
    const angle = skirtAngle(c, y);
    const p = skirtPoint(angle, y);
    // Reserve more of the print across the centre panels, which stretch during a stride.
    const printAngle = MIMA
      ? angle + smoothstep(0.86 - y, 0, 0.44) * (0.24 * Math.sin(2 * angle) + 0.08 * Math.sin(4 * angle))
      : angle;
    return { p: p.toArray(), c: white.clone().multiplyScalar(r > 0.985 ? 0.9 : 1), uv: dressUv(printAngle, y, SKIRT_REPEATS), w: skirtWeights(angle, p) };
  }, { wrap: !MIMA });
  // Rolled hem.
  tube(
    dressMaterial,
    Array.from({ length: 113 }, (_, i) => {
      const angle = skirtAngle(i / 112, HEM_Y + 0.002);
      const p = skirtPoint(angle, HEM_Y + 0.002);
      return { p: p.toArray(), rx: 0.003, rz: 0.003, w: skirtWeights(angle, p) };
    }),
    { columns: 6, segments: 1, forward: [0, 1, 0], color: white.clone().multiplyScalar(0.9), uv: () => [0.02, 0.02] },
  );
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    tube(skinMaterial, legNodes(side, s), {
      columns: 28,
      segments: 6,
      color: (u, v, p) => bodyTone.clone().multiplyScalar(0.97 + valueNoise(p.y * 200, v * 20) * 0.03),
    });
    makeShoe(side, s);
  }
}
function makeShoe(side, s) {
  const foot = `${side}Foot`,
    toes = `${side}Toes`;
  const x = s * 0.1;
  const w = (z) =>
    z < 0.08 ? { [foot]: 1 } : z < 0.14 ? mixWeights({ [foot]: 1 }, { [toes]: 1 }, smoothstep(z, 0.08, 0.14)) : { [toes]: 1 };
  // Black ballet flats: low and slim, with a rounded toe.
  const shoeNodes = [
    [-0.088, 0.045, 0.004, 0.006],
    [-0.08, 0.048, 0.027, 0.033],
    [-0.06, 0.05, 0.038, 0.042],
    [-0.02, 0.048, 0.043, 0.042],
    [0.04, 0.042, 0.046, 0.036],
    [0.1, 0.035, 0.045, 0.028],
    [0.155, 0.03, 0.04, 0.023],
    [0.19, 0.028, 0.03, 0.019],
    [0.205, 0.027, 0.015, 0.014],
    [0.208, 0.027, 0.002, 0.002],
  ];
  tube(
    shoeMaterial,
    shoeNodes.map(([z, y, rx, ry]) => ({ p: [x, y, z], rx: MIMA && rx <= 0.004 ? 0 : rx, rz: ry, w: w(z) })),
    {
      columns: 26,
      segments: 5,
      forward: [0, 1, 0],
      shape: 2.3,
      color: (u, v, p) => {
        const top = Math.max(0, Math.cos(v * TAU));
        return shoeTone.clone().multiplyScalar(0.92 + 0.25 * top ** 4 + valueNoise(p.x * 500, p.z * 500) * 0.05);
      },
    },
  );
  tube(
    trimMaterial,
    [
      [-0.092, 0.004],
      [-0.084, 0.034],
      [-0.03, 0.044],
      [0.05, 0.048],
      [0.13, 0.046],
      [0.185, 0.035],
      [0.21, 0.018],
      [0.214, 0.004],
    ].map(([z, rx]) => ({ p: [x, 0.008, z], rx: MIMA && rx === 0.004 ? 0 : rx + 0.001, rz: 0.008, w: w(z) })),
    { columns: 26, segments: 5, forward: [0, 1, 0], shape: 5, color: soleTone },
  );
}

// ---------------------------------------------------------------- Head geometry and hair
const headToWorld = (local) => local.clone().add(HEAD_ORIGIN);
const headUv = (angle, y) => [
  angle / TAU + 0.5,
  ((HEAD_TOP - y) / (HEAD_TOP - HEAD_BOTTOM)) * (HEAD_ROWS / ATLAS_H),
];
/** A point on the head or torso together with its outward normal, for laying hair on it. */
const onHead = (angle, y, lift) => [
  headToWorld(headLocal(angle, y).addScaledVector(headNormal(angle, y), lift)),
  headNormal(angle, y),
];
function onTorso(angle, y, lift) {
  const yy = Math.min(y, YOKE_Y);
  const n = sectionPoint(angle + 0.01, yy).sub(sectionPoint(angle - 0.01, yy)).cross(new Vector3(0, 1, 0)).normalize();
  // On top of the shoulders the hair lies on the sloping yoke, so tilt the normal upward.
  n.y += smoothstep(y, YOKE_Y - 0.03, YOKE_Y) * 0.8;
  return [torsoSurface(angle, y, lift), n.normalize()];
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
  // Hair volume: a shell over the scalp, thin at the hairline and fuller on top, using the same texture.
  surface(faceMaterial, 28, 128, (r, c) => {
    const angle = (c - 0.5) * TAU;
    const start = hairline(angle) + 0.003;
    const y = lerp(start, HEAD_TOP, r);
    const thickness = (0.006 + 0.006 * smoothstep(y, 0.04, 0.11)) * smoothstep(y - start, 0, 0.016);
    const p = headLocal(angle, y).addScaledVector(headNormal(angle, y), thickness);
    return { p: headToWorld(p).toArray(), c: white, uv: headUv(angle, y), w: headWeights };
  });
}
function hairWeights(p) {
  if (p.y > 1.56) return { Head: 1 };
  if (p.y > 1.47) return mixWeights({ Chest: 1 }, { Head: 0.65, Neck: 0.35 }, smoothstep(p.y, 1.47, 1.56));
  return { Chest: 1 };
}
/** One straight lock: a flat ribbon through the given points, tapering to the tip. */
function lock(points, normals, seed, width = 0.026, colorRange = [0, 1]) {
  const n = points.length;
  const nodes = points.map((p, i) => {
    const t = i / (n - 1);
    const normal = normals[i].clone().normalize();
    const rx = width * (0.85 + 0.3 * Math.sin(Math.PI * Math.min(1, t * 1.6))) * (1 - 0.5 * smoothstep(t, 0.75, 1));
    return {
      p: p.toArray(),
      n: normal.toArray(),
      rx: MIMA ? rx * smoothstep(t, 0, 0.14) * (1 - smoothstep(t, 0.87, 1)) : i === n - 1 ? 0.004 : rx,
      rz: MIMA ? 0.005 * (1 - smoothstep(t, 0.75, 1)) : 0.0055 * (1 - 0.4 * t),
      w: hairWeights(p),
    };
  });
  const streak = MIMA ? 1.04 + 0.26 * hash(seed, 2) : 0.92 + 0.16 * hash(seed, 2);
  tube(faceMaterial, nodes, {
    columns: 10,
    segments: 4,
    shape: 2.6,
    uv: MIMA ? (u, v) => [0.02 + 0.96 * u, 0.875 + 0.078 * Math.sin(TAU * v) + 0.06 * (hash(seed, 9) - 0.5)] : () => HAIR_UV,
    color: (u, v) => {
      const fine = 0.9 + 0.2 * valueNoise(v * 16 + seed * 5, u * 3);
      return srgb(...hairSrgb(lerp(colorRange[0], colorRange[1], u), streak * fine));
    },
  });
}
function makeMimaHair(lay) {
  // Keep the lengths clear of the jaw and let them drape over the shoulders.
  const strand = (x, y, z, nx, nz) => [new Vector3(x, y, z), new Vector3(nx, 0, nz).normalize()];
  const crown = (a, y, lift) => onHead(a, CARTOON ? 0.02 + (y - 0.02) * 1.32 : y, lift);
  for (let i = 0; i < 19; i++) {
    const f = i / 9 - 1;
    const a = Math.PI - f * 1.72;
    const ta = Math.PI - f * 0.71;
    const end = 1.184 + 0.036 * f ** 2 + 0.034 * hash(i, 5);
    lay([
      crown(Math.PI - f * 0.48, 0.13, 0.004),
      crown(a, 0.103, 0.011),
      crown(a, 0.05, 0.014),
      onHead(a, 0.002, 0.017),
      strand(0.091 * f, 1.57, -0.097 + 0.094 * f ** 2, f, -1),
      strand(0.106 * f, 1.501, -0.11 + 0.042 * f ** 2, f * 0.6, -1),
      onTorso(ta, 1.412, 0.022),
      onTorso(ta, 1.325, 0.018),
      onTorso(ta, end + 0.048, 0.019),
      onTorso(ta + 0.04 * Math.sin(i), end, 0.015),
    ], 0.002 * (i % 3), i, 0.021);
  }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 12; k++) {
      const f = k / 11;
      const a = s * (0.32 + f * 0.49);
      const seed = 40 + 15 * s + k;
      const end = 1.194 + 0.072 * hash(seed, 8);
      const wave = 0.055 * Math.sin(seed * 3.8);
      lay([
        crown(PARTING - s * 0.24, 0.11 + 0.019 * f, 0.002),
        crown(PARTING + s * 0.17, 0.11 + 0.019 * f, 0.011),
        crown(PARTING + s * (0.63 + 0.93 * f), 0.099 + 0.019 * f, 0.012),
        crown(s * (0.91 + 0.61 * f), 0.07, 0.012),
        onHead(s * (1.09 + 0.54 * f), 0.027, 0.012),
        strand(s * (0.071 + 0.017 * f), 1.601, 0.062 - 0.058 * f, s, 0.48 - f),
        strand(s * (0.076 + 0.022 * f), 1.537, 0.069 - 0.037 * f, s, 1 - f),
        strand(s * (0.078 + 0.041 * f), 1.47, 0.09 - 0.028 * f, s * 0.5, 1),
        onTorso(a, 1.402, 0.016),
        onTorso(a + wave, 1.316, 0.02),
        onTorso(a + wave, end + 0.045, 0.024),
        onTorso(a + 0.06 * s - wave, end, 0.026),
      ], 0.002 * (k % 4), seed, 0.012 + hash(seed, 4) * 0.006);
    }
  }
}
function makeHair() {
  const lay = (path, lift, seed, width, range) =>
    lock(
      path.map(([p, n]) => p.addScaledVector(n, lift)),
      path.map(([, n]) => n),
      seed,
      width,
      range,
    );
  if (MIMA) return makeMimaHair(lay);
  // Back curtain: from the crown straight down the back of the head to below the shoulder blades' tops.
  const BACK = 15;
  for (let i = 0; i < BACK; i++) {
    const f = i / (BACK - 1);
    const a = Math.PI + (f - 0.5) * 2 * 1.7;
    const ta = Math.PI + (f - 0.5) * 2 * 1.15;
    const endY = 1.35 + 0.035 * hash(i, 5);
    const path = [
      onHead(Math.PI + (f - 0.5) * 0.6, 0.128, 0.009),
      onHead(a, 0.1, 0.01),
      onHead(a, 0.05, 0.011),
      onHead(a, 0.0, 0.012),
      onHead(a, -0.05, 0.016),
      onTorso(ta, YOKE_Y + 0.02, 0.02),
      onTorso(ta, 1.42, 0.016),
      onTorso(ta, endY, 0.014),
    ];
    lay(path, 0.0015 * (i % 3), i, 0.03);
  }
  // Side curtains: from the parting over the temples, past the cheeks and onto the front of the shoulders.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const f = k / 6;
      const ta = s * (0.5 + f * 0.62);
      const endY = 1.32 + 0.05 * hash(k, s + 7);
      const fall = 0.015 + 0.008 * f;
      const path = [
        onHead(PARTING + s * 0.03, lerp(0.13, 0.112, f), 0.009),
        onHead(PARTING + s * (0.35 + f * 0.5), lerp(0.11, 0.09, f), 0.01),
        onHead(s * (0.8 + f * 0.45), lerp(0.07, 0.06, f), 0.011),
        onHead(s * (1.02 + f * 0.35), 0.03, 0.012),
        onHead(s * (1.12 + f * 0.3), -0.02, fall),
        onHead(s * (1.2 + f * 0.28), -0.07, fall + 0.008),
        onTorso(ta, YOKE_Y + 0.025, 0.024),
        onTorso(ta, 1.4, 0.016),
        onTorso(ta, endY, 0.013),
      ];
      lay(path, 0.002 + 0.0012 * k, 20 + k + (s > 0 ? 10 : 0), 0.024);
    }
  }
  // A few loose strands framing the face on each side.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const path = [
        onHead(PARTING + s * 0.06, 0.124, 0.012),
        onHead(s * (0.55 + k * 0.08), 0.09, 0.012),
        onHead(s * (0.92 + k * 0.05), 0.045, 0.012),
        onHead(s * (1.04 + k * 0.05), 0.0, 0.014),
        onHead(s * (1.1 + k * 0.05), -0.05, 0.02),
        onHead(s * (1.16 + k * 0.05), -0.085, 0.024),
        onTorso(s * (0.55 + k * 0.08), 1.45, 0.026),
        onTorso(s * (0.57 + k * 0.08), 1.38, 0.016),
      ];
      lay(path, 0.006 + 0.001 * k, 60 + k + (s > 0 ? 5 : 0), 0.018, [0.1, 1]);
    }
  }
}
// ---------------------------------------------------------------- Assemble
makeHead();
makeHair();
makeNeck();
makeTorso();
makeArm('Left', 1);
makeArm('Right', -1);
makeSkirtAndLegs();

const materials = [];
const merged = [];
for (const [material, geometries] of geometryByMaterial) {
  const geometry = mergeGeometries(geometries);
  if (!geometry) throw new Error(`Could not merge ${material.name}`);
  materials.push(material);
  merged.push(geometry);
}
const bodyGeometry = mergeGeometries(merged, true);
// The figure was designed in driver-2's frame; scale it to her height (bones are scaled to match below).
bodyGeometry.scale(BODY_SCALE, BODY_SCALE, BODY_SCALE);
bodyGeometry.computeBoundingBox();
bodyGeometry.computeBoundingSphere();

const atlasImage = new (class AtlasCanvas {})();
const texture = new Texture();
texture.colorSpace = SRGBColorSpace;
texture.flipY = false;
texture.name = 'Other sister face atlas';
faceMaterial.map = texture;
const tileImage = new (class AtlasCanvas {})();
const dressTexture = new Texture();
dressTexture.colorSpace = SRGBColorSpace;
dressTexture.flipY = false;
dressTexture.wrapS = dressTexture.wrapT = RepeatWrapping;
dressTexture.name = 'Ditsy floral print';
dressMaterial.map = dressTexture;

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
  bones[i].position.copy(world).multiplyScalar(BODY_SCALE);
});
const restPositions = bones.map((bone) => bone.position.clone());
const bone = (name) => bones[boneIndex.get(name)];
const model = new Group();
model.name = 'Other sister';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Other sister body';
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
  // A little more forward lean than driver-2, so her slightly shorter arms reach the same grips.
  bone('Spine').quaternion.copy(eulerQ(0.15 + 0.006 * breath, 0, 0));
  bone('Chest').quaternion.copy(eulerQ(0.15 - 0.006 * breath, 0, 0));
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
Object.setPrototypeOf(tileImage, OffscreenCanvas.prototype);
Object.assign(tileImage, { width: TILE_PX, height: TILE_PX, png: dressTile });
dressTexture.image = tileImage;

const binary = await new GLTFExporter().parseAsync(model, { binary: true, animations: [idle, walk, ride] });
const glb = Buffer.from(binary);
const name = 'other-sister' + (MIMA ? '-alternative' : '') + (CARTOON ? '-cartoon' : '');
await writeFile(new URL('../assets/' + name + '.glb', import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `Other sister GLB written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(3)} m, clips: Idle, Walk, Ride).`,
);
