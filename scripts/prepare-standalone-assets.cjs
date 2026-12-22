const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.join(__dirname, '..');
const standaloneRoot = path.join(repoRoot, '.next', 'standalone');
const standaloneNextRoot = path.join(standaloneRoot, '.next');
const sourceStatic = path.join(repoRoot, '.next', 'static');
const targetStatic = path.join(standaloneNextRoot, 'static');
const sourcePublic = path.join(repoRoot, 'public');
const targetPublic = path.join(standaloneRoot, 'public');
const targetEnvLocal = path.join(standaloneRoot, '.env.local');

// Traced into the standalone output but never loaded by the packaged server:
// image optimisation (sharp) is off, and TypeScript and browser data are build-only.
const UNUSED_MODULES = ['sharp', '@img', 'typescript', 'caniuse-lite'];
// A local logs/ folder gets traced into builds made on a developer machine.
const LOCAL_ONLY_DIRS = ['logs'];

function copyTree(source, target) {
  if (!fs.existsSync(source)) return;
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, {
    recursive: true,
    force: true,
    dereference: true,
    preserveTimestamps: true,
  });
}

function main() {
  if (!fs.existsSync(path.join(standaloneRoot, 'server.js'))) {
    throw new Error('Next standalone output not found. Run `npm run build` first.');
  }

  copyTree(sourceStatic, targetStatic);
  copyTree(sourcePublic, targetPublic);
  fs.rmSync(targetEnvLocal, { force: true });
  for (const name of LOCAL_ONLY_DIRS) {
    fs.rmSync(path.join(standaloneRoot, name), { recursive: true, force: true });
  }
  for (const name of UNUSED_MODULES) {
    fs.rmSync(path.join(standaloneRoot, 'node_modules', name), { recursive: true, force: true });
  }

  console.log(`Prepared standalone static assets at ${targetStatic}`);
  console.log(`Prepared standalone public assets at ${targetPublic}`);
  console.log(`Skipped standalone env file at ${targetEnvLocal}`);
}

main();
