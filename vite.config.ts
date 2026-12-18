import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error The compressor is a plain script for Node.
import { compressGlb } from './tools/compress-glb.mjs';

const ASSETS_DIR = 'game-assets';
const PACKED_TYPES: Record<string, string> = { '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const PACKED_PREFIX = '\0packed-asset:';

/**
 * Release builds put every model and song in its own script, game-assets/<name>-<hash>.js, instead of
 * inlining it into the game script: no file grows past a few megabytes, and the page still runs from
 * file://, where scripts load but fetches of local files do not. The import gives
 * `packed:<script>#<type>`; src/packed-asset.ts loads the script and hands out a blob URL.
 */
function packedAssets(): Plugin {
  return {
    name: 'packed-assets',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer) {
      const [path] = source.split('?');
      if (!(extname(path) in PACKED_TYPES)) return null;
      const resolved = await this.resolve(path, importer, { skipSelf: true });
      return resolved ? PACKED_PREFIX + resolved.id : null;
    },
    async load(id) {
      if (!id.startsWith(PACKED_PREFIX)) return null;
      const file = id.slice(PACKED_PREFIX.length);
      const extension = extname(file);
      const original = await readFile(file);
      // Models are compressed on the way (see tools/compress-glb.mjs); the originals stay as they are.
      const bytes = extension === '.glb' ? await compressGlb(original) : original;
      const hash = createHash('sha256').update(bytes).digest('base64url').slice(0, 8);
      const script = `${ASSETS_DIR}/${basename(file, extension)}${extension.replace('.', '_')}-${hash}.js`;
      this.emitFile({
        type: 'asset',
        fileName: script,
        source: `(self.__packed||(self.__packed={}))[${JSON.stringify(script)}]=${JSON.stringify(bytes.toString('base64'))};\n`,
      });
      return `export default ${JSON.stringify(`packed:${script}#${PACKED_TYPES[extension]}`)};`;
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('./app', import.meta.url)),
  base: './',
  plugins: [packedAssets()],
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
    assetsDir: ASSETS_DIR,
    // The exported page also runs from file://, where module and asset fetches
    // across local files are blocked. The development server still uses modules.
    // Models and music are split into their own scripts by packedAssets above.
    modulePreload: false,
    assetsInlineLimit: () => true,
    rollupOptions: {
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
});
