// Builds assets/mato.glb: a rigged, full-body model of Mato, after the man on the right in
// pictures/luky-mato-ela-penny.png (face crop in pictures/mato.png): slim and lean, short brown hair swept to
// the side, black rectangular thick-rimmed glasses, a big open smile, prominent ears, a plain dark navy crew-neck
// T-shirt, loose khaki chinos and plain dark grey sneakers. It is a drop-in replacement for the scooter driver
// (assets/driver-2.glb, assets/patrik.glb): the same skeleton, the same Idle, Walk and Ride clips, and the same
// `Face and hair (photo)` material for everything the helmet hides — the glasses use it too, so they vanish
// with the face when the helmet goes on. It started as a copy of tools/build-driver-2.mjs; the head is sculpted
// procedurally with a face texture projected from the photo (the painted spectacle frame is retouched out of
// the photo first, so only the modelled glasses show).
// With --cartoon it writes assets/mato-cartoon.glb instead: the same rig and clips, but a yellow cartoon head
// (big eyes, sausage nose, a wide toothy grin, flat brown side-swept hair, the same black glasses), yellow skin
// and three-fingered hands.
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

const photo = decodePng(await readFile(new URL('../pictures/mato.png', import.meta.url)));
// Retouch the black spectacle frame out of the photo: the glasses are modelled as geometry, so a frame painted
// on the skin would show twice (and would stay on the face when the 3D glasses turn away from the camera).
// Dark and grey frame pixels inside the spectacle area are masked, grown a little to catch their soft edges, and
// filled with a smooth average of the surrounding skin.
{
  const { width, height, data } = photo;
  const spectacles = [
    [118, 402],
    [200, 382],
    [350, 350],
    [470, 322],
    [565, 305],
    [584, 318],
    [584, 462],
    [540, 470],
    [420, 474],
    [360, 512],
    [240, 520],
    [176, 494],
    [118, 446],
  ];
  const insidePolygon = (polygon, px, py) => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i],
        [xj, yj] = polygon[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const eyes = [
    [276, 412],
    [462, 373],
  ];
  const lum = (i) => 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
  let mask = new Uint8Array(width * height);
  for (let y = 290; y < 530; y++) {
    for (let x = 100; x < 600; x++) {
      if (!insidePolygon(spectacles, x, y)) continue;
      if (eyes.some(([ex, ey]) => Math.hypot(x - ex, (y - ey) * 2) < 34)) continue;
      // The frame is black, its glossy edges and the lens glare are grey; the skin around is warm.
      const i = y * width + x;
      const chroma = data[i * 4] - data[i * 4 + 2];
      if (lum(i) < 55 || chroma < 38) mask[i] = 1;
    }
  }
  for (let pass = 0; pass < 6; pass++) {
    const grown = mask.slice();
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        if (mask[i] || !insidePolygon(spectacles, x, y)) continue;
        if (eyes.some(([ex, ey]) => Math.hypot(x - ex, (y - ey) * 2) < 30)) continue;
        if (mask[i - 1] || mask[i + 1] || mask[i - width] || mask[i + width]) grown[i] = 1;
      }
    }
    mask = grown;
  }
  // Fill by normalized convolution: a wide, smooth average of the nearby warm skin only (the grey lens glare
  // and the frame's glossy edges are left out), widening the kernel until every masked pixel is covered.
  const weight = new Float32Array(width * height),
    color = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const chroma = data[i * 4] - data[i * 4 + 2];
    if (mask[i] || chroma < 45 || lum(i) < 60) continue;
    weight[i] = 1;
    for (let k = 0; k < 3; k++) color[i * 3 + k] = data[i * 4 + k];
  }
  function blur(source, channels, radius) {
    const out = source.slice(),
      tmp = new Float32Array(source.length);
    for (let pass = 0; pass < 3; pass++) {
      for (const [src, dst, horizontal] of [
        [out, tmp, true],
        [tmp, out, false],
      ]) {
        const lines = horizontal ? height : width,
          length = horizontal ? width : height;
        for (let line = 0; line < lines; line++) {
          for (let k = 0; k < channels; k++) {
            const at = (j) => (horizontal ? line * width + j : j * width + line) * channels + k;
            let sum = 0;
            for (let j = 0; j <= radius && j < length; j++) sum += src[at(j)];
            for (let j = 0; j < length; j++) {
              dst[at(j)] = sum;
              if (j + radius + 1 < length) sum += src[at(j + radius + 1)];
              if (j - radius >= 0) sum -= src[at(j - radius)];
            }
          }
        }
      }
    }
    return out;
  }
  const pending = new Set();
  mask.forEach((m, i) => m && pending.add(i));
  for (const radius of [5, 10, 20, 40]) {
    if (!pending.size) break;
    const W = blur(weight, 1, radius),
      C = blur(color, 3, radius);
    for (const i of [...pending]) {
      if (W[i] < 1e-3) continue;
      const x = i % width,
        y = Math.floor(i / width);
      // A little pore-scale variation so the patch does not look airbrushed.
      const grain = (valueNoise(x * 0.5, y * 0.5) - 0.5) * 6;
      for (let k = 0; k < 3; k++) data[i * 4 + k] = clamp(Math.round(C[i * 3 + k] / W[i] + grain), 0, 255);
      pending.delete(i);
    }
  }
  if (process.env.DEBUG_DIR) await writeFile(`${process.env.DEBUG_DIR}/retouched.png`, encodePng(width, height, data));
}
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
  name: 'Navy T-shirt',
  vertexColors: true,
  roughness: 0.96,
  side: DoubleSide,
});
const chinoMaterial = new MeshStandardMaterial({
  name: 'Khaki chinos (atlas)',
  vertexColors: true,
  roughness: 0.93,
  side: DoubleSide,
});
const seatMaterial = new MeshStandardMaterial({
  name: 'Khaki chino seat',
  vertexColors: true,
  roughness: 0.93,
  side: DoubleSide,
});
const shoeMaterial = new MeshStandardMaterial({ name: 'Grey sneakers', vertexColors: true, roughness: 0.7 });
const trimMaterial = new MeshStandardMaterial({
  name: 'Laces and soles',
  vertexColors: true,
  roughness: 0.8,
  side: DoubleSide,
});
const nailMaterial = new MeshStandardMaterial({ name: 'Nails', vertexColors: true, roughness: 0.35 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Face and hair (photo)', vertexColors: true, roughness: 0.3 });
// The glasses share the face's material name so the game hides them with the face under the helmet.
const glassesMaterial = new MeshStandardMaterial({
  name: 'Face and hair (photo)',
  vertexColors: true,
  roughness: 0.28,
  metalness: 0.05,
});
const lensMaterial = new MeshStandardMaterial({
  name: 'Face and hair (photo)',
  color: srgb(214, 226, 236),
  roughness: 0.04,
  metalness: 0.1,
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
  side: DoubleSide,
});
const white = new Color(1, 1, 1);

// ---------------------------------------------------------------- Colours (sampled from the photos)
// Dark navy jersey (the photo's in-shadow chest reads rgb(24, 25, 32); lit folds are bluer).
const shirtTone = srgb(36, 40, 60);
const shirtShade = srgb(24, 26, 40);
// Khaki/beige chinos: lit rgb(150, 128, 100), shaded rgb(119, 98, 75) in the photo.
const chinoSrgb = [150, 128, 100];
const chinoShadeSrgb = [112, 92, 70];
const chinoTone = srgb(...chinoSrgb);
const chinoShade = srgb(...chinoShadeSrgb);
const shoeTone = srgb(78, 80, 86);
const soleTone = srgb(236, 234, 228);
const laceTone = srgb(226, 226, 222);
const frameTone = srgb(16, 15, 16);

// ---------------------------------------------------------------- Head
const HEAD_ORIGIN = new Vector3(0, 1.636, 0.004);
// Horizontal head sections from under the chin to the crown: height, half-width, back, front.
// Mato's face is long and narrow, with a slim jaw that tapers to a neat chin.
const profile = [
  [-0.097, 0.004, -0.03, 0.03],
  [-0.092, 0.015, -0.036, 0.05],
  [-0.085, 0.025, -0.045, 0.062],
  [-0.075, 0.032, -0.055, 0.068],
  [-0.06, 0.042, -0.064, 0.072],
  [-0.035, 0.054, -0.074, 0.076],
  [-0.005, 0.062, -0.084, 0.08],
  [0.024, 0.064, -0.091, 0.082],
  [0.05, 0.066, -0.096, 0.083],
  [0.072, 0.066, -0.098, 0.081],
  [0.09, 0.062, -0.096, 0.077],
  [0.104, 0.056, -0.088, 0.068],
  [0.115, 0.045, -0.074, 0.054],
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
  // Big open smile: round, lifted cheeks, a wide mouth with raised corners, and a firm chin.
  r += 0.004 * gauss2(side - 0.036, y + 0.018, 0.014, 0.012);
  r += 0.006 * gauss2(x, y - (L.mouth[1] - 0.002), 0.03, 0.025);
  r += 0.004 * gauss2(x, y - (L.mouth[1] + 0.004), 0.024, 0.008);
  const smileY = L.mouth[1] + 0.006 * (x / L.corner[0]) ** 2;
  r -= 0.003 * gauss2(x, y - smileY, 0.03, 0.004);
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
  [[-L.eye[0], L.eye[1]], [276, 412]],
  [[L.eye[0], L.eye[1]], [462, 373]],
  [[L.tip[0], L.tip[1]], [398, 500]],
  [[0, L.mouth[1]], [425, 578]],
  [[-L.corner[0], L.corner[1]], [330, 592]],
  [[L.corner[0], L.corner[1]], [518, 546]],
  [[0, L.chin[1]], [450, 714]],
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

// Face and hair area of the photo (no ears, background or T-shirt), in photo pixels (pictures/mato.png).
const faceOutline = [
  [128, 300],
  [136, 215],
  [178, 128],
  [255, 70],
  [350, 46],
  [445, 52],
  [505, 92],
  [545, 165],
  [565, 250],
  [574, 330],
  [580, 430],
  [592, 500],
  [592, 568],
  [566, 630],
  [526, 684],
  [470, 716],
  [412, 722],
  [345, 704],
  [284, 668],
  [238, 614],
  [212, 556],
  [200, 486],
  [178, 428],
  [140, 380],
];
// Hair part of the photo (everything above the hairline, and the short sides).
const hairOutline = [
  [40, 0],
  [690, 0],
  [690, 330],
  [578, 330],
  [566, 268],
  [540, 205],
  [495, 165],
  [420, 146],
  [335, 150],
  [255, 172],
  [195, 210],
  [155, 262],
  [138, 330],
  [40, 340],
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
  return { a, b, c, mean: a + b * 400 + c * 470 };
})();
function photoColor(px, py) {
  const expected = plane.a + plane.b * px + plane.c * py;
  const gain = clamp((plane.mean / expected) ** 0.75, 0.7, 1.5);
  return samplePhoto(px, py).map((c) => c * gain);
}

// Hairline height (head space) around the head; angle 0 faces forward, negative angles are his right.
// A high forehead (the photo's hairline sits ~0.08 m above the eyes) with slightly receding temples.
const hairlinePoints = [
  [0, 0.1],
  [0.45, 0.095],
  [0.8, 0.078],
  [1.05, 0.062],
  [1.22, 0.04],
  [1.34, 0.014],
  [1.44, 0.036],
  [1.56, 0.05],
  [1.8, 0.05],
  [1.95, 0.018],
  [2.2, -0.036],
  [2.6, -0.06],
  [Math.PI + 0.01, -0.064],
];
// His hair is parted high on his right and swept across to his left.
const PARTING = -0.72;
function hairline(angle) {
  const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
  const a = Math.abs(wrapped);
  let i = hairlinePoints.findIndex(([x]) => x >= a);
  if (i < 1) i = 1;
  const [a0, y0] = hairlinePoints[i - 1],
    [a1, y1] = hairlinePoints[i];
  return lerp(y0, y1, smoothstep(a, a0, a1));
}

// Flat cartoon colours: yellow skin, a wide open grin with a row of teeth and two-tone brown hair.
function cartoonHeadColor(angle, y, local) {
  let color = [...CARTOON_YELLOW];
  const front = Math.cos(angle);
  const x = local.x;
  if (front > 0.45 && Math.abs(x) < 0.036) {
    const k = (x / 0.034) ** 2;
    const top = -0.045 + 0.009 * k;
    const bottom = -0.047 - 0.017 * Math.max(0, 1 - k);
    if (y < top + 0.0022 && y > bottom - 0.0022 && k < 1.05) {
      color = [92, 46, 38];
      if (y < top - 0.0008 && y > bottom + 0.0008 && k < 0.92) {
        color = y > top - 0.0075 ? [250, 248, 240] : [150, 52, 52];
        // Gaps between the teeth.
        if (y > top - 0.0075 && Math.abs(((x / 0.0085) % 1 + 1) % 1 - 0.5) > 0.46) color = [205, 200, 190];
      }
    }
  }
  const line = hairline(angle);
  if (y > line) {
    const sweep = valueNoise(angle * 4 + y * 14, 1) > 0.55;
    color = sweep ? [96, 68, 48] : [120, 88, 62];
    if (Math.abs(angle - PARTING) < 0.03 && y > 0.06) color = [76, 54, 38];
  }
  return color;
}

// --- Texture atlas: head in the top 1024×768 (cylindrical layout).
const ATLAS_W = 1024,
  ATLAS_H = 1024,
  HEAD_ROWS = 768;
const atlas = new Uint8Array(ATLAS_W * ATLAS_H * 4);
// Masked blur of the skin: lets plain skin around the face pick up the photo's local tone.
const BLUR_R = 24;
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
// Fair skin; the forearms in the photo read rgb(209, 169, 149) in sunlight.
const armTone = CARTOON ? srgb(...CARTOON_YELLOW) : srgb(206, 160, 138);
console.log(`Skin tone from photo: rgb(${skinSrgb.map(Math.round).join(', ')})`);

// Mid brown hair with sun-lightened tips; the clipped sides read a little darker and duller.
const hairBase = [112, 86, 66],
  hairLight = [152, 118, 90],
  hairDark = [70, 52, 40],
  hairGrey = [92, 76, 64];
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
    // Clean-shaven: only a faint warm flush on the cheeks.
    const flush = gauss2(Math.abs(local.x) - 0.04, y + 0.012, 0.018, 0.016) * smoothstep(Math.cos(angle), 0.3, 0.8);
    color = color.map((c, i) => c + [8, -4, -2][i] * flush);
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
      // Strands sweep across to his left from the parting on his right.
      const sweep = (angle - PARTING) * 1.1 + y * 3;
      const streak = valueNoise(sweep * 60, y * 30 + angle * 8) * 0.55 + valueNoise(sweep * 170, y * 90) * 0.45;
      const grey = smoothstep(Math.abs(Math.sin(angle)), 0.55, 1) * 0.55 + 0.1;
      const parting = gaussian(angle - PARTING, 0.025) * smoothstep(y, 0.06, 0.09);
      const hair = hairBase.map((c, i) =>
        lerp(lerp(lerp(hairDark[i], hairLight[i], streak), hairGrey[i], grey), skinSrgb[i] * 0.8, parting * 0.6),
      );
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
// Trouser legs: bottom quarter of the atlas, left leg in the left half, right leg in the right half.
// Texels are painted at the exact 3D point of the leg tube.
const LEG_ROWS = ATLAS_H - HEAD_ROWS;
// Two texel rows of margin keep the head texture from bleeding into the top of the legs.
const legUv = (s, u, v) => [(s > 0 ? 0 : 0.5) + v * 0.5, (HEAD_ROWS + 2 + u * (LEG_ROWS - 4)) / ATLAS_H];
for (const s of [1, -1]) {
  const evaluate = tubeEvaluator(legNodes(s > 0 ? 'Left' : 'Right', s));
  for (let row = 0; row < LEG_ROWS; row++) {
    for (let col = 0; col < ATLAS_W / 2; col++) {
      const { p } = evaluate((row + 0.5) / LEG_ROWS, (col + 0.5) / (ATLAS_W / 2));
      const c = chinoSharp(p, s, (col + 0.5) / (ATLAS_W / 2));
      const o = ((HEAD_ROWS + row) * ATLAS_W + col + (s > 0 ? 0 : ATLAS_W / 2)) * 4;
      atlas.set([...c, 255], o);
    }
  }
}
const atlasPng = encodePng(ATLAS_W, ATLAS_H, atlas);
if (process.env.DEBUG_DIR) await writeFile(`${process.env.DEBUG_DIR}/atlas${CARTOON ? '-cartoon' : ''}.png`, atlasPng);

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
    // Short on the sides, longer on top, with the swept front lifted over the forehead and a dip at the parting.
    const sides = smoothstep(Math.abs(Math.sin(angle)), 0.6, 0.95) * (1 - smoothstep(y, 0.06, 0.09));
    const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
    const thickness =
      (0.004 +
        0.008 * smoothstep(y, 0.05, 0.11) +
        0.007 * front * smoothstep(y, 0.08, 0.115) +
        0.002 * gaussian(wrapped + 0.1, 0.5) * smoothstep(y, 0.07, 0.1) -
        0.0015 * sides) *
      (1 - 0.45 * gaussian(wrapped - PARTING, 0.05) * smoothstep(y, 0.06, 0.09)) *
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
  makeGlasses();
  // Ears: a lens-shaped shell with a rim, a hollow bowl and a lobe.
  for (const s of [-1, 1]) {
    const earY = 0.012;
    const [width] = headSection(earY);
    // Mato's ears are large and stand out from the head.
    const base = HEAD_ORIGIN.clone().add(new Vector3(s * (width - 0.002), earY, -0.014));
    const q = new Quaternion().setFromEuler(new Euler(-0.14, -s * 0.62, s * 0.08));
    surface(skinMaterial, 24, 36, (t, c) => {
      const theta = c * TAU;
      const front = t < 0.5;
      const r = front ? t * 2 : (1 - t) * 2;
      const lobe = smoothstep(-Math.cos(theta), 0.3, 1);
      const rz = 0.02 * (1 - 0.25 * lobe),
        ry = 0.034;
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

// ---------------------------------------------------------------- Glasses
// Black rectangular, thick-rimmed acetate frames: two rounded-rectangle rims (heavier along the top), a
// keyhole bridge, hinge blocks and temples running back over the ears, plus faintly tinted lenses. Everything
// is weighted to the Head and uses materials named like the face, so the helmet hides the glasses with it.
function makeGlasses() {
  const w = { Head: 1 };
  // Lens layout in head space, fitted to the frame in the photo (the eyes sit in the upper half of the lens).
  const G = CARTOON
    ? { cx: 0.0325, cy: 0.031, hw: 0.0285, hh: 0.0315, z0: 0.119, wrap: 2.2, corner: 0.012, temple: 0.078 }
    : { cx: 0.0315, cy: 0.0145, hw: 0.0255, hh: 0.0165, z0: 0.0975, wrap: 3.0, corner: 0.006, temple: 0.069 };
  const frontZ = (x) => G.z0 - G.wrap * x * x;
  const at = (x, y, dz = 0) => HEAD_ORIGIN.clone().add(new Vector3(x, y, frontZ(x) + dz));
  /** Point on a rounded rectangle around (cx, cy), t in [0, 1) clockwise from the top middle. */
  function rimPoint(s, t) {
    const { hw, hh, corner: r } = G;
    const straightX = hw - r,
      straightY = hh - r;
    const perimeter = 4 * straightX + 4 * straightY + TAU * r;
    let d = (((t % 1) + 1) % 1) * perimeter;
    const segments = [
      ['line', straightX, [0, hh], [1, 0]],
      ['arc', (Math.PI / 2) * r, [straightX, straightY], Math.PI / 2, 0],
      ['line', 2 * straightY, [hw, straightY], [0, -1]],
      ['arc', (Math.PI / 2) * r, [straightX, -straightY], 0, -Math.PI / 2],
      ['line', 2 * straightX, [straightX, -hh], [-1, 0]],
      ['arc', (Math.PI / 2) * r, [-straightX, -straightY], -Math.PI / 2, -Math.PI],
      ['line', 2 * straightY, [-hw, -straightY], [0, 1]],
      ['arc', (Math.PI / 2) * r, [-straightX, straightY], Math.PI, Math.PI / 2],
      ['line', straightX, [-straightX, hh], [1, 0]],
    ];
    for (const [kind, length, start, a0, a1] of segments) {
      if (d <= length + 1e-9) {
        let x, y;
        if (kind === 'line') {
          x = start[0] + a0[0] * Math.min(d, length);
          y = start[1] + a0[1] * Math.min(d, length);
        } else {
          const angle = lerp(a0, a1, Math.min(d, length) / length);
          x = start[0] + Math.cos(angle) * r;
          y = start[1] + Math.sin(angle) * r;
        }
        // The lenses are a touch narrower towards the nose, like the frames in the photo.
        const inner = s * x < 0 ? 1 - 0.08 * smoothstep(-y / hh, -0.2, 1) : 1;
        return [G.cx * s + x * inner, G.cy + y];
      }
      d -= length;
    }
    return [G.cx * s, G.cy + hh];
  }
  const rimWidth = (y) => (CARTOON ? 0.0036 : 0.003) + (CARTOON ? 0.0016 : 0.0016) * smoothstep(y - G.cy, 0, G.hh);
  for (const s of [-1, 1]) {
    const steps = 72;
    tube(
      glassesMaterial,
      Array.from({ length: steps + 3 }, (_, i) => {
        const [x, y] = rimPoint(s, (i - 1) / steps);
        const r = rimWidth(y);
        return { p: at(x, y, -0.001).toArray(), rx: r, rz: CARTOON ? 0.0036 : 0.0032, w };
      }),
      { columns: 10, segments: 2, forward: [0, 0, 1], shape: 3.2, color: frameTone },
    );
    // Lens: a gently curved pane filling the rim.
    surface(
      lensMaterial,
      10,
      48,
      (r, c) => {
        const [ex, ey] = rimPoint(s, c);
        const x = lerp(G.cx * s, ex, r),
          y = lerp(G.cy, ey, r);
        return { p: at(x, y, -0.0012 + 0.0015 * (1 - r * r)).toArray(), c: white, w };
      },
      { wrap: true },
    );
    // Hinge block at the outer top corner, and the temple running back over the ear.
    const hingeX = s * (G.cx + G.hw + 0.002),
      hingeY = G.cy + G.hh - 0.006;
    const hinge = at(hingeX, hingeY, -0.003);
    blob(glassesMaterial, hinge.toArray(), [0.0042, 0.0046, 0.006], { color: frameTone, w, rows: 8, columns: 12 });
    const earY = 0.012;
    const templeY = hingeY - 0.002;
    const back = [
      hinge.clone(),
      HEAD_ORIGIN.clone().add(new Vector3(s * G.temple, templeY, hinge.z - HEAD_ORIGIN.z - 0.02)),
      HEAD_ORIGIN.clone().add(new Vector3(s * (G.temple + 0.001), lerp(templeY, earY + 0.03, 0.5), 0.02)),
      HEAD_ORIGIN.clone().add(new Vector3(s * (G.temple + 0.002), earY + 0.03, -0.014)),
      HEAD_ORIGIN.clone().add(new Vector3(s * (G.temple - 0.002), earY + 0.018, -0.032)),
      HEAD_ORIGIN.clone().add(new Vector3(s * (G.temple - 0.005), earY + 0.002, -0.038)),
    ];
    tube(
      glassesMaterial,
      back.map((p, i) => ({
        p: p.toArray(),
        rx: i === 0 ? 0.0034 : 0.0017,
        rz: i === 0 ? 0.0042 : lerp(0.0036, 0.0022, i / (back.length - 1)),
        w,
      })),
      { columns: 8, segments: 6, forward: [0, 1, 0], shape: 3, color: frameTone },
    );
    // Nose pad (part of the acetate rim on the inner lower edge).
    blob(glassesMaterial, at(s * (G.cx - G.hw + 0.004), G.cy - 0.003, -0.006).toArray(), [0.002, 0.005, 0.0025], {
      color: frameTone,
      w,
      rows: 6,
      columns: 8,
    });
  }
  // Keyhole bridge over the nose, joining the rims at their top inner corners.
  const bridgeX = G.cx - G.hw + 0.002;
  tube(
    glassesMaterial,
    [-1, -0.5, 0, 0.5, 1].map((t) => {
      const x = t * bridgeX;
      const y = G.cy + G.hh * 0.45 + 0.004 * (1 - t * t);
      return { p: at(x, y, -0.0005 + 0.002 * (1 - t * t)).toArray(), rx: CARTOON ? 0.003 : 0.0024, rz: CARTOON ? 0.0034 : 0.0028, w };
    }),
    { columns: 10, segments: 4, forward: [0, 0, 1], shape: 3, color: frameTone },
  );
}

// ---------------------------------------------------------------- T-shirt
// Sections: height, half-width, front depth, back depth. Above the shoulders a yoke closes in to the collar.
// Mato is slim and lean: a flat stomach and chest, the loose plain tee hanging straight to below the belt.
const torsoProfile = [
  [0.885, 0.178, 0.12, 0.116],
  [0.96, 0.174, 0.12, 0.114],
  [1.05, 0.164, 0.114, 0.106],
  [1.15, 0.16, 0.104, 0.1],
  [1.25, 0.172, 0.112, 0.106],
  [1.33, 0.184, 0.116, 0.11],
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
  // Soft cotton jersey with a few loose folds across the stomach.
  const heather = valueNoise(p.x * 700 + p.z * 300, p.y * 900) * 0.06 + valueNoise(p.x * 90, p.y * 120 + p.z * 60) * 0.05;
  const fold = smoothstep(1.2 - p.y, 0, 0.2) * (valueNoise(p.x * 18, p.y * 7) - 0.5) * 0.5;
  return shirtTone.clone().lerp(shirtShade, clamp(0.25 - heather * 2 + fold + extra, 0, 1));
}
function makeShirt() {
  surface(shirtMaterial, 60, 76, (r, c) => {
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
  // Short T-shirt sleeve.
  tube(
    shirtMaterial,
    [
      { p: [s * 0.16, 1.458, -0.026], rx: 0.004, rz: 0.004, w: { [bone('Shoulder')]: 1 } },
      { p: [s * 0.175, 1.444, -0.026], rx: 0.036, rz: 0.04, w: { [bone('Shoulder')]: 0.6, [bone('UpperArm')]: 0.4 } },
      { p: [s * 0.196, 1.41, -0.027], rx: 0.057, rz: 0.062, w: { [bone('Shoulder')]: 0.2, [bone('UpperArm')]: 0.8 } },
      { p: [s * 0.207, 1.34, -0.031], rx: 0.057, rz: 0.061, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.214, 1.28, -0.034], rx: 0.056, rz: 0.06, w: { [bone('UpperArm')]: 1 } },
    ],
    { columns: 28, segments: 6, color: (u, v, p) => shirtColor(p, u > 0.9 ? 0.35 : 0) },
  );
  // Bare arm from inside the sleeve to the wrist.
  tube(
    skinMaterial,
    [
      { p: [s * 0.19, 1.41, -0.028], rx: 0.047, rz: 0.05, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.205, 1.3, -0.034], rx: 0.045, rz: 0.05, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.224, 1.2, -0.042], rx: 0.039, rz: 0.041, w: { [bone('UpperArm')]: 1 } },
      { p: [s * 0.236, 1.15, -0.046], rx: 0.038, rz: 0.039, w: { [bone('UpperArm')]: 0.5, [bone('LowerArm')]: 0.5 } },
      { p: [s * 0.242, 1.1, -0.043], rx: 0.042, rz: 0.044, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.25, 1.0, -0.033], rx: 0.036, rz: 0.039, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.258, 0.92, -0.025], rx: 0.029, rz: 0.033, w: { [bone('LowerArm')]: 1 } },
      { p: [s * 0.262, 0.886, -0.02], rx: 0.027, rz: 0.032, w: { [bone('LowerArm')]: 0.5, [bone('Hand')]: 0.5 } },
      { p: [s * 0.264, 0.858, -0.016], rx: 0.022, rz: 0.036, w: { [bone('Hand')]: 1 } },
    ],
    { columns: 26, segments: 6, color: (u, v, p) => armColor(p, s) },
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

// ---------------------------------------------------------------- Khaki chinos and sneakers
/** Chino cloth at a point of a trouser leg: fine twill, soft creases at the knee and bunching above the hem. */
function chinoFold(p, around) {
  const twill = valueNoise3(p.x * 1400 + p.y * 1400, p.y * 300, p.z * 1400) * 0.06;
  const knee = gaussian(p.y - 0.5, 0.07) * (0.5 + 0.5 * Math.sin(p.y * 160 + around * 3 + valueNoise(p.y * 20, around) * 3));
  const hem = smoothstep(0.24 - p.y, 0, 0.14) * (0.5 + 0.5 * Math.sin(p.y * 210 + around * 4 + valueNoise(p.y * 30, around * 2) * 4));
  const lap = gaussian(p.y - 0.8, 0.09) * (0.5 + 0.5 * Math.sin(p.y * 90 + around * 2.5));
  return clamp(0.18 + knee * 0.35 + hem * 0.45 + lap * 0.25 - twill * 2, 0, 1);
}
function chinoColor(p) {
  // The seat and waist: plain cloth with the fly seam down the front.
  const around = Math.atan2(p.x, p.z);
  let shade = chinoFold(p, around);
  if (p.z > 0 && Math.abs(p.x - 0.008) < 0.0025 && p.y > 0.86) shade = 0.75;
  return chinoTone.clone().lerp(chinoShade, shade);
}
function chinoSharp(p, s, v) {
  const around = v * TAU;
  let shade = chinoFold(p, around);
  // Outer side seam, and the slanted front pocket opening running down to it.
  const outer = s > 0 ? 0.75 : 0.25;
  const fromOuter = Math.atan2(Math.sin((v - outer) * TAU), Math.cos((v - outer) * TAU));
  const toFront = -s * fromOuter;
  if (Math.abs(fromOuter) < 0.035) shade = Math.max(shade, 0.6);
  const pocketY = lerp(0.86, 0.985, clamp(toFront / 0.55, 0, 1));
  if (toFront > 0 && toFront < 0.6 && Math.abs(p.y - pocketY) < 0.004) shade = 0.85;
  // Pressed front crease, faint.
  const fromFront = Math.atan2(Math.sin(v * TAU), Math.cos(v * TAU));
  if (Math.abs(fromFront) < 0.03 && p.y < 0.8) shade = Math.max(0, shade - 0.12);
  return chinoSrgb.map((x, i) => lerp(x, chinoShadeSrgb[i], shade)).map((x) => clamp(Math.round(x), 0, 255));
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
// Loose, straight chino legs, a little roomier below the knee than slim trousers, breaking over the shoes.
function legNodes(side, s) {
  const up = `${side}UpperLeg`,
    low = `${side}LowerLeg`,
    foot = `${side}Foot`;
  return [
    { p: [s * 0.086, 1.0, 0.0], rx: 0.074, rz: 0.08, w: { Hips: 0.7, [up]: 0.3 } },
    { p: [s * 0.09, 0.87, 0.004], rx: 0.083, rz: 0.086, w: { Hips: 0.15, [up]: 0.85 } },
    { p: [s * 0.094, 0.72, 0.008], rx: 0.076, rz: 0.079, w: { [up]: 1 } },
    { p: [s * 0.097, 0.57, 0.012], rx: 0.067, rz: 0.07, w: { [up]: 1 } },
    { p: [s * 0.097, 0.515, 0.013], rx: 0.065, rz: 0.068, w: { [up]: 0.5, [low]: 0.5 } },
    { p: [s * 0.098, 0.47, 0.011], rx: 0.064, rz: 0.067, w: { [low]: 1 } },
    { p: [s * 0.099, 0.33, 0.002], rx: 0.062, rz: 0.065, w: { [low]: 1 } },
    { p: [s * 0.1, 0.17, -0.008], rx: 0.061, rz: 0.065, w: { [low]: 1 } },
    { p: [s * 0.1, 0.075, -0.01], rx: 0.065, rz: 0.072, w: { [low]: 0.75, [foot]: 0.25 } },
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
    return { p: p.toArray(), c: chinoColor(p), w: { Hips: 1 } };
  });
  for (const [side, s] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    const nodes = legNodes(side, s);
    tube(chinoMaterial, nodes, {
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
        // Plain dark grey canvas sneaker with a white rubber midsole wrapping its lower edge.
        const top = Math.max(0, Math.cos(v * TAU));
        if (Math.cos(v * TAU) < -0.5) return soleTone.clone().multiplyScalar(0.96);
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

// ---------------------------------------------------------------- Assemble
makeHead();
makeNeck();
makeShirt();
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
chinoMaterial.map = texture;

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
await writeFile(new URL(CARTOON ? '../assets/mato-cartoon.glb' : '../assets/mato.glb', import.meta.url), glb);
const box = bodyGeometry.boundingBox;
console.log(
  `Mato GLB written (${Math.round(glb.length / 1024)} KiB, ${bodyGeometry.getAttribute('position').count} vertices, ` +
    `${bones.length} bones, height ${box.max.y.toFixed(3)} m, clips: Idle, Walk, Ride).`,
);
