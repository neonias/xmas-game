import {
  AmbientLight,
  AnimationClip,
  AnimationMixer,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  OrthographicCamera,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { box, drum, oval, rod } from './art';
import type { VehicleId } from './vehicle-specs';

export type NitroKind = 'flame' | 'smoke' | 'rainbow' | 'dust' | 'sparkles';
export type VehicleSound = 'scooter' | 'tractor' | 'car' | 'hooves' | 'vacuum' | 'broom';

/** Everything the world needs to seat the driver, carry cargo and animate a vehicle. */
export type VehicleRig = {
  id: VehicleId;
  root: Group;
  wheels: Object3D[];
  wheelRadius: number;
  /** Bends when a pothole damages the vehicle. */
  frontWheel: Object3D | null;
  steering: { node: Object3D; factor: number }[];
  /** The driver's hands hold this, `gripSpread` metres either side of it. */
  handlebar: Object3D;
  gripSpread: number;
  /** Hands follow the handlebar all the time, not only while steering. */
  alwaysGrip: boolean;
  /** Driver position relative to where the scooter seats them. */
  seat: Vector3;
  legSpread: number;
  legDangle: number;
  /** The windscreen cracks and tape patch are added here. */
  glass: Object3D;
  pizza: { position: Vector3; tilt: number };
  eggs: Vector3;
  exhaust: Vector3;
  nitro: NitroKind;
  /** Where the dog sits; null keeps the scooter's sidecar. */
  dogSeat: Vector3 | null;
  /** Shown only while the dog rides along, like the tractor's trailer. */
  carrier: Object3D | null;
  lean: number;
  headlight: Vector3;
  sound: VehicleSound;
  /** Per-frame animation; returns how far the body floats above the road. */
  animate(time: number, speed: number, steer: number): number;
};

const still = () => 0;
const metal = (color: number, roughness = 0.35, metalness = 0.5) =>
  new MeshStandardMaterial({ color, roughness, metalness });

/** Windscreen damage is modelled on the scooter's screen; this places it on another vehicle. */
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

function spinningWheel(parent: Group, radius: number, width: number, rim: number | MeshStandardMaterial, spokes = 5) {
  const wheel = new Group();
  parent.add(wheel);
  drum(wheel, 0x1d1e21, 0, 0, 0, radius, width).rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    drum(wheel, rim, (side * width) / 2, 0, 0, radius * 0.64, 0.02).rotation.z = Math.PI / 2;
    drum(wheel, 0x3b3d42, (side * width) / 2 + side * 0.004, 0, 0, radius * 0.16, 0.025).rotation.z = Math.PI / 2;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const spoke = box(wheel, rim, (side * width) / 2 + side * 0.008, Math.cos(a) * radius * 0.36, Math.sin(a) * radius * 0.36, 0.02, radius * 0.56, radius * 0.11);
      spoke.rotation.x = -a;
    }
  }
  return wheel;
}

export function scooterRig(scooter: Object3D): VehicleRig {
  const nodes = new Map<string, Object3D>();
  scooter.traverse((node) => nodes.set(node.userData.name ?? node.name, node));
  const named = (name: string) => {
    const node = nodes.get(name);
    if (!node) throw new Error(`Scooter asset is missing "${name}"`);
    return node;
  };
  const root = new Group();
  root.add(scooter);
  const frontWheel = named('Front wheel');
  return {
    id: 'scooter',
    root,
    wheels: [frontWheel, named('Rear wheel')],
    wheelRadius: 0.28,
    frontWheel,
    steering: [{ node: named('Steering'), factor: -0.19 }],
    handlebar: named('Handlebar'),
    gripSpread: 0.272,
    alwaysGrip: false,
    seat: new Vector3(),
    legSpread: 0,
    legDangle: 0,
    glass: scooter,
    pizza: { position: new Vector3(0, 0.828, -0.687), tilt: 0.11 },
    eggs: new Vector3(0, 0.903, -0.708),
    exhaust: new Vector3(-0.155, 0.342, -1.019),
    nitro: 'flame',
    dogSeat: null,
    carrier: null,
    lean: 0.22,
    headlight: new Vector3(0, 1.02, 0.92),
    sound: 'scooter',
    animate: still,
  };
}

