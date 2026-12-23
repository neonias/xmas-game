import {
  AdditiveBlending,
  BoxGeometry,
  DoubleSide,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  AnimationMixer,
  CanvasTexture,
  Group,
  Mesh,
  type Object3D,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import riderUrl from '../../assets/broom-rider.glb?url';
import broomUrl from '../../assets/flying-broom.glb?url';
import { loadModel } from '../packed-asset';

let loader: GLTFLoader | undefined;

/** A soft golden glow. */
export function glow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 244, 190, 1)');
  gradient.addColorStop(0.3, 'rgba(255, 200, 80, 0.7)');
  gradient.addColorStop(1, 'rgba(255, 160, 40, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return new SpriteMaterial({ map: texture, blending: AdditiveBlending, depthWrite: false, transparent: true });
}

function shadows(object: Object3D) {
  object.traverse((part) => {
    if (part instanceof Mesh) {
      part.castShadow = true;
      part.frustumCulled = false;
    }
  });
}

/** Harry on his broom: the rider's hips on the broom's seat. Faces +z. */
export class BroomRider extends Group {
  private readonly mixer: AnimationMixer;

  constructor(rider: Object3D, broom: Object3D, clips: import('three').AnimationClip[]) {
    super();
    this.add(broom);
    this.add(rider);
    broom.updateMatrixWorld(true);
    rider.updateMatrixWorld(true);
    const seat = broom.getObjectByName('Seat')?.getWorldPosition(new Vector3()) ?? new Vector3(0, 0.3, 0);
    const hips = rider.getObjectByName('Hips')?.getWorldPosition(new Vector3()) ?? new Vector3();
    rider.position.add(seat.sub(hips)).add(new Vector3(0, 0.05, 0));
    this.mixer = new AnimationMixer(rider);
    const ride = clips.find((clip) => clip.name === 'Ride') ?? clips[0];
    if (ride) this.mixer.clipAction(ride).play();
    // A little larger than life, so he is easy to see waiting at his branch.
    this.scale.setScalar(1.6);
    shadows(this);
  }

  update(dt: number) {
    this.mixer.update(dt);
  }
}

/** A golden wing: a long curved blade with ribs across it, from the root (origin) out along +x. */
function wing(side: number, material: MeshStandardMaterial) {
  const shape = new Shape();
  // The leading edge curves up and out, the trailing edge comes back in a long sweep to a point.
  shape.moveTo(0, -0.08);
  shape.bezierCurveTo(0.35, 0.18, 0.9, 0.32, 1.45, 0.2);
  shape.bezierCurveTo(1.25, 0.08, 0.8, -0.12, 0, -0.16);
  const blade = new Mesh(new ShapeGeometry(shape, 12), material);
  const g = new Group();
  g.add(blade);
  // Ribs across the blade, from one edge to the other, a little inside them.
  const outline = shape.getPoints(16);
  const half = Math.floor(outline.length / 2);
  const edgeAt = (points: { x: number; y: number }[], x: number) => {
    for (let k = 0; k < points.length - 1; k++) {
      const a = points[k],
        b = points[k + 1];
      if ((a.x - x) * (b.x - x) <= 0 && a.x !== b.x) return a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
    }
    return null;
  };
  for (let k = 1; k < 14; k++) {
    const x = k * 0.1;
    const top = edgeAt(outline.slice(0, half + 1), x);
    const bottom = edgeAt(outline.slice(half), x);
    if (top === null || bottom === null || Math.abs(top - bottom) < 0.05) continue;
    const length = Math.abs(top - bottom) * 0.85;
    const rib = new Mesh(new BoxGeometry(0.014, length, 0.014), material);
    rib.position.set(x, (top + bottom) / 2, 0.006);
    g.add(rib);
  }
  g.scale.set(side, 1, 1);
  // Flat, edge on to the flight, swept back a little.
  g.rotation.x = -Math.PI / 2;
  return g;
}

/**
 * Ohnivá strela, the golden ball the players chase: a little gold sphere with grooves, two thin ribbed
 * wings that flutter fast, a glow and sparks. Faces +z.
 */
export class Snitch extends Group {
  private readonly sparks: Sprite[] = [];
  private readonly wings: Group[] = [];
  private time = 0;

  constructor() {
    super();
    // Not fully metal: without reflections around, metal would look brown.
    const gold = new MeshStandardMaterial({ color: 0xffcf3a, metalness: 0.35, roughness: 0.3, emissive: 0x8a6200, emissiveIntensity: 0.7, side: DoubleSide });
    const dark = new MeshStandardMaterial({ color: 0xc8901a, metalness: 0.35, roughness: 0.4, emissive: 0x4a3000, emissiveIntensity: 0.6 });
    const ball = new Mesh(new SphereGeometry(0.38, 28, 20), gold);
    this.add(ball);
    // The grooves that wind round it.
    for (const [tilt, turn] of [[0.5, 0], [-0.5, 0], [Math.PI / 2, 0.9]] as const) {
      const groove = new Mesh(new TorusGeometry(0.385, 0.018, 6, 40), dark);
      groove.rotation.set(tilt, turn, 0);
      this.add(groove);
    }
    for (const side of [-1, 1]) {
      const pivot = new Group();
      pivot.position.set(side * 0.3, 0.12, -0.05);
      pivot.rotation.y = side * 0.35;
      pivot.add(wing(side, gold));
      this.add(pivot);
      this.wings.push(pivot);
    }
    const material = glow();
    const halo = new Sprite(material);
    halo.scale.setScalar(2.6);
    this.add(halo);
    for (let k = 0; k < 8; k++) {
      const spark = new Sprite(material);
      spark.scale.setScalar(0.4);
      this.add(spark);
      this.sparks.push(spark);
    }
    this.scale.setScalar(1.3);
    shadows(this);
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    // The wings beat so fast they blur.
    for (const [k, pivot] of this.wings.entries()) pivot.rotation.z = (k ? -1 : 1) * Math.sin(t * 38) * 0.7;
    this.children[0].rotation.y = t * 1.5;
    for (const [k, spark] of this.sparks.entries()) {
      const age = (t * 1.6 + k / this.sparks.length) % 1;
      spark.position.set(Math.sin(k * 2.3 + t * 7) * 0.3 * age, Math.cos(k * 1.7 + t * 5) * 0.3 * age, -0.5 - age * 2.2);
      spark.scale.setScalar(0.45 * (1 - age));
    }
  }
}

/** Loads Harry with his broom, and makes the golden ball. */
export async function loadBrooms(): Promise<{ harry: BroomRider; firebolt: Snitch }> {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [rider, broom] = await Promise.all([loadModel(loader, riderUrl), loadModel(loader, broomUrl)]);
  const harry = new BroomRider(clone(rider.scene), broom.scene.clone(true), rider.animations);
  const firebolt = new Snitch();
  return { harry, firebolt };
}
