// Builds the web app into www/ (what Capacitor bundles and what the tests serve).
// js/ files are compiled one by one (JSX becomes plain JS, module names stay the same, so `import('/js/core.js')` still works);
// preact, dexie and minisearch are bundled into www/vendor and found through the import map in index.html.
import { existsSync, cpSync, rmSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { build, transform } from 'esbuild';

// Empty www/ rather than delete it, so a web server already running on that folder keeps working.
mkdirSync('www', { recursive: true });
for (const f of readdirSync('www')) rmSync(join('www', f), { recursive: true, force: true });
mkdirSync('www/vendor', { recursive: true });
for (const p of ['manifest.webmanifest', 'css', 'data', 'icons', 'fonts', 'sw.js']) cpSync(p, `www/${p}`, { recursive: true });
cpSync('index.html', 'www/index.html');

const vendor = { preact: 'preact', dexie: 'dexie', minisearch: 'minisearch', tiptap: 'vendor-src/tiptap.js' };
await build({ entryPoints: Object.fromEntries(Object.entries(vendor).map(([k, v]) => [k, v])), bundle: true, format: 'esm', minify: true, outdir: 'www/vendor', logLevel: 'error' });

const walk = dir => readdirSync(dir).flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
for (const f of walk('js')) {
  const out = 'www/' + f.replace(/\.jsx$/, '.js');
  if (f.endsWith('.jsx') && existsSync(f.slice(0, -1))) throw new Error(`${f} and ${f.slice(0, -1)} would both become ${out}: rename one`);
  mkdirSync(out.replace(/\/[^/]+$/, ''), { recursive: true });
  if (!['.js', '.jsx'].includes(extname(f))) { cpSync(f, out); continue; }
  let code = readFileSync(f, 'utf8');
  if (f.endsWith('.jsx')) code = (await transform(code, { loader: 'jsx', jsxFactory: 'h', jsxFragment: 'Fragment', target: 'es2022' })).code;
  code = code.replace(/(from\s*|import\s*)(['"])(\.{1,2}\/[^'"]+)\.jsx\2/g, '$1$2$3.js$2');   // modules are imported as .jsx in source, .js when built
  writeFileSync(out, code);
}
// The service worker's cache list is every file in www/, so it can never go stale when files are added.
const files = walk('www').map(f => f.replace(/^www\//, '')).filter(f => f !== 'sw.js' && !f.startsWith('.tmp'));
const sw = readFileSync('www/sw.js', 'utf8').replace('self.__ASSETS__', JSON.stringify(['./', ...files]));
writeFileSync('www/sw.js', sw);
console.log('www/ ready');
