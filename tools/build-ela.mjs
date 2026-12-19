// Builds assets/ela.glb: a rigged model of Ela, the small ginger terrier mix on the left of
// pictures/luky-mato-ela-penny.png. She is about 30 cm at the shoulder and 45 cm long, with a wiry, shaggy
// sandy-ginger coat that frosts to cream at the tips, a cream muzzle and beard, long wispy cheek and brow
// hair, big upright fringed ears (ginger outside, pale inside), dark round eyes, a black nose, slim legs
// with light paws and a bushy plumed tail.
// The body is one SkinnedMesh: tubes swept from cross-sections (with noisy, strand-ridged displacement)
// plus several hundred tapered tuft strands, coloured per vertex and multiplied by a small tiling
// strand-streak texture. Metres, y up, facing +z, her left is +x; bones carry no rest rotation.
// Clips: Idle, Walk, Run, Sit, Lie (all seamless loops; Lie is the pose from the photo).
// With --cartoon it writes assets/ela-cartoon.glb instead: same rig and clips, a bigger head with big
// cartoon eyes, flat two-tone colours, smooth body and a few chunky stylised tufts.
// Run with: node tools/build-ela.mjs && node tools/build-ela.mjs --cartoon
import { writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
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
  RepeatWrapping,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CARTOON = process.argv.includes('--cartoon');
const { lerp, clamp, smoothstep } = MathUtils;
const TAU = Math.PI * 2;
const V = (x, y, z) => new Vector3(x, y, z);

// ---------------------------------------------------------------- Deterministic noise
let seed = 20241224;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const range = (a, b) => lerp(a, b, rand());
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise3(x, y, z) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi),
    v = f(y - yi),
    w = f(z - zi);
  const plane = (zz) =>
    lerp(lerp(hash3(xi, yi, zz), hash3(xi + 1, yi, zz), u), lerp(hash3(xi, yi + 1, zz), hash3(xi + 1, yi + 1, zz), u), v);
  return lerp(plane(zi), plane(zi + 1), w);
}
const fbm = (x, y, z) => 0.6 * noise3(x, y, z) + 0.3 * noise3(x * 2.1 + 5, y * 2.1, z * 2.1) + 0.1 * noise3(x * 4.3, y * 4.3 + 9, z * 4.3);

// ---------------------------------------------------------------- Colours (sampled from the photo, lifted
// to compensate for the strand texture, which darkens by ~14% on average)
const rgb = (r, g, b) => new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
const pal = CARTOON
  ? {
      ginger: rgb(232, 150, 72),
      sandy: rgb(240, 170, 96),
      cream: rgb(252, 228, 186),
      paw: rgb(255, 240, 214),
      earOut: rgb(214, 124, 56),
      earIn: rgb(250, 190, 160),
      muzzle: rgb(252, 232, 196),
      dark: rgb(26, 20, 18),
      iris: rgb(96, 54, 26),
      white: rgb(255, 255, 255),
      nose: rgb(30, 24, 24),
      mouth: rgb(90, 26, 30),
      tongue: rgb(236, 110, 120),
      nail: rgb(70, 56, 48),
    }
  : {
      ginger: rgb(210, 140, 84),
      sandy: rgb(222, 168, 116),
      cream: rgb(246, 222, 188),
      paw: rgb(246, 232, 216),
      earOut: rgb(176, 104, 56),
      earIn: rgb(214, 158, 124),
      muzzle: rgb(226, 200, 166),
      dark: rgb(22, 16, 14),
      iris: rgb(132, 74, 30),
      white: rgb(255, 255, 255),
      nose: rgb(34, 28, 28),
      mouth: rgb(70, 30, 32),
      tongue: rgb(206, 104, 110),
      nail: rgb(60, 48, 42),
    };
// Mottle a colour slightly (photo only).
const mottle = (c, p, amount = 0.08) => {
  if (CARTOON) return c.clone();
  const n = fbm(p.x * 40, p.y * 40, p.z * 40) - 0.5;
  return c.clone().multiplyScalar(1 + n * amount * 2);
};

// ---------------------------------------------------------------- Skeleton
// [name, parent, rest position in model space]. Ela faces +z, y is up, her left is +x.
const HEAD_SCALE = CARTOON ? 1.45 : 1.12;
// The cartoon has no strands, so its smooth body and legs are plumper to keep the shaggy volume.
const FLUFF = CARTOON ? 1.2 : 1,
  LEG_FLUFF = CARTOON ? 1.3 : 1;
const HEAD_PIVOT = V(0, 0.352, 0.168);
const headScaled = (p) => (HEAD_SCALE !== 1 ? p.clone().sub(HEAD_PIVOT).multiplyScalar(HEAD_SCALE).add(HEAD_PIVOT) : p.clone());
const boneLayout = [
  ['Root', null, [0, 0, 0]],
  ['Hips', 'Root', [0, 0.245, -0.135]],
  ['Spine', 'Hips', [0, 0.25, -0.04]],
  ['Chest', 'Spine', [0, 0.255, 0.06]],
  ['Neck', 'Chest', [0, 0.285, 0.13]],
  ['Head', 'Neck', [0, 0.352, 0.168]],
  ['Jaw', 'Head', [0, 0.348, 0.214], true],
  ['EarL', 'Head', [0.03, 0.404, 0.176], true],
  ['EarR', 'Head', [-0.03, 0.404, 0.176], true],
  ['Tail1', 'Hips', [0, 0.268, -0.21]],
  ['Tail2', 'Tail1', [0, 0.292, -0.243]],
  ['Tail3', 'Tail2', [0, 0.318, -0.276]],
  ['Tail4', 'Tail3', [0, 0.338, -0.31]],
];
for (const [side, s] of [
  ['L', 1],
  ['R', -1],
]) {
  boneLayout.push(
    [`FrontUpper${side}`, 'Chest', [0.045 * s, 0.225, 0.1]],
    [`FrontLower${side}`, `FrontUpper${side}`, [0.045 * s, 0.135, 0.08]],
    [`FrontPaw${side}`, `FrontLower${side}`, [0.045 * s, 0.036, 0.092]],
    [`HindUpper${side}`, 'Hips', [0.05 * s, 0.235, -0.155]],
    [`HindLower${side}`, `HindUpper${side}`, [0.05 * s, 0.145, -0.115]],
    [`HindHock${side}`, `HindLower${side}`, [0.05 * s, 0.065, -0.175]],
    [`HindPaw${side}`, `HindHock${side}`, [0.05 * s, 0.024, -0.168]],
  );
}
const boneIndex = new Map(boneLayout.map(([name], i) => [name, i]));
const boneWorld = new Map(boneLayout.map(([name, , p, onHead]) => [name, onHead ? headScaled(V(...p)) : V(...p)]));

// ---------------------------------------------------------------- Materials and fur texture
const furMaterial = new MeshStandardMaterial({ name: 'Fur', vertexColors: true, roughness: 0.92, metalness: 0 });
const eyeMaterial = new MeshStandardMaterial({ name: 'Eyes', vertexColors: true, roughness: 0.08, metalness: 0.05 });
const noseMaterial = new MeshStandardMaterial({ name: 'Nose and mouth', vertexColors: true, roughness: 0.38 });
const geometryByMaterial = new Map();

// A tiling strand-streak texture: thin vertical strands of varying brightness that change slowly along v.
const TEX = 256;
function encodePng(width, height, rgba) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (bytes) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    for (let i = 0; i < stride; i++) raw[y * (stride + 1) + 1 + i] = rgba[y * stride + i];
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
let furPng = null;
if (!CARTOON) {
  const pixels = new Uint8Array(TEX * TEX * 4);
  // Strands are 1–3 texels wide; each has a base brightness, a light tip band and a slow wobble along v.
  const strands = [];
  for (let x = 0; x < TEX; ) {
    const w = 1 + Math.floor(rand() * 3);
    strands.push({ x0: x, w, base: range(0.72, 1), phase: rand(), freq: 1 + Math.floor(rand() * 3), tip: rand() });
    x += w;
  }
  for (const st of strands) {
    for (let dx = 0; dx < st.w; dx++) {
      const x = st.x0 + dx;
      if (x >= TEX) break;
      const edge = st.w > 1 && (dx === 0 || dx === st.w - 1) ? 0.93 : 1;
      for (let y = 0; y < TEX; y++) {
        const v = y / TEX;
        let b = st.base * edge * (0.9 + 0.1 * Math.sin(TAU * (v * st.freq + st.phase)));
        // Frosted tips: short bright sections along each strand.
        const tipBand = Math.sin(TAU * (v * 2 + st.tip));
        if (tipBand > 0.82) b = Math.min(1, b + 0.18 * (tipBand - 0.82) / 0.18);
        const value = Math.round(clamp(b, 0, 1) * 255);
        const o = (y * TEX + x) * 4;
        pixels[o] = pixels[o + 1] = pixels[o + 2] = value;
        pixels[o + 3] = 255;
      }
    }
  }
  furPng = encodePng(TEX, TEX, pixels);
  const texture = new Texture();
  texture.name = 'Fur strands';
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.image = { width: TEX, height: TEX, png: furPng };
  furMaterial.map = texture;
}
// One texture tile covers this many metres.
const TILE = 0.05;