/** Janko's red Škoda Fabia (second generation, five-door hatchback). */
function fabia(): VehicleRig {
  const root = new Group();
  const paint = new MeshStandardMaterial({ color: 0xd9542f, roughness: 0.3, metalness: 0.3 });
  const black = new MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.7 });
  const chrome = metal(0xdfe3e6, 0.18, 0.9);
  const glass = new MeshStandardMaterial({ color: 0x24303a, roughness: 0.08, metalness: 0.6 });
  const extrude = (points: [number, number][], width: number, material: MeshStandardMaterial, arches = false) => {
    const shape = new Shape();
    shape.moveTo(...points[0]);
    for (const p of points.slice(1)) shape.lineTo(...p);
    if (arches) {
      // Bottom edge from the front bumper back, cut round both wheels.
      shape.lineTo(1.62, 0.3);
      shape.absarc(1.22, 0.31, 0.4, 0, Math.PI, false);
      shape.lineTo(-0.83, 0.3);
      shape.absarc(-1.23, 0.31, 0.4, 0, Math.PI, false);
    }
    shape.closePath();
    const bevel = 0.07;
    const geometry = new ExtrudeGeometry(shape, {
      depth: width - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 14,
    });
    geometry.translate(0, 0, -(width - bevel * 2) / 2);
    geometry.rotateY(-Math.PI / 2);
    const mesh = new Mesh(geometry, material);
    root.add(mesh);
    return mesh;
  };
  // Lower body up to the belt line, then the narrower glasshouse and roof.
  extrude(
    [
      [-1.63, 0.3],
      [-1.93, 0.32],
      [-1.99, 0.58],
      [-1.97, 0.97],
      [-1.88, 1.0],
      [1.04, 0.99],
      [1.6, 0.87],
      [1.95, 0.75],
      [2.04, 0.55],
      [2.02, 0.3],
    ],
    1.58,
    paint,
    true,
  );
  extrude(
    [
      [-1.84, 0.95],
      [-1.71, 1.41],
      [-1.32, 1.5],
      [0.0, 1.5],
      [0.34, 1.46],
      [1.1, 0.95],
    ],
    1.38,
    paint,
  );
  // Side glass with the black pillars between the windows.
  for (const side of [-1, 1]) {
    const shape = new Shape();
    shape.moveTo(-1.62, 1.09);
    shape.lineTo(-1.55, 1.4);
    shape.lineTo(-1.28, 1.47);
    shape.lineTo(0.32, 1.46);
    shape.lineTo(0.98, 1.09);
    shape.closePath();
    const geometry = new ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: false });
    geometry.rotateY(-Math.PI / 2);
    const pane = new Mesh(geometry, glass);
    // The glasshouse side sits at 0.69 m; the pane goes just outside it.
    pane.position.x = side * 0.696 + (side > 0 ? 0.01 : 0);
    root.add(pane);
    box(root, black, side * 0.705, 1.27, -0.28, 0.02, 0.4, 0.1);
    box(root, black, side * 0.705, 1.27, -1.38, 0.02, 0.36, 0.12);
    box(root, black, side * 0.8, 0.6, -0.25, 0.03, 0.06, 2.7);
    for (const z of [0.98, -0.3, -1.46]) box(root, 0x8a2c1c, side * 0.795, 0.66, z, 0.01, 0.62, 0.008);
    for (const z of [0.42, -0.72]) box(root, black, side * 0.8, 0.86, z, 0.02, 0.035, 0.13);
    // Body-coloured mirrors.
    oval(root, paint, side * 0.86, 1.05, 0.92, 0.1, 0.07, 0.07);
    box(root, black, side * 0.78, 1.0, 0.95, 0.1, 0.04, 0.06);
    // Roof rails.
    box(root, black, side * 0.55, 1.6, -0.7, 0.04, 0.04, 1.7);
    for (const z of [0.05, -1.45]) box(root, black, side * 0.55, 1.58, z, 0.05, 0.04, 0.08);
  }
  // Windscreen and rear window.
  // The extrusion bevel pushes every surface out by 7 cm, so the glass sits on top of that.
  const windscreen = box(root, glass, 0, 1.26, 0.76, 1.22, 0.01, 0.9);
  windscreen.rotation.x = 0.59;
  const rear = box(root, glass, 0, 1.2, -1.84, 1.16, 0.01, 0.42);
  rear.rotation.x = -1.29;
  // Front: teardrop headlights, chrome-framed grille with the badge, bumper intake and fog lights.
  for (const side of [-1, 1]) {
    const lamp = oval(root, metal(0xe9eef1, 0.1, 0.4), side * 0.56, 0.8, 1.98, 0.2, 0.075, 0.09);
    lamp.rotation.set(0.3, side * -0.6, side * 0.2);
    oval(root, metal(0xf4e8b8, 0.2, 0.2), side * 0.6, 0.81, 2.03, 0.05, 0.04, 0.03);
    oval(root, 0xe8e4d0, side * 0.56, 0.42, 2.09, 0.055, 0.045, 0.02);
    // Tall rear lights.
    box(root, new MeshStandardMaterial({ color: 0xb01a1a, emissive: 0x4a0606, roughness: 0.3 }), side * 0.6, 0.86, -2.07, 0.2, 0.26, 0.03);
  }
  box(root, black, 0, 0.7, 2.07, 0.56, 0.18, 0.04);
  for (let i = 0; i < 6; i++) box(root, 0x3a3c40, 0, 0.63 + i * 0.027, 2.092, 0.52, 0.008, 0.01);
  box(root, chrome, 0, 0.805, 2.08, 0.6, 0.025, 0.04);
  for (const side of [-1, 1]) box(root, chrome, side * 0.29, 0.71, 2.08, 0.025, 0.19, 0.04);
  drum(root, chrome, 0, 0.805, 2.1, 0.045, 0.02).rotation.x = Math.PI / 2;
  drum(root, 0x2f8a3c, 0, 0.805, 2.112, 0.032, 0.01).rotation.x = Math.PI / 2;
  box(root, black, 0, 0.42, 2.1, 0.95, 0.12, 0.04);
  box(root, 0xf3f3f0, 0, 0.54, 2.115, 0.52, 0.11, 0.02);
  box(root, 0x1f4ea8, -0.235, 0.54, 2.127, 0.05, 0.11, 0.01);
  box(root, black, 0, 0.32, -2.06, 1.5, 0.12, 0.06);
  box(root, 0xf3f3f0, 0, 0.6, -2.075, 0.52, 0.11, 0.02);
  rod(root, black, [0.2, 1.5, -1.25], [0.15, 1.75, -1.45], 0.008);
  // Wheels: 5-spoke alloys, the front pair steers.
  const alloy = metal(0xbfc4c8, 0.3, 0.7);
  const wheels: Object3D[] = [];
  const steering: { node: Object3D; factor: number }[] = [];
  let frontWheel: Object3D | null = null;
  for (const [z, front] of [
    [1.22, true],
    [-1.23, false],
  ] as const) {
    for (const side of [-1, 1]) {
      const pivot = new Group();
      pivot.position.set(side * 0.71, 0.31, z);
      root.add(pivot);
      const wheel = spinningWheel(pivot, 0.31, 0.2, alloy);
      oval(root, black, side * 0.74, 0.42, z, 0.07, 0.33, 0.45);
      wheels.push(wheel);
      if (front) {
        steering.push({ node: pivot, factor: -0.32 });
        if (side < 0) frontWheel = wheel;
      }
    }
  }
  const handlebar = new Group();
  handlebar.position.set(0.37, 0.98, 0.44);
  root.add(handlebar);
  return {
    id: 'fabia',
    root,
    wheels,
    wheelRadius: 0.31,
    frontWheel,
    steering,
    handlebar,
    gripSpread: 0.19,
    alwaysGrip: true,
    seat: new Vector3(0.37, -0.15, -0.05),
    legSpread: 0,
    legDangle: 0,
    glass: glassAnchor(root, new Vector3(0.25, 1.24, 0.72), -0.62, 1.35),
    // Pizza and eggs ride in a box on the roof rails; the dog takes the passenger seat.
    pizza: { position: new Vector3(0, 1.62, -0.75), tilt: 0 },
    eggs: new Vector3(0, 1.64, -0.75),
    exhaust: new Vector3(0.45, 0.27, -2.02),
    nitro: 'flame',
    dogSeat: new Vector3(-0.37, 0.7, -0.08),
    carrier: null,
    lean: 0.03,
    headlight: new Vector3(0, 0.78, 2.1),
    sound: 'car',
    animate: still,
  };
}

