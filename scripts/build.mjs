// Compila il processo principale e il preload con esbuild e le interfacce con Vite.
import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const out = join(root, 'dist');
rmSync(out, { recursive: true, force: true });

// Dipendenze che restano in node_modules (ESM, binari nativi o condivise con l'SDK).
const external = ['electron', '@anthropic-ai/claude-agent-sdk', '@anthropic-ai/sdk', '@modelcontextprotocol/sdk', 'koffi', 'zod'];

const common = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: dev ? 'inline' : false,
  minify: !dev,
  external,
  logLevel: 'warning',
};

await esbuild({ ...common, entryPoints: [join(root, 'src/main/main.ts')], outfile: join(out, 'main/main.js') });
await esbuild({ ...common, entryPoints: [join(root, 'src/preload/preload.ts')], outfile: join(out, 'preload/preload.js') });

await vite({ configFile: join(root, 'vite.config.mjs'), logLevel: 'warn', mode: dev ? 'development' : 'production' });

// File statici: runtime ONNX per Whisper e libreria dei diagrammi per gli artefatti.
const ort = join(root, 'node_modules/onnxruntime-web/dist');
mkdirSync(join(out, 'renderer/ort'), { recursive: true });
for (const f of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) cpSync(join(ort, f), join(out, 'renderer/ort', f));
mkdirSync(join(out, 'artifact-lib'), { recursive: true });
cpSync(join(root, 'node_modules/mermaid/dist/mermaid.min.js'), join(out, 'artifact-lib/mermaid.min.js'));
cpSync(join(root, 'build/icon.png'), join(out, 'main/icon.png'));
console.log('Build completata in', out);
