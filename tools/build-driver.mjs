import { readFile, writeFile } from 'node:fs/promises';
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Use the two local driver photographs for proportions. No photo textures are embedded.
const skin = new MeshStandardMaterial({ name: 'Skin', color: 0xc79578, roughness: 0.86 });
const rim = new MeshStandardMaterial({ name: 'Ear and eyelid folds', color: 0xaa7460, roughness: 0.9 });
const shadedSkin = new MeshStandardMaterial({
  name: 'Sculpted skin and stubble',
  vertexColors: true,
  roughness: 0.87,
});
const hair = new MeshStandardMaterial({ name: 'Salt-and-pepper hair', vertexColors: true, roughness: 0.83 });
const hairDark = new MeshStandardMaterial({ name: 'Swept brown strands', color: 0x5d5549, roughness: 0.92 });
const hairSilver = new MeshStandardMaterial({ name: 'Silver strands', color: 0x948a78, roughness: 0.82 });
const sclera = new MeshStandardMaterial({ name: 'Natural eye whites', color: 0xd9c8b7, roughness: 0.35 });
const iris = new MeshStandardMaterial({ name: 'Blue-grey iris', color: 0x647882, roughness: 0.36 });
const pupil = new MeshStandardMaterial({ name: 'Pupils', color: 0x262b29, roughness: 0.3 });
const glint = new MeshStandardMaterial({ name: 'Eye highlight', color: 0xf9ebdf, roughness: 0.25 });
const lip = new MeshStandardMaterial({ name: 'Lips', color: 0xb67e69, roughness: 0.89 });
const line = new MeshStandardMaterial({ name: 'Soft facial creases', color: 0xb4876f, roughness: 0.95 });
const stubble = new MeshStandardMaterial({ name: 'Light grey stubble', color: 0x9b806f, roughness: 0.98 });
const browHair = new MeshStandardMaterial({ name: 'Brown and grey brows', color: 0x76634e, roughness: 0.95 });
const shadow = new MeshStandardMaterial({ name: 'Facial recesses', color: 0x79594b, roughness: 0.95 });
const shirt = new MeshStandardMaterial({ name: 'Charcoal cotton', color: 0x333237, roughness: 0.94 });
const shirtEdge = new MeshStandardMaterial({ name: 'Collar and hems', color: 0x444246, roughness: 0.95 });
const boot = new MeshStandardMaterial({ name: 'Dark riding shoes', color: 0x252629, roughness: 0.83 });
const sole = new MeshStandardMaterial({ name: 'Shoe soles', color: 0x1b1b1e, roughness: 0.92 });
const camo = new MeshStandardMaterial({ name: 'Olive camouflage', vertexColors: true, roughness: 0.99 });
const sphere = new SphereGeometry(1, 20, 13);
const TAU = Math.PI * 2;
const { lerp, clamp, smoothstep } = MathUtils;

