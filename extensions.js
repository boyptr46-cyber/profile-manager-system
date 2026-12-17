// Fitur ekstensi: katalog, pasang dari Chrome Web Store (ID/URL), hapus, dan pasang per-profil / massal.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');

// Daftar ekstensi populer (ID resmi Chrome Web Store). Ekstensi lain: tempel URL/ID-nya di kotak pencarian.
const CATALOG = [
  { id: 'nkbihfbeogaeaoehlefnkodbefgpgknn', name: 'MetaMask', desc: 'Dompet crypto Ethereum' },
  { id: 'bfnaelmomeimhlpmgjnjophhpkkoljpa', name: 'Phantom', desc: 'Dompet crypto Solana' },
  { id: 'acmacodkjbdgmoleebolmdjonilkdbch', name: 'Rabby Wallet', desc: 'Dompet crypto multi-chain' },
  { id: 'mcohilncbfahbmgdjkbpemcciiolgcge', name: 'OKX Wallet', desc: 'Dompet crypto OKX' },
  { id: 'dmkamcknogkgcdfhhbddcghachkejeap', name: 'Keplr', desc: 'Dompet Cosmos' },
  { id: 'aapbdbdomjkkjkaonfhkkikfgjllcleb', name: 'Google Translate', desc: 'Terjemahkan halaman/teks' },
  { id: 'hlkenndednhfkekhgcdicdfddnkalmdm', name: 'Cookie-Editor', desc: 'Lihat & ubah cookies' },
  { id: 'padekgcemlokbadohgkifijomclgjgif', name: 'Proxy SwitchyOmega', desc: 'Kelola proxy di browser' },
  { id: 'ddkjiahejlhfcafbddmgiahcphecmpfh', name: 'uBlock Origin Lite', desc: 'Pemblokir iklan' },
  { id: 'bgnkhhnnamicmpeenaelnjfhikgbkllg', name: 'AdGuard AdBlocker', desc: 'Pemblokir iklan' },
  { id: 'eimadpbcbfnmbkopoojfekhnkhdbieeh', name: 'Dark Reader', desc: 'Mode gelap untuk semua situs' },
  { id: 'dhdgffkkebhmkfjojejmpbldmpobfkfo', name: 'Tampermonkey', desc: 'Userscript manager' },
  { id: 'gppongmhjkpfnbhagpmjfkannfbllamg', name: 'Wappalyzer', desc: 'Deteksi teknologi situs' },
  { id: 'nngceckbapebfimnlniiiahkandclblb', name: 'Bitwarden', desc: 'Password manager' },
  { id: 'hdokiejnpimakedhajhdlcegeplioahd', name: 'LastPass', desc: 'Password manager' },
  { id: 'bhghoamapcdpbohphigoooaddinpkbai', name: 'Authenticator', desc: 'Kode 2FA (TOTP)' },
  { id: 'kbfnbcaeplbcioakkpcpgfkobkghlhen', name: 'Grammarly', desc: 'Pemeriksa tata bahasa' },
];

