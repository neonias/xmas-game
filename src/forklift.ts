import { BufferGeometry, ExtrudeGeometry, Group, Material, Mesh, MeshStandardMaterial, Object3D, Shape, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, drum, oval, rod } from './art';
import type { VehicleRig } from './vehicles';

type Point = [number, number];

const metal = (color: number, roughness = 0.35, metalness = 0.5) =>
  new MeshStandardMaterial({ color, roughness, metalness });

/** Windscreen damage is modelled on the scooter's screen; this places it like the other vehicles do. */
function glassAnchor(parent: Object3D, position: Vector3, tilt: number, scale: number) {
  const anchor = new Group();
  anchor.position.copy(position);
  anchor.rotation.x = tilt;
  anchor.scale.setScalar(scale);
  const inner = new Group();
  inner.position.set(-0.011, -1.274, -0.585);
  anchor.add(inner);
  parent.add(anchor);
  return inner;
}

/** A side profile (z forward, y up) extruded across the vehicle, centred on `x`. */
function profile(parent: Group, points: Point[], width: number, material: MeshStandardMaterial, x = 0, bevel = 0.02, build?: (shape: Shape) => void) {
  const shape = new Shape();
  shape.moveTo(...points[0]);
  for (const p of points.slice(1)) shape.lineTo(...p);
  build?.(shape);
  shape.closePath();
  const depth = Math.max(0.002, width - bevel * 2);
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(-Math.PI / 2);
  const mesh = new Mesh(geometry, material);
  mesh.position.x = x;
  parent.add(mesh);
  return mesh;
}

/** Square tube bent along a polyline in the side plane (the overhead guard's pillars). */
function bentTube(parent: Group, material: MeshStandardMaterial, x: number, points: Point[], width: number, thick: number) {
  for (let i = 1; i < points.length; i++) {
    const [z0, y0] = points[i - 1];
    const [z1, y1] = points[i];
    const length = Math.hypot(z1 - z0, y1 - y0);
    const piece = box(parent, material, x, (y0 + y1) / 2, (z0 + z1) / 2, width, length + thick * 0.9, thick);
    piece.rotation.x = Math.atan2(z1 - z0, y1 - y0);
  }
}

/**
 * Bakes the meshes directly under `group` into one mesh per material, so the few hundred small parts cost a
 * handful of draw calls. Child groups (wheels, steering wheel, carriage) keep moving on their own.
 */
function mergeStatic(group: Object3D) {
  const byMaterial = new Map<Material, { material: Material; parts: BufferGeometry[]; meshes: Mesh[] }>();
  for (const child of group.children) {
    if (!(child instanceof Mesh) || Array.isArray(child.material)) continue;
    child.updateMatrix();
    const geometry: BufferGeometry = (child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()).applyMatrix4(child.matrix);
    for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
    geometry.clearGroups();
    const entry = byMaterial.get(child.material) ?? { material: child.material as Material, parts: [] as BufferGeometry[], meshes: [] as Mesh[] };
    entry.parts.push(geometry);
    entry.meshes.push(child);
    byMaterial.set(child.material, entry);
  }
  for (const { material, parts, meshes } of byMaterial.values()) {
    if (parts.length < 2) continue;
    const merged = mergeGeometries(parts);
    if (!merged) continue;
    for (const mesh of meshes) mesh.removeFromParent();
    for (const part of parts) part.dispose();
    group.add(new Mesh(merged, material));
  }
}

/** Quadratic Bézier sampled into points. */
function bend(a: Point, control: Point, b: Point, steps: number): Point[] {
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    points.push([u * u * a[0] + 2 * u * t * control[0] + t * t * b[0], u * u * a[1] + 2 * u * t * control[1] + t * t * b[1]]);
  }
  return points;
}

