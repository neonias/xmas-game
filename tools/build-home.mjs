import { writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// Resolve extensionless TypeScript imports the same way as the game build.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './lights' && context.parentURL === new URL('../src/home.ts', import.meta.url).href) {
      return nextResolve('./lights.ts', context);
    }
    return nextResolve(specifier, context);
  },
});
const { detailedHome } = await import('../src/home.ts');
hooks.deregister();

globalThis.FileReader ??= class FileReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const winter = process.argv.includes('--winter');
const home = detailedHome(winter, false);
const glb = await new GLTFExporter().parseAsync(home, { binary: true });
const output = new URL(winter ? '../assets/home-winter.glb' : '../assets/home.glb', import.meta.url);
await writeFile(output, Buffer.from(glb));
console.log(`Wrote ${output.pathname} (${Math.round(glb.byteLength / 1024)} KiB)`);
