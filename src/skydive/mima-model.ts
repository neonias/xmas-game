import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Driver } from '../driver';
import { loadModel } from '../packed-asset';

// A glob, not plain imports: if Mima's model is missing, Mirka stands in instead of breaking the build.
const files = import.meta.glob<string>('../../assets/{mima,mima-cartoon,other-sister,other-sister-cartoon}.glb', {
  eager: true,
  query: '?url',
  import: 'default',
});
const file = (name: string) => files[`../../assets/${name}.glb`];

function mimaUrl(cartoon: boolean) {
  const own = (cartoon && file('mima-cartoon')) || file('mima');
  if (own) return own;
  console.warn('Model assets/mima.glb chýba, Mimu zatiaľ hrá Mirka.');
  return (cartoon && file('other-sister-cartoon')) || file('other-sister');
}

let loader: GLTFLoader | undefined;

/**
 * A new model of Mima (assets/mima.glb, made by tools/build-mima.mjs). She is only in the skydive, so she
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
