// Auto-updater dari GitHub (boyptr46-cyber/profile-manager-system branch main).
// Dipanggil otomatis oleh run.bat sebelum menjalankan server, sehingga tidak perlu download ZIP manual.
// Folder data/ (profil & cookies) dan node_modules/ TIDAK pernah disentuh.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync, spawnSync } = require('child_process');

const REPO = 'boyptr46-cyber/profile-manager-system';
const BRANCH = 'main';
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const SHA_FILE = path.join(DATA_DIR, '.last_commit');
const SKIP_TOP = new Set(['data', 'node_modules', '.git', 'run.bat']);

function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch (e) { return ''; }
}

function stopOldServer() {
  if (process.platform !== 'win32') return;
  try {
    spawnSync('powershell', [
      '-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*server.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
    ], { stdio: 'ignore', timeout: 8000 });
  } catch (e) {}
}

function hasGit() {
  if (!fs.existsSync(path.join(ROOT, '.git'))) return false;
  try { execSync('git --version', { stdio: 'ignore' }); return true; } catch (e) { return false; }
}

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (dst === ROOT && SKIP_TOP.has(ent.name)) continue;
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyTree(s, d);
    else fs.copyFileSync(s, d);
  }
}

async function updateViaZip() {
  const apiUrl = `https://api.github.com/repos/${REPO}/commits/${BRANCH}`;
  const r = await fetch(apiUrl, {
    headers: { 'User-Agent': 'profile-manager-updater', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`GitHub API HTTP ${r.status}`);
  const info = await r.json();
  const latestSha = String(info.sha || '').trim();
  if (!latestSha) throw new Error('Commit SHA tidak ditemukan');

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const localSha = readText(SHA_FILE).trim();
  if (localSha === latestSha) {
    console.log(`[Update] Sudah versi terbaru (${latestSha.slice(0, 7)}).`);
    return 0;
  }

  console.log(`[Update] Mengunduh pembaruan terbaru (${latestSha.slice(0, 7)})...`);
  const zipUrl = `https://github.com/${REPO}/archive/refs/heads/${BRANCH}.zip`;
  const zr = await fetch(zipUrl, {
    headers: { 'User-Agent': 'profile-manager-updater' },
    signal: AbortSignal.timeout(30000),
  });
  if (!zr.ok) throw new Error(`Gagal mengunduh arsip (HTTP ${zr.status})`);
  const buf = Buffer.from(await zr.arrayBuffer());

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-upd-'));
  try {
    const zipPath = path.join(tmp, 'repo.zip');
    const extDir = path.join(tmp, 'extract');
    fs.writeFileSync(zipPath, buf);

    let extracted = false;
    try {
      const AdmZip = require('adm-zip');
      new AdmZip(zipPath).extractAllTo(extDir, true);
      extracted = true;
    } catch (e) {}

    if (!extracted) {
      if (process.platform === 'win32') {
        execSync(`powershell -NoProfile -Command "Expand-Archive -LiteralPath '${zipPath}' -DestinationPath '${extDir}' -Force"`, { stdio: 'ignore' });
      } else {
        execSync(`unzip -q "${zipPath}" -d "${extDir}"`, { stdio: 'ignore' });
      }
    }

    const dirs = fs.readdirSync(extDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    if (!dirs.length) throw new Error('Folder arsip kosong');
    const srcRoot = path.join(extDir, dirs[0].name);

    const oldPkg = readText(path.join(ROOT, 'package.json'));
    stopOldServer();
    copyTree(srcRoot, ROOT);
    fs.writeFileSync(SHA_FILE, latestSha + '\n');
    const newPkg = readText(path.join(ROOT, 'package.json'));

    console.log(`[Update] Berhasil diperbarui ke ${latestSha.slice(0, 7)}.`);
    return oldPkg !== newPkg ? 10 : 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  if (process.env.SKIP_UPDATE === '1') return 0;

  if (hasGit()) {
    try {
      execSync(`git fetch origin ${BRANCH}`, { cwd: ROOT, stdio: 'ignore', timeout: 10000 });
      const head = execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
      const remote = execSync(`git rev-parse origin/${BRANCH}`, { cwd: ROOT, encoding: 'utf8' }).trim();
      if (head === remote) {
        console.log(`[Update] Sudah versi terbaru (${head.slice(0, 7)}).`);
        return 0;
      }
      console.log(`[Update] Menarik pembaruan (${remote.slice(0, 7)})...`);
      const oldPkg = readText(path.join(ROOT, 'package.json'));
      stopOldServer();
      execSync(`git pull --ff-only origin ${BRANCH}`, { cwd: ROOT, stdio: 'inherit', timeout: 20000 });
      const newPkg = readText(path.join(ROOT, 'package.json'));
      console.log(`[Update] Berhasil diperbarui ke ${remote.slice(0, 7)}.`);
      return oldPkg !== newPkg ? 10 : 0;
    } catch (e) {
      console.log('[Update] Lewati git pull (offline/lokal diubah), lanjutkan dengan versi lokal.');
      return 0;
    }
  }

  try {
    return await updateViaZip();
  } catch (e) {
    console.log(`[Update] Lewati update (${String(e.message || e).split('\n')[0]}), lanjutkan dengan versi lokal.`);
    return 0;
  }
}

main().then((code) => process.exit(code || 0));
