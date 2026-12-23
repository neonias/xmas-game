import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { box, drum, oval, rod, signMaterial } from '../art';

/** Art for the hill's obstacles (./hill-obstacles.ts): villagers, the hedge, the hump, flying snow, sled lamps. */

const castShadows = (group: Group) =>
  group.traverse((node) => {
    if (node instanceof Mesh) node.castShadow = true;
  });

/** A villager in winter clothes, `scale` 1 for a grown-up and about 0.62 for a child. Faces +Z; `arm` is the right arm's shoulder pivot. */
export function villager(coat: number, trousers: number, hat: number, scale = 1) {
  const group = new Group();
  const body = new Group();
  body.scale.setScalar(scale);
  group.add(body);
  const skin = 0xe9b896;
  oval(body, coat, 0, 1.1, 0, 0.23, 0.33, 0.17);
  oval(body, trousers, 0, 0.8, 0, 0.18, 0.11, 0.11);
  for (const side of [-1, 1]) {
    rod(body, trousers, [side * 0.09, 0.8, 0], [side * 0.1, 0.08, 0.01], 0.07, true);
    oval(body, 0x2a2622, side * 0.1, 0.06, 0.06, 0.07, 0.06, 0.12);
  }
  drum(body, 0xd8d2c8, 0, 1.43, 0, 0.08, 0.08);
  oval(body, skin, 0, 1.56, 0.01, 0.105, 0.125, 0.105);
  oval(body, 0xe48a80, 0, 1.53, 0.1, 0.025, 0.02, 0.015);
  for (const side of [-1, 1]) oval(body, 0x1d1d1d, side * 0.036, 1.59, 0.095, 0.012, 0.014, 0.01);
  // A knitted cap with a bobble.
  drum(body, hat, 0, 1.66, 0, 0.112, 0.09, true);
  oval(body, 0xf4f1ea, 0, 1.74, 0, 0.045, 0.045, 0.045);
  // Left arm down; the right arm hangs from a shoulder pivot.
  rod(body, coat, [-0.21, 1.3, 0], [-0.26, 0.92, 0.04], 0.06, true);
  oval(body, 0xb33a2e, -0.265, 0.88, 0.05, 0.045, 0.05, 0.045);
  const arm = new Group();
  arm.position.set(0.21, 1.3, 0);
  rod(arm, coat, [0, 0, 0], [0.04, -0.4, 0.04], 0.06, true);
  oval(arm, 0xb33a2e, 0.045, -0.44, 0.05, 0.045, 0.05, 0.045);
  body.add(arm);
  castShadows(group);
  return { group, arm, body };
}

/** A snow shovel, held at the top of the shaft (origin); the blade points down along -Y. */
export function shovel() {
  const group = new Group();
  rod(group, 0x8a6a45, [0, 0, 0], [0, -1.05, 0], 0.022);
  box(group, 0x1f1f22, 0, 0.02, 0, 0.16, 0.03, 0.03);
  const blade = box(group, 0xd64a2a, 0, -1.18, 0.05, 0.42, 0.3, 0.025);
  blade.rotation.x = 0.35;
  castShadows(group);
  return group;
}

/** A trimmed hedge with snow on top, `length` across the road (X), `depth` along it (Z), origin at the base centre. */
export function hedge(length: number, depth: number, seed: number) {
  const group = new Group();
  const green = [0x24452a, 0x2c5232, 0x1f3d25];
  box(group, green[0], 0, 0.6, 0, length, 1.2, depth);
  for (let i = 0; i < Math.max(2, Math.round(length / 0.45)); i++) {
    const x = -length / 2 + ((i + 0.5) * length) / Math.max(2, Math.round(length / 0.45));
    oval(group, green[(i + seed) % 3], x, 0.55 + ((i * 7 + seed) % 5) * 0.08, ((i % 2) - 0.5) * depth * 0.5, 0.3, 0.42, depth * 0.45);
  }
  box(group, 0xf2f5fa, 0, 1.23, 0, length + 0.05, 0.08, depth + 0.05);
  for (let i = 0; i < Math.max(2, Math.round(length / 0.6)); i++) {
    const x = -length / 2 + ((i + 0.5) * length) / Math.max(2, Math.round(length / 0.6));
    oval(group, 0xf6f8fc, x, 1.27, 0, 0.32, 0.09, depth * 0.48);
  }
  castShadows(group);
  return group;
}

/** Broken twigs around a hole in a hedge, `width` wide. */
export function hedgeHole(width: number, depth: number) {
  const group = new Group();
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1;
    const y = 0.15 + (i % 4) * 0.22;
    rod(group, 0x4a3524, [side * width * 0.5, y, (i % 3) * 0.2 - 0.2], [side * width * 0.28, y + 0.12, (i % 3) * 0.2 - 0.15], 0.018);
  }
  for (const side of [-1, 1]) oval(group, 0x2c5232, side * width * 0.48, 0.65, 0, 0.12, 0.6, depth * 0.48);
  // The arch above the hole, still holding its snow.
  box(group, 0x24452a, 0, 1.05, 0, width, 0.3, depth);
  box(group, 0xf2f5fa, 0, 1.23, 0, width + 0.05, 0.08, depth + 0.05);
  castShadows(group);
  return group;
}