module.exports = function setupExtensions({ app, load, save, DATA_DIR, chromeMajor }) {
  const EXT_DIR = path.join(DATA_DIR, 'extensions');
  const SOURCES_FILE = path.join(EXT_DIR, '.local-sources.json');
  fs.mkdirSync(EXT_DIR, { recursive: true });
  const validId = (id) => /^([a-p]{32}|local-[a-f0-9]{16})$/.test(id);
  const extDir = (id) => path.join(EXT_DIR, id);

  function loadSources() {
    try { return fs.existsSync(SOURCES_FILE) ? JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8')) : {}; }
    catch (e) { return {}; }
  }
  function saveSources(map) {
    try { fs.writeFileSync(SOURCES_FILE, JSON.stringify(map, null, 2)); } catch (e) {}
  }

  function readExt(id) {
    const dir = extDir(id);
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
      let name = m.name || id;
      const mm = /^__MSG_(.+)__$/.exec(name);
      if (mm) {
        for (const loc of [m.default_locale, 'en', 'en_US']) {
          if (!loc) continue;
          try {
            const msgs = JSON.parse(fs.readFileSync(path.join(dir, '_locales', loc, 'messages.json'), 'utf8').replace(/^\uFEFF/, ''));
            const low = Object.fromEntries(Object.entries(msgs).map(([k, v]) => [k.toLowerCase(), v]));
            const hit = low[mm[1].toLowerCase()];
            if (hit && hit.message) { name = hit.message; break; }
          } catch (e) {}
        }
      }
      const icons = m.icons || {};
      const best = Object.keys(icons).map(Number).sort((a, b) => b - a)[0];
      const iconPath = best ? String(icons[best]).replace(/^\/+/, '') : null;
      const sources = loadSources();
      return {
        id,
        name,
        version: m.version,
        icon: iconPath ? `/extfiles/${id}/${iconPath}` : null,
        local: id.startsWith('local-'),
        sourcePath: sources[id] || null,
      };
    } catch (e) { return null; }
  }
  const installed = () => fs.readdirSync(EXT_DIR).filter(validId).map(readExt).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));

  function findManifestRoot(baseDir) {
    if (fs.existsSync(path.join(baseDir, 'manifest.json'))) return baseDir;
    const entries = fs.readdirSync(baseDir, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== '__MACOSX');
    if (entries.length === 1) {
      const sub = path.join(baseDir, entries[0].name);
      if (fs.existsSync(path.join(sub, 'manifest.json'))) return sub;
    }
    return null;
  }

  function finalizeLocalExt(tmpDir, { sourcePath = null, fixedId = null } = {}) {
    try {
      const root = findManifestRoot(tmpDir);
      if (!root) throw new Error('manifest.json tidak ditemukan di folder/arsip ekstensi.');
      const raw = fs.readFileSync(path.join(root, 'manifest.json'), 'utf8').replace(/^\uFEFF/, '');
      let m;
      try { m = JSON.parse(raw); } catch (e) { throw new Error('manifest.json tidak valid (format JSON rusak).'); }
      if (!m || typeof m !== 'object' || !m.manifest_version) {
        throw new Error('manifest.json tidak memiliki manifest_version.');
      }
      const id = fixedId && validId(fixedId)
        ? fixedId
        : sourcePath
          ? 'local-' + crypto.createHash('sha1').update(path.resolve(sourcePath).toLowerCase()).digest('hex').slice(0, 16)
          : 'local-' + crypto.randomBytes(8).toString('hex');
      const target = extDir(id);
      fs.rmSync(target, { recursive: true, force: true });
      if (root === tmpDir) {
        fs.renameSync(tmpDir, target);
      } else {
        fs.renameSync(root, target);
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
      if (sourcePath) {
        const sources = loadSources();
        sources[id] = path.resolve(sourcePath);
        saveSources(sources);
      }
      const info = readExt(id);
      if (!info) throw new Error('Gagal membaca manifest.json ekstensi.');
      return info;
    } catch (e) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      throw e;
    }
  }

  function extractCrxOrZip(buf, tmpDir) {
    let zipBuf = buf;
    if (buf.length >= 16 && buf.toString('latin1', 0, 4) === 'Cr24') {
      const version = buf.readUInt32LE(4);
      const zipStart = version === 2 ? 16 + buf.readUInt32LE(8) + buf.readUInt32LE(12) : 12 + buf.readUInt32LE(8);
      if (zipStart >= buf.length) throw new Error('Header file .crx tidak valid.');
      zipBuf = buf.subarray(zipStart);
    }
    new AdmZip(zipBuf).extractAllTo(tmpDir, true);
  }

  async function installFromStore(id) {
    const ver = `${chromeMajor()}.0.0.0`;
    const url = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${ver}&acceptformat=crx2,crx3&x=id%3D${id}%26installsource%3Dondemand%26uc`;
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
    const buf = Buffer.from(await r.arrayBuffer());
    if (!r.ok || buf.length < 1000 || buf.toString('latin1', 0, 4) !== 'Cr24') {
      throw new Error('Ekstensi tidak ditemukan di Chrome Web Store (cek ID) atau tidak bisa diunduh.');
    }
    const tmp = extDir(id) + '.tmp';
    fs.rmSync(tmp, { recursive: true, force: true });
    extractCrxOrZip(buf, tmp);
    if (!fs.existsSync(path.join(tmp, 'manifest.json'))) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error('File ekstensi rusak'); }
    fs.rmSync(extDir(id), { recursive: true, force: true });
    fs.renameSync(tmp, extDir(id));
    return readExt(id);
  }

  app.use('/extfiles', require('express').static(EXT_DIR));
  app.get('/api/extensions/catalog', (req, res) => res.json(CATALOG));
  app.get('/api/extensions', (req, res) => res.json(installed()));

  app.post('/api/extensions', async (req, res) => {
    const m = /[a-p]{32}/.exec(String((req.body && req.body.id) || ''));
    if (!m) return res.status(400).json({ error: 'ID/URL ekstensi tidak valid (ID = 32 huruf a-p)' });
    try { res.json(await installFromStore(m[0])); }
    catch (e) { res.status(502).json({ error: String(e.message || e).split('\n')[0] }); }
  });

  // Mode Developer: Load Unpacked dari pilihan folder di browser (array { path, data(base64) })
  app.post('/api/extensions/local-files', (req, res) => {
    const files = req.body && req.body.files;
    if (!Array.isArray(files) || !files.length) {
      return res.status(400).json({ error: 'Tidak ada file yang dipilih.' });
    }
    const tmp = path.join(EXT_DIR, `.tmp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
    fs.mkdirSync(tmp, { recursive: true });
    const resolvedTmp = path.resolve(tmp);
    try {
      for (const f of files) {
        const rel = String((f && f.path) || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!rel || rel.split('/').some((seg) => !seg || seg === '.' || seg === '..')) continue;
        if (rel.startsWith('.git/') || rel.includes('/.git/')) continue;
        const dest = path.resolve(resolvedTmp, rel);
        if (!dest.startsWith(resolvedTmp + path.sep)) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, Buffer.from(String(f.data || ''), 'base64'));
      }
      res.json(finalizeLocalExt(tmp));
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      res.status(400).json({ error: String(e.message || e).split('\n')[0] });
    }
  });

  // Mode Developer: Upload file .zip atau .crx lokal
  app.post('/api/extensions/local-zip', (req, res) => {
    const raw = String((req.body && req.body.data) || '');
    const b64 = raw.includes(',') ? raw.split(',').pop() : raw;
    if (!b64) return res.status(400).json({ error: 'File arsip kosong.' });
    const tmp = path.join(EXT_DIR, `.tmp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
    fs.mkdirSync(tmp, { recursive: true });
    try {
      const buf = Buffer.from(b64, 'base64');
      extractCrxOrZip(buf, tmp);
      res.json(finalizeLocalExt(tmp));
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      res.status(400).json({ error: String(e.message || e).split('\n')[0] });
    }
  });

  // Mode Developer: Muat langsung dari path folder lokal di PC (mendukung Reload)
  app.post('/api/extensions/local-path', (req, res) => {
    const rawDir = String((req.body && req.body.dir) || '').trim().replace(/^["']|["']$/g, '');
    if (!rawDir) return res.status(400).json({ error: 'Path folder ekstensi belum diisi.' });
    const src = path.resolve(rawDir);
    if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) {
      return res.status(400).json({ error: 'Folder tidak ditemukan: ' + src });
    }
    const tmp = path.join(EXT_DIR, `.tmp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
    try {
      fs.cpSync(src, tmp, {
        recursive: true,
        filter: (s) => path.basename(s) !== '.git',
      });
      res.json(finalizeLocalExt(tmp, { sourcePath: src }));
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      res.status(400).json({ error: String(e.message || e).split('\n')[0] });
    }
  });

  // Mode Developer: Reload ekstensi lokal yang dimuat dari path folder
  app.post('/api/extensions/:id/reload', (req, res) => {
    const { id } = req.params;
    if (!validId(id) || !id.startsWith('local-')) return res.status(400).json({ error: 'Bukan ekstensi lokal.' });
    const sources = loadSources();
    const src = sources[id];
    if (!src || !fs.existsSync(src) || !fs.statSync(src).isDirectory()) {
      return res.status(400).json({ error: 'Folder sumber tidak ditemukan. Muat ulang dari Mode Developer.' });
    }
    const tmp = path.join(EXT_DIR, `.tmp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
    try {
      fs.cpSync(src, tmp, {
        recursive: true,
        filter: (s) => path.basename(s) !== '.git',
      });
      res.json(finalizeLocalExt(tmp, { sourcePath: src, fixedId: id }));
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      res.status(400).json({ error: String(e.message || e).split('\n')[0] });
    }
  });

  app.delete('/api/extensions/:id', (req, res) => {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'ID tidak valid' });
    fs.rmSync(extDir(id), { recursive: true, force: true });
    const sources = loadSources();
    if (sources[id]) { delete sources[id]; saveSources(sources); }
    const list = load();
    list.forEach((p) => { if (Array.isArray(p.extensions)) p.extensions = p.extensions.filter((x) => x !== id); });
    save(list);
    res.status(204).end();
  });

  // Pasang / lepas ekstensi untuk banyak profil sekaligus: { ids:[profil], add:[ekstensi], remove:[ekstensi] }
  app.post('/api/profiles/extensions', (req, res) => {
    const b = req.body || {}, list = load();
    const add = (b.add || []).filter(validId), remove = new Set((b.remove || []).filter(validId));
    let n = 0;
    for (const id of b.ids || []) {
      const p = list.find((x) => x.id === id);
      if (!p) continue;
      const set = new Set(p.extensions || []);
      add.forEach((e) => set.add(e));
      remove.forEach((e) => set.delete(e));
      p.extensions = [...set]; n++;
    }
    save(list);
    res.json({ updated: n });
  });

  // Argumen Chromium untuk memuat ekstensi profil (hanya jika tidak headless).
  return function extensionArgs(profile) {
    if (process.env.HEADLESS === '1') return null;
    const dirs = (profile.extensions || []).filter(validId).map(extDir).filter((d) => fs.existsSync(path.join(d, 'manifest.json')));
    if (!dirs.length) return null;
    const j = dirs.join(',');
    return [`--disable-extensions-except=${j}`, `--load-extension=${j}`];
  };
};