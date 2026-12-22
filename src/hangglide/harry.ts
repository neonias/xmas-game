import {
  AdditiveBlending,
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
    shadows(this);
  }

  update(dt: number) {
    this.mixer.update(dt);
  }
}

/** The Firebolt: a broom with no rider, glowing gold, with sparks behind it. Faces +z. */
export class Firebolt extends Group {
  private readonly sparks: Sprite[] = [];
  private time = 0;

  constructor(broom: Object3D) {
    super();
    this.add(broom);
    const material = glow();
    const halo = new Sprite(material);
    halo.scale.setScalar(3.2);
    halo.position.set(0, 0.2, 0.3);
    this.add(halo);
    for (let k = 0; k < 8; k++) {
      const spark = new Sprite(material);
      spark.scale.setScalar(0.5);
      this.add(spark);
      this.sparks.push(spark);
    }
    shadows(this);
  }

  update(dt: number) {
    this.time += dt;
    for (const [k, spark] of this.sparks.entries()) {
      const age = (this.time * 1.6 + k / this.sparks.length) % 1;
      spark.position.set(Math.sin(k * 2.3 + this.time * 7) * 0.3 * age, Math.cos(k * 1.7 + this.time * 5) * 0.3 * age, -0.8 - age * 3);
      spark.scale.setScalar(0.6 * (1 - age));
    }
  }
}

/** Loads Harry with his broom, and the Firebolt. */
export async function loadBrooms(): Promise<{ harry: BroomRider; firebolt: Firebolt }> {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [rider, broom] = await Promise.all([loadModel(loader, riderUrl), loadModel(loader, broomUrl)]);
  const harry = new BroomRider(clone(rider.scene), broom.scene.clone(true), rider.animations);
  const firebolt = new Firebolt(broom.scene.clone(true));
  return { harry, firebolt };
}