// ---------------------------------------------------------------- Geometry builders
const mergeWeights = (a, b, t) => {
  const out = {};
  for (const [k, v] of Object.entries(a)) out[k] = (out[k] ?? 0) + v * (1 - t);
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v * t;
  return out;
};
const blend = (a, b, t) => mergeWeights({ [a]: 1 }, { [b]: 1 }, clamp(t, 0, 1));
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
let scaleHead = false;
const place = (p) => (scaleHead ? headScaled(p) : p);

// Each ring: centre p, half widths rx and ryTop / ryBottom (in the ring frame), weights w (or w(a)),
// or a custom point function at(a). Rings are joined into a tube with a UV seam and optional caps.
// shag displaces vertices outward with strand-ridged noise (metres).
function tube(material, rings, opts = {}) {
  const { segments = 16, color, caps = [true, true], exponent = 2, side = [1, 0, 0], shag = 0, shagMask, uTiles } = opts;
  const positions = [],
    colors = [],
    uvs = [],
    skinIndex = [],
    skinWeight = [],
    indices = [];
  const centers = rings.map((r) => V(...r.p));
  const sideAxis = V(...side);
  const frames = centers.map((c, i) => {
    const t = centers[Math.min(i + 1, centers.length - 1)].clone().sub(centers[Math.max(i - 1, 0)]).normalize();
    let x = sideAxis.clone().addScaledVector(t, -sideAxis.dot(t));
    if (x.lengthSq() < 1e-6) x = V(0, 0, 1).addScaledVector(t, -t.z);
    x.normalize();
    const y = new Vector3().crossVectors(t, x).normalize();
    return { t, x, y };
  });
  let along = 0;
  const alongs = centers.map((c, i) => (along += i ? c.distanceTo(centers[i - 1]) : 0));
  const meanR = rings.reduce((s, r) => s + (r.rx ?? 0.01), 0) / rings.length;
  const tilesU = uTiles ?? Math.max(1, Math.round((TAU * meanR) / TILE));
  const sx = hash3(centers[0].x * 91, centers[0].y * 37, centers[0].z * 53) * 50;
  // Points come out unscaled (colours and masks work in unscaled space); place() scales head parts.
  const point = (i, a) => {
    const ring = rings[i];
    if (ring.at) return ring.at(a);
    const { x, y } = frames[i];
    const c = Math.cos(a),
      s = Math.sin(a);
    const sc = Math.sign(c) * Math.abs(c) ** (2 / exponent),
      ss = Math.sign(s) * Math.abs(s) ** (2 / exponent);
    const scale = ring.scale?.(a) ?? 1;
    return centers[i]
      .clone()
      .addScaledVector(x, sc * ring.rx * scale)
      .addScaledVector(y, ss * (s >= 0 ? ring.ryTop ?? ring.rx : ring.ryBottom ?? ring.rx) * scale);
  };
  rings.forEach((ring, i) => {
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments) * TAU;
      const raw = point(i, a);
      if (shag && !ring.at) {
        const out = raw.clone().sub(centers[i]);
        const len = out.length();
        if (len > 1e-5) {
          // Ridges around the tube that change slowly along it read as clumps of strands.
          const n = fbm(Math.cos(a) * 3.2 + sx, Math.sin(a) * 3.2, alongs[i] * 22);
          const amp = shag * (shagMask?.(raw) ?? 1) * Math.min(1, len / 0.02);
          raw.addScaledVector(out.normalize(), amp * (n - 0.4) * 2);
        }
      }
      const p = place(raw);
      positions.push(p.x, p.y, p.z);
      const col = color ? color(i / Math.max(1, rings.length - 1), a, raw, i) : pal.ginger;
      colors.push(col.r, col.g, col.b);
      uvs.push((j / segments) * tilesU, alongs[i] / TILE);
      pushWeights(skinIndex, skinWeight, typeof ring.w === 'function' ? ring.w(a, p) : ring.w);
      if (i < rings.length - 1 && j < segments) {
        const a0 = i * (segments + 1) + j,
          a1 = a0 + 1;
        indices.push(a0, a1, a0 + segments + 1, a1, a1 + segments + 1, a0 + segments + 1);
      }
    }
  });
  const cap = (i, flip) => {
    const center = ring0Center(i);
    const index = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    const col = color ? color(i / Math.max(1, rings.length - 1), 0, center, i) : pal.ginger;
    colors.push(col.r, col.g, col.b);
    uvs.push(0.5 * tilesU, alongs[i] / TILE);
    pushWeights(skinIndex, skinWeight, typeof rings[i].w === 'function' ? rings[i].w(0, center) : rings[i].w);
    for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j,
        b = a + 1;
      if (flip) indices.push(index, b, a);
      else indices.push(index, a, b);
    }
  };
  // The cap centre is the mean of the ring's vertices (custom rings have no explicit centre).
  function ring0Center(i) {
    const c = new Vector3();
    for (let j = 0; j < segments; j++) {
      const o = (i * (segments + 1) + j) * 3;
      c.x += positions[o];
      c.y += positions[o + 1];
      c.z += positions[o + 2];
    }
    return c.multiplyScalar(1 / segments);
  }
  if (caps[0]) cap(0, false);
  if (caps[1]) cap(rings.length - 1, true);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Weld the normals across the UV seam.
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < rings.length; i++) {
    const a = i * (segments + 1),
      b = a + segments;
    const n = V(normal.getX(a) + normal.getX(b), normal.getY(a) + normal.getY(b), normal.getZ(a) + normal.getZ(b)).normalize();
    normal.setXYZ(a, n.x, n.y, n.z);
    normal.setXYZ(b, n.x, n.y, n.z);
  }
  if (!geometryByMaterial.has(material)) geometryByMaterial.set(material, []);
  geometryByMaterial.get(material).push(geometry);
  return { rings, frames, centers, segments, exponent };
}

// Ellipsoid with semi-axes along x, y, z, rotated by `rot` (Euler) about its centre.
function ellipsoid(material, center, radii, w, color, { segments = 14, rows = 10, rot = [0, 0, 0] } = {}) {
  const q = new Quaternion().setFromEuler(new Euler(...rot));
  const rings = [];
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const phi = lerp(-Math.PI / 2, Math.PI / 2, v);
    rings.push({
      p: [0, 0, 0],
      w,
      at: (a) =>
        V(Math.cos(a) * Math.cos(phi) * radii[0], Math.sin(a) * Math.cos(phi) * radii[1], Math.sin(phi) * radii[2])
          .applyQuaternion(q)
          .add(center),
    });
  }
  return tube(material, rings, { segments, caps: [false, false], color: (t, a, p) => color(p, t, a) });
}

function catmull(points, t) {
  const n = points.length - 1;
  const f = clamp(t, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const u = f - i;
  const p0 = points[Math.max(0, i - 1)],
    p1 = points[i],
    p2 = points[i + 1],
    p3 = points[Math.min(n, i + 2)];
  const u2 = u * u,
    u3 = u2 * u;
  return new Vector3()
    .addScaledVector(p0, -0.5 * u3 + u2 - 0.5 * u)
    .addScaledVector(p1, 1.5 * u3 - 2.5 * u2 + 1)
    .addScaledVector(p2, -1.5 * u3 + 2 * u2 + 0.5 * u)
    .addScaledVector(p3, 0.5 * u3 - 0.5 * u2);
}

// A tapered strand clump along a curve through Vector3 points. Photo: thin 3-sided clumps; cartoon: round.
let tuftCount = 0;
function tuft(points, radius, weightsAt, colorAt, { taper = 0.12, rings = 6, flat = CARTOON ? 0.6 : 0.45 } = {}) {
  tuftCount++;
  const segments = CARTOON ? 6 : 3;
  // Photo clumps are flat ribbons, wider than they are thick.
  if (!CARTOON) radius *= 1.5;
  const list = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const p = catmull(points, t);
    const r = radius * lerp(1, taper, t ** 1.1) * (i === rings ? 0.15 : 1);
    list.push({ p: p.toArray(), rx: r, ryTop: r * flat, ryBottom: r * flat, w: weightsAt(t, p) });
  }
  const side = points[points.length - 1].clone().sub(points[0]).cross(V(0, 1, 0.3));
  if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
  side.normalize();
  return tube(furMaterial, list, {
    segments,
    caps: [false, true],
    side: side.toArray(),
    uTiles: 1,
    color: (t) => colorAt(t),
  });
}

