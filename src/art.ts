import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { bulb } from './lights';
import type { ModelDog } from './dogs';

let winterArt = false;
let cartoonArt = false;
const CARTOON_SKIN = 0xffd61a;
const cartoonWalls = [0xf2a7c3, 0xb79be0, 0x9fdcb8, 0xf5b06b, 0xf4e38a, 0x8fc3ea, 0xe98a7a, 0xc9e88c];
const cartoonRoofs = [0xc0523b, 0x6b5ca8, 0x3f8f6b, 0x8a5a3a, 0x4f6fb0];
let cartoonHouse = 0;
// People made inside this call get a yellow cartoon face (big eyes, muzzle, sausage nose).
export function withCartoonArt<T>(on: boolean, build: () => T): T {
  const previous = cartoonArt;
  cartoonArt = on;
  try {
    return build();
  } finally {
    cartoonArt = previous;
  }
}

/** A yellow cartoon face: tall cranium, muzzle, sausage nose, big round eyes and a smile. */
function cartoonFace(g: Group, { stubble = false, lashes = false } = {}) {
  oval(g, CARTOON_SKIN, 0, 0.03, -0.005, 0.1, 0.14, 0.095);
  oval(g, stubble ? 0xd6bc80 : CARTOON_SKIN, 0, -0.06, 0.035, 0.074, 0.058, 0.078);
  oval(g, CARTOON_SKIN, 0, -0.004, 0.098, 0.019, 0.022, 0.036);
  for (const side of [-1, 1]) {
    oval(g, CARTOON_SKIN, side * 0.098, 0, -0.005, 0.016, 0.027, 0.015);
    oval(g, 0xffffff, side * 0.036, 0.035, 0.074, 0.032, 0.037, 0.03);
    oval(g, 0x111114, side * 0.032, 0.033, 0.103, 0.0075, 0.0085, 0.004);
    if (lashes) {
      for (let k = 0; k < 3; k++) {
        const a = 0.55 + k * 0.33;
        oval(g, 0x1a1618, side * (0.036 + Math.cos(a) * 0.034), 0.035 + Math.sin(a) * 0.041, 0.085, 0.002, 0.007, 0.002).rotation.z =
          -side * (Math.PI / 2 - a);
      }
    }
  }
  rod(g, 0x5c2e26, [-0.032, -0.064, 0.105], [0, -0.074, 0.113], 0.003);
  rod(g, 0x5c2e26, [0, -0.074, 0.113], [0.032, -0.064, 0.105], 0.003);
}

/** Heads hold a real and a cartoon face; the cartoon theme shows the second. */
export function setCartoonHead(head: Group, on: boolean) {
  head.getObjectByName('Real face')!.visible = !on;
  head.getObjectByName('Cartoon face')!.visible = on;
}

/** Splits a head group into the real face, the cartoon face and the hair both share. */
function twoFaces(g: Group) {
  const real = new Group();
  real.name = 'Real face';
  const cartoon = new Group();
  cartoon.name = 'Cartoon face';
  const hair = new Group();
  g.add(real, cartoon, hair);
  return { real, cartoon, hair };
}
function finishFaces(g: Group, hair: Group) {
  // The cartoon cranium is taller, so the hair rides a little higher on it.
  const lifted = hair.clone();
  lifted.position.y = 0.03;
  lifted.scale.setScalar(1.06);
  g.getObjectByName('Cartoon face')!.add(lifted);
  g.getObjectByName('Real face')!.add(hair);
  setCartoonHead(g, cartoonArt);
}
// Buildings and trees made inside this call get snowy roofs, lit windows and lights.
export function withWinterArt<T>(on: boolean, build: () => T): T {
  const previous = winterArt;
  winterArt = on;
  try {
    return build();
  } finally {
    winterArt = previous;
  }
}

