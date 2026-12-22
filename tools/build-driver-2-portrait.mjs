// node tools/build-driver-2-portrait.mjs
// Keep the existing driver, including the rig, hair and clothes. Reshape only the
// front of the head and project the two views in driver-face.png onto that surface.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import { BufferAttribute, BufferGeometry, MathUtils } from 'three';

const { clamp, lerp, smoothstep } = MathUtils;
const io = new NodeIO();
const source = new URL('../assets/driver-2-alternative.glb', import.meta.url);
const target = new URL('../assets/driver-2-alternative-3.glb', import.meta.url);
const document = await io.readBinary(await readFile(source));
const head = document.getRoot().listMeshes()[0].listPrimitives()[0];
const material = head.getMaterial();
const texture = material.getBaseColorTexture();
const position = head.getAttribute('POSITION');
const uv = head.getAttribute('TEXCOORD_0');
const normal = head.getAttribute('NORMAL');
const photoPath = new URL('../pictures/for-3d-generation/driver-face.png', import.meta.url);
const { data: photo, info } = await sharp(await readFile(photoPath)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const atlas = await sharp(texture.getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = atlas.info;
assert.equal(material.getName(), 'Face and hair (photo)');
assert.deepEqual([width, height], [1024, 2048]);
assert.deepEqual([info.width, info.height], [455, 251]);

// The first 97 rings of this primitive are the head. Hair strands follow, with
// their own UVs. Verify the grid before writing into the shared head/cargo atlas.
const stride = 129, rows = 97, step = 8;
const bell = (d, w) => Math.exp(-((d / w) ** 2));
const vertices = [];
const changed = [];
for (let i = 0; i < rows * stride; i++) {
  const col = i % stride, row = Math.floor(i / stride);
  const [u, v] = uv.getElement(i, []);
  assert.equal(u * width, col * step);
  assert.equal(v * height, (rows - 1 - row) * step);
  const p = position.getElement(i, []).map(n => n * 1000);
  vertices.push(p);
  const [x, y] = p, d = Math.abs(x);
  if (Math.abs(col - 64) >= 29 || y < 1540 || y > 1694) continue;

  // Profile in millimetres. Round the tip and alae, bring the chin forward
  // and set the lips behind the nose. Keep the hairline and neck junction fixed.
  const taper = (1 - smoothstep(Math.abs(col - 64), 19, 29))
    * smoothstep(y, 1540, 1553) * (1 - smoothstep(y, 1675, 1694));
  const chin = (6 * bell(y - 1555, 23) + 4 * bell(y - 1549, 8)) * bell(x, 32);
  const lip = 4.6 * bell(x, 24) * bell(y - 1580, 12)
    - 1.1 * bell(x, 25) * bell(y - 1592 - 0.003 * x * x, 2.7)
    + 2.4 * bell(x, 20) * bell(y - 1589, 5);
  const nose = 3.4 * bell(d - 8, 6) * bell(y - 1618, 7)
    + 4.1 * bell(d - 16, 5) * bell(y - 1612, 5)
    + 1.9 * bell(x, 10) * bell(y - 1615, 4)
    - 1.3 * bell(x, 12) * bell(y - 1608, 5);
  const eye = 1.3 * bell(d - 32, 12) * bell(y - 1656, 4)
    - 2.4 * bell(d - 32, 18) * bell(y - 1662, 5);
  p[2] += taper * (chin + lip + nose + eye);
  position.setElement(i, p.map(n => n / 1000));
  changed.push(i);
}
const mesh = new BufferGeometry();
mesh.setAttribute('position', new BufferAttribute(position.getArray(), 3));
mesh.setIndex(new BufferAttribute(head.getIndices().getArray(), 1));
mesh.computeVertexNormals();
const normals = mesh.getAttribute('normal');
for (const i of changed) normal.setElement(i, [normals.getX(i), normals.getY(i), normals.getZ(i)]);

// Cubic interpolation keeps the eyelids, smile lines and short stubble legible
// when projecting from the relatively small 455 × 251 reference.
function cubic(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
function sample(x, y, channel) {
  const px = clamp(x, 1, info.width - 3), py = clamp(y, 1, info.height - 3);
  const ix = Math.floor(px), iy = Math.floor(py);
  const k = (iy * info.width + ix) * 3 + channel;
  const line = j => {
    const n = k + j * info.width * 3;
    return cubic(photo[n - 3], photo[n], photo[n + 3], photo[n + 6], px - ix);
  };
  return cubic(line(-1), line(0), line(1), line(2), py - iy);
}

// Interpolate the actual deformed surface at each texel, using the existing UVs.
for (let row = 0; row < 768; row++) {
  const v = 96 - (row + 0.5) / step;
  for (let col = 256; col < 768; col++) {
    const u = (col + 0.5) / step;
    const i = Math.floor(v) * stride + Math.floor(u);
    const across = (idx, c) => lerp(vertices[idx][c], vertices[idx + 1][c], u % 1);
    const [x, y, z] = [0, 1, 2].map(c => lerp(across(i, c), across(i + stride, c), v % 1));
    const angle = Math.abs(u - 64) * Math.PI / 64;
    const offset = (row * width + col) * 4;
    const warmth = atlas.data[offset] - atlas.data[offset + 2];
    const hair = Math.max(smoothstep(y, 1681, 1695), smoothstep(angle, 0.92, 1.15))
      * (1 - smoothstep(warmth, 21, 41));
    const mask = (1 - hair) * smoothstep(y, 1539, 1548) * (1 - smoothstep(y, 1694, 1720))
      * (1 - smoothstep(angle, 1.23, 1.51));
    if (!mask) continue;

    // Eyes at (305,123) and (370,122); nose at (338,161); smile at (338,188).
    const fx = 337.8 + x * 1.015;
    const fy = 122.6 + (1656 - y) * 1.016 - 3 * smoothstep(1583 - y, 0, 38);
    // The single profile supplies the far cheeks on both sides. Fade before
    // reaching the photographed ear or hair; those parts belong to the base model.
    const sx = 121 - z * 1.015;
    const sy = 119 + (1656 - y);
    const side = smoothstep(angle, 0.82, 1.26) * (1 - smoothstep(y, 1652, 1686));
    for (let c = 0; c < 3; c++) {
      const centre = sample(fx, fy, c);
      const blur = (sample(fx - 1, fy, c) + sample(fx + 1, fy, c)
        + sample(fx, fy - 1, c) + sample(fx, fy + 1, c)) / 4;
      const front = centre + 0.54 * (centre - blur);
      const tone = lerp(front, sample(sx, sy, c), side);
      atlas.data[offset + c] = clamp(Math.round(lerp(atlas.data[offset + c], tone, mask)), 0, 255);
    }
  }
}
texture.setImage(await sharp(atlas.data, { raw: { width, height, channels: 4 } }).png().toBuffer());
await writeFile(target, await io.writeBinary(document));