function oval(parent, mat, [x, y, z], [w, h, d], rotation = 0) {
  const mesh = new Mesh(sphere, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.rotation.z = rotation;
  parent.add(mesh);
  return mesh;
}
function stroke(parent, mat, points, radius) {
  const path = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  const mesh = new Mesh(new TubeGeometry(path, Math.max(4, points.length * 2), radius, 5, false), mat);
  parent.add(mesh);
  return mesh;
}
function gaussian(value, spread) {
  return Math.exp(-((value / spread) ** 2));
}
function surface(rows, columns, point) {
  const positions = [],
    colors = [],
    indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const [x, y, z, color] = point(row / rows, col / columns);
      positions.push(x, y, z);
      if (color) colors.push(color.r, color.g, color.b);
      if (row < rows && col < columns) {
        const a = row * (columns + 1) + col;
        indices.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  if (colors.length) geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Share the averaged seam normals across the first and last column.
  const normals = geo.getAttribute('normal');
  for (let row = 0; row <= rows; row++) {
    const first = row * (columns + 1),
      last = first + columns;
    const seam = new Vector3()
      .fromBufferAttribute(normals, first)
      .add(new Vector3().fromBufferAttribute(normals, last))
      .normalize();
    normals.setXYZ(first, ...seam.toArray());
    normals.setXYZ(last, ...seam.toArray());
  }
  return geo;
}

// Horizontal skull sections from chin to crown: height, half-width, back and front.
const profile = [
  [-0.131, 0.004, 0.014, 0.017],
  [-0.124, 0.024, -0.01, 0.061],
  [-0.113, 0.043, -0.043, 0.071],
  [-0.095, 0.055, -0.065, 0.07],
  [-0.074, 0.07, -0.075, 0.068],
  [-0.049, 0.078, -0.084, 0.071],
  [-0.021, 0.083, -0.091, 0.076],
  [0.006, 0.086, -0.094, 0.079],
  [0.029, 0.084, -0.095, 0.078],
  [0.054, 0.086, -0.091, 0.078],
  [0.084, 0.081, -0.084, 0.07],
  [0.106, 0.07, -0.071, 0.058],
  [0.125, 0.047, -0.05, 0.039],
  [0.137, 0.02, -0.02, 0.016],
  [0.141, 0.003, -0.002, 0.003],
];
function skullAt(y) {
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
function faceRelief(x, y) {
  const side = Math.abs(x);
  const brow = 0.005 * gaussian(side - 0.033, 0.024) * gaussian(y - 0.045, 0.013);
  const orbit = -0.009 * gaussian(side - 0.037, 0.023) * gaussian(y - 0.025, 0.013);
  const cheeks = 0.009 * gaussian(side - 0.051, 0.025) * gaussian(y + 0.007, 0.021);
  const hollow = -0.006 * gaussian(side - 0.049, 0.018) * gaussian(y + 0.054, 0.019);
  const ridge = 0.022 * gaussian(x, 0.0115) * gaussian(y - 0.006, 0.039);
  const tip = 0.025 * gaussian(x, 0.0165) * gaussian(y + 0.024, 0.0125);
  const wings = 0.0085 * gaussian(side - 0.016, 0.011) * gaussian(y + 0.031, 0.009);
  const philtrum = 0.006 * gaussian(x, 0.022) * gaussian(y + 0.055, 0.014);
  const lips = 0.009 * gaussian(x, 0.026) * gaussian(y + 0.073, 0.011);
  return brow + orbit + cheeks + hollow + ridge + tip + wings + philtrum + lips;
}
function profileZ(x, y, width, back, front, cosine) {
  const center = (front + back) * 0.5;
  if (cosine < 0) return center + (center - back) * cosine;
  const flatten = Math.max(0, 1 - (x / width) ** 2) ** 0.31;
  return center + (front - center) * flatten + faceRelief(x, y) * smoothstep(cosine, 0.15, 0.78);
}
function faceZ(x, y) {
  const [width, back, front] = skullAt(y);
  const cosine = Math.sqrt(Math.max(0, 1 - (x / width) ** 2));
  return profileZ(x, y, width, back, front, cosine);
}
function skullPoint(angle, y) {
  const [width, back, front] = skullAt(y);
  const x = Math.sin(angle) * width;
  return [x, y, profileZ(x, y, width, back, front, Math.cos(angle))];
}
const tan = new Color(0xc79578);
const beard = new Color(0x887366);
const flush = new Color(0xbc7d68);
const forehead = new Color(0xd0a084);
function complexion(x, y, front) {
  const color = tan.clone().lerp(forehead, 0.32 * gaussian(y - 0.063, 0.05) * front);
  const beardMask = smoothstep(-y, 0.066, 0.116) * smoothstep(front, 0.2, 0.7);
  const upperLip = 0.17 * gaussian(y + 0.051, 0.008) * gaussian(x, 0.026) * front;
  const speckle = (Math.sin(x * 2716 + y * 1571) * Math.sin(x * 3073 - y * 997) + 1) * 0.056;
  color.lerp(beard, beardMask * (0.57 + speckle) + upperLip);
  color.lerp(
    flush,
    0.22 *
      (gaussian(Math.abs(x) - 0.06, 0.021) * gaussian(y + 0.005, 0.022) +
        gaussian(x, 0.018) * gaussian(y + 0.022, 0.014)) *
      front,
  );
  return color;
}
function curvedMark(parent, material, points, radius, clearance = 0.001) {
  return stroke(
    parent,
    material,
    points.map(([x, y]) => [x, y, faceZ(x, y) + clearance]),
    radius,
  );
}
function eye(parent, side) {
  const center = side * 0.0355,
    y = 0.0255 + (side < 0 ? 0.0012 : 0);
  const lidWidth = 0.0128;
  const outline = (u, top) => {
    const x = center + u * lidWidth;
    const height = y + side * u * 0.0023 + (top ? 0.0045 : -0.003) * Math.max(0, 1 - u * u) ** 0.7;
    return [x, height, faceZ(x, height) + 0.0045];
  };
  const top = Array.from({ length: 9 }, (_, i) => outline(i / 4 - 1, true));
  const bottom = Array.from({ length: 9 }, (_, i) => outline(1 - i / 4, false));
  const edge = [...top, ...bottom.slice(1, -1)];
  const pos = [[center, y, faceZ(center, y) + 0.0065], ...edge];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(pos.flat(), 3));
  geometry.setIndex(edge.flatMap((_, i) => [0, ((i + 1) % edge.length) + 1, i + 1]));
  geometry.computeVertexNormals();
  parent.add(new Mesh(geometry, sclera));
  const irisX = center + side * 0.0006,
    irisY = y + 0.0002;
  const irisZ = faceZ(irisX, irisY) + 0.006;
  oval(parent, iris, [irisX, irisY, irisZ], [0.0036, 0.0038, 0.0018]);
  oval(parent, pupil, [irisX, irisY, irisZ + 0.0015], [0.0018, 0.0023, 0.001]);
  oval(parent, glint, [irisX - 0.0012, irisY + 0.0014, irisZ + 0.0024], [0.0009, 0.00075, 0.00045]);
  stroke(parent, shadow, top, 0.00135);
  stroke(parent, rim, bottom, 0.00086);
  curvedMark(
    parent,
    line,
    [
      [center - side * 0.0095, y - 0.009],
      [center, y - 0.011],
      [center + side * 0.013, y - 0.008],
    ],
    0.00052,
    0.00028,
  );
  curvedMark(
    parent,
    line,
    [
      [center + side * 0.014, y + 0.001],
      [center + side * 0.021, y - 0.004],
      [center + side * 0.022, y - 0.007],
    ],
    0.00053,
    0.00022,
  );
  curvedMark(
    parent,
    browHair,
    [
      [center - side * 0.01, y + 0.0167],
      [center - side * 0.002, y + 0.0193],
      [center + side * 0.009, y + 0.0192],
      [center + side * 0.018, y + 0.0158],
    ],
    0.00127,
    0.00055,
  );
}
function hairline(angle) {
  const degree = Math.abs(((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI);
  if (degree < 0.73)
    return 0.086 + 0.009 * Math.sin((degree / 0.73) * Math.PI * 0.8) + Math.sin(angle) * 0.009;
  return lerp(0.09, -0.038, smoothstep(degree, 0.73, 2.52));
}
function hairPoint(angle, u) {
  const bottom = hairline(angle);
  const y = lerp(bottom, 0.1405, u);
  const [x, , z] = skullPoint(angle, y);
  const thickness = Math.sin(u * Math.PI) * 0.009 + 0.002;
  const rise = Math.sin(u * Math.PI * 0.5) * 0.01;
  return [x + Math.sin(angle) * thickness, y + rise, z + Math.cos(angle) * thickness];
}
function haircut(parent) {
  const base = new Color(0x665c4d),
    silver = new Color(0xaaa18e),
    dark = new Color(0x4c453c);
  parent.add(
    new Mesh(
      surface(22, 80, (u, v) => {
        const angle = v * TAU;
        const [x, y, z] = hairPoint(angle, u);
        const streak = (Math.sin(angle * 74 + u * 11) + Math.sin(angle * 125 - u * 8) + 2) * 0.25;
        const side = smoothstep(Math.abs(Math.sin(angle)), 0.52, 1);
        const color = base
          .clone()
          .lerp(dark, 0.14 * (1 - streak))
          .lerp(silver, 0.12 + streak * 0.24 + side * 0.23 * (1 - u));
        return [x, y, z, color];
      }),
      hair,
    ),
  );
  // Shallow swept locks follow the cap from the higher part on one side.
  for (let i = 0; i < 34; i++) {
    const start = -0.96 + i * 0.053;
    const points = Array.from({ length: 8 }, (_, j) => {
      const t = j / 7;
      const angle = start + (0.88 + 0.19 * Math.sin(i * 0.27)) * t;
      const [x, y, z] = hairPoint(angle, 0.08 + 0.81 * t);
      return [x + Math.sin(angle) * 0.00072, y + 0.00062, z + Math.cos(angle) * 0.00072];
    });
    stroke(parent, i % 4 === 0 ? hairSilver : hairDark, points, 0.00041 + (i % 3) * 0.00008);
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const points = Array.from({ length: 5 }, (_, j) => {
        const t = j / 4,
          angle = sign * (1.17 + i * 0.085 - 0.17 * t);
        const [x, y, z] = hairPoint(angle, 0.05 + 0.53 * t);
        return [x + Math.sin(angle) * 0.00065, y + 0.00046, z + Math.cos(angle) * 0.00057];
      });
      stroke(parent, i % 2 ? hairSilver : hairDark, points, 0.00044);
    }
  }
}
function makeHead(parent) {
  const head = new Group();
  head.name = 'Head';
  head.position.set(0, 1.355, -0.077);
  head.rotation.x = -0.04;
  parent.add(head);
  head.add(
    new Mesh(
      surface(64, 92, (u, v) => {
        const angle = v * TAU;
        const [x, y, z] = skullPoint(angle, lerp(-0.131, 0.141, u));
        return [x, y, z, complexion(x, y, Math.max(0, Math.cos(angle)))];
      }),
      shadedSkin,
    ),
  );
  for (const side of [-1, 1]) {
    oval(head, skin, [side * 0.084, -0.005, -0.017], [0.019, 0.039, 0.017], side * -0.12);
    oval(head, rim, [side * 0.095, -0.005, -0.004], [0.009, 0.026, 0.008], side * -0.12);
    oval(head, skin, [side * 0.089, -0.023, -0.003], [0.01, 0.015, 0.008], side * -0.1);
    stroke(
      head,
      skin,
      [
        [side * 0.086, -0.025, -0.001],
        [side * 0.1, -0.005, -0.003],
        [side * 0.096, 0.02, -0.01],
        [side * 0.085, 0.027, -0.015],
      ],
      0.003,
    );
    eye(head, side);
    oval(
      head,
      shadow,
      [side * 0.012, -0.037, faceZ(side * 0.012, -0.037) + 0.0002],
      [0.0053, 0.0025, 0.0013],
      side * -0.2,
    );
    curvedMark(
      head,
      line,
      [
        [side * 0.023, -0.035],
        [side * 0.034, -0.048],
        [side * 0.039, -0.062],
      ],
      0.0005,
      0.00015,
    );
    for (let i = 0; i < 32; i++) {
      const x = side * (0.011 + (i % 8) * 0.0057 + (i % 3) * 0.0004);
      const y = -0.086 - Math.floor(i / 8) * 0.0063 + Math.abs(x) * 0.13 + Math.sin(i * 9.5) * 0.002;
      if (Math.abs(x) > skullAt(y)[0] * 0.9) continue;
      curvedMark(
        head,
        stubble,
        [
          [x, y],
          [x + side * 0.0006, y - 0.0014],
        ],
        0.00021,
        0.00004,
      );
    }
  }
  curvedMark(
    head,
    lip,
    [
      [-0.023, -0.071],
      [-0.012, -0.072],
      [0, -0.071],
      [0.013, -0.071],
      [0.024, -0.068],
    ],
    0.00162,
    0.0009,
  );
  curvedMark(
    head,
    shadow,
    [
      [-0.023, -0.072],
      [-0.012, -0.074],
      [0, -0.074],
      [0.012, -0.073],
      [0.024, -0.069],
    ],
    0.00069,
    0.00125,
  );
  curvedMark(
    head,
    lip,
    [
      [-0.019, -0.076],
      [-0.009, -0.078],
      [0.007, -0.078],
      [0.019, -0.074],
    ],
    0.0015,
    0.00055,
  );
  curvedMark(
    head,
    line,
    [
      [-0.015, -0.094],
      [0, -0.095],
      [0.016, -0.092],
    ],
    0.00042,
    0.0001,
  );
  curvedMark(
    head,
    line,
    [
      [-0.029, 0.061],
      [-0.014, 0.06],
      [0.001, 0.061],
      [0.022, 0.059],
    ],
    0.00036,
    0.00008,
  );
  haircut(head);
}
function limb(parent, mat, from, to, width, depth, cap = 0.23) {
  const direction = new Vector3(...to).sub(new Vector3(...from));
  const elbow = new Vector3(...from).lerp(new Vector3(...to), 0.5);
  const mesh = oval(parent, mat, elbow.toArray(), [width, direction.length() * (0.5 + cap), depth]);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
  return mesh;
}
const camoPalette = [0x4b513d, 0x64654f, 0x767759, 0x434630, 0x8c7c62, 0x77705a].map(
  (color) => new Color(color),
);
function camouflageLeg(parent, from, to, width, depth, seed) {
  const start = new Vector3(...from),
    end = new Vector3(...to),
    direction = end.clone().sub(start);
  const rotation = new Group();
  rotation.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());
  rotation.position.copy(start.clone().lerp(end, 0.5));
  parent.add(rotation);
  const geometry = surface(26, 35, (u, v) => {
    const angle = v * TAU;
    const radius = Math.max(0.035, Math.sin(u * Math.PI) ** 0.65);
    const x = Math.sin(angle) * radius * width,
      z = Math.cos(angle) * radius * depth;
    const y = (u - 0.5) * direction.length() * 1.34;
    const pattern =
      Math.sin(v * TAU * 3.0 + u * 11.3 + seed) * 0.5 +
      Math.sin(v * TAU * 5 - u * 15.3 + seed * 3.3) * 0.27 +
      Math.cos(u * 22.2 + v * TAU * 7) * 0.23;
    const index = clamp(Math.floor((pattern + 1) * 3), 0, 5);
    return [x, y, z, camoPalette[index].clone().multiplyScalar(0.96 + 0.04 * Math.cos(angle * 4 + u * 28))];
  });
  rotation.add(new Mesh(geometry, camo));
}
function makeBody(parent) {
  const body = new Group();
  body.name = 'Riding pose';
  parent.add(body);
  const hips = oval(body, camo, [0, 0.729, -0.218], [0.156, 0.084, 0.144]);
  hips.geometry = sphere.clone();
  const hipColors = [];
  for (let i = 0; i < hips.geometry.getAttribute('position').count; i++) {
    const color = camoPalette[i % 3 === 0 ? 2 : 1];
    hipColors.push(color.r, color.g, color.b);
  }
  hips.geometry.setAttribute('color', new Float32BufferAttribute(hipColors, 3));
  const torso = oval(body, shirt, [0, 0.97, -0.149], [0.201, 0.248, 0.135]);
  torso.rotation.x = 0.25;
  torso.geometry = sphere.clone();
  const shirtPoints = torso.geometry.getAttribute('position');
  const shirtNormals = torso.geometry.getAttribute('normal');
  const normal = new Vector3();
  for (let i = 0; i < shirtPoints.count; i++) {
    const x = shirtPoints.getX(i);
    const y = shirtPoints.getY(i);
    if (y <= 0) continue;
    const taper = 1 + 0.19 * y;
    shirtPoints.setX(i, x * taper);
    normal.fromBufferAttribute(shirtNormals, i);
    normal.x /= taper;
    normal.y -= 0.19 * x * normal.x;
    normal.normalize();
    shirtNormals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  oval(body, shirtEdge, [0, 1.17, -0.099], [0.085, 0.02, 0.071]);
  oval(body, skin, [0, 1.212, -0.089], [0.055, 0.084, 0.061]).rotation.x = -0.17;
  for (const side of [-1, 1]) {
    camouflageLeg(body, [side * 0.083, 0.747, -0.229], [side * 0.187, 0.661, 0.059], 0.077, 0.083, side + 11);
    camouflageLeg(body, [side * 0.179, 0.655, 0.063], [side * 0.191, 0.372, 0.128], 0.056, 0.059, side + 7);
    oval(body, sole, [side * 0.189, 0.347, 0.184], [0.067, 0.023, 0.118]);
    oval(body, boot, [side * 0.188, 0.368, 0.173], [0.066, 0.039, 0.113]);
    for (let j = 0; j < 4; j++) {
      const z = 0.163 + j * 0.015;
      stroke(
        body,
        shirtEdge,
        [
          [side * 0.189 - 0.028, 0.396, z],
          [side * 0.189, 0.404, z + 0.004],
          [side * 0.189 + 0.023, 0.397, z],
        ],
        0.0018,
      );
    }

    const shoulder = [side * 0.159, 1.105, -0.137],
      sleeveEnd = [side * 0.198, 1.06, -0.029];
    const elbow = [side * 0.228, 1.021, 0.072],
      wrist = [side * 0.271, 1.095, 0.388];
    limb(body, shirt, shoulder, sleeveEnd, 0.071, 0.067, 0.2);
    limb(body, skin, sleeveEnd, elbow, 0.046, 0.048, 0.29);
    oval(body, skin, elbow, [0.042, 0.04, 0.048]);
    limb(body, skin, elbow, wrist, 0.035, 0.038, 0.15);
    oval(body, skin, [side * 0.274, 1.098, 0.403], [0.038, 0.029, 0.036]);
    for (let j = 0; j < 4; j++) {
      const x = side * (0.248 + j * 0.014);
      stroke(
        body,
        skin,
        [
          [x, 1.112, 0.411],
          [x, 1.1, 0.432],
          [x, 1.085, 0.432],
        ],
        0.0083,
      );
    }
    stroke(
      body,
      skin,
      [
        [side * 0.247, 1.102, 0.39],
        [side * 0.24, 1.091, 0.405],
        [side * 0.245, 1.086, 0.416],
      ],
      0.0095,
    );
  }
}

function bakeGroup(region) {
  region.updateWorldMatrix(true, true);
  const group = new Group();
  group.name = region.name;
  const batches = new Map();
  region.traverse((object) => {
    if (!object.isMesh || !object.geometry.getAttribute('position')) return;
    const geo = object.geometry.clone();
    geo.deleteAttribute('uv');
    geo.applyMatrix4(object.matrixWorld);
    const mats = batches.get(object.material) ?? [];
    mats.push(geo);
    batches.set(object.material, mats);
  });
  for (const [material, geometries] of batches) {
    const combined = mergeGeometries(geometries);
    if (!combined) throw new Error(`Could not combine ${material.name}`);
    const mesh = new Mesh(combined, material);
    mesh.name = material.name;
    group.add(mesh);
    geometries.forEach((geo) => geo.dispose());
  }
  return group;
}

// GLTFExporter uses FileReader for its binary buffer in browser environments.
globalThis.FileReader ??= class FileReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const sketch = new Group();
makeBody(sketch);
makeHead(sketch);
const model = new Group();
model.name = 'Yamaha XMAX rider';
for (const region of sketch.children) model.add(bakeGroup(region));
const binary = await new GLTFExporter().parseAsync(model, { binary: true });
const glb = Buffer.from(binary);
await writeFile(new URL('../assets/driver.glb', import.meta.url), glb);

const template = await readFile(new URL('./scooter-preview.html', import.meta.url), 'utf8');
const preview = template
  .replace('__EMBEDDED_GLB__', glb.toString('base64'))
  .replace('<html lang="en">', '<html lang="sk">')
  .replace(' · 3D preview', ' · 3D náhľad')
  .replaceAll('Yamaha XMAX', 'Jazdec')
  .replace('3D scooter preview', '3D náhľad jazdca')
  .replace('Interactive scooter model', 'Interaktívny model jazdca')
  .replace('yamaha-xmax.glb', 'driver.glb')
  .replace('Download GLB', 'Stiahnuť GLB')
  .replace('Camera views', 'Pohľady kamery')
  .replace('>Three-quarter<', '>Šikmo<')
  .replace('>Side<', '>Zboku<')
  .replace('>Front<', '>Spredu<')
  .replace('>Rear<', '>Zozadu<')
  .replace(
    'Drag or use arrow keys to rotate · Scroll or + / − to zoom',
    'Otáčaj myšou alebo šípkami · Priblíž kolieskom alebo + / −',
  )
  .replace('Drag to rotate · Pinch to zoom', 'Ťahaním otáčaš · Dvomi prstami približuješ')
  .replace(
    'This preview needs WebGL 2. Open it in a browser with hardware acceleration, or use the GLB in a 3D viewer.',
    'Tento náhľad potrebuje WebGL 2. Skús prehliadač s hardvérovou akceleráciou alebo otvor GLB v 3D prehliadači.',
  )
  .replace(
    '<footer>',
    '<footer><button id="focus-model" type="button" aria-pressed="true">Detail tváre</button>',
  )
  .replace(
    '  const markView =',
    `  let portrait = true;
  const focusButton = document.querySelector('#focus-model');
  focusButton.addEventListener('click', () => {
    portrait = !portrait;
    focusButton.setAttribute('aria-pressed', String(portrait));
    focusButton.textContent = portrait ? 'Detail tváre' : 'Celá postava';
    nextZoom = 1;
    renderSoon();
  });
  const markView =`,
  )
  .replace('threeQuarter: [1.01, .22]', 'threeQuarter: [.57, .025]')
  .replace('const target = [0, .79, -.035];', 'const target = portrait ? [0, 1.35, -.064] : [0, .91, -.02];')
  .replace(
    'const distance = Math.max(3.12 + .52 * endOn, 3.72 / aspect) * zoom;',
    'const distance = (portrait ? Math.max(.52, .43 / aspect) : Math.max(2.13, 1.77 / aspect)) * zoom;',
  )
  .replace('vec2(.02, -.04), vec2(.37, .98)', 'vec2(.02, -.04), vec2(.34, .42)')
  .replace('vec2(0., .73), vec2(.13, .20)', 'vec2(0., .12), vec2(.17, .18)')
  .replace('vec2(0., -.79), vec2(.14, .21)', 'vec2(0., -.34), vec2(.16, .19)');
await writeFile(new URL('../driver-preview.html', import.meta.url), preview);
console.log(`Driver GLB and browser preview written (${Math.round(glb.length / 1024)} KiB).`);