// A point and outward normal on the surface of a ring-built tube, at fractional ring s and angle a.
function surface(info, s, a) {
  const { rings, frames, centers, exponent } = info;
  const i = clamp(Math.floor(s), 0, rings.length - 2);
  const f = clamp(s - i, 0, 1);
  const r0 = rings[i],
    r1 = rings[i + 1];
  const c = centers[i].clone().lerp(centers[i + 1], f);
  const x = frames[i].x.clone().lerp(frames[i + 1].x, f).normalize();
  const y = frames[i].y.clone().lerp(frames[i + 1].y, f).normalize();
  const cs = Math.cos(a),
    sn = Math.sin(a);
  const sc = Math.sign(cs) * Math.abs(cs) ** (2 / exponent),
    ss = Math.sign(sn) * Math.abs(sn) ** (2 / exponent);
  const rx = lerp(r0.rx, r1.rx, f);
  const ry = sn >= 0 ? lerp(r0.ryTop ?? r0.rx, r1.ryTop ?? r1.rx, f) : lerp(r0.ryBottom ?? r0.rx, r1.ryBottom ?? r1.rx, f);
  const p = c.clone().addScaledVector(x, sc * rx).addScaledVector(y, ss * ry);
  const n = x.clone().multiplyScalar(cs / Math.max(rx, 1e-4)).addScaledVector(y, sn / Math.max(ry, 1e-4)).normalize();
  const w0 = typeof r0.w === 'function' ? r0.w(a, p) : r0.w,
    w1 = typeof r1.w === 'function' ? r1.w(a, p) : r1.w;
  return { p, n, w: mergeWeights(w0, w1, f) };
}

// A clump growing from a surface point: out along the normal, bending with the flow and gravity.
function furClump(at, { length, radius, flow, out = 0.5, droop = 0.3, base, tip, jitter = 0.35, weights }) {
  const dir = at.n
    .clone()
    .multiplyScalar(out)
    .add(flow.clone().normalize().multiplyScalar(1 - out))
    .add(V(range(-1, 1), range(-1, 1), range(-1, 1)).multiplyScalar(jitter))
    .normalize();
  const root = at.p.clone().addScaledVector(at.n, -0.003);
  const gravity = V(0, -1, 0);
  // A gentle S-wave across the strand, and the tip curling back towards the coat.
  const across = new Vector3().crossVectors(dir, at.n);
  if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
  across.normalize().multiplyScalar(length * range(0.08, 0.16) * (rand() < 0.5 ? -1 : 1));
  const pts = [
    root,
    root.clone().addScaledVector(dir, length * 0.33).add(across),
    root.clone().addScaledVector(dir, length * 0.68).addScaledVector(gravity, length * droop * 0.25).addScaledVector(across, -0.6),
    root.clone().addScaledVector(dir, length).addScaledVector(gravity, length * droop * 0.6).addScaledVector(at.n, -length * 0.12).addScaledVector(across, 0.5),
  ];
  // Nothing hangs through the ground in the rest pose.
  for (const q of pts) q.y = Math.max(q.y, 0.004);
  const w = weights ?? at.w;
  const baseColor = base(at.p);
  const tipColor = tip(at.p);
  tuft(pts, radius, () => w, (t) => baseColor.clone().lerp(tipColor, smoothstep(t, 0.25, 1)));
}

// ---------------------------------------------------------------- Coat colour
// Ginger flanks, a lighter sandy back, cream belly and chest, legs lightening to cream paws.
function coatColor(p, up = 0) {
  let c = pal.ginger.clone();
  c.lerp(pal.sandy, smoothstep(up, 0.2, 0.9) * 0.7);
  c.lerp(pal.cream, smoothstep(-up, 0.45, 0.95) * 0.75);
  c.lerp(pal.cream, smoothstep(p.z, 0.08, 0.16) * smoothstep(-up, -0.2, 0.5) * 0.6);
  c.lerp(pal.paw, 1 - smoothstep(p.y, 0.03, 0.09));
  return mottle(c, p, 0.1);
}
const tipColor = (p) => (CARTOON ? coatColor(p, 0.3) : coatColor(p, 0.5).lerp(pal.cream, 0.55));

// ---------------------------------------------------------------- Torso
// [z, centre y, half width, top, bottom] from the rump to the breast.
const torsoProfile = [
  [-0.218, 0.262, 0.012, 0.01, 0.01],
  [-0.207, 0.262, 0.042, 0.038, 0.044],
  [-0.188, 0.258, 0.06, 0.05, 0.06],
  [-0.155, 0.255, 0.07, 0.056, 0.07],
  [-0.105, 0.252, 0.069, 0.053, 0.064],
  [-0.055, 0.249, 0.071, 0.055, 0.072],
  [0.0, 0.246, 0.075, 0.059, 0.086],
  [0.05, 0.246, 0.077, 0.061, 0.096],
  [0.1, 0.251, 0.07, 0.059, 0.09],
  [0.14, 0.261, 0.057, 0.052, 0.072],
  [0.163, 0.272, 0.035, 0.036, 0.042],
  [0.176, 0.279, 0.01, 0.01, 0.01],
];
const torsoWeights = (z) => {
  if (z < -0.12) return { Hips: 1 };
  if (z < -0.06) return blend('Hips', 'Spine', smoothstep(z, -0.12, -0.06));
  if (z < 0.02) return { Spine: 1 };
  if (z < 0.08) return blend('Spine', 'Chest', smoothstep(z, 0.02, 0.08));
  return { Chest: 1 };
};
function torsoRing(z) {
  let i = 0;
  while (i < torsoProfile.length - 2 && torsoProfile[i + 1][0] < z) i++;
  const [z0, ...a] = torsoProfile[i],
    [z1, ...b] = torsoProfile[i + 1];
  const t = smoothstep(z, z0, z1) * 0.5 + clamp((z - z0) / (z1 - z0), 0, 1) * 0.5;
  return a.map((v, k) => lerp(v, b[k], t));
}
const torso = (() => {
  const rings = [];
  const N = 34;
  for (let i = 0; i <= N; i++) {
    const z = lerp(-0.218, 0.176, i / N);
    const [cy, rx, top, bottom] = torsoRing(z);
    rings.push({ p: [0, cy, z], rx: rx * FLUFF, ryTop: top * FLUFF, ryBottom: bottom * FLUFF, w: torsoWeights(z) });
  }
  return tube(furMaterial, rings, {
    segments: CARTOON ? 28 : 36,
    exponent: 2.2,
    shag: CARTOON ? 0 : 0.0055,
    color: (t, a, p) => coatColor(p, Math.sin(a)),
  });
})();

// ---------------------------------------------------------------- Neck
const neck = tube(
  furMaterial,
  [
    { p: [0, 0.252, 0.085], rx: 0.05 * FLUFF, ryTop: 0.05 * FLUFF, ryBottom: 0.066 * FLUFF, w: { Chest: 1 } },
    { p: [0, 0.278, 0.12], rx: 0.047 * FLUFF, ryTop: 0.046 * FLUFF, ryBottom: 0.056 * FLUFF, w: { Chest: 0.5, Neck: 0.5 } },
    { p: [0, 0.307, 0.145], rx: 0.043 * FLUFF, ryTop: 0.041 * FLUFF, ryBottom: 0.047 * FLUFF, w: { Neck: 1 } },
    { p: [0, 0.335, 0.16], rx: 0.04 * FLUFF, ryTop: 0.039 * FLUFF, ryBottom: 0.041 * FLUFF, w: { Neck: 0.5, Head: 0.5 } },
    { p: [0, 0.36, 0.168], rx: 0.038 * FLUFF, ryTop: 0.036 * FLUFF, ryBottom: 0.036 * FLUFF, w: { Head: 1 } },
  ],
  {
    segments: CARTOON ? 24 : 28,
    caps: [false, false],
    side: [1, 0, 0],
    shag: CARTOON ? 0 : 0.005,
    color: (t, a, p) => coatColor(p, -Math.sin(a) * 0.6 + 0.2),
  },
);

