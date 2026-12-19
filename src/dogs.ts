import { AnimationMixer, Mesh, type AnimationAction, type Object3D } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import elaUrl from '../assets/ela-alternative.glb?url';
import elaCartoonUrl from '../assets/ela-alternative-cartoon.glb?url';
import pennyUrl from '../assets/penny-alternative.glb?url';
import pennyCartoonUrl from '../assets/penny-alternative-cartoon.glb?url';
import rayaUrl from '../assets/raya-alternative.glb?url';
import rayaCartoonUrl from '../assets/raya-alternative-cartoon.glb?url';
import { setToon } from './cartoon-art';
import type { DriverId } from './driver-options';
import { loadModel } from './packed-asset';

/** Every dog is a loaded model; Raya's drawing in art.ts stays only as a stand-in until hers loads (or if it fails). */
export type DogId = 'raya' | 'ela' | 'penny';

/** Mato always brings Ela and Luky always brings Penny; everyone else rides with Raya. */
export function dogFor(driver: DriverId): DogId {
  if (driver === 'mato') return 'ela';
  if (driver === 'luky') return 'penny';
  return 'raya';
}

const urls: Record<DogId, { url: string; cartoon: string }> = {
  ela: { url: elaUrl, cartoon: elaCartoonUrl },
  penny: { url: pennyUrl, cartoon: pennyCartoonUrl },
  raya: { url: rayaUrl, cartoon: rayaCartoonUrl },
};

let loader: GLTFLoader | undefined;
const assets = new Map<string, Promise<GLTF>>();
const loaded = new Map<string, GLTF>();
const key = (id: DogId, cartoon: boolean) => (cartoon ? urls[id].cartoon : urls[id].url);

/** Loads a dog model once; later calls share it. */
export function preloadDog(id: DogId, cartoon: boolean): Promise<void> {
  const url = key(id, cartoon);
  let pending = assets.get(url);
  if (!pending) {
    loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    pending = loadModel(loader, url).then(
      (gltf) => {
        loaded.set(url, gltf);
        return gltf;
      },
      (error: unknown) => {
        assets.delete(url);
        throw error;
      },
    );
    assets.set(url, pending);
  }
  return pending.then(() => undefined);
}

/**
 * A loaded dog model that takes the same pose arguments as Raya's `dogPose`: `stance` 0 lies down (as in the
 * sidecar), 1 stands; `stride` runs, `leap` jumps and `bark` opens the mouth. Its paws rest at y = 0 and it faces +Z.
 */
export class ModelDog {
  readonly root: Object3D;
  private readonly mixer: AnimationMixer;
  private readonly actions: Record<'idle' | 'run' | 'lie', AnimationAction>;
  private readonly jaw?: Object3D;

  constructor(gltf: GLTF, cartoon: boolean) {
    this.root = clone(gltf.scene);
    this.root.traverse((node) => {
      if (node instanceof Mesh) {
        node.castShadow = true;
        node.frustumCulled = false;
      }
    });
    if (cartoon) setToon(this.root, true);
    this.mixer = new AnimationMixer(this.root);
    const clip = (name: string) => {
      const found = gltf.animations.find((animation) => animation.name === name);
      if (!found) throw new Error(`Dog model is missing the "${name}" clip`);
      const action = this.mixer.clipAction(found);
      action.play();
      action.setEffectiveWeight(0);
      return action;
    };
    this.actions = { idle: clip('Idle'), run: clip('Run'), lie: clip('Lie') };
    this.jaw = this.root.getObjectByName('Jaw');
    this.pose(0, 0);
  }

  pose(time: number, stance: number, bark = 0, stride = 0, leap = 0) {
    const run = Math.min(1, Math.max(stride, Math.sin(Math.min(1, Math.max(0, leap)) * Math.PI)));
    const weights = { lie: 1 - stance, idle: stance * (1 - run), run: stance * run };
    for (const [name, action] of Object.entries(this.actions) as [keyof typeof weights, AnimationAction][]) {
      action.setEffectiveWeight(weights[name]);
      action.time = time % action.getClip().duration;
    }
    this.mixer.update(0);
    if (this.jaw && bark > 0) this.jaw.rotation.x += bark * 0.45;
  }
}

/** A new copy of the dog, if its model has been loaded already. */
export function createDog(id: DogId, cartoon: boolean): ModelDog | null {
  const gltf = loaded.get(key(id, cartoon));
  return gltf ? new ModelDog(gltf, cartoon) : null;
}

/** Loads the dog if needed and gives a new copy of it. */
export async function loadDog(id: DogId, cartoon: boolean): Promise<ModelDog | null> {
  await preloadDog(id, cartoon);
  return createDog(id, cartoon);
}