export function tractor(): VehicleRig {
  const root = new Group();
  const red = new MeshStandardMaterial({ color: 0xc42d22, roughness: 0.5, metalness: 0.15 });
  const cream = new MeshStandardMaterial({ color: 0xece2c6, roughness: 0.5 });
  const dark = 0x2a2b2d;
  // Engine, hood and grille.
  box(root, dark, 0, 0.62, 0.45, 0.5, 0.3, 1.9);
  box(root, red, 0, 1.0, 0.85, 0.62, 0.55, 1.35);
  oval(root, red, 0, 1.27, 0.85, 0.31, 0.06, 0.67);
  box(root, dark, 0, 0.98, 1.53, 0.5, 0.45, 0.03);
  for (let i = 0; i < 5; i++) box(root, 0x6b6c70, 0, 0.8 + i * 0.09, 1.55, 0.44, 0.02, 0.02);
  for (const side of [-1, 1]) {
    drum(root, metal(0xf2eecf, 0.15, 0.3), side * 0.22, 1.2, 1.53, 0.07, 0.04).rotation.x = Math.PI / 2;
    box(root, red, side * 0.32, 0.98, 0.85, 0.02, 0.4, 1.0);
  }
  // Exhaust stack.
  rod(root, dark, [0.2, 1.25, 1.12], [0.2, 1.95, 1.12], 0.045);
  drum(root, dark, 0.2, 1.96, 1.12, 0.055, 0.05);
  // Cab-less body: platform, rear fenders, seat and steering wheel.
  box(root, dark, 0, 0.78, -0.45, 1.0, 0.1, 0.9);
  box(root, red, 0, 0.98, -0.5, 0.55, 0.38, 0.7);
  box(root, dark, 0, 1.2, -0.58, 0.42, 0.08, 0.4);
  box(root, dark, 0, 1.42, -0.8, 0.42, 0.42, 0.07).rotation.x = -0.2;
  rod(root, dark, [0, 1.0, 0.15], [0, 1.42, 0.0], 0.03);
  const steeringWheel = new Group();
  steeringWheel.position.set(0, 1.45, -0.02);
  steeringWheel.rotation.x = -0.9;
  root.add(steeringWheel);
  drum(steeringWheel, dark, 0, 0, 0, 0.19, 0.025);
  // Toolbox behind the seat carries the pizza and the eggs.
  box(root, red, 0, 1.12, -1.0, 0.6, 0.3, 0.32);
  const wheels: Object3D[] = [];
  const steering: { node: Object3D; factor: number }[] = [];
  let frontWheel: Object3D | null = null;
  for (const side of [-1, 1]) {
    const rear = new Group();
    rear.position.set(side * 0.66, 0.62, -0.55);
    root.add(rear);
    const wheel = spinningWheel(rear, 0.62, 0.32, cream, 6);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const lug = box(wheel, dark, 0, Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.32, 0.05, 0.09);
      lug.rotation.x = -a;
      lug.rotation.y = side * 0.4;
    }
    wheels.push(wheel);
    // Curved mudguard over the top of the rear wheel.
    for (let i = 0; i <= 10; i++) {
      const a = MathUtils.lerp(0.25, Math.PI - 0.25, i / 10);
      const plate = box(root, red, side * 0.66, 0.62 + Math.sin(a) * 0.72, -0.55 + Math.cos(a) * 0.72, 0.38, 0.03, 0.2);
      plate.rotation.x = -(a - Math.PI / 2);
    }
    const pivot = new Group();
    pivot.position.set(side * 0.52, 0.36, 1.25);
    root.add(pivot);
    const front = spinningWheel(pivot, 0.36, 0.2, cream, 5);
    wheels.push(front);
    steering.push({ node: pivot, factor: -0.35 });
    if (side < 0) frontWheel = front;
  }
  // Trailer for the dog.
  const trailer = new Group();
  root.add(trailer);
  rod(trailer, dark, [0, 0.5, -1.05], [0, 0.5, -1.7], 0.04);
  box(trailer, red, 0, 0.6, -2.35, 1.3, 0.08, 1.3);
  for (const [x, z, w, d] of [
    [0, -1.72, 1.3, 0.06],
    [0, -2.98, 1.3, 0.06],
    [-0.62, -2.35, 0.06, 1.3],
    [0.62, -2.35, 0.06, 1.3],
  ])
    box(trailer, red, x, 0.8, z, w, 0.36, d);
  for (const side of [-1, 1]) {
    const axle = new Group();
    axle.position.set(side * 0.74, 0.3, -2.35);
    trailer.add(axle);
    wheels.push(spinningWheel(axle, 0.3, 0.16, cream, 5));
  }
  return {
    id: 'tractor',
    root,
    wheels,
    wheelRadius: 0.5,
    frontWheel,
    steering,
    handlebar: (() => {
      const grip = new Group();
      grip.position.set(0, 1.55, 0.06);
      root.add(grip);
      return grip;
    })(),
    gripSpread: 0.17,
    alwaysGrip: true,
    seat: new Vector3(0, 0.5, -0.33),
    legSpread: 0.12,
    legDangle: 0,
    glass: glassAnchor(root, new Vector3(0, 1.0, 1.56), 0, 0.85),
    pizza: { position: new Vector3(0, 1.34, -1.0), tilt: 0 },
    eggs: new Vector3(0, 1.34, -1.0),
    exhaust: new Vector3(0.2, 2.02, 1.12),
    nitro: 'smoke',
    dogSeat: new Vector3(0, 0.66, -2.4),
    carrier: trailer,
    lean: 0.04,
    headlight: new Vector3(0, 1.25, 1.6),
    sound: 'tractor',
    animate: still,
  };
}

