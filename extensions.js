// Fitur ekstensi: katalog, pasang dari Chrome Web Store (ID/URL), hapus, dan pasang per-profil / massal.
const fs = require('fs');
const path = require('path');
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
  fs.mkdirSync(EXT_DIR, { recursive: true });
  const validId = (id) => /^[a-p]{32}$/.test(id);
  const extDir = (id) => path.join(EXT_DIR, id);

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
      return { id, name, version: m.version, icon: best ? `/extfiles/${id}/${icons[best]}` : null };
    } catch (e) { return null; }
  }
  const installed = () => fs.readdirSync(EXT_DIR).filter(validId).map(readExt).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));

  async function installFromStore(id) {
    const ver = `${chromeMajor()}.0.0.0`;
    const url = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${ver}&acceptformat=crx2,crx3&x=id%3D${id}%26installsource%3Dondemand%26uc`;
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
    const buf = Buffer.from(await r.arrayBuffer());
    if (!r.ok || buf.length < 1000 || buf.toString('latin1', 0, 4) !== 'Cr24') {
      throw new Error('Ekstensi tidak ditemukan di Chrome Web Store (cek ID) atau tidak bisa diunduh.');
    }
    const version = buf.readUInt32LE(4);
    const zipStart = version === 2 ? 16 + buf.readUInt32LE(8) + buf.readUInt32LE(12) : 12 + buf.readUInt32LE(8);
    const tmp = extDir(id) + '.tmp';
    fs.rmSync(tmp, { recursive: true, force: true });
    new AdmZip(buf.subarray(zipStart)).extractAllTo(tmp, true);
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

  app.delete('/api/extensions/:id', (req, res) => {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ error: 'ID tidak valid' });
    fs.rmSync(extDir(id), { recursive: true, force: true });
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