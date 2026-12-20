const path = require('node:path');
const nodeNet = require('node:net');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, dialog, ipcMain, nativeImage, net: electronNet, protocol, screen, shell } = require('electron');

const APP_ROOT = path.join(__dirname, '..');
const MEDIA_PROTOCOL = 'djassist-media';

function bundledBuildEnvPath() {
  return path.join(APP_ROOT, 'electron', 'build-env.json');
}

function readBundledBuildEnv() {
  try {
    const raw = fs.readFileSync(bundledBuildEnvPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function appFlavorFromEnv(buildEnv = readBundledBuildEnv()) {
  const rawFlavor = String(
    process.env.DJ_ASSIST_APP_FLAVOR
      || process.env.NEXT_PUBLIC_DJ_ASSIST_APP_FLAVOR
      || buildEnv.DJ_ASSIST_APP_FLAVOR
      || buildEnv.NEXT_PUBLIC_DJ_ASSIST_APP_FLAVOR
      || '',
  ).trim().toLowerCase();
  if (rawFlavor === 'pro-prod' || rawFlavor === 'pro') return 'pro-prod';
  if (rawFlavor === 'free-prod' || rawFlavor === 'free' || rawFlavor === 'prod') return 'free-prod';
  return 'debug';
}

function googleFeaturesEnabled() {
  return appFlavorFromEnv() !== 'free-prod';
}

function applyBundledBuildEnv() {
  const buildEnv = readBundledBuildEnv();
  const googleClientId = String(buildEnv.GOOGLE_CLIENT_ID ?? '').trim();
  const googleClientSecret = String(buildEnv.GOOGLE_CLIENT_SECRET ?? '').trim();
  const onedriveClientId = String(buildEnv.ONEDRIVE_CLIENT_ID ?? '').trim();
  const onedriveClientSecret = String(buildEnv.ONEDRIVE_CLIENT_SECRET ?? '').trim();
  const dropboxClientId = String(buildEnv.DROPBOX_CLIENT_ID ?? '').trim();
  const dropboxClientSecret = String(buildEnv.DROPBOX_CLIENT_SECRET ?? '').trim();
  const appFlavor = appFlavorFromEnv(buildEnv);
  if (appFlavor && !process.env.DJ_ASSIST_APP_FLAVOR) {
    process.env.DJ_ASSIST_APP_FLAVOR = appFlavor;
  }
  if (appFlavor && !process.env.NEXT_PUBLIC_DJ_ASSIST_APP_FLAVOR) {
    process.env.NEXT_PUBLIC_DJ_ASSIST_APP_FLAVOR = appFlavor;
  }
  if (appFlavor === 'free-prod') {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    return;
  }
  if (googleClientId && !process.env.GOOGLE_CLIENT_ID) {
    process.env.GOOGLE_CLIENT_ID = googleClientId;
  }
  if (googleClientSecret && !process.env.GOOGLE_CLIENT_SECRET) {
    process.env.GOOGLE_CLIENT_SECRET = googleClientSecret;
  }
  if (onedriveClientId && !process.env.ONEDRIVE_CLIENT_ID) {
    process.env.ONEDRIVE_CLIENT_ID = onedriveClientId;
  }
  if (onedriveClientSecret && !process.env.ONEDRIVE_CLIENT_SECRET) {
    process.env.ONEDRIVE_CLIENT_SECRET = onedriveClientSecret;
  }
  if (dropboxClientId && !process.env.DROPBOX_CLIENT_ID) {
    process.env.DROPBOX_CLIENT_ID = dropboxClientId;
  }
  if (dropboxClientSecret && !process.env.DROPBOX_CLIENT_SECRET) {
    process.env.DROPBOX_CLIENT_SECRET = dropboxClientSecret;
  }
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

// Packaged builds ship only the Next.js standalone output (its own trimmed
// node_modules); the full top-level node_modules is left out to keep the app
// small, so fall back to the standalone copy of @next/env.
// The loading and error screens are data: URLs holding a whole HTML page
// (the error page even embeds recent log lines), so logging them verbatim
// made single log lines megabytes long and fed back into the error page.
function logUrl(url) {
  const text = String(url ?? '');
  if (text.startsWith('data:')) return `data:(${text.length} chars)`;
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

function requireNextEnv() {
  try {
    return require('@next/env');
  } catch {
    return require(path.join(APP_ROOT, '.next', 'standalone', 'node_modules', '@next', 'env'));
  }
}

function loadManagedProjectEnv() {
  try {
    const { loadEnvConfig } = requireNextEnv();
    const candidateDirs = [
      process.cwd(),
      APP_ROOT,
      path.join(APP_ROOT, '.next', 'standalone'),
    ].filter((dir, index, list) => dir && list.indexOf(dir) === index);

    for (const dir of candidateDirs) {
      if (!fs.existsSync(dir)) continue;
      const hasEnvFile = ['.env.local', '.env'].some((name) => fs.existsSync(path.join(dir, name)));
      if (!hasEnvFile) continue;
      loadEnvConfig(dir, false);
    }
  } catch {
    // ignore env loading failures and fall back to the inherited process env
  }
}

loadManagedProjectEnv();

const DEFAULT_URL = 'http://127.0.0.1:3000/';
const DEFAULT_HOST = normalizeLoopbackHost(process.env.DJ_ASSIST_ELECTRON_HOST || '127.0.0.1');
const DEFAULT_PORT = process.env.DJ_ASSIST_ELECTRON_PORT || '3000';
const MIN_SPLASH_MS = 3000;
const APP_ICON_PATH = path.join(__dirname, 'assets', 'app-icon.png');
const APP_WEBSITE_URL = 'https://dj-assist-web.vercel.app/';
const APP_REPOSITORY_URL = 'https://github.com/pavelzag/dj-assist';
const APP_CONTACT_EMAIL = 'zagalsky@gmail.com';
let mainWindow = null;
let managedServerProcess = null;
let managedServerOwned = false;
let quitConfirmed = false;
let quitPromptOpen = false;
let quitRequestPending = false;
let splashShownAt = 0;
const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

function appIconDataUrl() {
  try {
    const buffer = fs.readFileSync(APP_ICON_PATH);
    return `data:image/png;base64,${buffer.toString('base64')}`;
  } catch {
    return '';
  }
}

function resolveMediaPath(rawPath) {
  const targetPath = String(rawPath ?? '').trim();
  if (!targetPath) return null;
  const expanded = targetPath.startsWith('~')
    ? path.join(process.env.HOME ?? '', targetPath.slice(1))
    : targetPath;
  return path.resolve(expanded);
}

function mediaUrlForPath(rawPath) {
  const filePath = resolveMediaPath(rawPath);
  if (!filePath) return null;
  return `${MEDIA_PROTOCOL}://track?path=${encodeURIComponent(filePath)}`;
}

function getMediaMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.mp3': 'audio/mpeg',
    '.flac': 'audio/flac',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.aiff': 'audio/x-aiff',
    '.aif': 'audio/x-aiff',
  };
  return map[ext] ?? 'application/octet-stream';
}

function nodeStreamToWebStream(nodeStream) {
  return new ReadableStream({
    start(controller) {
      nodeStream.on('data', (chunk) =>
        controller.enqueue(chunk instanceof Buffer ? chunk : Buffer.from(chunk)),
      );
      nodeStream.on('end', () => controller.close());
      nodeStream.on('error', (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });
}

function currentAppUrl() {
  return process.env.DJ_ASSIST_ELECTRON_URL || DEFAULT_URL;
}

function shouldManageServer() {
  if (process.env.DJ_ASSIST_ELECTRON_MANAGE_SERVER) {
    return process.env.DJ_ASSIST_ELECTRON_MANAGE_SERVER === '1';
  }
  return app.isPackaged;
}

function serverMode() {
  if (process.env.DJ_ASSIST_ELECTRON_SERVER_MODE === 'dev') return 'dev';
  if (process.env.DJ_ASSIST_ELECTRON_SERVER_MODE === 'start') return 'start';
  return app.isPackaged ? 'start' : 'dev';
}

function getStandaloneServerPath() {
  return path.join(APP_ROOT, '.next', 'standalone', 'server.js');
}

function hasStandaloneServer() {
  return fs.existsSync(getStandaloneServerPath());
}

function resolveManagedDatabasePath() {
  if (process.env.DJ_ASSIST_DB_PATH) return process.env.DJ_ASSIST_DB_PATH;
  return path.join(app.getPath('userData'), 'dj-assist.db');
}

function resolveManagedConfigDir() {
  if (process.env.DJ_ASSIST_CONFIG_DIR) return process.env.DJ_ASSIST_CONFIG_DIR;
  return app.getPath('userData');
}

function managedSettingsPath() {
  return path.join(resolveManagedConfigDir(), 'dj-assist-settings.json');
}

function readManagedSpotifySettings() {
  try {
    const raw = fs.readFileSync(managedSettingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    const clientId = String(parsed?.spotify?.clientId ?? '').trim();
    const clientSecret = String(parsed?.spotify?.clientSecret ?? '').trim();
    if (!clientId || !clientSecret) return null;
    return { clientId, clientSecret };
  } catch {
    return null;
  }
}

function readManagedGoogleOauthSettings() {
  try {
    const raw = fs.readFileSync(managedSettingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    const clientId = String(parsed?.googleOauth?.clientId ?? '').trim();
    const clientSecret = String(parsed?.googleOauth?.clientSecret ?? '').trim();
    if (!clientId) return null;
    return { clientId, hasSecret: Boolean(clientSecret) };
  } catch {
    return null;
  }
}

function normalizeScanProfileMode(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'low' || raw === 'high') return raw;
  return 'auto';
}

function readManagedScanProfileSettings() {
  try {
    const raw = fs.readFileSync(managedSettingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      mode: normalizeScanProfileMode(parsed?.scanProfile?.mode),
    };
  } catch {
    return { mode: 'auto' };
  }
}

function resolveBundledPythonPath() {
  if (process.env.PYTHON_EXECUTABLE) return process.env.PYTHON_EXECUTABLE;
  const candidates = [
    path.join(process.resourcesPath, 'python', 'runtime', 'bin', 'python3.11'),
    path.join(process.resourcesPath, 'python', 'env', 'bin', 'python3'),
    path.join(process.resourcesPath, 'python', 'env', 'bin', 'python'),
    path.join(process.resourcesPath, 'python', 'runtime', 'python', 'bin', 'python3.11'),
    path.join(process.resourcesPath, 'python', 'runtime', 'bin', 'python3'),
    path.join(process.resourcesPath, 'python', 'runtime', 'bin', 'python'),
    path.join(process.resourcesPath, 'python', 'runtime', 'python', 'bin', 'python3'),
    path.join(process.resourcesPath, 'python', 'runtime', 'python', 'bin', 'python'),
    path.join(process.resourcesPath, 'python', 'bin', 'python3'),
    path.join(process.resourcesPath, 'python', 'bin', 'python'),
    path.join(APP_ROOT, 'python', 'runtime', 'bin', 'python3.11'),
    path.join(APP_ROOT, 'python', 'env', 'bin', 'python3'),
    path.join(APP_ROOT, 'python', 'env', 'bin', 'python'),
    path.join(APP_ROOT, 'python', 'runtime', 'python', 'bin', 'python3.11'),
    path.join(APP_ROOT, 'python', 'runtime', 'bin', 'python3'),
    path.join(APP_ROOT, 'python', 'runtime', 'bin', 'python'),
    path.join(APP_ROOT, 'python', 'runtime', 'python', 'bin', 'python3'),
    path.join(APP_ROOT, 'python', 'runtime', 'python', 'bin', 'python'),
    path.join(APP_ROOT, 'python', 'bin', 'python3'),
    path.join(APP_ROOT, 'python', 'bin', 'python'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function resolveBundledFpcalcPath() {
  if (process.env.FPCALC_PATH && fs.existsSync(process.env.FPCALC_PATH)) return process.env.FPCALC_PATH;
  const candidates = [
    path.join(process.resourcesPath, 'audio-tools', 'bin', 'fpcalc'),
    path.join(APP_ROOT, 'audio-tools', 'bin', 'fpcalc'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function linkedLibraries(binaryPath) {
  const probe = spawnSync('otool', ['-L', binaryPath], { encoding: 'utf8' });
  if (probe.status !== 0) {
    appendMainLog(`Failed to inspect linked libraries for ${binaryPath}: ${(probe.stderr || probe.stdout || '').trim()}`);
    return [];
  }

  return (probe.stdout || '')
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(' ')[0])
    .filter(Boolean);
}

function validateBundledPythonPath(binaryPath) {
  const externalLinks = linkedLibraries(binaryPath).filter(
    (link) => link.startsWith('/opt/homebrew/') || link.startsWith('/usr/local/'),
  );
  if (externalLinks.length === 0) return true;

  appendMainLog(
    [
      `Rejected bundled Python interpreter ${binaryPath}.`,
      'It still links to external libraries outside the app bundle:',
      ...externalLinks.map((link) => `- ${link}`),
    ].join('\n'),
  );
  process.env.DJ_ASSIST_BUNDLED_PYTHON_ERROR =
    `Bundled Python is not relocatable and still links outside the app bundle:\n${externalLinks.join('\n')}`;
  return false;
}

function readSysctlValue(name) {
  try {
    const probe = spawnSync('sysctl', ['-n', name], { encoding: 'utf8' });
    if (probe.status !== 0) return '';
    return String(probe.stdout || '').trim();
  } catch {
    return '';
  }
}

function parsePositiveInt(value) {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

const HIGH_PROFILE_MODELS = new Set([
  'Mac16,10',
]);

function scanEnvVarSet(name) {
  return String(process.env[name] ?? '').trim() !== '';
}

function detectScanProfile() {
  const machine = os.machine();
  const model = readSysctlValue('hw.model');
  const perfCores = parsePositiveInt(readSysctlValue('hw.perflevel0.physicalcpu'));
  const totalCores = parsePositiveInt(readSysctlValue('hw.ncpu')) || os.cpus().length || 0;
  const memBytes = parsePositiveInt(readSysctlValue('hw.memsize'));
  const memGiB = memBytes > 0 ? memBytes / (1024 ** 3) : 0;

  const isAppleSilicon = machine === 'arm64';
  const highProfile = isAppleSilicon && (
    HIGH_PROFILE_MODELS.has(model)
    || (perfCores >= 6 && totalCores >= 8 && memGiB >= 16)
  );

  return {
    name: highProfile ? 'high' : 'low',
    machine,
    model,
    perfCores,
    totalCores,
    memGiB,
    settings: highProfile
      ? {
          analysisWorkers: '6',
          scanConcurrency: '6',
          artworkWorkers: '3',
          dbCommitBatchSize: '40',
          deferArtworkEnrichment: 'auto',
        }
      : {
          analysisWorkers: '3',
          scanConcurrency: '3',
          artworkWorkers: '2',
          dbCommitBatchSize: '20',
          deferArtworkEnrichment: 'auto',
        },
  };
}

function applyAutoScanProfile() {
  const trackedEnvVars = [
    'DJ_ASSIST_ANALYSIS_WORKERS',
    'DJ_ASSIST_SCAN_CONCURRENCY',
    'DJ_ASSIST_ARTWORK_WORKERS',
    'DJ_ASSIST_DB_COMMIT_BATCH_SIZE',
    'DJ_ASSIST_DEFER_ARTWORK_ENRICHMENT',
  ];
  const hasExplicitOverride = trackedEnvVars.some(scanEnvVarSet);
  if (hasExplicitOverride) {
    appendMainLog(
      `Scan profile auto-selection skipped because explicit overrides are set: ${trackedEnvVars.filter(scanEnvVarSet).join(', ')}`,
    );
    return;
  }

  const selectedMode = readManagedScanProfileSettings().mode;
  const detectedProfile = detectScanProfile();
  const effectiveProfile = selectedMode === 'auto'
    ? detectedProfile
    : {
        ...detectedProfile,
        name: selectedMode,
        settings: selectedMode === 'high'
          ? {
              analysisWorkers: '6',
              scanConcurrency: '6',
              artworkWorkers: '3',
              dbCommitBatchSize: '40',
              deferArtworkEnrichment: 'auto',
            }
          : {
              analysisWorkers: '3',
              scanConcurrency: '3',
              artworkWorkers: '2',
              dbCommitBatchSize: '20',
              deferArtworkEnrichment: 'auto',
            },
      };
  process.env.DJ_ASSIST_ANALYSIS_WORKERS = effectiveProfile.settings.analysisWorkers;
  process.env.DJ_ASSIST_SCAN_CONCURRENCY = effectiveProfile.settings.scanConcurrency;
  process.env.DJ_ASSIST_ARTWORK_WORKERS = effectiveProfile.settings.artworkWorkers;
  process.env.DJ_ASSIST_DB_COMMIT_BATCH_SIZE = effectiveProfile.settings.dbCommitBatchSize;
  process.env.DJ_ASSIST_DEFER_ARTWORK_ENRICHMENT = effectiveProfile.settings.deferArtworkEnrichment;
  appendMainLog(
    [
      `Applied scan profile selected=${selectedMode} effective=${effectiveProfile.name}`,
      `machine=${effectiveProfile.machine || 'unknown'}`,
      `model=${effectiveProfile.model || 'unknown'}`,
      `perf_cores=${effectiveProfile.perfCores || 0}`,
      `total_cores=${effectiveProfile.totalCores || 0}`,
      `mem_gib=${effectiveProfile.memGiB ? effectiveProfile.memGiB.toFixed(1) : '0.0'}`,
      `analysis_workers=${effectiveProfile.settings.analysisWorkers}`,
      `scan_concurrency=${effectiveProfile.settings.scanConcurrency}`,
      `artwork_workers=${effectiveProfile.settings.artworkWorkers}`,
      `db_commit_batch_size=${effectiveProfile.settings.dbCommitBatchSize}`,
      `defer_artwork_enrichment=${effectiveProfile.settings.deferArtworkEnrichment}`,
    ].join(' '),
  );
}

function applyManagedRuntimeEnv() {
  applyBundledBuildEnv();
  process.env.DJ_ASSIST_DB_PATH = resolveManagedDatabasePath();
  process.env.DJ_ASSIST_CONFIG_DIR = resolveManagedConfigDir();
  process.env.DJ_ASSIST_LOG_DIR = app.getPath('logs');
  applyAutoScanProfile();
  const spotifySettings = readManagedSpotifySettings();
  if (spotifySettings) {
    process.env.SPOTIFY_CLIENT_ID = spotifySettings.clientId;
    process.env.SPOTIFY_CLIENT_SECRET = spotifySettings.clientSecret;
  }
  const googleOauthSettings = googleFeaturesEnabled() ? readManagedGoogleOauthSettings() : null;
  if (googleOauthSettings && !process.env.GOOGLE_CLIENT_ID) {
    process.env.GOOGLE_CLIENT_ID = googleOauthSettings.clientId;
  } else if (!googleFeaturesEnabled()) {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
  const bundledPython = resolveBundledPythonPath();
  delete process.env.DJ_ASSIST_BUNDLED_PYTHON_ERROR;
  if (bundledPython && validateBundledPythonPath(bundledPython)) {
    process.env.PYTHON_EXECUTABLE = bundledPython;
    process.env.PYTHONHOME = path.dirname(path.dirname(bundledPython));
  } else if (bundledPython) {
    delete process.env.PYTHON_EXECUTABLE;
    delete process.env.PYTHONHOME;
  }
  const pythonPathParts = [APP_ROOT, process.env.PYTHONPATH].filter(Boolean);
  process.env.PYTHONPATH = [...new Set(pythonPathParts)].join(path.delimiter);
  process.env.PYTHONNOUSERSITE = '1';
}

function logGoogleOauthEnvDiagnostics() {
  if (!googleFeaturesEnabled()) return;
  const buildEnv = readBundledBuildEnv();
  const buildClientId = String(buildEnv.GOOGLE_CLIENT_ID ?? '').trim();
  const buildClientSecret = String(buildEnv.GOOGLE_CLIENT_SECRET ?? '').trim();
  const managedGoogle = readManagedGoogleOauthSettings();
  const envClientId = String(process.env.GOOGLE_CLIENT_ID ?? '').trim();
  const envClientSecret = String(process.env.GOOGLE_CLIENT_SECRET ?? '').trim();
  appendMainLog(
    [
      'Google OAuth env:',
      `build_env_path=${bundledBuildEnvPath()}`,
      `managed_settings_path=${managedSettingsPath()}`,
      `build_has_client_id=${Boolean(buildClientId)}`,
      `build_has_secret=${Boolean(buildClientSecret)}`,
      `managed_has_client_id=${Boolean(managedGoogle?.clientId)}`,
      `managed_has_secret=${Boolean(managedGoogle?.hasSecret)}`,
      `runtime_has_client_id=${Boolean(envClientId)}`,
      `runtime_has_secret=${Boolean(envClientSecret)}`,
      `runtime_client_id_matches_managed=${Boolean(envClientId && managedGoogle?.clientId && envClientId === managedGoogle.clientId)}`,
      `runtime_client_id_matches_build=${Boolean(envClientId && buildClientId && envClientId === buildClientId)}`,
    ].join(' '),
  );
}

function logCloudOauthEnvDiagnostics() {
  const buildEnv = readBundledBuildEnv();
  const onedriveBuildClientId = String(buildEnv.ONEDRIVE_CLIENT_ID ?? '').trim();
  const onedriveBuildClientSecret = String(buildEnv.ONEDRIVE_CLIENT_SECRET ?? '').trim();
  const dropboxBuildClientId = String(buildEnv.DROPBOX_CLIENT_ID ?? '').trim();
  const dropboxBuildClientSecret = String(buildEnv.DROPBOX_CLIENT_SECRET ?? '').trim();
  const envOneDriveClientId = String(process.env.ONEDRIVE_CLIENT_ID ?? '').trim();
  const envOneDriveClientSecret = String(process.env.ONEDRIVE_CLIENT_SECRET ?? '').trim();
  const envDropboxClientId = String(process.env.DROPBOX_CLIENT_ID ?? '').trim();
  const envDropboxClientSecret = String(process.env.DROPBOX_CLIENT_SECRET ?? '').trim();
  appendMainLog(
    [
      'Cloud OAuth env:',
      `build_env_path=${bundledBuildEnvPath()}`,
      `onedrive_build_has_client_id=${Boolean(onedriveBuildClientId)}`,
      `onedrive_build_has_secret=${Boolean(onedriveBuildClientSecret)}`,
      `dropbox_build_has_client_id=${Boolean(dropboxBuildClientId)}`,
      `dropbox_build_has_secret=${Boolean(dropboxBuildClientSecret)}`,
      `onedrive_runtime_has_client_id=${Boolean(envOneDriveClientId)}`,
      `onedrive_runtime_has_secret=${Boolean(envOneDriveClientSecret)}`,
      `dropbox_runtime_has_client_id=${Boolean(envDropboxClientId)}`,
      `dropbox_runtime_has_secret=${Boolean(envDropboxClientSecret)}`,
    ].join(' '),
  );
}

function tryListenPort(port) {
  return new Promise((resolve, reject) => {
    const server = nodeNet.createServer();
    server.unref();
    server.on('error', reject);
    server.listen({ host: DEFAULT_HOST, port }, () => {
      const address = server.address();
      const bound = typeof address === 'object' && address ? address.port : port;
      server.close(() => resolve(bound));
    });
  });
}

// Prefer `preferredPort` and the next few ports; when all are taken (e.g. by
// another DJ Assist flavour or an unrelated dev server) let the OS pick one.
async function findAvailablePort(preferredPort) {
  for (let offset = 0; offset < 10; offset += 1) {
    try {
      return await tryListenPort(preferredPort + offset);
    } catch (error) {
      if (!error || (error.code !== 'EADDRINUSE' && error.code !== 'EACCES')) throw error;
    }
  }
  return tryListenPort(0);
}

function backendLogPaths() {
  const logDir = app.getPath('logs');
  fs.mkdirSync(logDir, { recursive: true });
  return {
    main: path.join(logDir, 'dj-assist-main.log'),
    out: path.join(logDir, 'dj-assist-backend.log'),
    err: path.join(logDir, 'dj-assist-backend-error.log'),
  };
}

function appendMainLog(message) {
  try {
    const line = `[${new Date().toISOString()}] ${message}\n`;
    fs.appendFileSync(backendLogPaths().main, line, 'utf8');
  } catch {
    // ignore logging failures
  }

  const bundledFpcalc = resolveBundledFpcalcPath();
  if (bundledFpcalc) {
    process.env.FPCALC_PATH = bundledFpcalc;
  } else {
    delete process.env.FPCALC_PATH;
  }
}

function tailLog(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return content.split('\n').filter(Boolean).slice(-40).join('\n');
  } catch {
    return '';
  }
}

function renderDiagnosticHtml(title, intro, details = '', extra = '') {
  const logs = backendLogPaths();
  return `data:text/html;charset=utf-8,${encodeURIComponent(`
    <html>
      <body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#111;color:#f5f5f5;padding:32px;line-height:1.45;">
        <h2 style="margin-top:0;">${title}</h2>
        <p>${intro}</p>
        ${details ? `<pre style="white-space:pre-wrap;background:#1b1b1b;padding:16px;border-radius:12px;border:1px solid #333;">${details}</pre>` : ''}
        <h3>Log files</h3>
        <pre style="white-space:pre-wrap;background:#1b1b1b;padding:16px;border-radius:12px;border:1px solid #333;">Main: ${logs.main}
Backend: ${logs.out}
Backend Error: ${logs.err}</pre>
        ${extra ? `<h3>Recent logs</h3><pre style="white-space:pre-wrap;background:#1b1b1b;padding:16px;border-radius:12px;border:1px solid #333;">${extra}</pre>` : ''}
      </body>
    </html>
  `)}`;
}

function renderSplashHtml(message = 'Loading your collection tools…') {
  const iconDataUrl = appIconDataUrl();
  return `data:text/html;charset=utf-8,${encodeURIComponent(`
    <html>
      <body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:radial-gradient(circle at top,#1c1c1c 0%,#090909 58%,#000 100%);color:#f5f5f5;display:flex;align-items:center;justify-content:center;min-height:100vh;">
        <div style="display:flex;flex-direction:column;align-items:center;gap:22px;text-align:center;padding:32px;">
          <div style="width:196px;height:196px;border-radius:44px;background:rgba(255,255,255,0.04);box-shadow:0 26px 80px rgba(0,0,0,0.48), inset 0 0 0 1px rgba(255,255,255,0.06);display:flex;align-items:center;justify-content:center;overflow:hidden;">
            ${iconDataUrl ? `<img src="${iconDataUrl}" alt="DJ Assist" style="width:100%;height:100%;object-fit:contain;" />` : `<div style="font-size:42px;font-weight:700;letter-spacing:0.18em;">DJ</div>`}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div style="font-size:28px;font-weight:800;letter-spacing:0.14em;">DJ ASSIST</div>
            <div style="font-size:14px;color:rgba(245,245,245,0.72);">${message}</div>
          </div>
          <div style="width:180px;height:4px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden;">
            <div style="width:44%;height:100%;background:linear-gradient(90deg,#ff6c00 0%,#ff2f3f 100%);border-radius:999px;animation:pulse 1.3s ease-in-out infinite alternate;"></div>
          </div>
        </div>
        <style>
          @keyframes pulse {
            from { transform: translateX(-28%); opacity: .7; }
            to { transform: translateX(112%); opacity: 1; }
          }
        </style>
      </body>
    </html>
  `)}`;
}

function showDiagnosticWindow(title, intro, details = '') {
  const recentLogs = [tailLog(backendLogPaths().main), tailLog(backendLogPaths().out), tailLog(backendLogPaths().err)]
    .filter(Boolean)
    .join('\n\n');
  const target = mainWindow || createMainWindow({ skipInitialLoad: true });
  target.loadURL(renderDiagnosticHtml(title, intro, details, recentLogs)).catch(() => {});
  target.show();
}

function normalizeLoopbackHost(value) {
  const host = String(value || '').trim().toLowerCase();
  if (!host) return '127.0.0.1';
  if (host === 'localhost' || host === '::1' || host === '[::1]') return '127.0.0.1';
  return host;
}

function parseHostPort(targetUrl) {
  const parsed = new URL(targetUrl);
  const protocol = parsed.protocol || 'http:';
  const fallbackPort = protocol === 'https:' ? 443 : 80;
  return {
    host: normalizeLoopbackHost(parsed.hostname),
    port: Number(parsed.port || fallbackPort),
  };
}

function probeTcpPort(host, port, timeoutMs = 750) {
  return new Promise((resolve) => {
    const socket = nodeNet.createConnection({ host, port });
    let settled = false;

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function isServerReachable(url) {
  const { host, port } = parseHostPort(url);
  return probeTcpPort(host, port);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(url, attempts = 120) {
  const { host, port } = parseHostPort(url);
  let remaining = attempts;
  while (remaining > 0) {
    if (await probeTcpPort(host, port)) return;
    remaining -= 1;
    if (remaining <= 0) break;
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function ensureManagedServer() {
  if (!shouldManageServer()) return;

  const host = DEFAULT_HOST;
  const explicitPort = process.env.DJ_ASSIST_ELECTRON_PORT;
  let port = explicitPort ? String(explicitPort) : String(await findAvailablePort(3000));
  let rootUrl = `http://${host}:${port}`;
  const mode = serverMode();

  if (await isServerReachable(rootUrl)) {
    if (explicitPort) {
      throw new Error(
        `Refusing to reuse an existing server on ${rootUrl}. Stop the process already listening on port ${port}, or choose another DJ_ASSIST_ELECTRON_PORT.`,
      );
    }

    const nextPort = await findAvailablePort(Number(port) + 1);
    port = String(nextPort);
    rootUrl = `http://${host}:${port}`;
    appendMainLog(`Port ${DEFAULT_PORT} answered as an existing server; starting managed backend on ${rootUrl} instead of reusing an existing server.`);
  }

  const useStandalone = mode === 'start' && hasStandaloneServer();
  const childArgs = useStandalone
    ? [getStandaloneServerPath()]
    : [require.resolve('next/dist/bin/next'), mode, '--hostname', host, '--port', port];
  const childEnv = {
    ...process.env,
    ELECTRON: 'true',
    ELECTRON_RUN_AS_NODE: '1',
    HOSTNAME: host,
    PORT: String(port),
  };
  const child = spawn(process.execPath, childArgs, {
    cwd: useStandalone ? path.dirname(getStandaloneServerPath()) : APP_ROOT,
    env: childEnv,
    stdio: ['ignore', fs.openSync(backendLogPaths().out, 'a'), fs.openSync(backendLogPaths().err, 'a')],
    detached: false,
  });
  managedServerProcess = child;
  managedServerOwned = true;
  child.on('exit', (code, signal) => {
    appendMainLog(`desktop backend exited code=${code ?? 'null'} signal=${signal ?? 'null'}`);
    if (managedServerProcess === child) managedServerProcess = null;
  });
  appendMainLog(`Spawned desktop backend pid=${child.pid ?? 'unknown'} mode=${mode} url=${rootUrl} cwd=${useStandalone ? path.dirname(getStandaloneServerPath()) : APP_ROOT}`);

  try {
    await waitForServer(rootUrl);
  } catch (error) {
    const logs = [tailLog(backendLogPaths().out), tailLog(backendLogPaths().err)].filter(Boolean).join('\n\n');
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(logs ? `${message}\n\nBackend logs:\n${logs}` : message);
  }
  process.env.DJ_ASSIST_ELECTRON_URL = `${rootUrl}/`;
  appendMainLog(`Desktop backend ready at ${rootUrl}`);
}

function stopManagedServer() {
  if (!managedServerOwned || !managedServerProcess || managedServerProcess.killed) return;
  const pid = managedServerProcess.pid;
  appendMainLog(`Stopping managed backend pid=${pid ?? 'unknown'}`);
  try {
    managedServerProcess.kill('SIGTERM');
  } catch (error) {
    appendMainLog(`Failed to stop managed backend gracefully: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function startGoogleApiProxy() {
  return new Promise((resolve) => {
    if (!googleFeaturesEnabled()) {
      resolve(null);
      return;
    }
    const proxyServer = http.createServer((req, res) => {
      const url = req.url || '';

      const proxyNetRequest = (method, targetUrl, body) => {
        const netReq = electronNet.request({ method, url: targetUrl });
        if (body) {
          netReq.setHeader('Content-Type', 'application/x-www-form-urlencoded');
          netReq.setHeader('Content-Length', String(Buffer.byteLength(body)));
        }
        const chunks = [];
        netReq.on('response', (netRes) => {
          netRes.on('data', (chunk) => chunks.push(chunk));
          netRes.on('end', () => {
            const responseBody = Buffer.concat(chunks);
            res.writeHead(netRes.statusCode, { 'Content-Type': 'application/json' });
            res.end(responseBody);
          });
        });
        netReq.on('error', (err) => {
          appendMainLog(`google-proxy error method=${method} url=${targetUrl} err=${err.message}`);
          res.writeHead(502);
          res.end(JSON.stringify({ error: 'proxy_error', message: err.message }));
        });
        if (body) netReq.write(body);
        netReq.end();
      };

      if (req.method === 'POST' && url === '/token') {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
          const body = Buffer.concat(chunks).toString();
          proxyNetRequest('POST', 'https://oauth2.googleapis.com/token', body);
        });
      } else if (req.method === 'GET' && url.startsWith('/tokeninfo')) {
        const parsed = new URL(url, 'http://localhost');
        const idToken = parsed.searchParams.get('id_token') || '';
        proxyNetRequest('GET', `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, null);
      } else {
        res.writeHead(404);
        res.end('Not found');
      }
    });

    proxyServer.listen(0, '127.0.0.1', () => {
      const port = proxyServer.address().port;
      process.env.DJ_ASSIST_GOOGLE_PROXY_PORT = String(port);
      appendMainLog(`Google API proxy started on port ${port}`);
      resolve(port);
    });

    proxyServer.on('error', (err) => {
      appendMainLog(`Google API proxy failed to start: ${err.message}`);
      resolve(null);
    });
  });
}

function registerMediaProtocol() {
  protocol.handle(MEDIA_PROTOCOL, async (request) => {
    const rangeHeader = request.headers.get('range');
    try {
      const parsed = new URL(request.url);
      const rawPath = parsed.searchParams.get('path');
      const filePath = resolveMediaPath(rawPath);

      if (!filePath) {
        appendMainLog(`media protocol: missing path in request url=${request.url}`);
        return new Response('missing media path', { status: 400 });
      }
      if (!fs.existsSync(filePath)) {
        appendMainLog(`media protocol: file not found path=${filePath}`);
        return new Response('media file not found', { status: 404 });
      }

      const { size } = fs.statSync(filePath);
      const mimeType = getMediaMimeType(filePath);

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = parseInt(match[1], 10);
          const end = match[2] ? parseInt(match[2], 10) : size - 1;
          const chunkSize = end - start + 1;
          appendMainLog(`media protocol: 206 range=${rangeHeader} start=${start} end=${end} size=${size} mime=${mimeType} path=${filePath}`);
          return new Response(nodeStreamToWebStream(fs.createReadStream(filePath, { start, end })), {
            status: 206,
            headers: {
              'Content-Type': mimeType,
              'Content-Range': `bytes ${start}-${end}/${size}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(chunkSize),
            },
          });
        }
      }

      appendMainLog(`media protocol: 200 size=${size} mime=${mimeType} path=${filePath}`);
      return new Response(nodeStreamToWebStream(fs.createReadStream(filePath)), {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(size),
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      appendMainLog(`media protocol error: range=${rangeHeader ?? 'none'} url=${request.url} error=${message}`);
      return new Response('media load failed', { status: 500 });
    }
  });
}

function confirmQuit() {
  if (quitConfirmed || quitPromptOpen) return quitConfirmed;
  quitPromptOpen = true;
  try {
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'question',
      buttons: ['Cancel', 'Quit'],
      defaultId: 1,
      cancelId: 0,
      title: 'Quit DJ Assist?',
      message: 'Are you sure you want to close DJ Assist?',
      detail: 'Any active scan or playback will stop when the app quits.',
      noLink: true,
    });
    quitConfirmed = choice === 1;
    return quitConfirmed;
  } finally {
    quitPromptOpen = false;
  }
}

function requestRendererQuitConfirmation() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const currentUrl = mainWindow.webContents.getURL();
  if (!currentUrl || currentUrl.startsWith('data:text/html')) return false;
  quitRequestPending = true;
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('desktop:request-quit');
  return true;
}

function createMainWindow(options = {}) {
  const icon = nativeImage.createFromPath(APP_ICON_PATH);
  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize;
  const zoomFactor = screenWidth <= 1440 ? 0.9 : 1.0;
  const windowWidth = Math.min(1560, Math.floor(screenWidth * 0.96));
  const windowHeight = Math.min(980, Math.floor(screenHeight * 0.96));
  appendMainLog(`createMainWindow screen=${screenWidth}x${screenHeight} window=${windowWidth}x${windowHeight} zoom=${zoomFactor}`);

  const win = new BrowserWindow({
    width: windowWidth,
    height: windowHeight,
    minWidth: 1000,
    minHeight: 680,
    autoHideMenuBar: true,
    title: 'DJ Assist',
    icon: icon.isEmpty() ? undefined : APP_ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      zoomFactor,
    },
  });
  mainWindow = win;

  win.webContents.on('did-fail-load', (_event, code, description, validatedURL, isMainFrame) => {
    appendMainLog(`did-fail-load code=${code} description=${description} url=${logUrl(validatedURL)} mainFrame=${isMainFrame}`);
    if (isMainFrame) {
      showDiagnosticWindow('DJ Assist could not load', 'The desktop window failed to load the app content.', `${description} (${code})\n${validatedURL}`);
    }
  });
  win.webContents.on('did-start-loading', () => {
    appendMainLog('did-start-loading');
  });
  win.webContents.on('dom-ready', () => {
    appendMainLog('dom-ready');
  });
  win.webContents.on('did-finish-load', () => {
    appendMainLog(`did-finish-load url=${logUrl(win.webContents.getURL())}`);
  });
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    appendMainLog(`renderer-console level=${level} source=${sourceId}:${line} message=${message}`);
  });
  win.webContents.on('preload-error', (_event, path, error) => {
    appendMainLog(`preload-error path=${path} error=${error instanceof Error ? error.stack || error.message : String(error)}`);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    appendMainLog(`render-process-gone reason=${details.reason} exitCode=${details.exitCode}`);
    showDiagnosticWindow('DJ Assist renderer stopped', 'The app window process exited unexpectedly.', JSON.stringify(details, null, 2));
  });
  win.on('unresponsive', () => {
    appendMainLog('main window became unresponsive');
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  win.on('close', (event) => {
    if (quitConfirmed) return;
    event.preventDefault();
    if (requestRendererQuitConfirmation()) return;
    if (confirmQuit()) {
      quitConfirmed = true;
      app.quit();
    }
  });

  if (options.skipInitialLoad) {
    win.loadURL(renderDiagnosticHtml('DJ Assist is starting', 'Waiting for diagnostics…')).catch(() => {});
    return win;
  }
  win.loadURL(renderSplashHtml()).catch(() => {});
  splashShownAt = Date.now();

  if (process.env.DJ_ASSIST_OPEN_DEVTOOLS === '1') {
    win.webContents.openDevTools({ mode: 'detach' });
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  return win;
}

async function loadMainRenderer(win = mainWindow) {
  if (!win || win.isDestroyed()) return;
  const remainingSplashMs = Math.max(0, MIN_SPLASH_MS - (Date.now() - splashShownAt));
  if (remainingSplashMs > 0) {
    await delay(remainingSplashMs);
    if (!win || win.isDestroyed()) return;
  }
  const targetUrl = process.env.DJ_ASSIST_ELECTRON_URL || DEFAULT_URL;
  appendMainLog(`Loading renderer URL ${targetUrl}`);
  await win.loadURL(targetUrl).catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    appendMainLog(`loadURL failed: ${message}`);
    showDiagnosticWindow('DJ Assist could not start', 'The local desktop backend did not load.', message);
  });
}

ipcMain.handle('desktop:pick-directory', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled) return null;
  return result.filePaths[0] ?? null;
});

ipcMain.handle('desktop:show-item-in-folder', async (_event, targetPath) => {
  if (!targetPath) return false;
  shell.showItemInFolder(targetPath);
  return true;
});

ipcMain.handle('desktop:save-text-file', async (_event, payload) => {
  const defaultName = String(payload?.defaultName ?? 'export.txt').replace(/[\\/]+/g, ' ').trim() || 'export.txt';
  const content = String(payload?.content ?? '');
  const extension = (defaultName.split('.').pop() || 'txt').toLowerCase();
  const result = await dialog.showSaveDialog({
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
  if (result.canceled || !result.filePath) return { saved: false, path: null };
  await fs.promises.writeFile(result.filePath, content, 'utf8');
  return { saved: true, path: result.filePath };
});

ipcMain.handle('desktop:open-external', async (_event, targetUrl) => {
  const value = String(targetUrl ?? '').trim();
  if (!value) return false;
  try {
    const parsed = new URL(value);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    await shell.openExternal(parsed.toString());
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('desktop:get-app-url', async () => {
  return currentAppUrl();
});

ipcMain.handle('desktop:confirm-quit', async () => {
  quitRequestPending = false;
  quitConfirmed = true;
  app.quit();
  return true;
});

ipcMain.handle('desktop:cancel-quit', async () => {
  quitRequestPending = false;
  return true;
});

if (hasSingleInstanceLock) {
  app.whenReady().then(() => {
    app.setName('DJ Assist');
    app.setAboutPanelOptions({
      applicationName: 'DJ Assist',
      applicationVersion: app.getVersion(),
      version: app.getVersion(),
      website: APP_WEBSITE_URL,
      copyright: 'DJ Assist',
      credits: `Website: ${APP_WEBSITE_URL}\nGitHub: ${APP_REPOSITORY_URL}\nContact: ${APP_CONTACT_EMAIL}`,
    });
    registerMediaProtocol();
    appendMainLog(`App ready. Packaged=${app.isPackaged} resourcesPath=${process.resourcesPath}`);
    applyManagedRuntimeEnv();
    logGoogleOauthEnvDiagnostics();
    logCloudOauthEnvDiagnostics();
    appendMainLog(
      `Runtime env: db=${process.env.DJ_ASSIST_DB_PATH || 'unset'} python=${process.env.PYTHON_EXECUTABLE || 'unset'} fpcalc=${process.env.FPCALC_PATH || 'unset'}`,
    );
    if (process.platform === 'darwin' && app.dock) {
      const dockIcon = nativeImage.createFromPath(APP_ICON_PATH);
      if (!dockIcon.isEmpty()) app.dock.setIcon(dockIcon);
    }
    createMainWindow();
    const googleProxyReady = googleFeaturesEnabled() ? startGoogleApiProxy() : Promise.resolve(null);
    googleProxyReady
      .then(() => ensureManagedServer())
      .then(() => {
        void loadMainRenderer();

        app.on('activate', () => {
          if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
        });
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        appendMainLog(`startup failed: ${message}`);
        showDiagnosticWindow('DJ Assist could not start', 'The local desktop backend did not load.', message);
      });
  });
}

process.on('uncaughtException', (error) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  appendMainLog(`uncaughtException: ${message}`);
  if (app.isReady()) showDiagnosticWindow('DJ Assist crashed', 'An unexpected main-process error occurred.', message);
});

process.on('unhandledRejection', (reason) => {
  const message = reason instanceof Error ? reason.stack || reason.message : String(reason);
  appendMainLog(`unhandledRejection: ${message}`);
  if (app.isReady()) showDiagnosticWindow('DJ Assist crashed', 'An unexpected async error occurred.', message);
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', (event) => {
  if (!quitConfirmed) {
    event.preventDefault();
    if (quitRequestPending || requestRendererQuitConfirmation()) return;
    if (!confirmQuit()) return;
    quitConfirmed = true;
    app.quit();
    return;
  }
  stopManagedServer();
});