/** Models loaded from files, for vehicles that are not built in code. */
export type VehicleAssets = { unicorn: GLTF };

export function buildVehicle(id: Exclude<VehicleId, 'scooter'>, assets: VehicleAssets): VehicleRig {
  const rig =
    id === 'fabia' ? fabia() : id === 'tractor' ? tractor() : id === 'unicorn' ? unicorn(assets.unicorn) : id === 'vacuum' ? vacuum() : broom();
  rig.root.traverse((part) => {
    if (part instanceof Mesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
  return rig;
}

const rainbow = [0xe8413b, 0xf39a2b, 0xf5d93a, 0x52c45a, 0x3f8fe0, 0x8a55d0];

/** The unicorn from assets/unicorn.glb, built by tools/build-unicorn.mjs. */
function unicorn(asset: GLTF): VehicleRig {
  const root = new Group();
  const model = clone(asset.scene);
  root.add(model);
  model.traverse((part) => {
    if (part instanceof Mesh) part.frustumCulled = false;
  });
  const mixer = new AnimationMixer(model);
  const play = (name: string) => {
    const clip = AnimationClip.findByName(asset.animations, name);
    if (!clip) throw new Error(`The unicorn model is missing the "${name}" animation.`);
    const action = mixer.clipAction(clip);
    action.play();
    return action;
  };
  const idle = play('Idle'),
    walk = play('Walk'),
    gallop = play('Gallop');
  // The loader turns spaces in node names into underscores and keeps the original in userData.
  const named = (name: string) => {
    let found: Object3D | undefined;
    model.traverse((node) => {
      if (!found && (node.userData.name ?? node.name) === name) found = node;
    });
    if (!found) throw new Error(`The unicorn model is missing "${name}".`);
    return found;
  };
  const neck = named('Neck1');
  const horn = named('Horn anchor');
  const handlebar = new Group();
  handlebar.position.set(0, 1.775, 0.665);
  root.add(handlebar);
  let last = 0;
  return {
    id: 'unicorn',
    root,
    wheels: [],
    wheelRadius: 1,
    frontWheel: null,
    steering: [],
    handlebar,
    gripSpread: 0.13,
    alwaysGrip: true,
    seat: new Vector3(0, 0.9, 0.17),
    legSpread: 0.45,
    legDangle: 0.35,
    glass: glassAnchor(horn, new Vector3(), -0.6, 0.3),
    pizza: { position: new Vector3(0.39, 1.3, -0.45), tilt: 0 },
    eggs: new Vector3(-0.39, 1.3, -0.45),
    exhaust: new Vector3(0, 1.45, -1.06),
    nitro: 'rainbow',
    dogSeat: new Vector3(0, 1.6, -0.64),
    carrier: null,
    lean: 0.1,
    headlight: new Vector3(0, 2.5, 1.4),
    sound: 'hooves',
    animate(time, speed, steer) {
      const dt = MathUtils.clamp(time - last, 0, 0.1);
      last = time;
      // Stand, walk or gallop by speed; the gallop quickens with nitro.
      const running = MathUtils.smoothstep(speed, 5, 10);
      const walking = MathUtils.smoothstep(speed, 0.2, 1.2) * (1 - running);
      gallop.setEffectiveWeight(running);
      walk.setEffectiveWeight(walking);
      idle.setEffectiveWeight(Math.max(0, 1 - running - walking));
      walk.timeScale = MathUtils.clamp(speed / 2.2, 0.5, 2.2);
      gallop.timeScale = 0.75 + Math.min(speed, 33) / 33;
      mixer.update(dt);
      neck.rotateY(-steer * 0.22);
      const stride = (gallop.time / gallop.getClip().duration) * Math.PI * 2;
      return running * 0.05 * Math.abs(Math.sin(stride));
    },
  };
}

function vacuum(): VehicleRig {
  const root = new Group();
  const red = new MeshStandardMaterial({ color: 0xd2312f, roughness: 0.45 });
  const black = 0x1e1f22;
  // Canister to sit on, with a silver lid and a bumper band.
  drum(root, red, 0, 0.36, -0.25, 0.36, 0.56);
  drum(root, black, 0, 0.12, -0.25, 0.375, 0.08);
  drum(root, metal(0xc8ccd0, 0.3, 0.6), 0, 0.66, -0.25, 0.33, 0.06);
  box(root, black, 0, 0.72, -0.25, 0.3, 0.05, 0.42);
  // Hose up to the wand; the wand runs down to the floor nozzle.
  const hose: [number, number, number][] = [
    [0, 0.42, 0.1],
    [0.12, 0.58, 0.25],
    [0.1, 0.82, 0.38],
    [0, 1.0, 0.45],
  ];
  for (let i = 1; i < hose.length; i++) rod(root, 0x3a3b3f, hose[i - 1], hose[i], 0.05);
  rod(root, metal(0xb9bec2, 0.25, 0.8), [0, 1.05, 0.46], [0, 0.12, 1.25], 0.028);
  box(root, black, 0, 0.06, 1.3, 0.48, 0.08, 0.2);
  box(root, black, 0, 1.105, 0.45, 0.56, 0.05, 0.05);
  const handlebar = new Group();
  handlebar.position.set(0, 1.1, 0.555);
  root.add(handlebar);
  const wheels: Object3D[] = [];
  for (const [x, z] of [
    [0.24, 0],
    [-0.24, 0],
    [0.24, -0.5],
    [-0.24, -0.5],
  ]) {
    const castor = new Group();
    castor.position.set(x, 0.07, z);
    root.add(castor);
    drum(castor, black, 0, 0, 0, 0.07, 0.05).rotation.z = Math.PI / 2;
    wheels.push(castor);
  }
  for (const side of [-1, 1]) {
    const roller = new Group();
    roller.position.set(side * 0.18, 0.04, 1.3);
    root.add(roller);
    drum(roller, 0x55575c, 0, 0, 0, 0.035, 0.1).rotation.z = Math.PI / 2;
    wheels.push(roller);
  }
  // The dust bag the dog rides in.
  const bag = new Group();
  root.add(bag);
  oval(bag, 0xd8c9a3, 0, 0.42, -0.86, 0.34, 0.32, 0.3);
  drum(bag, 0xb3a37e, 0, 0.7, -0.86, 0.25, 0.06);
  rod(bag, 0x3a3b3f, [0, 0.4, -0.58], [0, 0.42, -0.62], 0.06);
  return {
    id: 'vacuum',
    root,
    wheels,
    wheelRadius: 0.07,
    frontWheel: wheels[1],
    steering: [],
    handlebar,
    gripSpread: 0.25,
    alwaysGrip: true,
    seat: new Vector3(0, 0.03, 0.02),
    legSpread: 0.3,
    legDangle: 0,
    glass: glassAnchor(root, new Vector3(0, 0.4, 0.13), 0, 0.6),
    pizza: { position: new Vector3(0, 0.8, -0.55), tilt: 0 },
    eggs: new Vector3(0, 0.82, -0.55),
    exhaust: new Vector3(0, 0.3, -0.62),
    nitro: 'dust',
    dogSeat: new Vector3(0, 0.58, -0.88),
    carrier: bag,
    lean: 0.15,
    headlight: new Vector3(0, 0.3, 1.4),
    sound: 'vacuum',
    animate: still,
  };
}

function broom(): VehicleRig {
  const root = new Group();
  const wood = 0x8a5a32;
  rod(root, wood, [0, 1.02, 1.15], [0, 0.88, -1.0], 0.032);
  oval(root, wood, 0, 1.03, 1.17, 0.04, 0.04, 0.05);
  // Bristles bound with twine.
  const straw = new MeshStandardMaterial({ color: 0xcaa552, roughness: 0.95 });
  const bristles = drum(root, straw, 0, 0.84, -1.32, 0.2, 0.7, true);
  bristles.rotation.x = Math.PI / 2 - 0.06;
  bristles.scale.set(0.2, 0.7, 0.16);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    rod(root, 0xb48f42, [Math.cos(a) * 0.08, 0.86 + Math.sin(a) * 0.07, -1.0], [Math.cos(a) * 0.22, 0.82 + Math.sin(a) * 0.19, -1.68], 0.012);
  }
  for (const z of [-1.02, -1.1]) drum(root, 0x7a4b2a, 0, 0.86, z, 0.085, 0.03).rotation.x = Math.PI / 2;
  const handlebar = new Group();
  handlebar.position.set(0, 1.12, 0.7);
  root.add(handlebar);
  return {
    id: 'broom',
    root,
    wheels: [],
    wheelRadius: 1,
    frontWheel: null,
    steering: [],
    handlebar,
    gripSpread: 0.06,
    alwaysGrip: true,
    seat: new Vector3(0, 0.22, 0.05),
    legSpread: 0.1,
    legDangle: 0.85,
    glass: glassAnchor(root, new Vector3(0, 1.02, 0.95), -1.45, 0.25),
    pizza: { position: new Vector3(0, 0.98, -0.62), tilt: 0 },
    eggs: new Vector3(0, 0.98, -0.62),
    exhaust: new Vector3(0, 0.84, -1.7),
    nitro: 'sparkles',
    dogSeat: new Vector3(0, 1.02, -1.15),
    carrier: null,
    lean: 0.25,
    headlight: new Vector3(0, 1.05, 1.2),
    sound: 'broom',
    animate(time) {
      return 0.18 + Math.sin(time * 2.3) * 0.06;
    },
  };
}

/** A small render of a vehicle for the options tiles. */
export function vehiclePortrait(renderer: WebGLRenderer, rig: VehicleRig) {
  const size = 200;
  const stage = new Scene();
  const parent = rig.root.parent;
  const span = rig.id === 'tractor' ? 2.6 : rig.id === 'fabia' ? 2.4 : 1.6;
  const camera = new OrthographicCamera(-span, span, span, -span, 0.1, 30);
  camera.position.set(5.5, 3.2, 6.5);
  camera.lookAt(0, rig.id === 'unicorn' ? 1.3 : 0.8, rig.id === 'tractor' ? -0.6 : 0);
  const key = new DirectionalLight(0xffedcd, 2.6);
  key.position.set(3, 6, 5);
  stage.add(key, new AmbientLight(0xf6f5eb, 1.5));
  const holder = new Group();
  holder.add(rig.root);
  const carrierWasVisible = rig.carrier?.visible ?? false;
  if (rig.carrier) rig.carrier.visible = false;
  stage.add(holder);
  const target = new WebGLRenderTarget(size, size);
  target.texture.colorSpace = SRGBColorSpace;
  const previous = renderer.getRenderTarget();
  const clearColor = renderer.getClearColor(new Color());
  const clearAlpha = renderer.getClearAlpha();
  try {
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.render(stage, camera);
    const pixels = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const row = (size - y - 1) * size * 4;
      image.data.set(pixels.subarray(row, row + size * 4), y * size * 4);
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL();
  } finally {
    renderer.setRenderTarget(previous);
    renderer.setClearColor(clearColor, clearAlpha);
    if (rig.carrier) rig.carrier.visible = carrierWasVisible;
    if (parent) parent.add(rig.root);
    else holder.remove(rig.root);
    target.dispose();
  }
}

type Particle = { mesh: Mesh; velocity: Vector3; age: number; life: number; size: number; spin: number };

const puff = new SphereGeometry(1, 8, 6);
const star = new OctahedronGeometry(1, 0);

/** Nitro trails other than the scooter's flame: smoke, rainbow, dust and sparkles. */
export class NitroTrail extends Group {
  private readonly pool: Particle[] = [];
  private next = 0;
  private carry = 0;
  private readonly materials = new Map<number, MeshStandardMaterial | MeshBasicMaterial>();

  constructor() {
    super();
    for (let i = 0; i < 260; i++) {
      const mesh = new Mesh(puff);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.add(mesh);
      this.pool.push({ mesh, velocity: new Vector3(), age: 0, life: 0, size: 0, spin: 0 });
    }
  }

  private material(color: number, glow: boolean) {
    let material = this.materials.get(color);
    if (!material) {
      material = glow
        ? new MeshBasicMaterial({ color, toneMapped: false, side: DoubleSide })
        : new MeshStandardMaterial({ color, roughness: 1 });
      this.materials.set(color, material);
    }
    return material;
  }

  private spawn(kind: NitroKind, at: Vector3, back: Vector3, carry: Vector3, row = 0) {
    const p = this.pool[this.next];
    this.next = (this.next + 1) % this.pool.length;
    const jitter = () => (Math.random() - 0.5) * 0.12;
    p.age = 0;
    p.spin = Math.random() * 6;
    p.mesh.visible = true;
    p.mesh.geometry = kind === 'sparkles' ? star : puff;
    p.mesh.position.copy(at).add(new Vector3(jitter(), jitter(), jitter()));
    if (kind === 'rainbow') {
      // Six stacked bands make a ribbon behind the unicorn.
      p.mesh.position.y += 0.3 - row * 0.065;
      p.mesh.material = this.material(rainbow[row], true);
      p.velocity.copy(back).multiplyScalar(0.6).add(new Vector3(0, 0.15, 0));
      p.life = 1.1;
      p.size = 0.06;
    } else if (kind === 'smoke') {
      p.mesh.material = this.material(Math.random() > 0.5 ? 0x2a2a2c : 0x46474a, false);
      p.velocity.set(jitter(), 1.4 + Math.random() * 0.6, jitter()).addScaledVector(back, 0.6);
      p.life = 1.3;
      p.size = 0.14;
    } else if (kind === 'dust') {
      p.mesh.material = this.material(Math.random() > 0.5 ? 0xb3a58a : 0x8f8676, false);
      p.velocity.copy(back).multiplyScalar(1.3).add(new Vector3(jitter() * 6, 0.35, jitter() * 6));
      p.life = 1.1;
      p.size = 0.13;
    } else {
      p.mesh.material = this.material([0xfff3b0, 0xffd34d, 0xffffff, 0xb8e6ff][Math.floor(Math.random() * 4)], true);
      p.velocity.copy(back).multiplyScalar(0.7).add(new Vector3(jitter() * 8, jitter() * 8 + 0.3, jitter() * 8));
      p.life = 0.9;
      p.size = 0.045;
    }
    // Particles keep most of the vehicle's speed, so the trail streams out behind it
    // instead of standing still in front of the chase camera.
    p.velocity.addScaledVector(carry, 0.8);
  }

  update(dt: number, kind: NitroKind | null, at: Vector3, back: Vector3, carry: Vector3) {
    if (kind && kind !== 'flame') {
      this.carry += dt * (kind === 'rainbow' ? 26 : 34);
      while (this.carry >= 1) {
        this.carry -= 1;
        if (kind === 'rainbow') for (let row = 0; row < rainbow.length; row++) this.spawn(kind, at, back, carry, row);
        else this.spawn(kind, at, back, carry);
      }
    } else {
      this.carry = 0;
    }
    for (const p of this.pool) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.mesh.position.addScaledVector(p.velocity, dt);
      const grow = p.mesh.geometry === star ? Math.sin(Math.PI * t) : 0.6 + t * 1.6;
      p.mesh.scale.setScalar(p.size * grow * (1 - MathUtils.smoothstep(t, 0.7, 1)));
      p.mesh.rotation.set(p.spin + t * 4, p.spin * 2 + t * 3, 0);
    }
  }
}
