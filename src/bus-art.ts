import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, type Object3D } from 'three';
import { box, drum, fuelCanister, oval, rod, signMaterial } from './art';
import { tractor } from './vehicles';
import { hayBale } from './versus/village-folk';

const white = 0xf1f0ea;
const blue = 0x2f6db5;
const glass = new MeshStandardMaterial({ color: 0x2b3a44, roughness: 0.15, metalness: 0.35 });
const tyre = 0x1c1c1c;

function shadows(group: Object3D) {
  group.traverse((part) => {
    if (part instanceof Mesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
}

/** A text panel facing +x (or −x with `flip`), centred at the given point. */
function panel(group: Group, text: string, options: Parameters<typeof signMaterial>[1], x: number, y: number, z: number,
  width: number, height: number, flip = false) {
  const mesh = new Mesh(new PlaneGeometry(width, height), signMaterial(text, options));
  mesh.position.set(x, y, z);
  mesh.rotation.y = flip ? -Math.PI / 2 : Math.PI / 2;
  group.add(mesh);
  return mesh;
}

/**
 * An old white and blue intercity coach, parked: about 11 m long, its front towards +z and its left side
 * (+x) towards the road. "Bučko travel" is written on both sides. Origin on the ground under its middle.
 */
export function parkedBus() {
  const bus = new Group();
  bus.name = 'Autobus Bučko travel';
  const length = 11;
  const half = length / 2;
  const width = 2.5;
  // Body in bands: blue skirt, white waist with a blue line, the window band, a white roof.
  box(bus, blue, 0, 0.82, 0, width, 0.74, length);
  box(bus, white, 0, 1.4, 0, width, 0.42, length);
  box(bus, blue, 0, 1.58, 0, width + 0.01, 0.06, length + 0.01);
  box(bus, white, 0, 2.15, 0, width - 0.02, 1.05, length - 0.02);
  box(bus, white, 0, 2.82, 0, width - 0.06, 0.3, length - 0.1);
  box(bus, 0xd9d8d0, 0, 2.99, -0.4, 1.0, 0.08, 1.4);
  // Side windows with white pillars between, on both sides.
  for (const side of [-1, 1]) {
    const x = side * (width / 2 + 0.005);
    for (let i = 0; i < 6; i++) {
      const z = -half + 0.95 + i * 1.5;
      const pane = box(bus, glass, x, 2.18, z, 0.02, 0.82, 1.32);
      pane.castShadow = false;
    }
    // The coach company's name.
    panel(bus, 'Bučko travel', { background: '#f1f0ea', color: '#2f6db5' }, side * (width / 2 + 0.012), 1.36, -0.6,
      3.4, 0.62, side < 0);
    // A couple of orange marker lights.
    for (const z of [-3.6, 0.4, 3.9]) box(bus, 0xf29a2e, x, 1.04, z, 0.03, 0.08, 0.14);
  }
  // Front: big windscreen, a destination board, blue panel with grille, round lamps and a bumper.
  const front = half + 0.005;
  const windscreen = box(bus, glass, 0, 2.12, front, width - 0.2, 1.15, 0.02);
  windscreen.castShadow = false;
  box(bus, 0x222222, 0, 2.86, front, width - 0.3, 0.26, 0.03);
  const board = new Mesh(new PlaneGeometry(1.6, 0.2), signMaterial('MIMO PREVÁDZKY', { background: '#f5c624', color: '#1d1d1d' }));
  board.position.set(-0.2, 2.86, front + 0.02);
  bus.add(board);
  box(bus, blue, 0, 1.12, front, width, 0.5, 0.04);
  for (let i = 0; i < 4; i++) box(bus, 0x1f2730, 0, 1.02 + i * 0.07, front + 0.03, 1.0, 0.03, 0.02);
  for (const side of [-1, 1]) {
    oval(bus, 0xf3f0d8, side * 0.85, 0.86, front + 0.03, 0.12, 0.12, 0.03);
    box(bus, 0xe48a2a, side * 1.05, 1.08, front + 0.03, 0.12, 0.1, 0.02);
  }
  box(bus, blue, 0, 0.5, front + 0.06, width + 0.05, 0.22, 0.14);
  // Mirrors on stalks.
  for (const side of [-1, 1]) {
    rod(bus, 0x2a2a2a, [side * 1.2, 2.5, front - 0.1], [side * 1.45, 2.4, front + 0.15], 0.02);
    box(bus, 0x2a2a2a, side * 1.47, 2.2, front + 0.15, 0.05, 0.36, 0.18);
  }
  // Rear: a white back with a dark engine grille.
  box(bus, 0x2c2c2c, 0, 1.0, -half - 0.01, 1.6, 0.5, 0.03);
  for (const side of [-1, 1]) box(bus, 0xc62f2f, side * 1.0, 1.2, -half - 0.02, 0.18, 0.12, 0.02);
  // Wheels in their arches.
  for (const z of [3.35, -2.4]) {
    for (const side of [-1, 1]) {
      const wheel = drum(bus, tyre, side * 1.06, 0.5, z, 0.5, 0.32);
      wheel.rotation.z = Math.PI / 2;
      const hub = drum(bus, 0x9a9a9a, side * 1.23, 0.5, z, 0.22, 0.02);
      hub.rotation.z = Math.PI / 2;
      box(bus, 0x14181d, side * (width / 2 + 0.002), 0.95, z, 0.01, 0.22, 1.25);
    }
  }
  // The left side, towards the road: the driver's door and the fuel tank behind the front wheel.
  box(bus, 0x1f2a33, width / 2 + 0.006, 1.6, half - 0.75, 0.01, 1.7, 0.75);
  box(bus, 0x3a3f45, width / 2 + 0.01, 0.78, 1.9, 0.04, 0.42, 0.7);
  drum(bus, 0x8c8f93, width / 2 + 0.04, 0.88, 1.9, 0.06, 0.05).rotation.z = Math.PI / 2;
  shadows(bus);
  return bus;
}

/**
 * The siphon: a hose from the bus's tank down into a canister half under the bus. The other canister
 * is the player's (returned so the world can hide it once taken). Positions are in the bus's space.
 */
export function siphon(bus: Group) {
  const tank = { x: 1.29, y: 0.88, z: 1.9 };
  const hosed = fuelCanister();
  hosed.position.set(1.05, 0.0, 1.35);
  hosed.rotation.y = 0.4;
  bus.add(hosed);
  const hose: [number, number, number][] = [
    [tank.x, tank.y, tank.z],
    [1.42, 0.55, 1.75],
    [1.3, 0.32, 1.5],
    [1.12, 0.25, 1.38],
  ];
  for (let i = 1; i < hose.length; i++) rod(bus, 0x2f3a2c, hose[i - 1], hose[i], 0.022);
  const spare = fuelCanister();
  spare.position.set(1.9, 0.0, 0.55);
  spare.rotation.y = -0.3;
  bus.add(spare);
  // A cardboard sign propped against the wheel.
  const sign = new Mesh(new PlaneGeometry(0.9, 0.36), signMaterial('BENZÍN LACNO', { background: '#c8a26b', color: '#3b2615' }));
  sign.position.set(1.42, 0.42, 3.35 - 0.75);
  sign.rotation.set(0, Math.PI / 2, -0.25);
  bus.add(sign);
  shadows(bus);
  return spare;
}

/**
 * The bus driver who sells the fuel: short-sleeved blue shirt, dark trousers, grey hair and a moustache.
 * Faces +z. `wave` (0–1) beckons with the right arm.
 */
export function busDriver(name = 'busdriver') {
  const group = new Group();
  group.name = name;
  const skin = 0xe2ad8b;
  const shirt = 0x8fb4dd;
  const trousers = 0x2e3440;
  oval(group, shirt, 0, 1.12, 0, 0.23, 0.32, 0.16);
  oval(group, trousers, 0, 0.82, 0, 0.18, 0.11, 0.11);
  for (const side of [-1, 1]) {
    rod(group, trousers, [side * 0.09, 0.8, 0], [side * 0.1, 0.08, 0.01], 0.068, true);
    oval(group, 0x232323, side * 0.1, 0.05, 0.06, 0.06, 0.05, 0.11);
  }
  drum(group, skin, 0, 1.43, 0, 0.05, 0.1);
  oval(group, skin, 0, 1.57, 0.01, 0.1, 0.12, 0.1);
  oval(group, 0x9c9a96, 0, 1.65, -0.02, 0.105, 0.07, 0.1);
  for (const side of [-1, 1]) oval(group, 0x1d1d1d, side * 0.035, 1.59, 0.09, 0.012, 0.014, 0.01);
  oval(group, 0x6b6560, 0, 1.53, 0.095, 0.045, 0.012, 0.012);
  // Left arm: short sleeve, bare forearm, hand down.
  rod(group, shirt, [-0.21, 1.32, 0], [-0.24, 1.12, 0.02], 0.06, true);
  rod(group, skin, [-0.24, 1.12, 0.02], [-0.25, 0.92, 0.05], 0.04);
  oval(group, skin, -0.255, 0.88, 0.05, 0.04, 0.045, 0.04);
  const arm = new Group();
  arm.position.set(0.21, 1.32, 0);
  rod(arm, shirt, [0, 0, 0], [0.03, -0.2, 0.02], 0.06, true);
  rod(arm, skin, [0.03, -0.2, 0.02], [0.04, -0.4, 0.04], 0.04);
  oval(arm, skin, 0.045, -0.44, 0.05, 0.04, 0.045, 0.04);
  group.add(arm);
  shadows(group);
  return {
    group,
    /** Beckons ("psst, come here") with the right arm. */
    wave(amount: number, time: number) {
      arm.rotation.x = -amount * (1.5 + Math.sin(time * 7) * 0.35);
      arm.rotation.z = amount * 0.25;
    },
  };
}

/** A small hay bale, as sold to unicorn riders (about half a metre across). */
export function smallBale() {
  const bale = hayBale();
  bale.scale.setScalar(0.55);
  bale.position.y = 0.45 * 0.55;
  const holder = new Group();
  holder.add(bale);
  return holder;
}

/**
 * For a unicorn instead of the bus: a tractor parked on the verge with a big bale on its trailer and
 * small ones beside it. Same frame as `parkedBus` (front towards +z, the road at +x). Returns the small
 * bale the player buys, at the same spot as the bus's spare canister.
 */
export function hayStop() {
  const group = new Group();
  group.name = 'Traktor so senom';
  const rig = tractor();
  rig.root.position.set(-0.2, 0, 1.6);
  group.add(rig.root);
  if (rig.carrier) {
    rig.carrier.visible = true;
    const bale = hayBale();
    bale.position.set(0, 0.95, -2.35);
    rig.carrier.add(bale);
  }
  for (const [x, z, turn] of [[1.2, -1.6, 0.3], [1.35, -0.75, -0.2]] as const) {
    const bale = smallBale();
    bale.position.set(x, 0, z);
    bale.rotation.y = turn;
    group.add(bale);
  }
  const forSale = smallBale();
  forSale.position.set(1.9, 0, 0.55);
  forSale.rotation.y = 0.5;
  group.add(forSale);
  const sign = new Mesh(new PlaneGeometry(0.9, 0.36), signMaterial('SENO LACNO', { background: '#c8a26b', color: '#3b2615' }));
  sign.position.set(1.62, 0.5, -1.2);
  sign.rotation.set(0, Math.PI / 2, -0.2);
  group.add(sign);
  shadows(group);
  return { group, forSale };
}