// ---------------------------------------------------------------- Head
scaleHead = true;
const HEAD = { Head: 1 };
// Eye centre (left eye; the right one mirrors it). The coat is smooth around the eyes so they stay clear.
const EYE = V(0.028, 0.386, 0.2262);
const eyeMask = (p) => smoothstep(Math.min(p.distanceTo(EYE), p.distanceTo(V(-EYE.x, EYE.y, EYE.z))), 0.013, 0.026);
// Skull and muzzle as one tube along z: [z, centre y, half width, top, bottom].
const headProfile = [
  [0.136, 0.374, 0.014, 0.014, 0.014],
  [0.144, 0.374, 0.034, 0.032, 0.032],
  [0.16, 0.377, 0.046, 0.041, 0.037],
  [0.184, 0.38, 0.05, 0.043, 0.038],
  [0.204, 0.379, 0.048, 0.04, 0.036],
  [0.219, 0.374, 0.041, 0.031, 0.032],
  [0.23, 0.366, 0.03, 0.02, 0.026],
  [0.243, 0.36, 0.025, 0.017, 0.022],
  [0.256, 0.359, 0.022, 0.0155, 0.0195],
  [0.266, 0.359, 0.017, 0.0125, 0.015],
  [0.272, 0.359, 0.005, 0.005, 0.005],
];
const faceColor = (p, a, front) => {
  // Muzzle cream, a ginger mask around the eyes, a sandy-cream forehead.
  let c = pal.sandy.clone().lerp(pal.cream, 0.35);
  const mask = 1 - smoothstep(Math.hypot(Math.abs(p.x) - 0.028, p.y - 0.386), 0.012, 0.022);
  c.lerp(pal.ginger, mask * 0.6 * smoothstep(p.z, 0.2, 0.225));
  c.lerp(pal.ginger, smoothstep(Math.abs(p.x), 0.03, 0.045) * 0.5);
  c.lerp(pal.muzzle, smoothstep(p.z, 0.232, 0.25));
  c.lerp(pal.cream, smoothstep(-Math.sin(a), 0.3, 0.9) * 0.6);
  void front;
  return mottle(c, p, 0.12);
};
const head = tube(
  furMaterial,
  headProfile.map(([z, y, rx, top, bottom]) => ({ p: [0, y, z], rx, ryTop: top, ryBottom: bottom, w: HEAD })),
  { segments: 30, exponent: 2.1, shag: CARTOON ? 0 : 0.0028, shagMask: eyeMask, color: (t, a, p) => faceColor(p, a) },
);
// Lower jaw and chin.
const jaw = tube(
  furMaterial,
  [
    [0.21, 0.347, 0.019, 0.01, 0.012],
    [0.228, 0.345, 0.018, 0.009, 0.012],
    [0.245, 0.344, 0.016, 0.008, 0.011],
    [0.257, 0.345, 0.012, 0.007, 0.009],
    [0.263, 0.346, 0.004, 0.003, 0.003],
  ].map(([z, y, rx, top, bottom]) => ({ p: [0, y, z], rx, ryTop: top, ryBottom: bottom, w: { Jaw: 1 } })),
  { segments: 18, shag: CARTOON ? 0 : 0.002, color: (t, a, p) => mottle(pal.muzzle, p, 0.1) },
);
// Mouth interior and tongue, revealed when the jaw drops.
ellipsoid(noseMaterial, V(0, 0.352, 0.24), [0.014, 0.006, 0.024], { Head: 0.5, Jaw: 0.5 }, () => pal.mouth);
ellipsoid(noseMaterial, V(0, 0.35, 0.243), [0.01, 0.003, 0.018], { Jaw: 1 }, () => pal.tongue, { segments: 12, rows: 6 });
// Nose: a broad black button with two nostrils.
ellipsoid(noseMaterial, V(0, 0.364, 0.2705), [0.012, 0.0088, 0.0078], HEAD, (p) =>
  pal.nose.clone().multiplyScalar(p.y > 0.368 ? 1.3 : 1),
);
for (const s of [-1, 1])
  ellipsoid(noseMaterial, V(s * 0.0046, 0.3628, 0.2776), [0.0028, 0.0018, 0.0015], HEAD, () => pal.dark, { segments: 8, rows: 5 });
// Eyes: dark rims, brown irises, black pupils and a glint. Cartoon: big white eyes with big pupils.
for (const s of [-1, 1]) {
  const c = V(s * EYE.x, EYE.y, EYE.z);
  const look = (CARTOON ? V(s * 0.25, 0.04, 1) : V(s * 0.42, 0.08, 1)).normalize();
  const R = CARTOON ? 0.0145 : 0.0102;
  const rimC = c.clone().addScaledVector(look, -0.0015);
  if (!CARTOON) ellipsoid(eyeMaterial, rimC, [R * 1.18, R * 1.12, R * 1.1], HEAD, () => rgb(40, 26, 20));
  ellipsoid(
    eyeMaterial,
    c,
    [R, R, R],
    HEAD,
    (p) => {
      const d = p.clone().sub(c).normalize().dot(look);
      if (CARTOON) return d > 0.86 ? pal.dark : d > 0.74 ? pal.iris : pal.white;
      return d > 0.93 ? pal.dark : d > 0.55 ? pal.iris.clone().multiplyScalar(lerp(0.75, 1.15, (d - 0.55) / 0.38)) : rgb(52, 32, 22);
    },
    { segments: 18, rows: 12 },
  );
  // The glint, up and towards the nose.
  const g = c.clone().addScaledVector(look, R * 0.92).add(V(-s * R * 0.3, R * 0.35, 0));
  ellipsoid(eyeMaterial, g, [R * 0.22, R * 0.22, R * 0.1], HEAD, () => pal.white, { segments: 8, rows: 4 });
}
// Ears: tall, pointed and cupped, ginger outside, pale inside. A crescent cross-section gives the cup.
const ears = [];
for (const [side, s] of [
  ['L', 1],
  ['R', -1],
]) {
  const B = V(s * 0.03, 0.404, 0.176),
    T = V(s * 0.068, 0.486, 0.168);
  const A = T.clone().sub(B).normalize();
  // Facing: forwards and a little outwards; width: across, perpendicular to both.
  let F = V(s * 0.35, 0.05, 1).normalize();
  F.addScaledVector(A, -F.dot(A)).normalize();
  const W = new Vector3().crossVectors(A, F).normalize().multiplyScalar(s);
  const earW = { [`Ear${side}`]: 1 };
  const N = 12;
  const rings = [];
  for (let k = 0; k <= N; k++) {
    const v = k / N;
    const C = B.clone().lerp(T, v).addScaledVector(F, -0.006 * Math.sin(Math.PI * v));
    const hw = (CARTOON ? 0.029 : 0.027) * (1 - v) ** 0.85 * (1 + 0.12 * Math.sin(Math.PI * v)) + 0.0008;
    const th = 0.0032 * (1 - 0.5 * v) + 0.0006;
    const cup = 0.009 * (1 - v) ** 0.6;
    rings.push({
      p: C.toArray(),
      rx: hw,
      w: v < 0.12 ? mergeWeights(HEAD, earW, v / 0.12) : earW,
      at: (a) => {
        const ca = Math.cos(a),
          sa = Math.sin(a);
        return C.clone()
          .addScaledVector(W, ca * hw)
          .addScaledVector(F, (sa >= 0 ? th : -th) * Math.abs(sa) ** 0.5 - cup * (1 - ca * ca));
      },
    });
  }
  tube(furMaterial, rings, {
    segments: 20,
    caps: [true, true],
    color: (t, a, p) => {
      const inner = Math.sin(a) > 0.1 && Math.abs(Math.cos(a)) < 0.86;
      let c = inner ? pal.earIn.clone().lerp(pal.cream, 0.2 * (1 - t)) : pal.earOut.clone();
      if (!inner) c.lerp(pal.ginger, 0.4 * (1 - t));
      return mottle(c, p, 0.12);
    },
  });
  ears.push({ side, s, B, T, A, F, W, rings, earW });
}

