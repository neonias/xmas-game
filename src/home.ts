import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bulb } from './lights';

type Point = [number, number, number];
const up = new Vector3(0, 1, 0);
const eave = 3.42;
const front = 3.22;
const entry = 2.44;
const fenceLine = 5.45;

/** The modelled house (assets/test-home.glb, tools/build-test-home.mjs), once loaded; else the one built here. */
let homeModel: Object3D | null = null;

/** Uses the modelled house for every home built from now on. Call before the scenery is built. */
export function useHomeModel(model: Object3D) {
  homeModel = model;
}

/**
 * The model's street fence stands further out than the built house's (5.45 m from the middle). It is moved
 * back so its fence lands on the same line, and the house keeps its distance from the road.
 */
const MODEL_FENCE = 8.6;

const wintry = new Map<MeshStandardMaterial, MeshStandardMaterial>();
/** The model's material for the winter look: snow on the roof, warm light in the windows. */
function winterMaterial(material: MeshStandardMaterial) {
  let winter = wintry.get(material);
  if (winter) return winter;
  winter = material.clone();
  const white = new Color(0xf0f4f8);
  if (['tiles', 'ridge', 'cap'].includes(material.name)) {
    // The tiles are coloured per vertex: snow covers that colour, so drop it.
    winter.vertexColors = false;
    winter.color.copy(white);
  }
  else if (material.name === 'glass') {
    winter.emissive.setHex(0xffb54d);
    winter.emissiveIntensity = 0.95;
  } else if (material.name === 'lamp') {
    winter.emissive.setHex(0xffd58a);
    winter.emissiveIntensity = 1.4;
  }
  wintry.set(material, winter);
  return winter;
}

function modelledHome(model: Object3D, winter: boolean) {
  const home = new Group();
  home.name = 'home';
  const copy = model.clone(true);
  copy.position.z = fenceLine - MODEL_FENCE;
  copy.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.castShadow = part.receiveShadow = true;
    if (winter && part.material instanceof MeshStandardMaterial) part.material = winterMaterial(part.material);
  });
  home.add(copy);
  if (winter) {
    // Christmas lights along the front eave.
    for (let i = 0; i < 26; i++) bulb(home, i, -5.1 + i * 0.41, 2.88 - (i % 3) * 0.036, copy.position.z + 4.95);
  }
  return home;
}

