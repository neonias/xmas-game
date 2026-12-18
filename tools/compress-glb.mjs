// Shrinks a character or vehicle model for the release build: geometry and animation are packed with
// EXT_meshopt_compression and textures become WebP. Positions keep their full precision, because the
// game reads them (the sisters' egg-handoff growth is computed from them); normals, texture
// coordinates and skin weights are quantized finely enough not to show. Every node and bone is kept:
// the game finds bones and parts by name.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

export const TEXTURE_QUALITY = 90;
const VERSION = `meshopt-webp-${TEXTURE_QUALITY}-v1`;
const cacheDir = new URL('../node_modules/.cache/compress-glb/', import.meta.url);

async function compress(bytes) {
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const document = await io.readBinary(new Uint8Array(bytes));
  await document.transform(
    quantize({
      pattern: /^(NORMAL|TEXCOORD_\d+|WEIGHTS_\d+)$/,
      quantizeNormal: 10,
      quantizeTexcoord: 14,
      quantizeWeight: 16,
      cleanup: false,
    }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: TEXTURE_QUALITY }),
  );
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return Buffer.from(await io.writeBinary(document));
}

/** The compressed model, from the cache when the same file was compressed before. */
export async function compressGlb(bytes) {
  const key = createHash('sha256').update(VERSION).update(bytes).digest('hex');
  const cached = new URL(`${key}.glb`, cacheDir);
  try {
    return await readFile(cached);
  } catch {
    const result = await compress(bytes);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(cached, result);
    return result;
  }
}

// node tools/compress-glb.mjs in.glb out.glb — compress one model by hand, to inspect it.
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [input, output] = process.argv.slice(2);
  if (input && output) {
    const before = await readFile(input);
    const after = await compress(before);
    await writeFile(output, after);
    console.log(`${input}: ${(before.length / 1024) | 0} KiB → ${(after.length / 1024) | 0} KiB`);
  }
}