// ---------------------------------------------------------------- Legs and paws
scaleHead = false;
function leg(joints, side) {
  return tube(
    furMaterial,
    joints.map(([x, y, z, rx, ry, w]) => ({ p: [x, y, z], rx: rx * LEG_FLUFF, ryTop: ry * LEG_FLUFF, ryBottom: ry * LEG_FLUFF, w })),
    {
      segments: CARTOON ? 14 : 16,
      caps: [false, false],
      side: [1, 0, 0],
      shag: CARTOON ? 0 : 0.003,
      color: (t, a, p) => coatColor(p, Math.cos(a) * side * 0.2 - 0.1),
    },
  );
}
const legInfos = [];
const pawInfos = [];
for (const [side, s] of [
  ['L', 1],
  ['R', -1],
]) {
  const FU = `FrontUpper${side}`,
    FL = `FrontLower${side}`,
    FP = `FrontPaw${side}`;
  const fx = 0.045 * s;
  legInfos.push({
    front: true,
    side,
    s,
    info: leg(
      [
        [fx * 0.9, 0.275, 0.108, 0.028, 0.032, { Chest: 1 }],
        [fx, 0.228, 0.1, 0.03, 0.034, { Chest: 0.5, [FU]: 0.5 }],
        [fx, 0.182, 0.09, 0.026, 0.03, { [FU]: 1 }],
        [fx, 0.137, 0.08, 0.019, 0.022, { [FU]: 0.5, [FL]: 0.5 }],
        [fx, 0.095, 0.085, 0.0145, 0.016, { [FL]: 1 }],
        [fx, 0.052, 0.09, 0.0125, 0.0135, { [FL]: 0.8, [FP]: 0.2 }],
        [fx, 0.035, 0.093, 0.013, 0.014, { [FL]: 0.3, [FP]: 0.7 }],
        [fx, 0.022, 0.097, 0.0145, 0.015, { [FP]: 1 }],
      ],
      s,
    ),
  });
  const HU = `HindUpper${side}`,
    HL = `HindLower${side}`,
    HH = `HindHock${side}`,
    HP = `HindPaw${side}`;
  const hx = 0.05 * s;
  legInfos.push({
    front: false,
    side,
    s,
    info: leg(
      [
        [hx * 0.85, 0.275, -0.158, 0.034, 0.045, { Hips: 1 }],
        [hx, 0.232, -0.152, 0.036, 0.047, { Hips: 0.5, [HU]: 0.5 }],
        [hx, 0.19, -0.135, 0.031, 0.04, { [HU]: 1 }],
        [hx, 0.147, -0.117, 0.019, 0.023, { [HU]: 0.5, [HL]: 0.5 }],
        [hx, 0.105, -0.145, 0.014, 0.017, { [HL]: 1 }],
        [hx, 0.066, -0.174, 0.0115, 0.013, { [HL]: 0.5, [HH]: 0.5 }],
        [hx, 0.042, -0.172, 0.0115, 0.012, { [HH]: 1 }],
        [hx, 0.026, -0.169, 0.013, 0.0135, { [HH]: 0.3, [HP]: 0.7 }],
      ],
      s,
    ),
  });
  // Paws: an oval pad with four toe bumps and small dark nails.
  for (const [x, z, bone] of [
    [fx, 0.104, FP],
    [hx, -0.158, HP],
  ]) {
    const w = { [bone]: 1 };
    const pawColor = (p) => mottle(pal.paw, p, 0.06);
    ellipsoid(furMaterial, V(x, 0.0135, z), [0.0165, 0.0135, 0.022], w, pawColor);
    for (let k = 0; k < 4; k++) {
      const off = (k - 1.5) * 0.0085;
      const toe = V(x + off, 0.009, z + 0.017 - Math.abs(off) * 0.35);
      ellipsoid(furMaterial, toe, [0.0058, 0.0075, 0.0075], w, pawColor, { segments: 10, rows: 6 });
      ellipsoid(noseMaterial, toe.clone().add(V(0, -0.004, 0.0068)), [0.0018, 0.0015, 0.0032], w, () => pal.nail, {
        segments: 6,
        rows: 4,
        rot: [0.5, 0, 0],
      });
    }
    pawInfos.push({ x, z, bone });
  }
}

// ---------------------------------------------------------------- Tail
const tailChain = [V(0, 0.262, -0.205), V(0, 0.268, -0.21), V(0, 0.292, -0.243), V(0, 0.318, -0.276), V(0, 0.338, -0.31), V(0, 0.35, -0.342), V(0, 0.354, -0.356)];
const tailBones = ['Tail1', 'Tail2', 'Tail3', 'Tail4'];
// Weights along the tail, u from 0 (dock) to 1 (tip).
function tailWeights(u) {
  const f = clamp(u, 0, 1) * 3.6;
  const i = Math.min(3, Math.floor(f));
  const t = f - i;
  if (i >= 3) return { Tail4: 1 };
  return blend(tailBones[i], tailBones[i + 1], smoothstep(t, 0.3, 1));
}
const tailRadius = [0.019, 0.018, 0.016, 0.013, 0.01, 0.006, 0.0015];
const tail = tube(
  furMaterial,
  tailChain.map((p, i) => ({
    p: p.toArray(),
    rx: tailRadius[i] * (CARTOON ? 1.8 : 1),
    w: i === 0 ? { Hips: 0.5, Tail1: 0.5 } : tailWeights((i - 1) / (tailChain.length - 2)),
  })),
  { segments: 14, caps: [true, true], shag: CARTOON ? 0 : 0.003, color: (t, a, p) => coatColor(p, Math.sin(a) * 0.5) },
);

// ---------------------------------------------------------------- Fur tufts
const randomOn = (info, s0, s1, a0 = 0, a1 = TAU) => surface(info, range(s0, s1), range(a0, a1));
const nRings = (info) => info.rings.length - 1;
const back = V(0, -0.35, -1);
if (!CARTOON) {
  // Body: wiry clumps lying back and down, longer and droopier on the flanks and belly fringe.
  for (let k = 0; k < 420; k++) {
    const at = randomOn(torso, 1.5, nRings(torso) - 1.5);
    const up = at.n.y;
    const flank = 1 - Math.abs(up);
    const belly = smoothstep(-up, 0.3, 0.9);
    furClump(at, {
      length: range(0.024, 0.04) * (1 + 0.5 * belly + 0.2 * flank),
      radius: range(0.0028, 0.0042),
      flow: back.clone().add(V(at.n.x * 0.6, -0.4 * flank, 0)),
      out: range(0.12, 0.3),
      droop: 0.5 + belly,
      base: (p) => coatColor(p, up),
      tip: tipColor,
    });
  }
  // Rump and the hindquarters' shaggy "trousers".
  for (let k = 0; k < 50; k++) {
    const at = randomOn(torso, 0.5, 6);
    furClump(at, {
      length: range(0.03, 0.05),
      radius: range(0.003, 0.0045),
      flow: V(at.n.x, -1, -0.4),
      out: 0.3,
      droop: 1,
      base: (p) => coatColor(p, at.n.y),
      tip: tipColor,
    });
  }
  // Neck and chest ruff: long light clumps hanging forward and down.
  for (let k = 0; k < 90; k++) {
    const at = randomOn(neck, 0.2, 3.6);
    const front = smoothstep(-at.n.y + at.n.z, -0.2, 0.8);
    furClump(at, {
      length: range(0.026, 0.045) * (1 + 0.4 * front),
      radius: range(0.003, 0.0042),
      flow: V(at.n.x * 0.8, -0.8, at.n.z > 0 ? 0.3 : -0.6),
      out: 0.35,
      droop: 0.7,
      base: (p) => coatColor(p, -at.n.y * 0.6 + 0.2).lerp(pal.cream, front * 0.35),
      tip: (p) => tipColor(p).lerp(pal.cream, 0.3),
    });
  }
  for (let k = 0; k < 40; k++) {
    const at = randomOn(torso, nRings(torso) - 7, nRings(torso) - 0.5, Math.PI * 1.1, Math.PI * 1.9);
    furClump(at, {
      length: range(0.03, 0.05),
      radius: range(0.0032, 0.0045),
      flow: V(at.n.x * 0.5, -1, 0.2),
      out: 0.4,
      droop: 1,
      base: (p) => coatColor(p, -0.7),
      tip: () => pal.cream,
    });
  }
  // Legs: shaggy down the outsides, feathering at the back of the forelegs and on the thighs.
  for (const { front, info, s } of legInfos) {
    for (let k = 0; k < (front ? 34 : 44); k++) {
      const at = randomOn(info, 0.6, 6.3);
      const backside = smoothstep(front ? -at.n.z : at.n.z * 0.2 + at.n.x * s, 0, 0.8);
      furClump(at, {
        length: range(0.014, 0.024) * (1 + backside * 0.9) * (at.p.y > 0.15 ? 1.3 : 1),
        radius: range(0.0022, 0.0032),
        flow: V(at.n.x * 0.4, -1, front ? -0.35 : -0.2),
        out: 0.25,
        droop: 0.7,
        base: (p) => coatColor(p, 0),
        tip: tipColor,
      });
    }
  }
  // Tail plume: long clumps flowing to the tip and hanging below like a flag.
  const tailSpan = nRings(tail);
  for (let k = 0; k < 120; k++) {
    const s = range(0.4, tailSpan - 0.6);
    const at = surface(tail, s, range(0, TAU));
    const u0 = (s - 1) / (tailSpan - 1);
    const axis = tailChain[Math.min(tailSpan, Math.floor(s) + 1)].clone().sub(tailChain[Math.floor(s)]).normalize();
    const under = smoothstep(-at.n.y, -0.3, 0.8);
    const length = range(0.04, 0.07) * (1 + 0.5 * under) * (1 - 0.35 * u0);
    const dir = axis.clone().multiplyScalar(0.75).addScaledVector(at.n, 0.55).add(V(range(-0.2, 0.2), range(-0.2, 0.2), 0)).normalize();
    const root = at.p.clone().addScaledVector(at.n, -0.004);
    const pts = [
      root,
      root.clone().addScaledVector(dir, length * 0.35),
      root.clone().addScaledVector(dir, length * 0.7).add(V(0, -length * 0.08, 0)),
      root.clone().addScaledVector(dir, length).add(V(0, -length * 0.2 * (0.5 + under), 0)),
    ];
    const du = length / 0.15;
    const base = coatColor(at.p, at.n.y * 0.4),
      tip = tipColor(at.p).lerp(pal.cream, 0.25);
    tuft(pts, range(0.0035, 0.005), (t) => tailWeights(u0 + du * t), (t) => base.clone().lerp(tip, smoothstep(t, 0.3, 1)));
  }
}