const snowMaterial = new MeshStandardMaterial({ color: 0xf3f6fb, roughness: 0.95 });

/** A smooth hump of packed snow across the road: `halfWidth` across, `halfLength` along, `height` high. */
export function snowHump(halfWidth: number, halfLength: number, height: number) {
  const group = new Group();
  oval(group, snowMaterial, 0, 0, 0, halfWidth, height, halfLength);
  // A few ski tracks over the top.
  for (const x of [-0.6, 0.55]) {
    const track = box(group, 0xd8e1ec, x * halfWidth * 0.6, height - 0.005, 0, 0.12, 0.012, halfLength * 1.2);
    track.rotation.x = 0;
  }
  group.traverse((node) => {
    if (node instanceof Mesh) node.receiveShadow = true;
  });
  return group;
}

/** A small mogul on the bumpy short way at the fork. */
export function mogul(seed: number) {
  const group = new Group();
  oval(group, snowMaterial, 0, 0, 0, 0.75 + (seed % 3) * 0.12, 0.26, 0.55);
  group.traverse((node) => {
    if (node instanceof Mesh) node.receiveShadow = true;
  });
  return group;
}

/** A crooked wooden signpost with two boards; faces +Z, `left` on the board seen on the left from in front (−X). */
export function forkSign(left: string, right: string) {
  const group = new Group();
  rod(group, 0x6b4a2f, [0, 0, 0], [0.02, 2.1, 0], 0.05);
  oval(group, 0xf3f6fb, 0.02, 2.14, 0, 0.08, 0.05, 0.08);
  const boards: [string, number, number][] = [
    [left, -1, 1.75],
    [right, 1, 1.35],
  ];
  for (const [text, side, y] of boards) {
    const board = new Mesh(new PlaneGeometry(1.25, 0.32), signMaterial(text, { background: '#efe4c8', border: true }));
    board.position.set(side * 0.66, y, 0.06);
    board.rotation.z = side * 0.04;
    group.add(board);
    const back = board.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.06;
    group.add(back);
    box(group, 0xf3f6fb, side * 0.66, y + 0.18, 0, 1.25, 0.04, 0.12);
  }
  castShadows(group);
  return group;
}

/** The trodden remains of a snowman: a lump of snow with its hat and carrot. */
export function snowmanRemains(seed: number) {
  const group = new Group();
  oval(group, snowMaterial, 0, 0.12, 0, 0.7, 0.18, 0.6);
  oval(group, snowMaterial, 0.35, 0.1, -0.3, 0.3, 0.14, 0.28);
  const hat = drum(group, seed % 2 ? 0x18181c : 0x8a8d90, -0.3, 0.22, 0.25, 0.17, 0.26, true);
  hat.rotation.z = 1.3;
  rod(group, 0xe9772a, [0.25, 0.2, 0.35], [0.5, 0.17, 0.45], 0.035, true);
  return group;
}

function glowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.3, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

let glow: CanvasTexture | null = null;

/** A lamp's glow that shows through fog (the sleds' lights in the blizzard). */
export function lampGlow(color: number, size: number) {
  glow ??= glowTexture();
  const sprite = new Sprite(
    new SpriteMaterial({ map: glow, color: new Color(color), fog: false, transparent: true, depthWrite: false, blending: AdditiveBlending }),
  );
  sprite.scale.setScalar(size);
  return sprite;
}

type Flake = { position: Vector3; velocity: Vector3; life: number; total: number; size: number };

/** Flying lumps of snow (a smashed snowman, the neighbour's shovel, a belly-sliding hippo), all in one instanced mesh. */
export class SnowPuffs {
  readonly mesh: InstancedMesh;
  private readonly flakes: Flake[] = [];
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();

  constructor(private readonly capacity = 260) {
    this.mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), snowMaterial, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** `count` lumps from `origin`, flying off with `velocity` give or take `spread`. */
  burst(origin: Vector3, velocity: Vector3, count: number, spread: number, size = 0.08, life = 1.1) {
    for (let i = 0; i < count && this.flakes.length < this.capacity; i++) {
      const v = velocity.clone().add(new Vector3((Math.random() - 0.5) * spread, Math.random() * spread * 0.6, (Math.random() - 0.5) * spread));
      const total = life * (0.6 + Math.random() * 0.6);
      this.flakes.push({ position: origin.clone(), velocity: v, life: total, total, size: size * (0.5 + Math.random()) });
    }
  }

  update(dt: number) {
    let n = 0;
    for (let i = this.flakes.length - 1; i >= 0; i--) {
      const flake = this.flakes[i];
      flake.life -= dt;
      if (flake.life <= 0) {
        this.flakes.splice(i, 1);
        continue;
      }
      flake.velocity.y -= 9 * dt;
      flake.velocity.multiplyScalar(Math.exp(-1.2 * dt));
      flake.position.addScaledVector(flake.velocity, dt);
      const s = flake.size * Math.min(1, (flake.life / flake.total) * 2.5);
      this.matrix.compose(flake.position, this.rotation, this.scale.setScalar(s));
      this.mesh.setMatrixAt(n++, this.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.removeFromParent();
  }
}