/** Solid forklift tyre on a silver steel rim; the rim and bolts face outward (`side`). */
function forkliftWheel(parent: Group, radius: number, width: number, side: number, rim: MeshStandardMaterial, dark: MeshStandardMaterial) {
  const wheel = new Group();
  parent.add(wheel);
  drum(wheel, dark, 0, 0, 0, radius, width).rotation.z = Math.PI / 2;
  // Tread blocks round the tyre.
  const tread = new MeshStandardMaterial({ color: 0x18191b, roughness: 0.95 });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const lug = box(wheel, tread, (i % 2 ? 1 : -1) * width * 0.2, Math.cos(a) * (radius + 0.002), Math.sin(a) * (radius + 0.002), width * 0.5, 0.012, 0.04);
    lug.rotation.x = -a;
  }
  // Sidewall ring, steel disc rim, hub and wheel nuts.
  const face = side * (width / 2);
  drum(wheel, 0x222326, face, 0, 0, radius * 0.86, 0.012).rotation.z = Math.PI / 2;
  drum(wheel, rim, face + side * 0.004, 0, 0, radius * 0.62, 0.012).rotation.z = Math.PI / 2;
  drum(wheel, metal(0x9da3a8, 0.4, 0.6), face + side * 0.008, 0, 0, radius * 0.46, 0.012).rotation.z = Math.PI / 2;
  drum(wheel, rim, face + side * 0.02, 0, 0, radius * 0.3, 0.03).rotation.z = Math.PI / 2;
  drum(wheel, 0x1c1d1f, face + side * 0.036, 0, 0, radius * 0.17, 0.03).rotation.z = Math.PI / 2;
  const nut = metal(0xd5d9dc, 0.25, 0.8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    drum(wheel, nut, face + side * 0.04, Math.cos(a) * radius * 0.24, Math.sin(a) * radius * 0.24, 0.014, 0.025).rotation.z = Math.PI / 2;
  }
  // Holes in the rim show the dark tyre behind.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    drum(wheel, 0x2a2b2e, face + side * 0.011, Math.cos(a) * radius * 0.52, Math.sin(a) * radius * 0.52, 0.022, 0.006).rotation.z = Math.PI / 2;
  }
  return wheel;
}

/**
 * A compact 2.5 t LPG counterbalance forklift (no brand): yellow body, black overhead guard, a two-stage mast
 * with forks, drive wheels at the front and steered wheels at the back. Zdenka's ride turns into it for a
 * while in a race. The origin is on the ground halfway between the axles, the forks point to +z.
 */
