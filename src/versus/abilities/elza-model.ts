import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { setToon } from '../../cartoon-art';
import { Driver } from '../../driver';
import { loadModel } from '../../packed-asset';

/**
 * Which model Mato turns into: 'elza' is the ice queen herself (assets/elza.glb), 'mato-elza' is Mato
 * in her dress and braid (assets/mato-elza.glb). Both have the drivers' skeleton and clips.
 */
export const ELZA_MODEL: 'elza' | 'mato-elza' = 'mato-elza';

// A glob, not plain imports: a model that is not there yet falls back to Mato instead of breaking the build.
const files = import.meta.glob<string>('../../../assets/{elza,elza-cartoon,mato-elza,mato-elza-cartoon,mato,mato-cartoon}.glb', {
  eager: true,
  query: '?url',
  import: 'default',
});
const file = (name: string) => files[`../../../assets/${name}.glb`];

/** The model's URL for the look, falling back to the plain model and then to Mato. */
function elzaUrl(cartoon: boolean) {
  const own = (cartoon && file(`${ELZA_MODEL}-cartoon`)) || file(ELZA_MODEL);
  if (own) return own;
  console.warn(`Model assets/${ELZA_MODEL}.glb chýba, Elzu zatiaľ hrá Mato.`);
  return (cartoon && file('mato-cartoon')) || file('mato');
}

let loader: GLTFLoader | undefined;
const assets = new Map<string, Promise<GLTF>>();
const ready = new Map<string, GLTF>();

/** Loads the Elza model once for the look; the race waits for it so the transformation is instant. */
export function preloadElza(cartoon: boolean): Promise<void> {
  const url = elzaUrl(cartoon);
  let pending = assets.get(url);
  if (!pending) {
    loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    pending = loadModel(loader, url).then(
      (gltf) => {
        ready.set(url, gltf);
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

/** A new Elza driver from the preloaded model, bareheaded, in the theme's look; null if it is not loaded. */
export function createElza(cartoon: boolean): Driver | null {
  const asset = ready.get(elzaUrl(cartoon));
  if (!asset) return null;
  // Any id but Janka's gives the ordinary helmet, which Elza never wears.
  const elza = new Driver(asset, 'mato');
  elza.name = 'Elza';
  // Her head, wig and braid use the photo face material, shown only without the helmet.
  elza.setHelmet(false);
  // The rucksack would poke through her cape.
  elza.setRucksack(false);
  if (cartoon) setToon(elza, true);
  return elza;
}

const costumes = new WeakMap<object, Driver>();

/** The Elza driver kept for one racer (keyed by anything of theirs, e.g. the rig), made on first use. */
export function elzaFor(owner: object, cartoon: boolean): Driver | null {
  let elza = costumes.get(owner);
  if (!elza) {
    elza = createElza(cartoon) ?? undefined;
    if (elza) costumes.set(owner, elza);
  }
  return elza ?? null;
}
