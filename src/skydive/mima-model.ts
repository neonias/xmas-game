import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Driver } from '../driver';
import { drivers } from '../driver-options';
import { loadModel } from '../packed-asset';

let loader: GLTFLoader | undefined;

/**
 * A new model of Mima: the sister's driver model (assets/other-sister-alternative.glb, made by
 * tools/build-other-sister.mjs --mima), loaded on its own because in the skydive she is Mima.
 */
export async function createMima(cartoon: boolean) {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { url, cartoon: cartoonUrl } = drivers.mirka;
  const asset = await loadModel(loader, (cartoon && cartoonUrl) || url);
  // Any id but Janka's: the ordinary helmet, which she does not wear here.
  const mima = new Driver(asset, 'mirka');
  mima.name = 'Mima';
  return mima;
}
