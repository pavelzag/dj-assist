const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { loadProjectEnv } = require('./load-env.cjs');

const repoRoot = path.join(__dirname, '..');
const destRoot = path.join(repoRoot, 'python');
const runtimeRoot = path.join(destRoot, 'runtime');

loadProjectEnv();

function resolveStandaloneRoots() {
  const explicitRoot = process.env.DJ_ASSIST_PYTHON_STANDALONE?.trim();
  const explicitExecutable = process.env.DJ_ASSIST_PYTHON_STANDALONE_PYTHON?.trim();
  const candidates = [];

  if (explicitRoot) candidates.push(explicitRoot);
  if (explicitExecutable) candidates.push(path.dirname(path.dirname(explicitExecutable)));
  candidates.push(...localStandaloneCandidates());

  return [...new Set(candidates.filter(Boolean))];
}

function localStandaloneCandidates() {
  const base = path.join(os.homedir(), '.local', 'python-build-standalone');
  const candidates = [];
  const directRoot = path.join(base, 'python');
  if (fs.existsSync(directRoot)) candidates.push(directRoot);
  if (!fs.existsSync(base)) return candidates;

  const stack = [base];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const entryPath = path.join(current, entry.name);
      if (fs.existsSync(path.join(entryPath, 'bin', 'python3')) || fs.existsSync(path.join(entryPath, 'bin', 'python'))) {
        candidates.push(entryPath);
        continue;
      }
      if (fs.existsSync(path.join(entryPath, 'python', 'bin', 'python3')) || fs.existsSync(path.join(entryPath, 'python', 'bin', 'python'))) {
        candidates.push(entryPath);
        continue;
      }
      stack.push(entryPath);
    }
  }

  return candidates;
}

function findPythonExecutable(root) {
  const candidates = [
    path.join(root, 'bin', 'python3'),
    path.join(root, 'bin', 'python'),
    path.join(root, 'python', 'bin', 'python3'),
    path.join(root, 'python', 'bin', 'python'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function runOrThrow(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: 'pipe',
    ...options,
  });

  if (result.status !== 0) {
    throw new Error(
      [
        `Command failed: ${command} ${args.join(' ')}`,
        (result.stdout || '').trim(),
        (result.stderr || '').trim(),
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }

  return result;
}

function linkedLibraries(binaryPath) {
  const probe = runOrThrow('otool', ['-L', binaryPath]);
  return (probe.stdout || '')
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(' ')[0])
    .filter(Boolean);
}

function isAllowedLinkedLibrary(link) {
  if (link.startsWith('@executable_path/') || link.startsWith('@loader_path/') || link.startsWith('@rpath/')) return true;
  if (link.startsWith('/usr/lib/') || link.startsWith('/System/')) return true;
  return false;
}

function verifyStandaloneInterpreter(executable) {
  const probe = runOrThrow(executable, ['-c', 'import sys; print(sys.version)']);
  const links = linkedLibraries(executable);
  const disallowedLinks = links.filter((link) => !isAllowedLinkedLibrary(link));

  if (disallowedLinks.length > 0) {
    throw new Error(
      [
        'The provided Python runtime is not self-contained.',
        `Interpreter: ${executable}`,
        'These linked libraries point outside the future app bundle:',
        ...disallowedLinks.map((link) => `- ${link}`),
        'Use a relocatable Python distribution, such as a python-build-standalone unpacked runtime.',
      ].join('\n'),
    );
  }

  return (probe.stdout || '').trim();
}

function resolveStandaloneSource() {
  for (const root of resolveStandaloneRoots()) {
    const executable = findPythonExecutable(root);
    if (!executable) continue;
    const version = verifyStandaloneInterpreter(executable);
    return { root, executable, version };
  }

  throw new Error(
    [
      'No self-contained Python runtime found for packaging.',
      'Set DJ_ASSIST_PYTHON_STANDALONE to an unpacked relocatable Python root,',
      'or set DJ_ASSIST_PYTHON_STANDALONE_PYTHON to its interpreter path.',
      `A local cache at ${path.join(os.homedir(), '.local', 'python-build-standalone')} is also checked automatically.`,
      'Do not point this at a Homebrew virtualenv.',
    ].join(' '),
  );
}

function copyStandaloneRuntime(sourceRoot) {
  fs.rmSync(destRoot, { recursive: true, force: true });
  fs.mkdirSync(destRoot, { recursive: true });
  fs.cpSync(sourceRoot, runtimeRoot, {
    recursive: true,
    dereference: false,
    force: true,
    preserveTimestamps: true,
  });

  normalizeRuntimeSymlinks(sourceRoot, runtimeRoot);
}

function normalizeRuntimeSymlinks(sourceRoot, copiedRoot) {
  const stack = [copiedRoot];

  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(entryPath);
        continue;
      }

      if (!entry.isSymbolicLink()) continue;

      const rawTarget = fs.readlinkSync(entryPath);
      const resolvedTarget = path.isAbsolute(rawTarget)
        ? rawTarget
        : path.resolve(path.dirname(entryPath), rawTarget);

      if (resolvedTarget.startsWith(sourceRoot)) {
        const relativeWithinSource = path.relative(sourceRoot, resolvedTarget);
        const mappedTarget = path.join(copiedRoot, relativeWithinSource);
        const relativeLink = path.relative(path.dirname(entryPath), mappedTarget);
        fs.rmSync(entryPath, { force: true });
        fs.symlinkSync(relativeLink, entryPath);
        continue;
      }

      if (!resolvedTarget.startsWith(copiedRoot)) {
        const tmpPath = `${entryPath}.real`;
        fs.copyFileSync(resolvedTarget, tmpPath);
        fs.rmSync(entryPath, { force: true });
        fs.renameSync(tmpPath, entryPath);
      }
    }
  }
}

