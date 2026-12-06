import { cp, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const build = new URL('dist/', root);
const builtAssets = new URL('game-assets/', build);
const siteAssets = new URL('game-assets/', root);
const assets = new Set(await readdir(builtAssets));
const builtIndex = new URL('index.html', build);
const html = await readFile(builtIndex, 'utf8');
const entry = /<script type="module" crossorigin src="(\.\/game-assets\/[^"]+\.js)"><\/script>/;
if (!entry.test(html)) throw new Error('The build did not produce the expected game entry script.');
const localHtml = html.replace(entry, '<script defer src="$1"></script>');

await mkdir(siteAssets, { recursive: true });
await cp(builtAssets, siteAssets, { recursive: true });
await writeFile(builtIndex, localHtml);
await writeFile(new URL('index.html', root), localHtml);

for (const file of await readdir(siteAssets)) {
  // Retire only Vite's fingerprinted files in the release asset directory.
  if (!assets.has(file) && /^.+-[\w-]{8}\.(?:js|css|glb|mp3|ogg|webp|png)$/.test(file)) {
    await unlink(new URL(file, siteAssets));
  }
}