// Head hair is scaled with the head.
scaleHead = true;
const headInfo = head;
if (!CARTOON) {
  // Cheeks: long wispy clumps flaring sideways and back, longest below the ears.
  for (let k = 0; k < 60; k++) {
    const s = range(1, 6.5);
    const side = rand() < 0.5 ? 0 : Math.PI;
    const at = surface(headInfo, s, side + range(-0.75, 0.55) * (side ? -1 : 1));
    const x = Math.sign(at.n.x) || 1;
    furClump(at, {
      length: range(0.025, 0.05) * (s < 4 ? 1.2 : 0.8),
      radius: range(0.0022, 0.0032),
      flow: V(x, -0.5, -0.5),
      out: 0.5,
      droop: 0.5,
      jitter: 0.5,
      base: (p) => faceColor(p, 0),
      tip: () => pal.cream,
    });
  }
  // Eyebrows: wiry clumps over each eye pointing up, forwards and out.
  for (const s of [-1, 1])
    for (let k = 0; k < 9; k++) {
      const p = V(s * range(0.014, 0.034), range(0.392, 0.4), range(0.214, 0.226));
      const n = V(s * 0.3, 0.7, 0.6).normalize();
      furClump({ p, n, w: HEAD }, {
        length: range(0.016, 0.028),
        radius: range(0.0018, 0.0026),
        flow: V(s * 0.6, 0.4, 1),
        out: 0.4,
        droop: 0.2,
        base: (q) => faceColor(q, 0).lerp(pal.cream, 0.3),
        tip: () => pal.cream,
      });
    }
  // Crown: a light fluffy tuft between the ears.
  for (let k = 0; k < 34; k++) {
    const at = surface(headInfo, range(1.5, 4.6), range(Math.PI * 0.3, Math.PI * 0.7));
    furClump(at, {
      length: range(0.018, 0.032),
      radius: range(0.0022, 0.003),
      flow: V(at.n.x, 0.6, -0.4),
      out: 0.65,
      droop: 0.2,
      jitter: 0.55,
      base: () => pal.sandy.clone().lerp(pal.cream, 0.5),
      tip: () => pal.cream.clone().lerp(pal.white, 0.25),
    });
  }
  // Short scruffy muzzle hair, and the beard on the chin and the sides of the mouth.
  for (let k = 0; k < 40; k++) {
    const at = surface(headInfo, range(6, 9.4), range(-0.6, Math.PI + 0.6));
    furClump(at, {
      length: range(0.009, 0.016),
      radius: range(0.0016, 0.0022),
      flow: V(at.n.x, -0.2, 0.6),
      out: 0.6,
      droop: 0.2,
      base: (p) => faceColor(p, 0),
      tip: () => pal.cream,
    });
  }
  for (let k = 0; k < 34; k++) {
    const onJaw = rand() < 0.55;
    const at = onJaw ? surface(jaw, range(0.5, 3.5), range(Math.PI, TAU)) : surface(headInfo, range(6, 9), range(Math.PI * 1.05, Math.PI * 1.95));
    furClump(at, {
      length: range(0.016, 0.028),
      radius: range(0.002, 0.0028),
      flow: V(at.n.x * 0.5, -1, 0.35),
      out: 0.35,
      droop: 0.8,
      base: () => pal.muzzle,
      tip: () => pal.cream,
      weights: onJaw ? { Jaw: 1 } : { Head: 0.6, Jaw: 0.4 },
    });
  }
  // Ear fringes: wisps along the outer edges and pale hair inside the ear.
  for (const ear of ears) {
    for (let k = 0; k < 20; k++) {
      const v = range(0.05, 0.75);
      const i = v * (ear.rings.length - 1);
      const edge = rand() < 0.65 ? 1 : -1; // mostly the outer edge
      const ring = ear.rings[Math.round(i)];
      const p = ring.at(edge > 0 ? 0 : Math.PI);
      const n = ear.W.clone().multiplyScalar(edge).addScaledVector(ear.A, 0.2).normalize();
      furClump({ p, n, w: ear.earW }, {
        length: range(0.01, 0.022) * (1.2 - v),
        radius: range(0.0014, 0.002),
        flow: ear.A.clone().add(n),
        out: 0.6,
        droop: 0.3,
        base: () => pal.sandy,
        tip: () => pal.cream,
      });
    }
    for (let k = 0; k < 12; k++) {
      const v = range(0.02, 0.4);
      const ring = ear.rings[Math.round(v * (ear.rings.length - 1))];
      const p = ring.at(Math.PI / 2 + range(-0.6, 0.6));
      furClump({ p, n: ear.F.clone(), w: ear.earW }, {
        length: range(0.015, 0.028),
        radius: range(0.0014, 0.002),
        flow: ear.A.clone().addScaledVector(ear.F, 0.5),
        out: 0.3,
        droop: 0.1,
        base: () => pal.cream,
        tip: () => pal.cream.clone().lerp(pal.white, 0.3),
      });
    }
  }
} else {
  // Cartoon: a few chunky, stylised tufts.
  const chunky = (p, dir, length, radius, base, tip, w) => {
    const d = dir.clone().normalize();
    const pts = [p, p.clone().addScaledVector(d, length * 0.4), p.clone().addScaledVector(d, length * 0.75).add(V(0, -length * 0.06, 0)), p.clone().addScaledVector(d, length)];
    tuft(pts, radius, () => w, (t) => base.clone().lerp(tip, smoothstep(t, 0.4, 1)), { taper: 0.05, rings: 6, flat: 0.85 });
  };
  // Crown spikes and cheek tufts.
  for (let k = 0; k < 5; k++) {
    const x = (k - 2) * 0.008;
    chunky(V(x, 0.405, 0.185 - Math.abs(x) * 0.3), V(x * 30, 1, 0.3 - Math.abs(x) * 10), 0.032 - Math.abs(k - 2) * 0.004, 0.009, pal.sandy, pal.cream, HEAD);
  }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++)
      chunky(V(s * 0.038, 0.364 - k * 0.012, 0.2 + k * 0.006), V(s, -0.35 - k * 0.4, -0.3), 0.024, 0.0095, pal.sandy, pal.cream, HEAD);
    // Bushy brows.
    chunky(V(s * 0.02, 0.397, 0.219), V(s * 0.8, 0.6, 0.7), 0.014, 0.0055, pal.cream, pal.cream, HEAD);
  }
  // A round little beard under the chin.
  ellipsoid(furMaterial, V(0, 0.337, 0.25), [0.014, 0.011, 0.014], { Jaw: 1 }, () => pal.cream, { segments: 14, rows: 8 });
}
scaleHead = false;
if (CARTOON) {
  const chunky = (p, dir, length, radius, base, tip, wAt) => {
    const d = dir.clone().normalize();
    const pts = [p, p.clone().addScaledVector(d, length * 0.4), p.clone().addScaledVector(d, length * 0.75).add(V(0, -length * 0.08, 0)), p.clone().addScaledVector(d, length)];
    tuft(pts, radius, wAt, (t) => base.clone().lerp(tip, smoothstep(t, 0.4, 1)), { taper: 0.05, rings: 6, flat: 0.85 });
  };
  // Chest ruff.
  for (let k = 0; k < 5; k++) {
    const x = (k - 2) * 0.016;
    chunky(V(x, 0.24, 0.16 - Math.abs(x) * 0.5), V(x * 8, -1, 0.5), 0.034, 0.014, pal.sandy, pal.cream, () => ({ Chest: 1 }));
  }
  // Tail plume: chunky flames along the tail.
  for (let k = 0; k < 9; k++) {
    const u = k / 8;
    const p = catmull(tailChain, 0.15 + u * 0.75);
    const a = (k % 3) - 1;
    chunky(p, V(a * 0.6, 0.2 - (k % 2) * 0.7, -1), 0.055 - u * 0.012, 0.024 - u * 0.007, pal.ginger, pal.cream, (t) => tailWeights(u + t * 0.3));
  }
  // Shaggy rump and shoulder tufts.
  for (const s of [-1, 1]) {
    chunky(V(s * 0.072, 0.25, -0.17), V(s * 0.5, -1, -0.6), 0.034, 0.014, pal.ginger, pal.sandy, () => ({ Hips: 1 }));
    chunky(V(s * 0.08, 0.2, 0.03), V(s * 0.4, -1, -0.3), 0.03, 0.014, pal.ginger, pal.cream, () => ({ Spine: 0.5, Chest: 0.5 }));
  }
}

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
boneLayout.forEach(([name, parent], i) => {
  const world = boneWorld.get(name).clone();
  if (parent) {
    world.sub(boneWorld.get(parent));
    bones[boneIndex.get(parent)].add(bones[i]);
  }
  bones[i].position.copy(world);
});
const model = new Group();
model.name = CARTOON ? 'Ela (cartoon)' : 'Ela';
const mesh = new SkinnedMesh(bodyGeometry, materials);
mesh.name = 'Ela body';
model.add(bones[0], mesh);
model.updateMatrixWorld(true);
mesh.bind(new Skeleton(bones));