function installIntoBundledRuntime(runtimePython) {
  runOrThrow(runtimePython, ['-m', 'pip', '--version'], { cwd: repoRoot });
  runOrThrow(runtimePython, ['-m', 'pip', 'install', '--upgrade', 'pip', 'setuptools', 'wheel'], { cwd: repoRoot });
  runOrThrow(runtimePython, ['-m', 'pip', 'install', '-r', 'requirements.txt'], { cwd: repoRoot });
}

function verifyBundledEnvironment(runtimePython) {
  const imports = runOrThrow(
    runtimePython,
    [
      '-c',
      [
        'import click',
        'import librosa',
        'import mutagen',
        'import requests',
        'import rich',
        'import tqdm',
        'import sqlalchemy',
        'import dj_assist.cli',
        'print("ok")',
      ].join('; '),
    ],
    { cwd: repoRoot },
  );

  if (!(imports.stdout || '').includes('ok')) {
    throw new Error(`Bundled Python environment verification failed for ${runtimePython}`);
  }

  const links = linkedLibraries(runtimePython);
  const disallowedLinks = links.filter((link) => !isAllowedLinkedLibrary(link));
  if (disallowedLinks.length > 0) {
    throw new Error(
      [
        'The staged runtime interpreter is not relocatable.',
        `Interpreter: ${runtimePython}`,
        ...disallowedLinks.map((link) => `- ${link}`),
      ].join('\n'),
    );
  }
}