export function detailedHome(winter: boolean, cartoon: boolean) {
  if (homeModel) return modelledHome(homeModel, winter);
  const home = new Group();
  home.name = 'home';
  const wall = cartoon ? 0xd6c6a9 : 0xb9b09b;
  const foundation = 0x96948a;
  const trim = 0xe7e6dc;
  const metal = 0x777e76;
  const dark = 0x373a35;
  const green = 0x3e7049;
  const materials = new Map<number, MeshStandardMaterial>();
  const batches = new Map<MeshStandardMaterial, BufferGeometry[]>();
  const unitBox = new BoxGeometry();
  const unitCylinder = new CylinderGeometry(1, 1, 1, 10);

  function paint(color: number) {
    let material = materials.get(color);
    if (!material) {
      material = new MeshStandardMaterial({ color, roughness: 0.88 });
      materials.set(color, material);
    }
    return material;
  }
  function add(geometry: BufferGeometry, material: number | MeshStandardMaterial) {
    const key = typeof material === 'number' ? paint(material) : material;
    const batch = batches.get(key) ?? [];
    batch.push(geometry);
    batches.set(key, batch);
  }
  function box(color: number | MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
    add(unitBox.clone().scale(w, h, d).translate(x, y, z), color);
  }
  function pipe(color: number, a: Point, b: Point, radius: number) {
    const start = new Vector3(...a), end = new Vector3(...b);
    const axis = end.clone().sub(start);
    const rotation = new Quaternion().setFromUnitVectors(up, axis.clone().normalize());
    const center = start.lerp(end, 0.5);
    add(unitCylinder.clone().scale(radius, axis.length(), radius).applyQuaternion(rotation)
      .translate(center.x, center.y, center.z), color);
  }

  // The door sits behind the plane of the street-facing windows.
  box(foundation, 0, 0.21, -0.02, 10.36, 0.42, 6.43);
  box(wall, 1.12, 1.89, 0, 8.04, 3.0, 6.44);
  box(wall, -4.02, 1.89, (entry - front) / 2, 2.24, 3.0, entry + front);
  box(foundation, -4.02, 0.22, (entry + front) / 2, 2.27, 0.44, front - entry + 0.04);
  box(0xa6a292, -4.07, 0.14, 3.44, 1.61, 0.28, 0.48);
  box(0xc5c0b0, -4.07, 0.43, 2.84, 1.62, 0.09, 1.05);
  box(trim, -4.14, 1.5, entry + 0.05, 0.98, 2.12, 0.11);
  box(0xf1efe4, -4.14, 1.49, entry + 0.114, 0.83, 2, 0.05);
  for (const x of [-4.26, -4.02]) box(0x46534c, x, 1.57, entry + 0.145, 0.087, 1.11, 0.013);
  box(metal, -3.76, 1.43, entry + 0.176, 0.085, 0.028, 0.072);
  const canopy = unitBox.clone().scale(1.7, 0.11, 0.91).rotateX(0.13).translate(-4.11, 2.83, 2.84);
  add(canopy, 0x6a665b);
  for (const x of [-4.84, -3.45]) pipe(metal, [x, 2.61, entry], [x, 2.78, 3.15], 0.024);

  const glow = new MeshStandardMaterial({ color: 0xffd58a, emissive: 0xffb54d, emissiveIntensity: 1.35 });
  function windowAt(x: number, z: number, yaw: number, width: number, shutters = false) {
    const y = 2.04, h = 1.22;
    const frameBox = (color: number | MeshStandardMaterial, u: number, v: number, w: number, height: number, out: number, depth: number) => {
      add(unitBox.clone().scale(w, height, depth).translate(u, v, out).rotateY(yaw).translate(x, y, z), color);
    };
    frameBox(0x918a7c, 0, 0, width + 0.12, h + 0.12, 0.012, 0.045);
    frameBox(trim, 0, 0, width, h, 0.039, 0.06);
    for (const side of [-1, 1]) {
      const u = side * width / 4;
      frameBox(0xa2a496, u, 0, width / 2 - 0.068, h - 0.098, 0.073, 0.02);
      frameBox(winter ? glow : side < 0 ? 0x687a77 : 0x788783, u, 0, width / 2 - 0.115, h - 0.15, 0.088, 0.013);
      if (!winter) {
        for (let i = 0; i < 10; i++) {
          frameBox(0x818e86, u, -0.46 + i * 0.102, width / 2 - 0.122, 0.022, 0.097, 0.007);
        }
      }
      if (!shutters) continue;
      const shutter = side * (width / 2 + 0.153);
      frameBox(dark, shutter, 0.005, 0.235, h + 0.065, 0.042, 0.075);
      for (let i = 0; i < 13; i++) frameBox(0x51534b, shutter, -0.558 + i * 0.092, 0.193, 0.024, 0.082, 0.02);
    }
    frameBox(0xc5c4ba, 0, -h / 2 - 0.035, width + 0.18, 0.077, 0.096, 0.21);
  }
  for (const x of [-1.04, 2.59]) {
    windowAt(x, front, 0, 1.89, true);
    pipe(0xbdb9aa, [x, 1.06, front], [x, 1.06, front + 0.035], 0.098);
    pipe(dark, [x, 1.06, front + 0.035], [x, 1.06, front + 0.039], 0.065);
  }
  for (const z of [-1.74, 0.66]) windowAt(-5.14, z, -Math.PI / 2, 1.53);
  // Approximate openings on the sides outside the two reference views.
  windowAt(5.14, -0.8, Math.PI / 2, 1.53);
  for (const x of [-2.98, 2.54]) windowAt(x, -front, Math.PI, 1.6);
  box(0x908a7c, 0.77, 2.57, front + 0.022, 0.026, 0.98, 0.031);
  box(trim, 0.77, 3.03, front + 0.041, 0.108, 0.17, 0.073);

  // The lower hip meets the taller roof above the recessed entrance.
  const tileMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.89 });
  function roof(left: number, right: number, back: number, face: number, height: number, ridgeLength: number) {
    const centerX = (left + right) / 2, centerZ = (back + face) / 2;
    const ridgeFront = new Vector3(centerX, height, centerZ + ridgeLength / 2);
    const ridgeBack = new Vector3(centerX, height, centerZ - ridgeLength / 2);
    const corners = [
      new Vector3(left, eave, face), new Vector3(right, eave, face),
      new Vector3(right, eave, back), new Vector3(left, eave, back),
    ];
    const peaks = [ridgeFront, ridgeFront, ridgeBack, ridgeBack];
    const positions: number[] = [], colors: number[] = [], indices: number[] = [];
    const roofFaces: { start: number; end: number; normal: Vector3 }[] = [];
    const tileColor = new Color();
    const tileWidth = 0.257;
    for (let side = 0; side < 4; side++) {
      const a = corners[side], b = corners[(side + 1) % 4];
      const c = peaks[side], d = peaks[(side + 1) % 4];
      const axis = b.clone().sub(a).normalize();
      const slope = c.clone().add(d).sub(a).sub(b).multiplyScalar(0.5);
      const normal = axis.clone().cross(slope);
      if (normal.y < 0) normal.negate();
      normal.normalize();
      const rows = Math.ceil(slope.length() / 0.255);
      const start = new Vector3(), end = new Vector3(), vertex = new Vector3();
      const direction = new Vector3();
      const faceStart = c.clone().sub(a).dot(axis);
      const faceEnd = d.clone().sub(a).dot(axis);
      const baseWidth = a.distanceTo(b);
      const startVertex = positions.length / 3;
      for (let row = 0; row < rows; row++) {
        const offset = (row % 2) * tileWidth * 0.5;
        const tint = winter ? 0xeddcd4 : cartoon ? 0xc36a45 : 0xad5d3e;
        const rowStart = (row / rows) * faceStart;
        const rowEnd = baseWidth + (row / rows) * (faceEnd - baseWidth);
        for (let tile = Math.floor((rowStart - offset) / tileWidth); tile * tileWidth + offset < rowEnd; tile++) {
          const u = tile * tileWidth + offset;
          const variation = Math.sin((tile + 29) * 124.52 + row * 54.31 + side * 89.7);
          tileColor.setHex(winter && variation > -0.63 ? 0xf0f4f8 : tint);
          const base = positions.length / 3;
          // A vertical leading edge closes the overlap onto the preceding course.
          for (let course = 0; course <= 3; course++) {
            const t = (row + Math.max(0, course - 1) / 2) / rows;
            start.copy(a).lerp(c, t);
            end.copy(b).lerp(d, t);
            const min = direction.copy(start).sub(a).dot(axis);
            const max = direction.copy(end).sub(a).dot(axis);
            for (let segment = 0; segment <= 4; segment++) {
              const f = segment / 4;
              const lateral = Math.max(min, Math.min(max, u + tileWidth * f));
              const relief = course === 0 ? 0 : Math.sin(Math.PI * f) * (0.059 - 0.012 * (course - 1));
              vertex.copy(start).addScaledVector(axis, lateral - min).addScaledVector(normal, relief);
              positions.push(vertex.x, vertex.y, vertex.z);
              const shade = 0.89 + variation * 0.095 + 0.12 * Math.sin(Math.PI * f) - (course === 0 ? 0.087 : 0);
              colors.push(tileColor.r * shade, tileColor.g * shade, tileColor.b * shade);
            }
          }
          for (let r = 0; r < 3; r++) {
            for (let k = 0; k < 4; k++) {
              const j = base + r * 5 + k;
              indices.push(j, j + 1, j + 5, j + 1, j + 6, j + 5);
            }
          }
        }
      }
      roofFaces.push({ start: startVertex, end: positions.length / 3, normal });
      pipe(metal, a.toArray(), b.toArray(), 0.073);
      pipe(winter ? 0xeff4f8 : 0x95492f, a.toArray(), c.toArray(), 0.094);
    }
    pipe(winter ? 0xf2f5f9 : 0x984d32, ridgeFront.toArray(), ridgeBack.toArray(), 0.109);
    box(0x9e9989, centerX, eave - 0.055, centerZ, right - left, 0.15, face - back);
    const tiles = new BufferGeometry();
    tiles.setAttribute('position', new Float32BufferAttribute(positions, 3));
    tiles.setAttribute('color', new Float32BufferAttribute(colors, 3));
    tiles.setIndex(indices);
    tiles.computeVertexNormals();
    // At the hip, collapsed tile corners have no surface from which to compute a normal.
    const normals = tiles.getAttribute('normal');
    for (const { start, end, normal } of roofFaces) {
      for (let i = start; i < end; i++) {
        if (normals.getX(i) === 0 && normals.getY(i) === 0 && normals.getZ(i) === 0) {
          normals.setXYZ(i, normal.x, normal.y, normal.z);
        }
      }
    }
    add(tiles, tileMaterial);
  }
  roof(-5.54, 0.12, -3.63, 2.86, 5.37, 1.67);
  roof(-3.28, 5.57, -3.68, 3.69, 6.33, 1.85);
  box(0x947d64, 1.145, 6.04, -0.35, 0.43, 1.07, 0.43);
  box(0x6d6559, 1.145, 6.58, -0.35, 0.51, 0.105, 0.51);
  for (const x of [-2.94, 5.02]) {
    pipe(metal, [x, 3.42, 3.62], [x, 3.14, 3.32], 0.057);
    pipe(metal, [x, 3.14, 3.32], [x, 0.58, 3.32], 0.054);
    pipe(metal, [x, 0.58, 3.32], [x, 0.46, 3.48], 0.055);
    for (const y of [0.86, 2.54]) box(0x687069, x, y, 3.33, 0.14, 0.041, 0.127);
  }
  if (winter) {
    for (let i = 0; i < 22; i++) bulb(home, i, -3.23 + i * 0.415, 3.29 - (i % 3) * 0.036, 3.72);
    for (let i = 0; i < 5; i++) bulb(home, i + 22, -5.42 + i * 0.43, 3.25, 2.89);
  }

  // Low concrete wall, four horizontal rails, and a double green mesh gate.
  const posts = [-2.53, -0.52, 1.52, 3.56, 5.59];
  box(foundation, 1.53, 0.235, fenceLine, 8.42, 0.47, 0.3);
  for (const [i, x] of posts.entries()) {
    box(0xa4a198, x, 0.63, fenceLine, 0.38, 1.26, 0.4);
    box(winter ? 0xf1f4f7 : 0xb6b1a3, x, 1.26, fenceLine, 0.44, 0.08, 0.46);
    if (i === 0) continue;
    const span = x - posts[i - 1];
    for (let rail = 0; rail < 4; rail++) {
      box(dark, x - span / 2, 0.565 + rail * 0.17, fenceLine, span - 0.33, 0.055, 0.095);
    }
  }
  for (const x of [-5.62, -3.63, -2.72]) box(green, x, 0.635, fenceLine, 0.078, 1.26, 0.096);
  for (const [a, b] of [[-5.58, -3.68], [-3.58, -2.76]]) {
    for (const y of [0.115, 1.158]) box(green, (a + b) / 2, y, fenceLine, b - a, 0.055, 0.073);
    for (let x = a + 0.05; x < b; x += 0.079) box(0x557c56, x, 0.638, fenceLine, 0.012, 1, 0.012);
    for (let y = 0.18; y < 1.14; y += 0.078) box(0x557c56, (a + b) / 2, y, fenceLine, b - a, 0.012, 0.012);
  }
  box(dark, -3.51, 0.73, fenceLine + 0.04, 0.137, 0.034, 0.075);
  box(0x8e958b, -2.18, 0.87, fenceLine + 0.08, 0.32, 0.38, 0.115);
  box(dark, -2.18, 0.97, fenceLine + 0.145, 0.224, 0.027, 0.013);
  for (let i = 0; i < 8; i++) {
    box(0xbcb5a4, -4.08 + i * 0.116, 0.024, 3.54 + i * 0.267, 1.05, 0.047, 0.256);
  }

  for (const [material, geometry] of batches) {
    const combined = mergeGeometries(geometry);
    for (const part of geometry) part.dispose();
    if (!combined) throw new Error('Could not combine home geometry');
    const mesh = new Mesh(combined, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    home.add(mesh);
  }
  unitBox.dispose();
  unitCylinder.dispose();
  return home;
}