// ---------------------------------------------------------------- Animations
// pose(phase) returns { rotate: { bone: [x, y, z] }, move: { bone: [dx, dy, dz] } }; phase runs 0..TAU.
// Every pose uses whole-number harmonics of the phase, so each clip loops seamlessly.
const animatedBones = boneLayout.map(([name]) => name);
function clip(name, duration, frames, pose) {
  const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * duration);
  const rotations = new Map(animatedBones.map((b) => [b, []]));
  const moves = new Map();
  for (const t of times) {
    const { rotate, move = {} } = pose((t / duration) * TAU);
    for (const bone of Object.keys(rotate)) if (!boneIndex.has(bone)) throw new Error(`Unknown bone ${bone}`);
    for (const bone of animatedBones) {
      const q = new Quaternion().setFromEuler(new Euler(...(rotate[bone] ?? [0, 0, 0]), 'XYZ'));
      rotations.get(bone).push(...q.toArray());
    }
    for (const [bone, d] of Object.entries(move)) {
      if (!moves.has(bone)) moves.set(bone, []);
      const rest = bones[boneIndex.get(bone)].position;
      moves.get(bone).push(rest.x + d[0], rest.y + d[1], rest.z + d[2]);
    }
  }
  const tracks = [...rotations].map(([bone, values]) => new QuaternionKeyframeTrack(`${bone}.quaternion`, times, values));
  for (const [bone, values] of moves) tracks.push(new VectorKeyframeTrack(`${bone}.position`, times, values));
  return new AnimationClip(name, duration, tracks);
}
// Forward kinematics: the height of the lowest sole for a set of rotations, so the gaits keep the
// supporting paws on the ground.
const soles = pawInfos.flatMap(({ x, z, bone }) =>
  [-0.016, 0, 0.024].map((dz) => ({ bone: bones[boneIndex.get(bone)], local: V(x, 0.002, z + dz).sub(boneWorld.get(bone)) })),
);
const eulerTmp = new Euler();
function lowestSole(rotate) {
  for (const bone of bones) bone.quaternion.setFromEuler(eulerTmp.set(...(rotate[bone.name] ?? [0, 0, 0]), 'XYZ'));
  bones[0].updateMatrixWorld(true);
  let low = Infinity;
  for (const { bone, local } of soles) low = Math.min(low, local.clone().applyMatrix4(bone.matrixWorld).y);
  for (const bone of bones) bone.quaternion.identity();
  bones[0].updateMatrixWorld(true);
  return low;
}
const S = Math.sin,
  C = Math.cos;
const pos = (x) => Math.max(0, x);
// A smooth periodic pulse centred on phase c (width ~ 1/k of a cycle), for twitches.
const pulse = (phase, c, k = 8) => Math.exp(-k * (1 - C(phase - c)));

// One leg through a stride; sin(phase) > 0 is forward. The foot is lifted while it swings forward.
function frontLeg(r, side, phase, reach, fold) {
  const lift = pos(C(phase - 0.25)) ** 1.3;
  r[`FrontUpper${side}`] = [-reach * S(phase) + 0.15 * fold * lift, 0, 0];
  r[`FrontLower${side}`] = [0.55 * fold * lift, 0, 0];
  r[`FrontPaw${side}`] = [1.5 * fold * lift ** 1.5 - 0.15 * reach * pos(-S(phase)), 0, 0];
}
function hindLeg(r, side, phase, reach, fold) {
  const lift = pos(C(phase - 0.2)) ** 1.3;
  r[`HindUpper${side}`] = [-reach * S(phase) - 0.25 * fold * lift, 0, 0];
  r[`HindLower${side}`] = [0.75 * fold * lift, 0, 0];
  r[`HindHock${side}`] = [-0.85 * fold * lift + 0.2 * reach * pos(-S(phase)), 0, 0];
  r[`HindPaw${side}`] = [0.6 * fold * lift, 0, 0];
}
const earTwitch = (r, phase, amount = 1) => {
  r.EarL = [0.05 * S(phase), 0, -0.25 * amount * pulse(phase, 1.3, 30)];
  r.EarR = [0.05 * S(phase + 1), 0, 0.25 * amount * pulse(phase, 4.1, 30)];
};

const idle = clip('Idle', 4, 96, (phase) => {
  const r = {};
  const breath = S(phase * 5);
  r.Spine = [0.012 * breath, 0, 0];
  r.Chest = [-0.012 * breath, 0, 0];
  r.Neck = [-0.3 + 0.04 * S(phase + 0.5), 0.1 * S(phase), 0];
  r.Head = [0.22 - 0.03 * S(phase * 2 + 0.3), 0.12 * S(phase), 0.08 * S(phase) * pulse(phase, 2.5, 2)];
  r.Jaw = [0.03 + 0.03 * breath, 0, 0];
  earTwitch(r, phase);
  for (const side of ['L', 'R']) {
    frontLeg(r, side, 0, 0, 0);
    hindLeg(r, side, 0, 0, 0);
  }
  const wag = S(phase * 8);
  r.Tail1 = [0.1, 0.35 * wag, 0];
  r.Tail2 = [0, 0.3 * S(phase * 8 - 0.7), 0];
  r.Tail3 = [0, 0.3 * S(phase * 8 - 1.4), 0];
  r.Tail4 = [0, 0.25 * S(phase * 8 - 2.1), 0];
  return { rotate: r, move: { Root: [0, 0.0015 * breath, 0] } };
});