// ── Trimming ────────────────────────────────────────────────────────────────
// Everything removed here is dead weight for the packaged app: it makes the
// download bigger and every native file in it has to be codesigned one by one.
// verifyAnalysisPipeline() below runs a real analysis afterwards, so a trim
// that breaks the scanner fails the build instead of shipping.
const STDLIB_TRIM = [
  'tkinter', 'idlelib', 'turtledemo', 'turtle.py', 'test', 'ensurepip', 'lib2to3', 'pydoc_data',
];
// pip/setuptools/wheel are only needed to build the bundle, never at runtime.
// scikit-learn comes in through librosa but is only used by librosa.segment and
// librosa.decompose, which DJ Assist does not call (70 native files, ~47 MB).
// narwhals is only a scikit-learn dependency, so it goes with it.
const SITE_PACKAGES_TRIM = [
  'pip', 'setuptools', 'wheel', '_distutils_hack', 'distutils-precedence.pth', 'pkg_resources',
  'sklearn', 'scikit_learn.libs', 'narwhals',
];
const SITE_PACKAGES_TRIM_PREFIXES = ['pip-', 'setuptools-', 'wheel-', 'scikit_learn-', 'narwhals-'];
const BIN_TRIM_PREFIXES = ['idle', '2to3', 'pydoc', 'pip', 'wheel', 'f2py', 'numba', 'pygmentize', 'markdown-it', 'flask', 'normalizer', 'tqdm', 'mid3', 'moggsplit', 'mutagen-'];
const LIB_TRIM_PREFIXES = ['tcl', 'tk', 'itcl', 'thread', 'libtcl', 'libtk', 'Tix', 'sqlite3.'];
const SOURCE_ONLY_EXTENSIONS = new Set(['.pyx', '.pxd', '.pxi', '.c', '.cpp', '.h', '.hpp', '.f', '.f90', '.exe']);

function removeIfExists(target, removed) {
  if (!fs.existsSync(target) && !isBrokenSymlink(target)) return;
  fs.rmSync(target, { recursive: true, force: true });
  removed.push(target);
}

function isBrokenSymlink(target) {
  try {
    return fs.lstatSync(target).isSymbolicLink() && !fs.existsSync(target);
  } catch {
    return false;
  }
}

function stdlibRoot(root) {
  const libDir = path.join(root, 'lib');
  const versioned = fs.readdirSync(libDir).find((name) => /^python3\.\d+$/.test(name));
  if (!versioned) throw new Error(`Could not find lib/python3.x under ${root}`);
  return path.join(libDir, versioned);
}

function trimBundledRuntime(root = runtimeRoot) {
  const removed = [];
  const stdlib = stdlibRoot(root);
  const sitePackages = path.join(stdlib, 'site-packages');

  for (const name of STDLIB_TRIM) removeIfExists(path.join(stdlib, name), removed);
  const dynload = path.join(stdlib, 'lib-dynload');
  if (fs.existsSync(dynload)) {
    for (const name of fs.readdirSync(dynload)) {
      if (name.startsWith('_tkinter') || name.startsWith('_test') || name.startsWith('xxlimited') || name.startsWith('_xxtestfuzz')) {
        removeIfExists(path.join(dynload, name), removed);
      }
    }
  }

  for (const name of SITE_PACKAGES_TRIM) removeIfExists(path.join(sitePackages, name), removed);
  for (const name of fs.readdirSync(sitePackages)) {
    if (SITE_PACKAGES_TRIM_PREFIXES.some((prefix) => name.startsWith(prefix)) && name.endsWith('-info')) {
      removeIfExists(path.join(sitePackages, name), removed);
    }
  }

  const binDir = path.join(root, 'bin');
  if (fs.existsSync(binDir)) {
    for (const name of fs.readdirSync(binDir)) {
      if (BIN_TRIM_PREFIXES.some((prefix) => name.startsWith(prefix))) removeIfExists(path.join(binDir, name), removed);
    }
  }
  const libDir = path.join(root, 'lib');
  for (const name of fs.readdirSync(libDir)) {
    if (LIB_TRIM_PREFIXES.some((prefix) => name.startsWith(prefix))) removeIfExists(path.join(libDir, name), removed);
  }

  // Test suites and build-only sources inside third-party packages. Keep .pyi:
  // librosa (via lazy_loader) reads its __init__.pyi stubs at import time.
  let prunedTestDirs = 0;
  let prunedSourceFiles = 0;
  const stack = [sitePackages];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'tests' || entry.name === 'test') {
          fs.rmSync(entryPath, { recursive: true, force: true });
          prunedTestDirs += 1;
          continue;
        }
        stack.push(entryPath);
      } else if (entry.isFile() && SOURCE_ONLY_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        fs.rmSync(entryPath, { force: true });
        prunedSourceFiles += 1;
      }
    }
  }

  return { removed, prunedTestDirs, prunedSourceFiles };
}