export function makeExhaustFlame() {
  const group = new Group();
  for (const [radius, length, tint, opacity] of [
    [0.048, 0.44, 0xff4412, 0.55],
    [0.031, 0.34, 0xff9419, 0.82],
    [0.016, 0.19, 0xbbefff, 0.9],
  ]) {
    const flame = new Mesh(
      new ConeGeometry(radius, length, 12),
      new MeshBasicMaterial({
        color: tint,
        opacity,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
      }),
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = -length / 2;
    group.add(flame);
  }
  group.visible = false;
  return group;
}

const boxGeometry = new BoxGeometry();
const sphereGeometry = new SphereGeometry(1, 21, 14);
const cylinderGeometry = new CylinderGeometry(1, 1, 1, 18);
const taperGeometry = new CylinderGeometry(0.66, 1, 1, 14);
const torusGeometry = new TorusGeometry(1, 0.1, 8, 24);
const materials = new Map<number, MeshStandardMaterial>();
export function paint(color: number) {
  let existing = materials.get(color);
  if (!existing) {
    existing = new MeshStandardMaterial({ color, roughness: 0.87 });
    materials.set(color, existing);
  }
  return existing;
}
type Surface = number | MeshStandardMaterial;
function surface(color: Surface) {
  return typeof color === 'number' ? paint(color) : color;
}
function part(
  parent: Group,
  geometry: BoxGeometry | SphereGeometry | CylinderGeometry | TorusGeometry,
  color: Surface,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const mesh = new Mesh(geometry, surface(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}
export function box(
  parent: Group,
  color: Surface,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  return part(parent, boxGeometry, color, x, y, z, w, h, d);
}
export function oval(
  parent: Group,
  color: Surface,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  return part(parent, sphereGeometry, color, x, y, z, w, h, d);
}
export function drum(
  parent: Group,
  color: Surface,
  x: number,
  y: number,
  z: number,
  radius: number,
  length: number,
  taper = false,
) {
  return part(parent, taper ? taperGeometry : cylinderGeometry, color, x, y, z, radius, length, radius);
}
type XYZ = [number, number, number];
export function rod(parent: Group, color: Surface, a: XYZ, b: XYZ, radius: number, taper = false) {
  const start = new Vector3(...a),
    end = new Vector3(...b);
  const delta = end.clone().sub(start);
  const center = start.lerp(end, 0.5);
  const mesh = drum(parent, color, center.x, center.y, center.z, radius, delta.length(), taper);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
  return mesh;
}
function ring(parent: Group, color: Surface, x: number, y: number, z: number, width: number, height: number) {
  return part(parent, torusGeometry, color, x, y, z, width, height, Math.min(width, height));
}
export function canvasMaterial(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return new MeshStandardMaterial({ map, roughness: 0.74 });
}
export function signMaterial(
  title: string,
  options: { color?: string; background?: string; strike?: boolean; border?: boolean } = {},
) {
  return canvasMaterial(768, 192, (ctx) => {
    ctx.fillStyle = options.background ?? '#fbf9ed';
    ctx.fillRect(0, 0, 768, 192);
    if (options.border) {
      ctx.strokeStyle = '#191b17';
      ctx.lineWidth = 9;
      ctx.strokeRect(10, 10, 748, 172);
    }
    ctx.fillStyle = options.color ?? '#182220';
    ctx.font = 'bold 76px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 384, 100, 697);
    if (options.strike) {
      ctx.strokeStyle = '#c63133';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(150, 181);
      ctx.lineTo(620, 10);
      ctx.stroke();
    }
  });
}

const skin = 0xd7a588,
  lip = 0x9b6555,
  black = 0x24282c;
function sellerHead(parent: Group, center: XYZ, size = 1) {
  const [x, y, z] = center;
  const g = new Group();
  g.position.set(x, y, z);
  g.scale.setScalar(size);
  parent.add(g);
  const hairColor = 0x4c3a2f;
  const { real, cartoon, hair } = twoFaces(g);
  oval(real, skin, 0, 0, 0, 0.094, 0.124, 0.091);
  oval(real, skin, 0, -0.045, 0.025, 0.077, 0.073, 0.08);
  oval(hair, hairColor, 0, 0.064, -0.015, 0.099, 0.071, 0.088);
  oval(hair, hairColor, 0, 0.012, -0.047, 0.096, 0.088, 0.054);
  const fringe = oval(hair, hairColor, -0.024, 0.084, 0.045, 0.065, 0.037, 0.064);
  fringe.rotation.z = 0.27;
  for (const side of [-1, 1]) {
    oval(real, skin, side * 0.091, -0.008, -0.004, 0.016, 0.027, 0.014);
    oval(real, 0x684d40, side * 0.034, 0.026, 0.086, 0.022, 0.005, 0.006);
    oval(real, 0xf5ebda, side * 0.034, 0.012, 0.087, 0.014, 0.006, 0.005);
    oval(real, 0x354c4a, side * 0.034, 0.012, 0.092, 0.005, 0.006, 0.003);
  }
  oval(real, skin, 0, -0.012, 0.094, 0.019, 0.027, 0.022);
  oval(real, lip, 0, -0.053, 0.091, 0.028, 0.005, 0.006);
  cartoonFace(cartoon, { stubble: true });
  finishFaces(g, hair);
  return g;
}

export function fuelCanister() {
  const can = new Group();
  box(can, 0xbc993d, 0, 0.095, 0, 0.116, 0.17, 0.155);
  box(can, 0xddb64d, 0, 0.095, 0, 0.124, 0.125, 0.136);
  box(can, 0xe9c362, 0, 0.214, 0, 0.063, 0.022, 0.082);
  for (const z of [-0.031, 0.031]) box(can, 0xe9c362, 0, 0.196, z, 0.055, 0.031, 0.023);
  drum(can, 0x39362b, 0, 0.185, 0.057, 0.026, 0.031);
  return can;
}

export function helmet() {
  const g = new Group();
  g.name = 'Teal and white full-face helmet';
  g.position.set(0, 1.35, -0.078);
  const dark = 0x14252c,
    teal = 0x5de0db;
  oval(g, dark, 0, 0.002, 0, 0.126, 0.147, 0.125);
  oval(g, 0xe9f4f1, 0, 0.051, -0.017, 0.127, 0.11, 0.117);
  oval(g, teal, 0, 0.083, -0.027, 0.116, 0.065, 0.111);
  const mirrored = new MeshStandardMaterial({ color: 0xe6a941, metalness: 0.63, roughness: 0.22 });
  oval(g, mirrored, 0, 0.019, 0.079, 0.119, 0.071, 0.065);
  oval(g, 0x5e3a18, -0.045, 0.039, 0.125, 0.014, 0.039, 0.011);
  oval(g, 0xffd77d, 0.04, 0.034, 0.135, 0.032, 0.049, 0.008);
  oval(g, teal, 0, -0.072, 0.061, 0.113, 0.048, 0.077);
  oval(g, dark, 0, -0.066, 0.12, 0.081, 0.017, 0.024);
  return g;
}

export function grandmotherHead(parent: Group) {
  const g = new Group();
  g.position.set(0, 1.53, 0.025);
  g.scale.setScalar(1.13);
  g.rotation.z = -0.035;
  parent.add(g);
  const { real, cartoon, hair: hairGroup } = twoFaces(g);
  const complexion = 0xc69b81;
  const shade = 0xa47560;
  const hair = 0xb9a68d;
  oval(real, complexion, 0, 0.01, -0.007, 0.099, 0.124, 0.093);
  oval(real, complexion, 0, -0.052, 0.024, 0.084, 0.074, 0.07);
  oval(real, 0xbb8b75, 0, -0.094, 0.047, 0.06, 0.034, 0.052);
  oval(real, complexion, 0, -0.087, 0.071, 0.062, 0.024, 0.034);
  oval(hairGroup, hair, 0.002, 0.075, -0.026, 0.104, 0.073, 0.097);
  oval(hairGroup, 0x9e8c77, -0.005, 0.019, -0.055, 0.103, 0.089, 0.059);
  oval(hairGroup, 0xac987e, -0.085, 0.045, -0.001, 0.025, 0.069, 0.061).rotation.z = -0.23;
  oval(hairGroup, 0xc9b99c, 0.087, 0.061, 0.016, 0.027, 0.06, 0.052).rotation.z = 0.3;
  const fringe = [
    [-0.07, 0.073, 0.051, 0.028, 0.067, -0.38, 0xa3937a],
    [-0.05, 0.082, 0.067, 0.026, 0.071, -0.62, 0xb5a58b],
    [-0.024, 0.095, 0.073, 0.027, 0.066, -0.75, 0xc1b094],
    [0.002, 0.107, 0.07, 0.028, 0.062, -0.8, 0xd0bda0],
    [0.028, 0.11, 0.061, 0.028, 0.058, -0.74, 0xd3c2a8],
    [0.054, 0.099, 0.049, 0.024, 0.05, 0.52, 0xbcab91],
    [0.078, 0.077, 0.038, 0.021, 0.048, 0.35, 0xcbb99c],
  ];
  for (const [x, y, z, w, h, angle, color] of fringe) {
    oval(hairGroup, color, x, y, z, w, h, 0.038).rotation.z = angle;
  }
  for (const side of [-1, 1]) {
    const x = side * 0.038;
    const eyeY = side < 0 ? 0.016 : 0.022;
    oval(real, complexion, side * 0.094, -0.009, -0.003, 0.016, 0.027, 0.015);
    oval(real, 0xd1a48e, side * 0.059, -0.03, 0.065, 0.034, 0.028, 0.031);
    oval(real, shade, x, eyeY - 0.009, 0.085, 0.026, 0.013, 0.012).rotation.z = side * 0.14;
    oval(real, 0xd7c9b0, x, eyeY, 0.096, 0.018, 0.006, 0.003).rotation.z = side * 0.14;
    oval(real, 0x586365, x + 0.002, eyeY + 0.001, 0.099, 0.007, 0.006, 0.002);
    oval(real, 0x4d3e37, x, eyeY + 0.005, 0.097, 0.021, 0.003, 0.003).rotation.z = side * 0.14;
    oval(real, 0x877363, x, eyeY + 0.02, 0.091, 0.023, 0.0035, 0.002).rotation.z = side * 0.13;
    rod(real, 0xb5876f, [side * 0.06, eyeY - 0.017, 0.084], [side * 0.073, eyeY - 0.021, 0.072], 0.0017);
    rod(real, 0xab7b65, [side * 0.023, -0.027, 0.105], [side * 0.046, -0.061, 0.092], 0.003);
    rod(real, 0xb2826d, [side * 0.047, -0.058, 0.093], [side * 0.057, -0.078, 0.083], 0.002);
  }
  oval(real, 0xc99a82, 0, -0.002, 0.091, 0.017, 0.044, 0.027);
  oval(real, 0xce9b82, -0.002, -0.031, 0.113, 0.023, 0.017, 0.025);
  oval(real, 0xa77764, 0, -0.043, 0.113, 0.02, 0.006, 0.013);
  oval(real, 0x9b6d59, 0, -0.066, 0.1, 0.031, 0.007, 0.008);
  oval(real, 0x704d41, 0, -0.065, 0.107, 0.025, 0.003, 0.002);
  oval(real, 0xcb9b84, 0, -0.072, 0.105, 0.024, 0.0045, 0.004);
  rod(real, 0xae816b, [-0.031, -0.089, 0.094], [0.033, -0.091, 0.096], 0.0024);
  cartoonFace(cartoon, { lashes: true });
  finishFaces(g, hairGroup);
  return g;
}

let starSweater: MeshStandardMaterial;
export function grandmotherSweater() {
  starSweater ??= canvasMaterial(504, 252, (ctx) => {
    ctx.fillStyle = '#aaa699';
    ctx.fillRect(0, 0, 504, 252);
    ctx.fillStyle = '#c4beb0';
    ctx.fillRect(0, 131, 504, 63);
    for (let i = 0; i < 2700; i++) {
      const x = (i * 93) % 504,
        y = (i * 131) % 252;
      ctx.fillStyle = i % 2 ? '#766f642d' : '#fff4da30';
      ctx.fillRect(x, y, 1 + (i % 3), 2 + (i % 4));
    }
    const star = (x: number, y: number, r: number, angle: number, color: string, fill: boolean) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 + angle,
          k = r * (i % 2 ? 0.42 : 1);
        const point = [x + Math.cos(a) * k, y + Math.sin(a) * k] as const;
        if (!i) ctx.moveTo(...point);
        else ctx.lineTo(...point);
      }
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.lineWidth = 7;
      if (fill) ctx.fill();
      else ctx.stroke();
    };
    star(88, 86, 44, -1.23, '#bc913f', false);
    star(160, 93, 43, -1.04, '#eee4c9', true);
    star(145, 164, 45, -1.5, '#c6906d', false);
  });
  return starSweater;
}

export function pizzaBox() {
  const g = new Group();
  g.name = 'Krabica s pizzou';
  box(g, 0xc4a46f, 0, 0.028, 0, 0.395, 0.054, 0.354);
  box(g, 0xf0d6a5, 0, 0.062, 0, 0.403, 0.024, 0.359);
  drum(g, 0xaa4736, 0, 0.075, 0, 0.056, 0.003);
  drum(g, 0xe7bd87, 0, 0.077, 0, 0.048, 0.003);
  for (const [x, z] of [
    [-0.017, -0.011],
    [0.018, -0.008],
    [0, 0.023],
  ]) {
    drum(g, 0xaa4736, x, 0.079, z, 0.008, 0.003);
  }
  box(g, 0xa86643, 0, 0.064, -0.18, 0.18, 0.015, 0.001);
  return g;
}

export function person(kind: 'seller' | 'grandmother') {
  const g = new Group();
  const top = kind === 'grandmother' ? 0xaaa79c : 0x394b48;
  const trousers = 0x545450;
  const shorter = kind === 'grandmother' ? 0.92 : 1;
  if (kind === 'grandmother') oval(g, grandmotherSweater(), 0, 1.105, 0.018, 0.235, 0.294, 0.167);
  else oval(g, top, 0, 1.13, 0, 0.203, 0.287, 0.121);
  oval(g, trousers, 0, 0.838, 0, 0.169, 0.103, 0.101);
  const bare = cartoonArt ? CARTOON_SKIN : skin;
  drum(g, bare, 0, 1.4, 0, 0.05, 0.108);
  if (kind === 'grandmother') grandmotherHead(g);
  else sellerHead(g, [0, 1.55, 0], 1.04);
  for (const sign of [-1, 1]) {
    const wristZ = 0.34;
    const wristY = 1.04;
    rod(g, trousers, [sign * 0.095, 0.83, 0], [sign * 0.106, 0.43, 0.014], 0.08, true);
    rod(g, trousers, [sign * 0.106, 0.43, 0.014], [sign * 0.104, 0.102, 0.016], 0.057, true);
    oval(g, 0x29302f, sign * 0.105, 0.078, 0.073, 0.061, 0.058, 0.116);
    rod(g, top, [sign * 0.155, 1.3, 0], [sign * 0.21, 1.111, 0.039], 0.068, true);
    rod(g, top, [sign * 0.21, 1.111, 0.039], [sign * 0.17, wristY, wristZ], 0.057, true);
    oval(g, bare, sign * 0.161, wristY - 0.015, wristZ + 0.029, 0.039, 0.04, 0.037);
  }
  if (kind === 'grandmother') {
    const basket = new EggBasket();
    basket.position.set(0, 1.015, 0.36);
    g.add(basket);
  }
  if (kind === 'seller') {
    const takeaway = pizzaBox();
    takeaway.position.set(0, 1.033, 0.297);
    g.add(takeaway);
  }
  g.scale.setScalar(shorter);
  g.traverse((object) => {
    if (object instanceof Mesh) object.castShadow = true;
  });
  return g;
}

export function eggMesh(color = 0xf2e5cf) {
  const egg = new Mesh(sphereGeometry, surface(color));
  egg.scale.set(0.032, 0.046, 0.03);
  egg.castShadow = true;
  return egg;
}

export class EggBasket extends Group {
  private readonly eggs: Mesh[] = [];

  constructor() {
    super();
    this.name = 'Košík s vajíčkami';
    oval(this, 0x8e5c34, 0, 0, 0, 0.158, 0.083, 0.115);
    oval(this, 0x563e28, 0, 0.034, 0, 0.144, 0.035, 0.102);
    for (const [i, [x, z]] of [
      [0, 0],
      [-0.071, 0.034],
      [0.07, 0.03],
      [-0.045, -0.048],
      [0.046, -0.05],
    ].entries()) {
      const egg = eggMesh([0xf2e5cf, 0xdcc3a1, 0xf5ead4][i % 3]);
      egg.position.set(x, 0.055, z);
      egg.rotation.z = x * 3;
      this.eggs.push(egg);
      this.add(egg);
    }
    ring(this, 0xa77341, 0, 0.068, -0.01, 0.139, 0.11).rotation.y = 0.02;
  }

  setCount(count: number) {
    for (const [i, egg] of this.eggs.entries()) egg.visible = i < count;
  }
}

export function sidecar(frontMount: Vector3, rearMount: Vector3) {
  const g = new Group();
  g.name = 'Sidecar and dog';
  rod(g, 0x343b3c, [frontMount.x, frontMount.y, frontMount.z], [0.81, 0.28, 0.24], 0.036);
  rod(g, 0x343b3c, [rearMount.x, rearMount.y, rearMount.z], [0.88, 0.26, -0.46], 0.035);
  const silver = new MeshStandardMaterial({ color: 0xaeb9bb, metalness: 0.29, roughness: 0.42 });
  oval(g, silver, 0.795, 0.333, -0.12, 0.326, 0.219, 0.66);
  oval(g, silver, 0.795, 0.405, 0.315, 0.309, 0.163, 0.273);
  oval(g, 0x252c31, 0.797, 0.507, -0.22, 0.26, 0.084, 0.406);
  oval(g, 0x30383c, 0.796, 0.58, -0.544, 0.235, 0.109, 0.115);
  oval(g, 0x454947, 0.8, 0.514, -0.24, 0.205, 0.04, 0.27);
  oval(g, 0x575e61, 1.077, 0.374, -0.285, 0.148, 0.176, 0.261);
  const wheel = new Group();
  wheel.position.set(1.089, 0.241, -0.26);
  g.add(wheel);
  drum(wheel, 0x22242a, 0, 0, 0, 0.235, 0.111).rotation.z = Math.PI / 2;
  drum(wheel, 0x3357a6, 0.06, 0, 0, 0.155, 0.018).rotation.z = Math.PI / 2;
  drum(wheel, 0xacb9bc, 0.073, 0, 0, 0.082, 0.022).rotation.z = Math.PI / 2;
  oval(g, 0xeaecdc, 0.804, 0.386, 0.522, 0.103, 0.034, 0.033);
  oval(g, 0xac3431, 0.813, 0.395, -0.733, 0.085, 0.035, 0.023);
  const dog = new Group();
  dog.position.set(0.785, 0.548, -0.21);
  // Raya, drawn here; setDog swaps in a loaded model dog (Ela, Penny) in her place.
  const raya = new Group();
  raya.name = 'Raya';
  dog.add(raya);
  let model: ModelDog | null = null;
  const coat = 0x262b2c,
    white = 0xf5eee0;
  const torso = oval(raya, coat, 0, 0.116, -0.076, 0.134, 0.18, 0.166);
  const chest = oval(raya, white, 0, 0.197, 0.038, 0.112, 0.151, 0.117);
  const head = new Group();
  raya.add(head);
  oval(head, coat, 0, 0.352, 0.062, 0.117, 0.123, 0.119);
  oval(head, white, 0.008, 0.342, 0.143, 0.042, 0.092, 0.055);
  oval(head, white, 0, 0.313, 0.18, 0.069, 0.053, 0.098);
  oval(head, 0x222328, 0, 0.324, 0.262, 0.043, 0.028, 0.019);
  const mouth = oval(head, 0x35262c, 0, 0.277, 0.184, 0.059, 0.024, 0.068);
  const tongue = oval(head, 0xd89091, 0, 0.258, 0.21, 0.022, 0.021, 0.034);
  const legs: { root: Group; shin: Group; hind: boolean; side: number }[] = [];
  for (const sign of [-1, 1]) {
    oval(head, 0x503b28, sign * 0.059, 0.366, 0.148, 0.022, 0.016, 0.013);
    oval(head, 0x191b1d, sign * 0.059, 0.369, 0.156, 0.013, 0.013, 0.007);
    oval(head, 0xc5c4ad, sign * 0.055, 0.374, 0.161, 0.004, 0.004, 0.002);
    const ear = oval(head, coat, sign * 0.107, 0.365, 0.044, 0.04, 0.092, 0.063);
    ear.rotation.z = sign * 0.29;
    for (const hind of [false, true]) {
      const root = new Group();
      const shin = new Group();
      const kneeForward = hind ? 0.062 : 0.018;
      root.position.x = sign * 0.086;
      shin.position.set(0, -0.166, kneeForward);
      rod(root, hind ? coat : white, [0, 0, 0], [0, -0.177, kneeForward], hind ? 0.056 : 0.037);
      rod(shin, white, [0, 0, 0], [0, -0.142, hind ? -0.043 : 0], 0.027, true);
      oval(shin, white, 0, -0.143, hind ? -0.023 : 0.025, 0.042, 0.027, 0.056);
      root.add(shin);
      raya.add(root);
      legs.push({ root, shin, hind, side: sign });
    }
  }
  const tail = new Group();
  rod(tail, coat, [0, 0, 0], [0.072, 0.058, -0.155], 0.039);
  rod(tail, coat, [0.072, 0.058, -0.155], [0.135, 0.093, -0.255], 0.034, true);
  oval(tail, white, 0.132, 0.092, -0.253, 0.039, 0.027, 0.062).rotation.y = -0.52;
  raya.add(tail);
  function dogPose(time: number, stance: number, bark = 0, stride = 0, leap = 0) {
    if (model) {
      model.pose(time, stance, bark, stride, leap);
      return;
    }
    torso.scale.set(0.134, MathUtils.lerp(0.18, 0.132, stance), MathUtils.lerp(0.166, 0.267, stance));
    torso.position.set(0, 0.116 + stance * 0.245, -0.076 - stance * 0.072);
    chest.position.set(0, 0.197 + stance * 0.173, 0.038 + stance * 0.102);
    chest.rotation.x = stance * 0.36;
    head.position.set(0, stance * 0.156 + stride * Math.sin(time * 21) * 0.022, stance * 0.134);
    const reach = 1 - MathUtils.smoothstep(leap, 0.25, 0.59);
    const tuck = Math.sin(leap * Math.PI);
    for (const { root, shin, hind, side } of legs) {
      root.visible = !hind || stance > 0;
      root.scale.y = MathUtils.lerp(0.49, 1, stance);
      root.position.y = MathUtils.lerp(0.149, hind ? 0.293 : 0.323, stance);
      root.position.z = hind ? -0.295 : MathUtils.lerp(0.068, 0.15, stance);
      const phase = time * 22 + (hind ? 2.45 : 0) + side * 0.72;
      root.rotation.x = MathUtils.lerp(-0.49, hind ? 0.29 : 0.02, stance)
        + Math.sin(phase) * stride * 0.64
        + (hind ? 0.54 * reach : -0.76 * reach) * tuck;
      shin.rotation.x = -(hind ? 0.52 : 0.07) * stance
        + Math.max(0, Math.sin(phase + 0.48)) * stride * 0.63
        + tuck * (hind ? -0.82 : 0.72);
    }
    tail.position.set(0.046, 0.105 + stance * 0.245, -0.206 - stance * 0.175);
    tail.rotation.set(-stance * 0.31, Math.sin(time * 17) * stance * 0.49, 0);
    mouth.scale.y = 0.024 + bark * 0.031;
    tongue.position.y = 0.258 - bark * 0.022;
  }
  dogPose(0, 0);
  /** Puts a model dog in Raya's place, or brings Raya back with null. */
  function setDog(next: ModelDog | null) {
    if (model) model.root.removeFromParent();
    model = next;
    raya.visible = !next;
    if (next) dog.add(next.root);
    dogPose(0, 0);
  }
  // The sidecar body is its own group so other vehicles can carry the dog without it.
  const shell = new Group();
  shell.name = 'Sidecar';
  for (const part of [...g.children]) shell.add(part);
  g.add(shell, dog);
  g.visible = false;
  return { group: g, shell, wheel, dog, dogPose, setDog };
}

export function exhaust() {
  const g = new Group();
  const steel = new MeshStandardMaterial({ color: 0xb4bdc8, metalness: 0.68, roughness: 0.24 });
  const titanium = new MeshStandardMaterial({ color: 0x858f9c, metalness: 0.56, roughness: 0.33 });
  const carbon = 0x24252a;
  rod(g, steel, [0, 0, -0.72], [0, 0, 0.37], 0.176);
  rod(g, titanium, [0, 0, -0.76], [0, 0, -0.61], 0.182);
  rod(g, titanium, [0, 0, 0.29], [0, 0, 0.45], 0.182);
  rod(g, carbon, [0, 0, -0.82], [0, 0, -0.73], 0.144, true);
  rod(g, 0x15181c, [0, 0, -0.826], [0, 0, -0.81], 0.101);
  rod(g, titanium, [0, 0, 0.4], [0, -0.025, 0.66], 0.095);
  rod(g, steel, [0, -0.025, 0.65], [0, -0.13, 0.91], 0.082);
  box(g, 0x24282c, 0.143, 0.054, -0.16, 0.077, 0.097, 0.4);
  box(g, 0xaa4733, 0.18, 0.051, -0.16, 0.006, 0.028, 0.27);
  return g;
}

const facade = 0xb9ac91,
  mortar = 0x999486,
  roofRed = 0xa96040,
  snowRoof = 0xf0f4f8,
  glass = 0x6a8a93;
const windowGlow = new MeshStandardMaterial({
  color: 0xffd58a,
  emissive: 0xffb54d,
  emissiveIntensity: 1.35,
  roughness: 0.6,
});
function glassSurface() {
  return winterArt ? windowGlow : paint(glass);
}
function windowUnit(g: Group, x: number, y: number, z: number, w: number, h: number, shutters = false) {
  box(g, 0xe9e5d7, x, y, z, w + 0.14, h + 0.14, 0.12);
  box(g, glassSurface(), x, y, z + 0.065, w, h, 0.027);
  if (!winterArt) box(g, 0xb8c9c6, x + w * 0.22, y + 0.07, z + 0.082, w * 0.39, h * 0.81, 0.01);
  box(g, 0xf3ebd9, x, y, z + 0.092, 0.075, h, 0.026);
  box(g, 0xc8c3b4, x, y - h / 2 - 0.07, z + 0.09, w + 0.26, 0.089, 0.2);
  if (shutters) {
    for (const sign of [-1, 1]) {
      box(g, 0x45443a, x + sign * (w * 0.5 + 0.26), y, z + 0.077, 0.36, h + 0.06, 0.106);
      for (let j = 0; j < 7; j++)
        box(
          g,
          0x56554b,
          x + sign * (w * 0.5 + 0.26),
          y - h * 0.4 + j * h * 0.13,
          z + 0.131,
          0.31,
          0.033,
          0.014,
        );
    }
  }
}

function hipRoof(
  g: Group,
  w: number,
  d: number,
  base: number,
  height: number,
  roofColor = roofRed,
  ridge = 0.45,
) {
  const color = winterArt ? snowRoof : roofColor;
  const eaves: XYZ[] = [
    [-w / 2, base, -d / 2],
    [w / 2, base, -d / 2],
    [w / 2, base, d / 2],
    [-w / 2, base, d / 2],
  ];
  const peakL: XYZ = [(-w * ridge) / 2, base + height, 0],
    peakR: XYZ = [(w * ridge) / 2, base + height, 0];
  // Four pitched tile surfaces meet on the ridge.
  for (const [a, b, c, e] of [
    [eaves[0], eaves[1], peakR, peakL],
    [eaves[1], eaves[2], peakR, peakR],
    [eaves[2], eaves[3], peakL, peakR],
    [eaves[3], eaves[0], peakL, peakL],
  ]) {
    const shape = new Shape();
    const A = new Vector3(...a),
      B = new Vector3(...b),
      C = new Vector3(...c),
      E = new Vector3(...e);
    const u = B.clone().sub(A).normalize();
    const n = u.clone().cross(C.clone().sub(A)).normalize();
    const v = n.clone().cross(u);
    const coords = [A, B, C, E].map((p) => {
      const off = p.clone().sub(A);
      return [off.dot(u), off.dot(v)];
    });
    shape.moveTo(...(coords[0] as [number, number]));
    for (const [x, y] of coords.slice(1)) shape.lineTo(x, y);
    shape.closePath();
    const roof = new Mesh(new ExtrudeGeometry(shape, { depth: 0.085, bevelEnabled: false }), surface(color));
    roof.matrix.makeBasis(u, v, n).setPosition(A);
    roof.matrixAutoUpdate = false;
    g.add(roof);
    for (let row = 1; row <= 10; row++) {
      const t = row / 11;
      const start = A.clone().lerp(E, t),
        end = B.clone().lerp(C, t);
      start.y += 0.045;
      end.y += 0.045;
      const tile = rod(
        g,
        winterArt ? (row % 2 ? snowRoof : 0xdfe6ee) : row % 3 === 0 ? color : color === roofRed ? 0xaf6849 : color,
        start.toArray(),
        end.toArray(),
        0.026,
      );
      tile.castShadow = false;
    }
  }
  rod(g, winterArt ? 0xf4f7fa : 0x6c4a37, peakL, peakR, 0.08);
  for (let i = 0; i < 4; i++) rod(g, 0x514b3d, eaves[i], eaves[(i + 1) % 4], 0.075);
  if (!winterArt || w < 4) return;
  // A string of bulbs hangs just under the eaves.
  let count = 0;
  for (let i = 0; i < 4; i++) {
    const a = new Vector3(...eaves[i]),
      b = new Vector3(...eaves[(i + 1) % 4]);
    const steps = Math.max(2, Math.round(a.distanceTo(b) / 0.42));
    for (let j = 0; j < steps; j++) {
      const p = a.clone().lerp(b, j / steps);
      bulb(g, count++, p.x, p.y - 0.1 - Math.abs(Math.sin((j / steps) * Math.PI * 6)) * 0.06, p.z);
    }
  }
}

export function neighborHouse() {
  const g = new Group();
  const wall = 0xd4cbb9;
  const blue = 0x224b84;
  box(g, 0xa39e92, 0, 0.24, 0, 9.2, 0.55, 6.4);
  box(g, wall, 0, 1.52, 0, 9.15, 2.6, 6.35);
  hipRoof(g, 10.02, 7.24, 2.88, 2.34, roofRed, 0.32);
  const wing = new Group();
  wing.position.set(3.75, 0, -2.72);
  box(wing, 0xcac1b2, 0, 1.33, 0, 6.05, 2.64, 5.3);
  hipRoof(wing, 6.65, 6.05, 2.72, 1.66, roofRed, 0.37);
  g.add(wing);
  for (const x of [-2.7, -0.31]) {
    windowUnit(g, x, 1.64, 3.18, 1.32, 1.08);
    box(g, 0xe9e9df, x, 1.68, 3.29, 1.28, 1.025, 0.065);
    for (let i = 0; i < 13; i++) box(g, 0xbbbbb2, x, 1.21 + i * 0.076, 3.329, 1.25, 0.011, 0.01);
  }
  windowUnit(g, 3.1, 1.59, 3.18, 0.73, 1.04);
  rod(g, 0x926653, [-4.47, 2.85, 3.41], [4.67, 2.85, 3.41], 0.069);
  rod(g, 0x986951, [4.45, 2.86, 3.38], [4.45, 2.53, 3.25], 0.053);
  rod(g, 0x986951, [4.45, 2.53, 3.25], [4.45, 0.08, 3.25], 0.052);
  const dish = oval(g, 0xe1dfd4, -3.64, 2.07, 3.43, 0.23, 0.29, 0.06);
  dish.rotation.set(-0.2, -0.55, 0.12);
  rod(g, 0xbfb8ab, [-3.62, 1.97, 3.39], [-3.69, 2.02, 3.65], 0.023);

  const front = 5.98;
  for (const x of [-1.6, 0, 1.6]) box(g, blue, x, 0.68, front, 0.082, 1.6, 0.102);
  for (const side of [-1, 1]) {
    const x = side * 0.8;
    box(g, blue, x, 0.22, front, 1.53, 0.44, 0.087);
    box(g, blue, x, 1.34, front, 1.6, 0.075, 0.084);
    for (let i = 1; i < 14; i++) box(g, 0x858b83, x - 0.8 + i * 0.111, 0.89, front, 0.009, 0.87, 0.009);
    for (let i = 1; i < 8; i++) box(g, 0x858b83, x, 0.45 + i * 0.116, front, 1.52, 0.009, 0.009);
    for (let i = 0; i < 35; i++) {
      const hedgeX = side * (1.84 + i * 0.117);
      const z = front - 0.1 + Math.sin(i * 3.6) * 0.25;
      const height = 0.78 + (i % 5) * 0.065;
      rod(
        g,
        i % 2 ? 0x877960 : 0x736750,
        [hedgeX, -0.12, z],
        [hedgeX + 0.11 * Math.sin(i * 5), height, z + Math.sin(i) * 0.21],
        0.027,
      );
      rod(g, 0x948469, [hedgeX, 0.27, z], [hedgeX - 0.22, height * 0.83, z + 0.17], 0.019);
      rod(g, 0x756851, [hedgeX, 0.12, z], [hedgeX + 0.24, height * 0.75, z - 0.19], 0.014);
      oval(g, 0x817854, hedgeX, 0.14, z, 0.14, 0.21, 0.19);
    }
  }
  box(g, 0xab9d80, 0, -0.122, 6.47, 3.39, 0.13, 2.65);
  const drain = drum(g, 0x514c38, -1.72, -0.126, 7.36, 0.18, 0.09);
  drain.rotation.z = Math.PI / 2;
  for (const [x, color] of [
    [-2.0, 0x305b99],
    [-2.43, 0xb7a675],
  ]) {
    box(g, color, x, 0.32, 6.24, 0.36, 0.81, 0.39);
    box(g, color, x, 0.752, 6.27, 0.41, 0.07, 0.43);
  }
  box(g, 0x98968a, 4.55, 2.64, 7.15, 0.19, 5.61, 0.24);
  box(g, 0xcac7b7, 4.43, 3.4, 7.27, 0.22, 0.3, 0.14);
  rod(g, 0x625e55, [4.52, 5.35, 7.23], [4.52, 3.51, 7.23], 0.015);
  return g;
}

export type HouseKind = 'home' | 'hubert' | 'grandmother' | 'church' | 'hall' | 'village' | 'busstop' | 'pavilion';
export function house(kind: HouseKind) {
  const g = new Group();
  g.name = kind;
  if (kind === 'home') {
    box(g, mortar, 0, 0.32, 0, 10.45, 0.64, 6.6);
    box(g, facade, 0, 1.92, 0, 10.3, 3.13, 6.45);
    hipRoof(g, 11.44, 7.56, 3.49, 2.52, roofRed, 0.2);
    box(g, 0x846b51, -0.65, 5.25, -0.72, 0.47, 1.34, 0.53);
    windowUnit(g, -0.62, 2.02, 3.24, 2.02, 1.15, true);
    windowUnit(g, 2.76, 2.02, 3.24, 1.94, 1.15, true);
    box(g, 0xe9e5d9, -3.96, 1.53, 3.25, 0.84, 2.13, 0.14);
    box(g, 0xa7a69b, -3.95, 1.69, 3.34, 0.36, 1.31, 0.019);
    box(g, 0x9a9890, -3.96, 0.29, 3.67, 1.49, 0.33, 0.74);
    fence(g, 10.95, 5.45, 'home');
    box(g, 0xc6b5a0, -4.1, 0.035, 4.38, 1.4, 0.07, 2.5);
  } else if (kind === 'hubert') {
    const green = 0x76a65a,
      darkGreen = 0x3d5d3b;
    box(g, 0x6c7761, 0, 0.45, 0, 13.2, 0.9, 7.15);
    box(g, green, 0, 2.12, 0, 13.1, 3.77, 7.02);
    hipRoof(g, 14.1, 8.65, 4.05, 3.3, 0x825c50, 0.87);
    box(g, green, -0.38, 4.59, 2.35, 2.37, 1.11, 2.51);
    hipRoof(g, 2.9, 3.0, 5.02, 1.16, 0x825c50, 0.24);
    windowUnit(g, -0.38, 4.56, 3.65, 1.21, 0.7);
    windowUnit(g, -3.6, 2.43, 3.54, 2.15, 1.29);
    windowUnit(g, 3.96, 2.43, 3.54, 2.1, 1.25);
    box(g, darkGreen, 0, 1.33, 3.58, 1.34, 2.27, 0.14);
    box(g, glassSurface(), 0, 1.63, 3.66, 1.08, 1.42, 0.035);
    box(
      g,
      signMaterial('HUBERT', { background: '#233c2b', color: '#f9e6a8' }),
      0,
      3.39,
      3.61,
      4.44,
      0.95,
      0.15,
    );
    box(g, 0x8d7465, 0, 0.145, 5.23, 9.5, 0.29, 3.4);
    for (const x of [-4.6, 4.6]) {
      oval(g, 0x4c743d, x, 0.59, 6.58, 0.72, 0.69, 0.78);
      oval(g, 0x659449, x + 0.33, 0.63, 6.41, 0.63, 0.74, 0.58);
    }
  } else if (kind === 'grandmother') {
    box(g, 0x8a8680, -0.06, 0.53, 0, 7.77, 1.06, 5.65);
    box(g, 0xbcb7aa, 0, 3.25, 0, 7.7, 5.1, 5.59);
    hipRoof(g, 8.34, 6.15, 5.86, 0.97, 0x63554b, 0.1);
    for (const x of [0.55, 2.5]) {
      windowUnit(g, x, 2.59, 2.82, 1.04, 1.09);
      windowUnit(g, x, 4.61, 2.82, 1.05, 1.05);
    }
    box(g, 0x5c4235, -2.36, 1.63, 2.85, 0.94, 2.03, 0.15);
    box(g, 0x7f6a58, -2.36, 1.85, 2.933, 0.59, 1.34, 0.025);
    for (let i = 0; i < 5; i++)
      box(g, 0x9f9b8c, -2.41, 0.1 + i * 0.092, 4.08 - i * 0.239, 1.45, 0.2 + i * 0.18, 0.29);
    fence(g, 8.56, 4.81, 'wood');
  } else if (kind === 'church') {
    // White village church with a front tower and a red onion dome (church-front-view.png).
    const white = 0xf2efe6,
      trim = 0xe2dccd,
      dome = 0x9a3b2b;
    box(g, 0xb9b3a5, 0, 0.3, -2.5, 8.4, 0.6, 15.4);
    box(g, white, 0, 3.25, -3, 7.6, 5.9, 13.6);
    hipRoof(g, 8.4, 14.4, 6.2, 3.1, 0x9b4f38, 0.62);
    // Apse at the back.
    box(g, white, 0, 2.7, -10.6, 5.2, 4.8, 2.6);
    hipRoof(g, 5.8, 3.2, 5.1, 1.4, 0x9b4f38, 0.1);
    for (const z of [-0.6, -4, -7.4]) {
      for (const x of [-3.83, 3.83]) {
        box(g, glassSurface(), x, 3.9, z, 0.06, 2.1, 0.95);
        box(g, trim, x, 5.05, z, 0.08, 0.22, 1.2);
      }
    }
    // The tower stands in front of the nave.
    box(g, white, 0, 6.4, 4.85, 3.4, 12.8, 3.1);
    for (const y of [4.3, 8.6, 12.4]) box(g, trim, 0, y, 4.85, 3.55, 0.22, 3.25);
    box(g, 0x6d4a30, 0, 1.35, 6.42, 1.35, 2.7, 0.08);
    oval(g, 0x6d4a30, 0, 2.7, 6.42, 0.68, 0.6, 0.06);
    oval(g, trim, 0, 5.4, 6.43, 0.55, 0.55, 0.05);
    box(g, glassSurface(), 0, 7.4, 6.42, 0.6, 1.4, 0.05);
    for (const x of [-1.71, 1.71]) box(g, glassSurface(), x, 10.6, 4.85, 0.05, 1.2, 0.55);
    box(g, glassSurface(), 0, 10.6, 6.42, 0.55, 1.2, 0.05);
    drum(g, white, 0, 13.25, 4.85, 1.35, 0.9);
    oval(g, dome, 0, 14.4, 4.85, 1.55, 1.25, 1.55);
    drum(g, dome, 0, 15.5, 4.85, 0.42, 0.9, true);
    oval(g, dome, 0, 16.2, 4.85, 0.5, 0.55, 0.5);
    rod(g, dome, [0, 16.6, 4.85], [0, 17.3, 4.85], 0.12, true);
    box(g, 0x4f4a3c, 0, 17.95, 4.85, 0.07, 1.25, 0.07);
    box(g, 0x4f4a3c, 0, 18.2, 4.85, 0.6, 0.07, 0.07);
    // Steps up to the door, with a wayside cross beside them.
    for (let i = 0; i < 4; i++) box(g, 0xa9a293, 0, 0.12 + i * 0.16, 7.6 - i * 0.35, 4.4 - i * 0.3, 0.24, 1.4);
    box(g, 0x3d3a34, 3.6, 1.5, 7.4, 0.12, 3, 0.12);
    box(g, 0x3d3a34, 3.6, 2.4, 7.4, 1.1, 0.1, 0.1);
  } else if (kind === 'hall') {
    // Fire station with its hose tower and an aerial (home-to-grandmother-2.png).
    const wall = 0xead9bd,
      plinth = 0xc98c76;
    box(g, plinth, 0, 0.45, 0, 11.2, 0.9, 7.2);
    box(g, wall, 0, 2.05, 0, 11, 3.3, 7);
    hipRoof(g, 11.9, 7.9, 3.7, 2.6, 0xb0563c, 0.45);
    windowUnit(g, -3.4, 2.1, 3.56, 2.1, 1.0);
    windowUnit(g, 0.2, 2.1, 3.56, 1.1, 1.1);
    box(g, 0x5d4a3c, 2.9, 1.25, 3.56, 1.1, 2.3, 0.12);
    const tower = new Group();
    tower.position.set(4.6, 0, -1.2);
    box(tower, wall, 0, 4.9, 0, 2.9, 9.8, 2.9);
    box(tower, plinth, 0, 0.5, 0, 3, 1, 3);
    for (const y of [5.6, 8.3]) {
      box(tower, glassSurface(), -0.45, y, 1.47, 0.42, 1.1, 0.05);
      box(tower, glassSurface(), 0.45, y, 1.47, 0.42, 1.1, 0.05);
    }
    hipRoof(tower, 3.4, 3.4, 9.8, 1.3, 0xb0563c, 0.05);
    for (const x of [-0.25, 0.25]) rod(tower, 0xb6b8b4, [x, 10.6, -0.2], [x, 16.5, -0.2], 0.035);
    for (let y = 11; y < 16.5; y += 0.7) box(tower, 0xb6b8b4, 0, y, -0.2, 0.55, 0.035, 0.035);
    g.add(tower);
  } else if (kind === 'busstop') {
    // Bus shelter at the bend (home-to-grandmother-3.png).
    const blue = 0x2f5f9e,
      yellow = 0xe0b43c;
    box(g, 0x9c9a92, 0, 0.05, 0, 3.6, 0.1, 1.9);
    box(g, blue, 0, 1.2, -0.8, 3.3, 2.2, 0.1);
    for (const x of [-1.62, 1.62]) box(g, yellow, x, 1.2, -0.15, 0.1, 2.2, 1.4);
    box(g, blue, 0, 2.38, -0.2, 3.6, 0.14, 1.75);
    box(g, yellow, 0, 2.28, 0.66, 3.6, 0.12, 0.06);
    box(g, 0x8b6b48, 0, 0.5, -0.55, 2.6, 0.08, 0.4);
    // The notice board beside it.
    for (const x of [-3.4, -2.2]) box(g, 0x5e4d3e, x, 0.9, 0.2, 0.1, 1.8, 0.1);
    box(g, 0x584536, -2.8, 1.45, 0.2, 1.35, 0.85, 0.1);
    box(g, 0xf2e5bf, -2.8, 1.45, 0.26, 1.15, 0.65, 0.02);
    box(g, 0x76604a, -2.8, 1.98, 0.2, 1.55, 0.1, 0.4);
  } else if (kind === 'pavilion') {
    // The low shop with a glazed porch after the bend (home-to-grandmother-4.png).
    box(g, 0x8f8a80, 0, 0.3, 0, 12.6, 0.6, 7.2);
    box(g, 0xd9d2c2, 0, 1.9, -1.2, 12, 2.6, 4.6);
    box(g, 0xcfc6b4, 0, 3.32, 0, 12.8, 0.26, 7.6);
    if (winterArt) box(g, snowRoof, 0, 3.5, 0, 12.6, 0.12, 7.4);
    for (let i = 0; i < 7; i++) box(g, 0xb08a55, -6 + i * 2, 1.9, 3.4, 0.14, 2.6, 0.14);
    box(g, 0xc29a62, 0, 3.05, 3.4, 12.2, 0.2, 0.18);
    box(g, glassSurface(), 0, 1.95, 1.12, 11.4, 1.5, 0.05);
    box(g, 0xa53b32, -3.6, 2.6, 1.2, 1.2, 0.55, 0.08);
    box(g, 0x9aa09c, -5, 0.75, 3.9, 0.06, 0.9, 2.5);
  } else {
    // Cartoon villages paint each house a different bright colour.
    const wall = cartoonArt ? cartoonWalls[cartoonHouse++ % cartoonWalls.length] : facade;
    box(g, wall, 0, 1.81, 0, 7.6, 3.62, 5.85);
    hipRoof(g, 8.45, 6.4, 3.57, 2.25, cartoonArt ? cartoonRoofs[cartoonHouse % cartoonRoofs.length] : 0x746253);
    windowUnit(g, -2.1, 1.87, 2.94, 1.22, 1.1);
    windowUnit(g, 1.95, 1.87, 2.94, 1.22, 1.1);
    box(g, 0x6f5848, 0, 1.09, 2.99, 1.08, 2.14, 0.15);
  }
  g.traverse((object) => {
    if (object instanceof Mesh) object.receiveShadow = true;
  });
  return g;
}

export function fence(g: Group, width: number, z: number, kind: 'home' | 'wood') {
  if (kind === 'home') {
    for (let i = 0; i < 4; i++) {
      const x = -2.6 + i * 2.52;
      box(g, 0x98958a, x, 0.58, z, 0.35, 1.16, 0.39);
      if (i < 3) {
        box(g, 0x96948a, x + 1.26, 0.205, z, 2.26, 0.41, 0.29);
        for (let j = 0; j < 3; j++) box(g, 0x5c624d, x + 1.26, 0.5 + j * 0.19, z, 2.22, 0.077, 0.13);
      }
    }
    for (let j = 0; j < 4; j++) box(g, 0x4b7754, -width / 2 + 0.83, 0.25 + j * 0.195, z, 1.6, 0.085, 0.14);
  } else {
    for (let i = 0; i < 20; i++) {
      const x = -width / 2 + (i * width) / 19;
      if (x < -2.9 || x > -1.6)
        box(g, i % 3 === 0 ? 0x786856 : 0x8b7b68, x, 0.52 + (i % 3) * 0.023, z, 0.31, 1.06, 0.14);
    }
  }
}

const canopyGeometry = new SphereGeometry(1, 10, 7);

function winterTree(g: Group, height: number, width: number, seed: number, pine: boolean, lit: boolean) {
  const trunk = 0x4f4338;
  const snow = 0xf2f6fa;
  rod(g, trunk, [0, 0, 0], [0.09, height * 0.79, -0.08], width * 0.12, true);
  if (pine) {
    const greens = [0x3f7350, 0x467a52, 0x386a48];
    for (let i = 0; i < 4; i++) {
      const y = height * (0.42 + 0.14 * i);
      const radius = width * (1 - 0.18 * i);
      drum(g, greens[(i + seed) % greens.length], 0, y, 0, radius, height * 0.35, true);
      // Snow rests on the upper side of each tier.
      drum(g, snow, 0, y + height * 0.185, 0, radius * 0.69, height * 0.045, true);
      drum(g, snow, 0, y - height * 0.03, 0, radius * 0.9, height * 0.03, true);
    }
    oval(g, snow, 0, height * 1.0, 0, width * 0.2, height * 0.07, width * 0.2);
    if (lit) {
      const turns = 3.2;
      const bulbs = 34;
      for (let i = 0; i < bulbs; i++) {
        const t = i / bulbs;
        const angle = t * turns * Math.PI * 2 + seed;
        const y = height * (0.3 + t * 0.66);
        const radius = width * (1.02 - t * 0.78);
        bulb(g, i + seed, Math.cos(angle) * radius, y, Math.sin(angle) * radius, 0.07);
      }
    }
    return;
  }
  // Bare winter branches carry a little snow along their tops.
  for (let i = 0; i < 7; i++) {
    const angle = (i * Math.PI * 2) / 7 + seed * 0.4;
    const x = Math.cos(angle) * width * 0.75,
      z = Math.sin(angle) * width * 0.78;
    const y = height * (0.72 + ((i * 3) % 7) * 0.045);
    rod(g, trunk, [0, height * 0.4, 0], [x, y, z], width * 0.05, true);
    rod(g, trunk, [x * 0.6, height * 0.4 + (y - height * 0.4) * 0.6, z * 0.6], [x * 1.05, y + height * 0.14, z * 0.55], width * 0.025, true);
    rod(g, snow, [x * 0.35, height * 0.4 + (y - height * 0.4) * 0.35 + width * 0.04, z * 0.35], [x * 0.9, y + width * 0.04, z * 0.9], width * 0.035);
    if (lit) {
      for (let j = 1; j <= 4; j++) {
        bulb(g, i + j, (x * j) / 4.4, height * 0.4 + ((y - height * 0.4) * j) / 4.4 - 0.05, (z * j) / 4.4, 0.065);
      }
    }
  }
  oval(g, snow, 0, height * 0.41, 0, width * 0.13, width * 0.05, width * 0.13);
}

export function tree(height: number, width: number, seed: number, pine = false, lit = false) {
  const g = new Group();
  if (winterArt) {
    winterTree(g, height, width, seed, pine, lit);
    return g;
  }
  const trunk = 0x72604a;
  rod(g, trunk, [0, 0, 0], [0.09, height * 0.79, -0.08], width * 0.12, true);
  const hues = [0x476c45, 0x557c45, 0x678743, 0x527346, 0x627f4d, 0x3e6545];
  if (pine) {
    for (let i = 0; i < 4; i++) {
      drum(
        g,
        hues[(i + seed) % hues.length],
        0,
        height * (0.42 + 0.14 * i),
        0,
        width * (1 - 0.18 * i),
        height * 0.35,
        true,
      );
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const angle = (i * Math.PI * 2) / 7;
      const x = Math.cos(angle) * width * 0.59,
        z = Math.sin(angle) * width * 0.62;
      const y = height * (0.63 + ((i * 3) % 7) * 0.043);
      rod(g, trunk, [0, height * 0.4, 0], [x, y, z], width * 0.052, true);
      part(
        g,
        canopyGeometry,
        hues[(i + seed) % hues.length],
        x,
        y,
        z,
        width * (0.61 + (i % 2) * 0.08),
        height * 0.21,
        width * 0.63,
      );
    }
    part(
      g,
      canopyGeometry,
      hues[(seed + 2) % hues.length],
      0,
      height * 0.91,
      0,
      width * 0.67,
      height * 0.175,
      width * 0.69,
    );
  }
  return g;
}
