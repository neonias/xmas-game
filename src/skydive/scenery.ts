import {
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { drum, oval, rod } from '../art';
import { homePlacement, realVillage } from '../houses/standalone-village';
import { sky } from '../world';

/** Metres shown on the altimeter for one world unit of height: the jump starts at 4 000 m. */
export const ALTITUDE_SCALE = 4000 / 1400;
export const EXIT_HEIGHT = 1400;
export const TARGET_RADIUS = 14;
const GROUND_SIZE = 9000;
const MEADOW_SIZE = 1000;

/**
 * The jump lands in the real Dolné Otrokovce (src/houses/standalone-village.ts): the village is built in the
 * story's metres on flat ground and moved so that the target is the origin here. The target lies in the garden
 * behind our home (no. 130): the front yard is a strip between the house and the street fence, far too small
 * for a target this size.
 */
const HOME = homePlacement();
/** Our home's facing (+z of the house, towards the street) and its side, in the village's coordinates. */
const FRONT = new Vector3(Math.sin(HOME.yaw), 0, Math.cos(HOME.yaw));
const SIDE = new Vector3(FRONT.z, 0, -FRONT.x);
/** Where the target lies in the village: 22 m behind the middle of the house, clear of buildings and roads. */
const TARGET_SPOT = HOME.position.clone().setY(0).addScaledVector(FRONT, -22).addScaledVector(SIDE, 1);
/** A point of the village (x east, z south, story metres) in the jump's world. */
function fromVillage(at: Vector3) {
  return new Vector3(at.x - TARGET_SPOT.x, 0, at.z - TARGET_SPOT.z);
}
/** Where the haystack stands: in the garden beside the target, further from the street. */
export const HAYSTACK = fromVillage(TARGET_SPOT.clone().addScaledVector(FRONT, -6).addScaledVector(SIDE, -19));
/** The wind sock, at the target's edge on the house's side. */
const WINDSOCK = fromVillage(TARGET_SPOT.clone().addScaledVector(FRONT, 6).addScaledVector(SIDE, TARGET_RADIUS + 3));
/** How far round the village is built; beyond it the patchwork landscape. */
const VILLAGE_RADIUS = 420;

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** A patchwork of fields, forests, villages, roads and a river, seen from far above. */
function landTexture() {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rnd = random(7);
  ctx.fillStyle = '#6f8f4e';
  ctx.fillRect(0, 0, size, size);
  const fields = ['#7c9b52', '#93a85a', '#b9ad62', '#a48a58', '#6c8a45', '#8fa463', '#c7b977', '#5f7f43', '#9a7d4f'];
  // Fields in rotated strips, like a real landscape.
  for (let block = 0; block < 90; block++) {
    const cx = rnd() * size,
      cy = rnd() * size;
    const angle = (rnd() - 0.5) * 0.9;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const strips = 3 + Math.floor(rnd() * 6);
    const w = 18 + rnd() * 50;
    const h = 60 + rnd() * 140;
    for (let s = 0; s < strips; s++) {
      ctx.fillStyle = fields[Math.floor(rnd() * fields.length)];
      ctx.fillRect(s * w - (strips * w) / 2, -h / 2, w - 1.5, h);
    }
    ctx.restore();
  }
  // Forests: dark green blobs.
  for (let f = 0; f < 70; f++) {
    const cx = rnd() * size,
      cy = rnd() * size;
    const r = 12 + rnd() * 50;
    for (let k = 0; k < 14; k++) {
      ctx.fillStyle = k % 3 ? '#3c5a32' : '#2f4b2a';
      ctx.beginPath();
      ctx.arc(cx + (rnd() - 0.5) * r * 1.6, cy + (rnd() - 0.5) * r * 1.6, r * (0.35 + rnd() * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // A river.
  ctx.strokeStyle = '#4b7f93';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-20, size * 0.72);
  for (let x = 0; x <= size + 40; x += 64) ctx.lineTo(x, size * 0.72 + Math.sin(x / 170) * 70 + Math.sin(x / 61) * 14);
  ctx.stroke();
  // Roads.
  ctx.strokeStyle = '#d8d2b8';
  ctx.lineWidth = 2.5;
  for (let r = 0; r < 9; r++) {
    ctx.beginPath();
    let x = rnd() * size,
      y = 0;
    ctx.moveTo(x, y);
    const drift = (rnd() - 0.5) * 2;
    while (y < size) {
      y += 40;
      x += drift * 20 + (rnd() - 0.5) * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Villages: red roofs and grey ones around a road.
  for (let v = 0; v < 18; v++) {
    const cx = rnd() * size,
      cy = rnd() * size;
    for (let k = 0; k < 40; k++) {
      ctx.fillStyle = rnd() < 0.65 ? '#b5523f' : '#7d7b78';
      const x = cx + (rnd() - 0.5) * 60,
        y = cy + (rnd() - 0.5) * 60;
      ctx.fillRect(x, y, 3 + rnd() * 3, 3 + rnd() * 3);
    }
  }
  // The meadow with the target, in the middle.
  ctx.fillStyle = '#7ea154';
  const meadow = (MEADOW_SIZE / GROUND_SIZE) * size;
  ctx.fillRect(size / 2 - meadow / 2, size / 2 - meadow / 2, meadow, meadow);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function grassTexture(across: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7ea154';
  ctx.fillRect(0, 0, size, size);
  const rnd = random(3);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = ['#759a4c', '#88ab5c', '#6f9146', '#93b466'][i % 4];
    ctx.fillRect(rnd() * size, rnd() * size, 2, 3);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(across / 6, across / 6);
  texture.anisotropy = 8;
  return texture;
}

/** White and red rings with a cross in the middle. */
function targetTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  for (const [r, color] of [
    [1, '#f4f1e8'],
    [0.8, '#d9443a'],
    [0.6, '#f4f1e8'],
    [0.4, '#d9443a'],
    [0.2, '#f4f1e8'],
  ] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(c, c, r * c, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#d9443a';
  ctx.fillRect(c - 8, c - 60, 16, 120);
  ctx.fillRect(c - 60, c - 8, 120, 16);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A big loose pile of hay, soft enough to fall into. */
export function haystack() {
  const pile = new Group();
  const straw = new MeshStandardMaterial({ color: 0xd8b55c, roughness: 1 });
  const dark = new MeshStandardMaterial({ color: 0xb99245, roughness: 1 });
  const cone = new Mesh(new ConeGeometry(4.2, 4.6, 18), straw);
  cone.position.y = 2;
  pile.add(cone);
  const rnd = random(11);
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 1.2 + rnd() * 3;
    const y = 0.4 + rnd() * (4 - r);
    oval(pile, rnd() < 0.3 ? dark : straw, Math.cos(a) * r, Math.max(0.5, y), Math.sin(a) * r, 1.2, 0.8, 1.2);
  }
  // Loose stalks sticking out.
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2;
    const y = 0.5 + rnd() * 3.5;
    const r = 4.2 * (1 - y / 4.6) + 0.2;
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    rod(pile, 0xe8cd7a, [x, y, z], [x * 1.18, y + 0.25, z * 1.18], 0.02);
  }
  pile.traverse((part) => {
    if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
  });
  return pile;
}

/** A pole with a striped wind sock. */
function windsock() {
  const g = new Group();
  drum(g, 0xdddddd, 0, 2.5, 0, 0.05, 5);
  const sock = new Group();
  sock.position.set(0, 4.8, 0);
  for (let i = 0; i < 4; i++) {
    const ring = drum(sock, i % 2 ? 0xf4f1e8 : 0xe0632f, 0, 0, 0.25 + i * 0.4, 0.26 - i * 0.03, 0.4, true);
    ring.rotation.x = Math.PI / 2;
  }
  g.add(sock);
  return g;
}

/**
 * Everything below and around the jumpers: the landscape, the meadow with the target and the haystack,
 * clouds, sky and sun.
 */
export class SkydiveScenery {
  readonly scene = new Scene();
  readonly sun = new DirectionalLight(0xfff0d0, 2.6);
  private readonly sky = sky();
  private readonly clouds: InstancedMesh;
  /** Cloud puffs as [x, y, z, radius], to fog the view when a camera is inside one. */
  readonly puffs: [number, number, number, number][] = [];
  readonly hay = haystack();

  constructor() {
    const haze = new Color(0xb9cfd2);
    this.scene.background = haze;
    this.scene.fog = new Fog(haze, 900, 5200);
    this.scene.add(this.sky);
    this.scene.add(new HemisphereLight(0xcfe4f2, 0x6d7a52, 1.9));
    this.sun.position.set(-60, 120, 40);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 300 });
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);

    const land = new Mesh(
      new PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
      new MeshStandardMaterial({ map: landTexture(), roughness: 1 }),
    );
    land.rotation.x = -Math.PI / 2;
    land.position.y = -0.05;
    this.scene.add(land);

    const meadow = new Mesh(
      new PlaneGeometry(MEADOW_SIZE, MEADOW_SIZE),
      new MeshStandardMaterial({ map: grassTexture(MEADOW_SIZE), roughness: 1 }),
    );
    meadow.rotation.x = -Math.PI / 2;
    meadow.receiveShadow = true;
    this.scene.add(meadow);

    const target = new Mesh(
      new CircleGeometry(TARGET_RADIUS, 48),
      new MeshStandardMaterial({ map: targetTexture(), roughness: 0.9 }),
    );
    target.rotation.x = -Math.PI / 2;
    target.position.y = 0.03;
    target.receiveShadow = true;
    this.scene.add(target);

    const sock = windsock();
    sock.position.copy(WINDSOCK);
    this.scene.add(sock);

    this.hay.position.copy(HAYSTACK);
    this.scene.add(this.hay);

    this.addVillage();
    this.clouds = this.makeClouds();
    this.scene.add(this.clouds);
  }

  /** The real village round our home: houses, roads and trees; the neighbours' gardens catch bad landings. */
  private addVillage() {
    // No trees on the target, on the haystack or by the wind sock.
    const clear = [
      [0, 0, TARGET_RADIUS + 1.5],
      [HAYSTACK.x, HAYSTACK.z, 7],
      [WINDSOCK.x, WINDSOCK.z, 2],
    ];
    const village = realVillage({
      center: [TARGET_SPOT.x, TARGET_SPOT.z],
      radius: VILLAGE_RADIUS,
      detailRadius: 130,
      // Flat, as the meadow under it: the real slopes are a few metres, too little to see from up here.
      ground: () => 0,
      keep: (x, z, size) =>
        clear.every(([cx, cz, r]) => Math.hypot(x - TARGET_SPOT.x - cx, z - TARGET_SPOT.z - cz) > r + size),
    });
    village.group.position.set(-TARGET_SPOT.x, 0, -TARGET_SPOT.z);
    village.group.traverse((part) => {
      if (part instanceof Mesh) part.receiveShadow = true;
    });
    this.scene.add(village.group);
  }

  private makeClouds() {
    const rnd = random(23);
    const groups: [number, number, number][] = [];
    for (let i = 0; i < 70; i++) {
      groups.push([(rnd() - 0.5) * 3400, 520 + rnd() * 520, (rnd() - 0.5) * 3400]);
    }
    // A cloud bank right in the jumpers' way, so they fall through one.
    groups.push([-230, 930, 60], [-160, 760, 20], [-60, 560, -10]);
    const puffsPerCloud = 9;
    const mesh = new InstancedMesh(
      new SphereGeometry(1, 14, 10),
      new MeshLambertMaterial({ color: 0xffffff, emissive: 0x9aa4ad, transparent: true, opacity: 0.93 }),
      groups.length * puffsPerCloud,
    );
    const dummy = new Object3D();
    let n = 0;
    for (const [cx, cy, cz] of groups) {
      const size = 28 + rnd() * 34;
      for (let k = 0; k < puffsPerCloud; k++) {
        const r = size * (0.45 + rnd() * 0.5);
        const x = cx + (rnd() - 0.5) * size * 2.4,
          y = cy + (rnd() - 0.3) * size * 0.5,
          z = cz + (rnd() - 0.5) * size * 1.6;
        dummy.position.set(x, y, z);
        dummy.scale.set(r * 1.3, r * 0.62, r);
        dummy.updateMatrix();
        mesh.setMatrixAt(n++, dummy.matrix);
        this.puffs.push([x, y, z, r]);
      }
    }
    mesh.frustumCulled = false;
    return mesh;
  }

  /** How deep `point` is inside a cloud: 0 outside, up to 1 in the middle. */
  cloudiness(point: Vector3) {
    let most = 0;
    for (const [x, y, z, r] of this.puffs) {
      const dx = (point.x - x) / (r * 1.3),
        dy = (point.y - y) / (r * 0.62),
        dz = (point.z - z) / r;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1) most = Math.max(most, 1 - d);
    }
    return Math.min(1, most * 2.2);
  }

  /** Before drawing a view: the sky follows the camera, the sun's shadow follows what it looks at. */
  prepare(camera: Vector3, focus: Vector3) {
    this.sky.position.copy(camera);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).add(new Vector3(-40, 90, 30));
  }
}