// ── Code-signing guard ──────────────────────────────────────────────────────
// package.json mac.signIgnore tells electron-builder to sign only .so/.dylib
// files and the interpreter under Resources/python/runtime: the other ~6,000
// files (.pyc, data) are sealed by the app signature and signing them one by
// one made release builds very slow. That is only safe if every Mach-O file in
// the runtime matches the rule, so check it here and fail loudly otherwise.
const MACHO_MAGICS = new Set(['feedface', 'feedfacf', 'cefaedfe', 'cffaedfe', 'cafebabe', 'bebafeca']);

function isMachO(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(4);
    if (fs.readSync(fd, header, 0, 4, 0) < 4) return false;
    return MACHO_MAGICS.has(header.toString('hex'));
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function isSignedByRule(relativePath) {
  const posix = relativePath.split(path.sep).join('/');
  return /\.(so|dylib)$/.test(posix) || /^bin\/python3/.test(posix);
}

function verifySigningCoverage(root = runtimeRoot) {
  const unsigned = [];
  let machO = 0;
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(entryPath);
        continue;
      }
      if (!entry.isFile() || !isMachO(entryPath)) continue;
      machO += 1;
      const relative = path.relative(root, entryPath);
      if (!isSignedByRule(relative)) unsigned.push(relative);
    }
  }
  if (unsigned.length > 0) {
    throw new Error(
      [
        'These native binaries in the Python runtime would be skipped by mac.signIgnore in package.json,',
        'so the app would fail notarization. Update the signIgnore pattern and isSignedByRule():',
        ...unsigned.map((file) => `- ${file}`),
      ].join('\n'),
    );
  }
  return machO;
}

function verifyAnalysisPipeline(runtimePython) {
  // Exercises the same librosa/scipy/numba paths the scanner uses.
  const script = [
    'import numpy as np, librosa',
    'sr = 22050',
    't = np.arange(sr * 6) / sr',
    'y = (0.4 * np.sin(2 * np.pi * 220 * t) * (np.sin(2 * np.pi * 2 * t) > 0)).astype(np.float32)',
    'onset = librosa.onset.onset_strength(y=y, sr=sr)',
    'tempo, beats = librosa.beat.beat_track(onset_envelope=onset, sr=sr)',
    'librosa.feature.rhythm.tempo(onset_envelope=onset, sr=sr)',
    'chroma = librosa.feature.chroma_cqt(y=y, sr=sr)',
    'assert chroma.shape[0] == 12',
    'import dj_assist.scanner, dj_assist.cli',
    'print("analysis-ok")',
  ].join('\n');
  const result = runOrThrow(runtimePython, ['-c', script], { cwd: repoRoot });
  if (!(result.stdout || '').includes('analysis-ok')) {
    throw new Error(`Bundled Python analysis smoke test failed for ${runtimePython}`);
  }
}

function main() {
  const { root, executable, version } = resolveStandaloneSource();
  copyStandaloneRuntime(root);
  const runtimePython = findPythonExecutable(runtimeRoot);
  if (!runtimePython) {
    throw new Error(`Copied runtime is missing its interpreter under ${runtimeRoot}`);
  }

  installIntoBundledRuntime(runtimePython);
  const trim = trimBundledRuntime(runtimeRoot);
  verifyBundledEnvironment(runtimePython);
  verifyAnalysisPipeline(runtimePython);
  const nativeFiles = verifySigningCoverage(runtimeRoot);

  console.log(`Trimmed ${trim.removed.length} runtime entries, ${trim.prunedTestDirs} test folders and ${trim.prunedSourceFiles} build-only source files.`);
  console.log(`Native binaries to sign: ${nativeFiles}`);

  console.log(`Bundled self-contained Python runtime from ${root}`);
  console.log(`Source interpreter: ${executable}`);
  console.log(`Source version: ${version}`);
  console.log(`Bundled runtime root: ${runtimeRoot}`);
  console.log(`Bundled runtime interpreter: ${runtimePython}`);
}

if (require.main === module) {
  main();
}

module.exports = { trimBundledRuntime, verifySigningCoverage, verifyAnalysisPipeline, isSignedByRule };
