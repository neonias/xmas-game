// Lists the described houses whose fences or garden props had to be fixed to keep off the game's roads and
// out of other buildings, in both levels (the egg route and the race circuit).
// Usage: node tools/houses/check-fences.mjs
import { build } from 'esbuild';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = await build({ entryPoints: [root + 'tools/houses/check/entry.ts'], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error' });
const { check } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const dir = root + 'src/houses/specs/';
const specs = await Promise.all((await readdir(dir)).filter((f) => f.endsWith('.json')).map(async (f) => JSON.parse(await readFile(dir + f, 'utf8'))));
const result = check(specs);
for (const [level, houses] of Object.entries(result)) {
  console.log(`\n== ${level}: ${Object.keys(houses).length} houses needed fixing`);
  for (const [id, what] of Object.entries(houses).sort()) console.log(`  ${id}: ${Object.entries(what).map(([k, n]) => `${n}× ${k}`).join(', ')}`);
}