// Lateral-sequence walk: left hind, left fore, right hind, right fore.
const walk = clip('Walk', 0.8, 48, (phase) => {
  const r = {};
  hindLeg(r, 'L', phase, 0.38, 0.8);
  frontLeg(r, 'L', phase - TAU * 0.25, 0.42, 0.8);
  hindLeg(r, 'R', phase + Math.PI, 0.38, 0.8);
  frontLeg(r, 'R', phase + Math.PI - TAU * 0.25, 0.42, 0.8);
  r.Hips = [0, 0.05 * S(phase), 0.03 * S(phase)];
  r.Chest = [0, -0.05 * S(phase - 1.5), -0.03 * S(phase - 1.5)];
  r.Neck = [-0.25 + 0.03 * S(phase * 2), 0, 0];
  r.Head = [0.18 - 0.04 * S(phase * 2 + 0.4), 0.03 * S(phase), 0];
  r.EarL = [-0.08 + 0.06 * S(phase * 2 - 0.5), 0, 0];
  r.EarR = [-0.08 + 0.06 * S(phase * 2 - 0.5), 0, 0];
  r.Tail1 = [0.1, 0.28 * S(phase * 2), 0];
  r.Tail2 = [0, 0.22 * S(phase * 2 - 0.7), 0];
  r.Tail3 = [0, 0.2 * S(phase * 2 - 1.4), 0];
  r.Tail4 = [0, 0.18 * S(phase * 2 - 2.1), 0];
  return { rotate: r, move: { Root: [0, -lowestSole(r), 0] } };
});

// Rotary gallop: hind legs push together, then the forelegs reach, with a flexing back and one suspension.
const run = clip('Run', 0.38, 48, (phase) => {
  const r = {};
  hindLeg(r, 'L', phase, 0.75, 1);
  hindLeg(r, 'R', phase - 0.5, 0.75, 1);
  frontLeg(r, 'R', phase - TAU * 0.42, 0.85, 1);
  frontLeg(r, 'L', phase - TAU * 0.42 - 0.5, 0.85, 1);
  const flex = S(phase + 0.6);
  r.Hips = [-0.14 * flex, 0, 0];
  r.Spine = [0.08 * flex, 0, 0];
  r.Chest = [0.1 * flex, 0, 0];
  r.Neck = [-0.15 - 0.08 * S(phase - 0.6), 0, 0];
  r.Head = [0.12 + 0.08 * S(phase - 0.9), 0, 0];
  r.Jaw = [0.22 + 0.05 * S(phase * 2), 0, 0];
  r.EarL = [-0.55 + 0.1 * S(phase - 1), 0, -0.15];
  r.EarR = [-0.55 + 0.1 * S(phase - 1), 0, 0.15];
  r.Tail1 = [-0.55 + 0.1 * S(phase), 0.08 * S(phase), 0];
  r.Tail2 = [-0.12 + 0.12 * S(phase - 0.7), 0.1 * S(phase - 0.7), 0];
  r.Tail3 = [-0.05 + 0.12 * S(phase - 1.4), 0.1 * S(phase - 1.4), 0];
  r.Tail4 = [0.1 * S(phase - 2.1), 0.1 * S(phase - 2.1), 0];
  // Planted paws stay on the ground; after the forelegs push off there is a short suspension.
  return { rotate: r, move: { Root: [0, -lowestSole(r) + 0.012 * pos(S(phase - 2.4)) ** 2, 0] } };
});

// Sitting: hindquarters folded under, forelegs straight, head up and looking around.
const SIT_TILT = -0.62;
function sitPose(phase, r) {
  r.Hips = [SIT_TILT, 0, 0];
  r.Spine = [-0.05, 0, 0];
  r.Chest = [-0.05, 0, 0];
  r.FrontUpperL = r.FrontUpperR = [-SIT_TILT + 0.1 + 0.03, 0, 0];
  r.FrontLowerL = r.FrontLowerR = [-0.03, 0, 0];
  r.FrontPawL = r.FrontPawR = [0, 0, 0];
  for (const [side, s] of [
    ['L', 1],
    ['R', -1],
  ]) {
    r[`HindUpper${side}`] = [-0.55, 0, s * -0.18];
    r[`HindLower${side}`] = [1.55, 0, 0];
    r[`HindHock${side}`] = [-1.65, 0, 0];
    r[`HindPaw${side}`] = [-SIT_TILT + 0.05, 0, 0];
  }
}
const sit = clip('Sit', 4, 96, (phase) => {
  const r = {};
  sitPose(phase, r);
  const breath = S(phase * 5);
  r.Spine[0] += 0.01 * breath;
  r.Neck = [0.25 + 0.03 * S(phase), 0.12 * S(phase), 0];
  r.Head = [0.32 - 0.03 * S(phase * 2), 0.1 * S(phase), 0.12 * S(phase) * pulse(phase, 1.6, 2)];
  r.Jaw = [0.02, 0, 0];
  earTwitch(r, phase);
  r.Tail1 = [-0.1, 0.25 * S(phase * 4), 0];
  r.Tail2 = [0.05, 0.2 * S(phase * 4 - 0.7), 0];
  r.Tail3 = [0.1, 0.2 * S(phase * 4 - 1.4), 0];
  r.Tail4 = [0.05, 0.15 * S(phase * 4 - 2.1), 0];
  return { rotate: r, move: { Root: [0, -0.14, 0.02] } };
});

// Lying like in the photo: chest down, forelegs stretched forward, hindquarters rolled onto one hip with
// the hind legs tucked alongside, tail curled round; head up and alert.
const lie = clip('Lie', 4, 96, (phase) => {
  const r = {};
  const breath = S(phase * 4);
  r.Hips = [0.04, 0.2, -0.3];
  r.Spine = [0.01 * breath, -0.12, 0.1];
  r.Chest = [-0.06 - 0.01 * breath, -0.12, 0.16];
  r.Neck = [-0.3, 0.15 + 0.06 * S(phase), -0.05];
  r.Head = [0.3 + 0.02 * S(phase * 2), 0.1 + 0.06 * S(phase), 0.06 * S(phase) * pulse(phase, 3.5, 2)];
  r.Jaw = [0.01, 0, 0];
  earTwitch(r, phase, 0.8);
  for (const side of ['L', 'R']) {
    r[`FrontUpper${side}`] = [0.55, 0, 0];
    r[`FrontLower${side}`] = [-2.05, 0, 0];
    r[`FrontPaw${side}`] = [1.4, 0, 0];
  }
  // The hips roll onto her right; the legs fold to the right side of the body.
  r.HindUpperL = [-1.05, 0, -0.35];
  r.HindLowerL = [2.0, 0, 0];
  r.HindHockL = [-1.4, 0, 0];
  r.HindPawL = [0.6, 0, 0];
  r.HindUpperR = [-1.0, 0, -0.45];
  r.HindLowerR = [2.05, 0, 0];
  r.HindHockR = [-1.35, 0, 0];
  r.HindPawR = [0.6, 0, 0];
  r.Tail1 = [-2.3, 0.6, -0.6];
  r.Tail2 = [-0.15, 0.6 + 0.05 * S(phase * 2), 0];
  r.Tail3 = [-0.1, 0.55 + 0.08 * S(phase * 2 - 0.7), 0];
  r.Tail4 = [0, 0.45 + 0.1 * S(phase * 2 - 1.4), 0];
  return { rotate: r, move: { Root: [0, -0.135 + 0.001 * breath, 0] } };
});
const clips = [idle, walk, run, sit, lie];

// ---------------------------------------------------------------- Export
globalThis.FileReader ??= class FileReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
// GLTFExporter encodes textures through a canvas. In Node we hand it the PNG we already encoded.
globalThis.OffscreenCanvas ??= class OffscreenCanvas {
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
if (furMaterial.map) {
  const image = Object.create(OffscreenCanvas.prototype);
  Object.assign(image, { width: TEX, height: TEX, png: furPng });
  furMaterial.map.image = image;
}

if (globalThis.__ELA_CAPTURE) globalThis.__ELA = { model, mesh, clips, boneWorld };
const binary = await new GLTFExporter().parseAsync(model, { binary: true, animations: clips });
const glb = Buffer.from(binary);
const out = CARTOON ? '../assets/ela-cartoon.glb' : '../assets/ela.glb';
await writeFile(new URL(out, import.meta.url), glb);
const box = bodyGeometry.boundingBox;
const triangles = bodyGeometry.getIndex().count / 3;
console.log(
  `${CARTOON ? 'Ela cartoon' : 'Ela'} GLB written to ${out.slice(3)} (${Math.round(glb.length / 1024)} KiB, ` +
    `${bodyGeometry.getAttribute('position').count} vertices, ${triangles} triangles, ${tuftCount} tufts, ${bones.length} bones, ` +
    `height ${box.max.y.toFixed(3)} m, length ${(box.max.z - box.min.z).toFixed(3)} m, width ${(box.max.x - box.min.x).toFixed(3)} m, ` +
    `clips: ${clips.map((c) => c.name).join(', ')}).`,
);