export function buildForklift(): VehicleRig {
  const root = new Group();
  root.name = 'Forklift';
  const yellow = new MeshStandardMaterial({ color: 0xf2a90f, roughness: 0.38, metalness: 0.12 });
  const black = new MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.55, metalness: 0.25 });
  const satin = new MeshStandardMaterial({ color: 0x232427, roughness: 0.4, metalness: 0.45 });
  const rubber = new MeshStandardMaterial({ color: 0x141516, roughness: 0.85 });
  const seatVinyl = new MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.45 });
  const chrome = metal(0xc9ced2, 0.22, 0.85);
  const rimSilver = metal(0xe6e9eb, 0.32, 0.3);

  // --- Body -------------------------------------------------------------------------------------------
  // Black inner chassis: shows above the yellow skin as the band under the floor and up to the rear posts.
  profile(root, [
    [0.98, 0.5],
    [-0.1, 0.5],
    [-0.8, 0.93],
    [-0.83, 1.1],
    [-0.62, 1.12],
    [-0.25, 0.9],
    [0.05, 0.84],
    [0.98, 0.84],
  ], 1.06, black, 0, 0.015);
  // Yellow side skin and the rounded counterweight, cut round the rear wheels.
  profile(root, [
    [0.44, 0.38],
    [0.44, 0.13],
  ], 1.12, yellow, 0, 0.03, (shape) => {
    shape.lineTo(-0.52, 0.13);
    shape.absarc(-0.83, 0.26, 0.31, 0.05, Math.PI - 0.12, false);
    shape.lineTo(-1.14, 0.19);
    shape.quadraticCurveTo(-1.22, 0.22, -1.22, 0.42);
    shape.lineTo(-1.22, 0.78);
    shape.quadraticCurveTo(-1.21, 1.06, -0.98, 1.12);
    shape.lineTo(-0.86, 1.12);
    shape.lineTo(-0.76, 1.02);
    shape.lineTo(-0.03, 0.56);
    shape.lineTo(0.0, 0.38);
  });
  // Black bumper strip low on the counterweight with the towing pin.
  profile(root, [
    [-1.1, 0.16],
    [-1.25, 0.16],
    [-1.25, 0.3],
    [-1.1, 0.3],
  ], 1.0, black, 0, 0.015);
  drum(root, satin, 0, 0.38, -1.24, 0.05, 0.08).rotation.x = Math.PI / 2;
  box(root, chrome, 0, 0.42, -1.27, 0.03, 0.12, 0.03);
  // Recessed black step with a chequer-plate nose on both sides.
  for (const side of [-1, 1]) {
    box(root, black, side * 0.52, 0.47, 0.22, 0.1, 0.18, 0.44);
    box(root, metal(0xa7adb2, 0.45, 0.7), side * 0.53, 0.4, 0.22, 0.1, 0.03, 0.44);
    for (let i = 0; i < 6; i++) box(root, metal(0xc7ccd0, 0.4, 0.7), side * 0.583, 0.417, 0.04 + i * 0.07, 0.004, 0.006, 0.03);
  }
  // Front fenders over the drive wheels.
  for (const side of [-1, 1]) {
    const shape = new Shape();
    const [cz, cy] = [0.83, 0.31];
    const a0 = 1.15;
    const a1 = Math.PI + 0.42;
    shape.absarc(cz, cy, 0.39, a0, a1, false);
    shape.absarc(cz, cy, 0.345, a1, a0, true);
    shape.closePath();
    const depth = 0.24;
    const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 20 });
    geometry.translate(0, 0, -depth / 2);
    geometry.rotateY(-Math.PI / 2);
    const fender = new Mesh(geometry, yellow);
    fender.position.x = side * 0.46;
    root.add(fender);
    // Flat top that runs forward to the mast.
    box(root, yellow, side * 0.46, 0.68, 0.95, 0.26, 0.045, 0.2);
  }
  // Front cross member, mast mount and the black plate in front of the floor.
  box(root, black, 0, 0.62, 0.95, 0.72, 0.36, 0.12);
  box(root, black, 0, 0.84, 0.88, 0.95, 0.08, 0.14);
  // Ribbed rubber floor mat.
  box(root, rubber, 0, 0.855, 0.42, 0.92, 0.03, 0.62);
  for (let i = 0; i < 8; i++) box(root, 0x0f1011, 0, 0.873, 0.17 + i * 0.07, 0.86, 0.01, 0.02);
  // Pedals.
  for (const [x, w] of [[-0.12, 0.1], [0.05, 0.1], [0.2, 0.08]] as const) {
    const pedal = box(root, satin, x, 0.95, 0.6, w, 0.012, 0.1);
    pedal.rotation.x = -0.7;
  }

  // Engine hood under the seat: black, rounded, sloping at the front.
  profile(root, [
    [0.24, 0.84],
    [0.2, 0.96],
    [0.08, 0.98],
    [-0.62, 0.98],
    [-0.74, 0.92],
    [-0.74, 0.84],
  ], 0.96, black, 0, 0.05);
  box(root, 0x0e0f10, 0, 1.035, -0.18, 0.7, 0.012, 0.62);

  // --- Seat with suspension, hip bolsters, armrest and belt buckle ------------------------------------
  box(root, satin, 0, 1.05, -0.2, 0.4, 0.04, 0.36);
  box(root, seatVinyl, 0, 1.11, -0.18, 0.46, 0.09, 0.46);
  oval(root, seatVinyl, 0, 1.155, -0.17, 0.22, 0.03, 0.22);
  box(root, satin, 0, 1.075, 0.08, 0.3, 0.04, 0.03);
  const back = new Group();
  back.position.set(0, 1.16, -0.42);
  back.rotation.x = -0.18;
  root.add(back);
  box(back, seatVinyl, 0, 0.22, 0, 0.44, 0.44, 0.09);
  oval(back, seatVinyl, 0, 0.44, 0, 0.22, 0.06, 0.05);
  for (const side of [-1, 1]) {
    box(back, seatVinyl, side * 0.22, 0.2, 0.04, 0.06, 0.38, 0.12);
    box(root, seatVinyl, side * 0.23, 1.19, -0.3, 0.05, 0.08, 0.22);
  }
  // Hole in the top of the backrest, like the moulded seat in the photo.
  box(back, 0x0c0c0d, 0, 0.36, 0.0, 0.14, 0.05, 0.1);
  // Armrest on the right, red seat-belt buckle on the left.
  box(root, seatVinyl, -0.28, 1.3, -0.18, 0.07, 0.05, 0.3);
  rod(root, satin, [-0.27, 1.12, -0.25], [-0.28, 1.28, -0.25], 0.012);
  box(root, 0xc4231c, 0.24, 1.2, -0.17, 0.03, 0.05, 0.03);

  // --- Dashboard, steering column and hydraulic levers ------------------------------------------------
  const dash = profile(root, [
    [0.66, 0.86],
    [0.56, 0.86],
    [0.48, 1.12],
    [0.5, 1.2],
    [0.62, 1.2],
    [0.7, 1.0],
  ], 0.34, black, 0, 0.03);
  dash.name = 'Dashboard';
  // Display.
  const display = box(root, new MeshStandardMaterial({ color: 0x223844, emissive: 0x0d3a52, roughness: 0.2 }), 0, 1.2, 0.52, 0.16, 0.01, 0.09);
  display.rotation.x = 0.5;
  const columnTop = new Vector3(0, 1.37, 0.28);
  rod(root, satin, [0, 1.1, 0.5], [columnTop.x, columnTop.y, columnTop.z], 0.045);
  // Column shroud.
  rod(root, black, [0, 1.0, 0.54], [0, 1.24, 0.4], 0.07);
  // Column tilts back about 50 degrees; the wheel spins round the column.
  const tilt = new Group();
  tilt.position.copy(columnTop);
  tilt.rotation.x = -0.45;
  root.add(tilt);
  const steeringWheel = new Group();
  steeringWheel.position.y = 0.04;
  tilt.add(steeringWheel);
  const ring = new Mesh(new TorusGeometry(0.15, 0.016, 8, 28), black);
  ring.rotation.x = Math.PI / 2;
  steeringWheel.add(ring);
  drum(steeringWheel, black, 0, 0, 0, 0.045, 0.04);
  for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const spoke = box(steeringWheel, black, Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08, 0.13, 0.015, 0.025);
    spoke.rotation.y = -a;
  }
  // Spinner knob on the rim.
  drum(steeringWheel, black, -0.11, 0.04, 0.1, 0.017, 0.07);
  oval(steeringWheel, black, -0.11, 0.08, 0.1, 0.022, 0.018, 0.022);
  // Lift and tilt levers to the right of the column.
  for (const [i, x] of [-0.17, -0.22, -0.27].entries()) {
    rod(root, satin, [x, 1.12, 0.45], [x, 1.3, 0.39 - i * 0.005], 0.008);
    oval(root, i === 0 ? 0x2b2c2f : 0x1a1a1c, x, 1.32, 0.39, 0.02, 0.03, 0.02);
  }
  box(root, black, -0.22, 1.1, 0.47, 0.16, 0.06, 0.1);

  // --- Overhead guard ---------------------------------------------------------------------------------
  const guardTop = 2.2;
  for (const side of [-1, 1]) {
    const x = side * 0.5;
    // Front pillar: leans back from the front of the floor, then curves into the roof.
    bentTube(root, black, x, [[0.76, 0.72], ...bend([0.48, 1.9], [0.37, guardTop], [0.16, guardTop], 10)], 0.075, 0.09);
    // Rear post, wide flat section.
    box(root, black, x, (1.02 + guardTop) / 2, -0.77, 0.075, guardTop - 1.02, 0.13);
    // Roof side rail.
    box(root, black, x, guardTop, -0.3, 0.09, 0.07, 1.0);
  }
  // Roof frame and longitudinal slats.
  box(root, black, 0, guardTop, 0.2, 1.08, 0.06, 0.08);
  box(root, black, 0, guardTop, -0.8, 1.08, 0.07, 0.12);
  for (let i = 0; i < 7; i++) box(root, black, -0.39 + i * 0.13, guardTop + 0.01, -0.3, 0.035, 0.04, 1.0);
  box(root, black, 0, guardTop + 0.005, -0.3, 1.0, 0.035, 0.04);
  // Rear cross bar between the posts behind the seat.
  box(root, black, 0, 1.6, -0.79, 1.0, 0.05, 0.05);
  box(root, black, 0, 1.12, -0.79, 1.0, 0.08, 0.08);
  // Grab handle on the left front pillar.
  rod(root, satin, [0.47, 1.25, 0.62], [0.47, 1.6, 0.53], 0.016);

  // Amber beacon on a bracket at the top of the left front pillar.
  const beaconMaterial = new MeshStandardMaterial({ color: 0xffa21a, emissive: 0xff7a00, emissiveIntensity: 0.4, roughness: 0.2, transparent: true, opacity: 0.92 });
  box(root, black, 0.56, 1.76, 0.55, 0.08, 0.03, 0.08);
  drum(root, black, 0.58, 1.8, 0.56, 0.045, 0.04);
  drum(root, beaconMaterial, 0.58, 1.87, 0.56, 0.04, 0.1);
  oval(root, beaconMaterial, 0.58, 1.92, 0.56, 0.04, 0.025, 0.04);
  // Side mirror on an arm from the left pillar.
  rod(root, satin, [0.53, 1.7, 0.48], [0.64, 1.62, 0.48], 0.01);
  const mirror = box(root, black, 0.67, 1.56, 0.47, 0.025, 0.2, 0.1);
  mirror.rotation.z = -0.15;
  const mirrorGlass = box(root, metal(0x9fb6c4, 0.05, 0.9), 0.67, 1.56, 0.443, 0.02, 0.18, 0.006);
  mirrorGlass.rotation.z = -0.15;
  // Front work lights on the pillars and a rear one on the left post.
  const lamp = new MeshStandardMaterial({ color: 0xf4f1e2, emissive: 0x77705a, roughness: 0.15 });
  for (const side of [-1, 1]) {
    box(root, black, side * 0.47, 2.07, 0.36, 0.08, 0.08, 0.06);
    box(root, lamp, side * 0.47, 2.07, 0.395, 0.065, 0.065, 0.01);
  }
  box(root, black, 0.5, 2.0, -0.86, 0.08, 0.08, 0.05);
  box(root, lamp, 0.5, 2.0, -0.887, 0.065, 0.065, 0.01);

  // --- LPG cylinder on its cradle behind the seat ------------------------------------------------------
  const lpg = new MeshStandardMaterial({ color: 0x1f8f95, roughness: 0.35, metalness: 0.35 });
  const tankY = 1.37;
  const tankZ = -0.93;
  drum(root, lpg, -0.03, tankY, tankZ, 0.14, 0.62).rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    oval(root, lpg, side * 0.31 - 0.03, tankY, tankZ, 0.06, 0.14, 0.14);
  }
  // Collar, valve and hose on the left end.
  drum(root, metal(0x8d9499, 0.4, 0.6), 0.38, tankY, tankZ, 0.075, 0.07).rotation.z = Math.PI / 2;
  drum(root, chrome, 0.43, tankY, tankZ, 0.022, 0.05).rotation.z = Math.PI / 2;
  rod(root, black, [0.44, tankY, tankZ], [0.47, 1.22, -0.9], 0.014);
  rod(root, black, [0.47, 1.22, -0.9], [0.4, 1.12, -0.82], 0.014);
  // Cradle: two straps and arms down to the counterweight.
  for (const x of [-0.22, 0.16]) {
    const strap = new Mesh(new TorusGeometry(0.148, 0.012, 6, 24, Math.PI * 1.3), black);
    strap.position.set(x, tankY, tankZ);
    strap.rotation.set(0, Math.PI / 2, -Math.PI * 0.15);
    root.add(strap);
    box(root, black, x, 1.18, tankZ, 0.05, 0.12, 0.34);
  }
  box(root, black, -0.03, 1.15, -0.9, 0.62, 0.05, 0.12);

  // Tail lights and reflectors in the counterweight, plus warning stripes.
  for (const side of [-1, 1]) {
    box(root, black, side * 0.42, 0.9, -1.245, 0.15, 0.1, 0.02);
    box(root, new MeshStandardMaterial({ color: 0xc81d14, emissive: 0x5a0703, roughness: 0.3 }), side * 0.45, 0.9, -1.257, 0.07, 0.07, 0.01);
    box(root, new MeshStandardMaterial({ color: 0xff9d2e, emissive: 0x5a2a00, roughness: 0.3 }), side * 0.38, 0.9, -1.257, 0.05, 0.07, 0.01);
  }
  for (let i = 0; i < 7; i++) {
    const stripe = box(root, i % 2 ? 0x111111 : 0xf2d21b, -0.3 + i * 0.1, 0.62, -1.258, 0.05, 0.12, 0.006);
    stripe.rotation.z = 0.6;
  }
  box(root, 0x111111, 0, 0.62, -1.255, 0.72, 0.13, 0.004);
  // Exhaust tail pipe under the counterweight.
  rod(root, satin, [0.3, 0.17, -1.0], [0.3, 0.17, -1.26], 0.03);

  // --- Mast, carriage and forks -------------------------------------------------------------------------
  const mast = new Group();
  mast.name = 'Forklift mast';
  mast.position.set(0, 0, 1.06);
  mast.rotation.x = -0.03;
  root.add(mast);
  const mastTop = 2.18;
  for (const side of [-1, 1]) {
    // Outer channel (deep side web, front and back flanges).
    box(mast, black, side * 0.37, (0.16 + mastTop) / 2, 0.06, 0.03, mastTop - 0.16, 0.2);
    box(mast, black, side * 0.34, (0.16 + mastTop) / 2, 0.15, 0.08, mastTop - 0.16, 0.025);
    box(mast, black, side * 0.34, (0.16 + mastTop) / 2, -0.035, 0.08, mastTop - 0.16, 0.025);
    // Inner channel.
    box(mast, satin, side * 0.28, (0.2 + mastTop - 0.03) / 2, 0.12, 0.05, mastTop - 0.23, 0.11);
    // Lift cylinder behind each outer rail.
    drum(mast, satin, side * 0.24, 1.0, -0.08, 0.035, 1.6);
    drum(mast, chrome, side * 0.24, 1.9, -0.08, 0.02, 0.36);
    // Lift chain running over the top.
    for (let i = 0; i < 20; i++) box(mast, 0x2f3033, side * 0.17, 0.62 + i * 0.075, 0.2, 0.025, 0.068, 0.012);
    drum(mast, satin, side * 0.17, mastTop - 0.05, 0.14, 0.06, 0.03).rotation.z = Math.PI / 2;
    // Tilt cylinder from the frame to the mast.
    rod(root, satin, [side * 0.43, 0.78, 0.86], [side * 0.43, 0.98, 1.01], 0.04);
    rod(root, chrome, [side * 0.43, 0.95, 0.99], [side * 0.43, 1.02, 1.06], 0.02);
  }
  box(mast, black, 0, mastTop - 0.03, 0.06, 0.8, 0.06, 0.22);
  box(mast, black, 0, 1.15, -0.03, 0.74, 0.06, 0.05);
  box(mast, black, 0, 0.22, 0.06, 0.8, 0.1, 0.2);
  // Yellow-black warning stripes on the top of the mast.
  for (let i = 0; i < 6; i++) {
    const stripe = box(mast, i % 2 ? 0x111111 : 0xf2d21b, -0.25 + i * 0.1, mastTop - 0.03, 0.172, 0.05, 0.05, 0.004);
    stripe.rotation.z = 0.6;
  }
  const carriage = new Group();
  carriage.name = 'Forklift carriage';
  carriage.position.z = 0.24;
  mast.add(carriage);
  // Carriage plate (two bars) and the load backrest frame.
  box(carriage, black, 0, 0.18, 0.0, 1.02, 0.1, 0.06);
  box(carriage, black, 0, 0.52, 0.0, 1.02, 0.1, 0.06);
  box(carriage, black, 0, 0.35, -0.02, 0.9, 0.26, 0.02);
  for (const x of [-0.49, -0.25, 0, 0.25, 0.49]) box(carriage, black, x, 0.81, 0.0, 0.05, 0.52, 0.05);
  box(carriage, black, 0, 1.08, 0.0, 1.02, 0.05, 0.05);
  box(carriage, black, 0, 0.8, 0.0, 1.02, 0.03, 0.04);
  for (const side of [-1, 1]) {
    // Fork: hooked shank on the carriage bars and a long blade near the ground.
    const fork = new Group();
    fork.position.x = side * 0.3;
    carriage.add(fork);
    box(fork, black, 0, 0.31, 0.06, 0.12, 0.6, 0.045);
    box(fork, black, 0, 0.53, 0.025, 0.12, 0.07, 0.05);
    box(fork, black, 0, 0.18, 0.025, 0.12, 0.06, 0.05);
    box(fork, black, 0, 0.045, 0.53, 0.12, 0.045, 0.96);
    const heel = box(fork, black, 0, 0.07, 0.1, 0.12, 0.06, 0.07);
    heel.rotation.x = 0.6;
    const tip = box(fork, black, 0, 0.038, 1.03, 0.12, 0.03, 0.06);
    tip.rotation.x = 0.25;
    box(fork, chrome, 0, 0.58, 0.04, 0.03, 0.02, 0.03);
  }

  // --- Wheels: drive wheels in front, steered wheels behind ---------------------------------------------
  const wheels: Object3D[] = [];
  const steering: { node: Object3D; factor: number }[] = [];
  let frontWheel: Object3D | null = null;
  const frontRadius = 0.31;
  for (const side of [-1, 1]) {
    const axle = new Group();
    axle.position.set(side * 0.46, frontRadius, 0.83);
    root.add(axle);
    const wheel = forkliftWheel(axle, frontRadius, 0.22, side, rimSilver, rubber);
    wheels.push(wheel);
    if (side > 0) frontWheel = wheel;
    const pivot = new Group();
    pivot.position.set(side * 0.4, 0.26, -0.83);
    root.add(pivot);
    const rear = forkliftWheel(pivot, 0.26, 0.17, side, rimSilver, rubber);
    wheels.push(rear);
    // Rear axle steers the other way round.
    steering.push({ node: pivot, factor: 0.45 });
  }
  box(root, black, 0, 0.26, -0.83, 0.62, 0.1, 0.12);
  // The steering wheel turns with the steer input (about its own column).
  steering.push({ node: steeringWheel, factor: 2.2 });

  const groups: Object3D[] = [];
  root.traverse((node) => {
    if (!(node instanceof Mesh)) groups.push(node);
  });
  for (const group of groups) mergeStatic(group);
  root.traverse((part) => {
    if (part instanceof Mesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });

  const handlebar = new Group();
  handlebar.name = 'Steering grips';
  // Grips sit on the rim either side of the hub; the Driver aims 10.5 cm behind this point.
  root.updateMatrixWorld(true);
  const hub = root.worldToLocal(tilt.localToWorld(new Vector3(0, 0.04, 0)));
  handlebar.position.set(0, hub.y - 0.005, hub.z + 0.105);
  root.add(handlebar);

  return {
    // The rig stands in for the vehicle it replaces; there is no separate vehicle id for it.
    id: 'tractor',
    root,
    wheels,
    wheelRadius: 0.29,
    frontWheel,
    steering,
    handlebar,
    gripSpread: 0.14,
    alwaysGrip: true,
    seat: new Vector3(0, 0.4, -0.08),
    legSpread: 0.1,
    legDangle: 0,
    glass: glassAnchor(root, new Vector3(0, 1.85, 0.5), -0.45, 0.55),
    // Pizza and eggs ride on the forks.
    pizza: { position: new Vector3(0, 0.13, 1.85), tilt: 0 },
    eggs: new Vector3(0, 0.14, 1.85),
    exhaust: new Vector3(0.3, 0.17, -1.28),
    nitro: 'flame',
    dogSeat: null,
    carrier: null,
    lean: 0.05,
    headlight: new Vector3(0, 2.07, 0.42),
    sound: 'tractor',
    animate(time, speed) {
      // Forks bob on the chains over bumps; the beacon flashes.
      const pace = Math.min(1, Math.abs(speed) / 12);
      carriage.position.y = 0.04 + Math.sin(time * 11) * 0.012 * pace + Math.sin(time * 3.1) * 0.006;
      beaconMaterial.emissiveIntensity = 0.3 + Math.max(0, Math.sin(time * 9)) * 1.6;
      return Math.abs(Math.sin(time * 17)) * 0.006 * pace;
    },
  };
}
