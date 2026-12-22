import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Driver } from '../driver';
import { loadModel } from '../packed-asset';

// A glob, not plain imports: if Mima's model is missing, Mirka stands in instead of breaking the build.
const files = import.meta.glob<string>(
  '../../assets/{other-sister-alternative,other-sister-alternative-cartoon,other-sister,other-sister-cartoon}.glb',
  {
    eager: true,
    query: '?url',
    import: 'default',
  },
);
const file = (name: string) => files[`../../assets/${name}.glb`];

/**
 * Mima's model: other-sister-alternative (tools/build-other-sister.mjs --mima, her face from the reference
 * sheet), else Mirka.
 */
function mimaUrl(cartoon: boolean) {
  const own =
    (cartoon && file('other-sister-alternative-cartoon')) ||
    file('other-sister-alternative');
  if (own) return own;
  console.warn('Model assets/other-sister-alternative.glb chýba, Mimu zatiaľ hrá Mirka.');
  return (cartoon && file('other-sister-cartoon')) || file('other-sister');
}

let loader: GLTFLoader | undefined;

/**
 * A new model of Mima (see `mimaUrl`). She is only in the skydive, so she
 * is not one of the story's drivers; she has their skeleton and clips, so the same poses work.
 */
export async function createMima(cartoon: boolean) {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const asset = await loadModel(loader, mimaUrl(cartoon));
  // Any id but Janka's: the ordinary helmet, which she does not wear here.
  const mima = new Driver(asset, 'mirka');
  mima.name = 'Mima';
  return mima;
}
