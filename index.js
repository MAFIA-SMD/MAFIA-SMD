/*
 * 𝑴𝑨𝑭𝑰𝑨-𝑺𝑴𝑫💀⚜️ — Premium WhatsApp Multi-Device BOT
 * Owners: ALI RAZA & AHMAD
 * 𝜜𝐿𝛪 𝑅𝜟𝛧𝜜 & 𝜜𝐻𝛭𝜜𝐷
 * OUT OF YOUR MIND
 *
 * Ye public shell/loader hai. Asal BOT ka code private repo mein hai;
 * deploy par ye loader token se wahan se code utha kar chala deta hai.
 * Token sirf env variable GITHUB_TOKEN se aata hai, code mein nahi hota.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

// Private repo ka pata seedha saaf nahi likha — encoded hai, saath tamper check hai.
// (User apni strong encryption baad mein lagayega.)
const _d = 'F33XTqVP7lUzhmKRAsJY3glx1TY=';
const _k = [0x5a, 0x3c, 0x91, 0x07, 0xe4, 0x62, 0xbd, 0x18, 0x77, 0xa9, 0x2f, 0xd0, 0x44, 0x8b, 0x19, 0xf3];
const _h = 'ba4b8236c8dfc293aa54af188f045d121871c5b443d70bb638bf8b35b856d874';

function privateRepoSlug() {
  const raw = Buffer.from(_d, 'base64');
  const slug = Buffer.from(raw.map((v, i) => v ^ _k[i % _k.length])).toString('utf8');
  const check = crypto.createHash('sha256').update(slug).digest('hex');
  if (check !== _h) throw new Error('Loader tamper check fail — file badli hui hai.');
  return slug;
}

const CORE_DIR = path.join(__dirname, '.mafia-core');
const TARBALL = path.join(__dirname, '.mafia-core.tar.gz');

// Jab tak asal BOT start nahi hota, ye chhota server PORT par jawab deta hai
// taake Heroku dyno ko band na samjhe. Asal BOT start hone se pehle band ho jata hai.
let statusText = '𝑴𝑨𝑭𝑰𝑨-𝑺𝑴𝑫 loader: BOT start ho raha hai...';
let statusServer = null;
function startStatusServer() {
  const port = Number(process.env.PORT) || 0;
  if (!port || statusServer) return;
  statusServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(statusText + '\nOwners: ALI RAZA & AHMAD\n');
  });
  statusServer.on('error', () => {});
  statusServer.listen(port);
}
function stopStatusServer() {
  return new Promise((resolve) => {
    if (!statusServer) return resolve();
    const s = statusServer;
    statusServer = null;
    s.close(() => resolve());
    setTimeout(resolve, 1500).unref();
  });
}

function download(url, token, dest, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'MAFIA-SMD-loader',
        Accept: 'application/vnd.github+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (!redirectsLeft) return reject(new Error('Download redirect boht zyada ho gaye.'));
        // Redirect doosri jagah jata hai, wahan token nahi bhejna.
        return resolve(download(res.headers.location, null, dest, redirectsLeft - 1));
      }
      if (res.statusCode === 401 || res.statusCode === 403 || res.statusCode === 404) {
        res.resume();
        return reject(new Error(
          `Private repo download nahi hua (HTTP ${res.statusCode}). ` +
          'GITHUB_TOKEN check karo — token read-only ho aur sirf private repo par laga ho.'
        ));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Private repo download fail (HTTP ${res.statusCode}).`));
      }
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(dest)));
      out.on('error', reject);
      res.on('error', reject);
    });
    req.on('error', (e) => reject(new Error(`Download mein masla: ${e.message}`)));
    req.setTimeout(120000, () => req.destroy(new Error('Download timeout ho gaya.')));
  });
}

function extractTarball() {
  fs.rmSync(CORE_DIR, { recursive: true, force: true });
  fs.mkdirSync(CORE_DIR, { recursive: true });
  const r = spawnSync('tar', ['-xzf', TARBALL, '-C', CORE_DIR, '--strip-components=1'], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('Private repo ki file khul nahi saki (tar fail).');
  if (!fs.existsSync(path.join(CORE_DIR, 'index.js'))) {
    throw new Error('Private repo mein index.js nahi mila.');
  }
}

// Public package.json mein BOT ki dependencies pehle se install hoti hain.
// Agar private repo mein koi nayi dependency aa jaye to woh yahan lag jati hai.
function ensureDependencies() {
  const pkgPath = path.join(CORE_DIR, 'package.json');
  if (!fs.existsSync(pkgPath)) return;
  let deps = {};
  try { deps = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).dependencies || {}; } catch (_) { return; }
  const missing = Object.keys(deps).filter((name) => {
    try { require.resolve(name, { paths: [__dirname, CORE_DIR] }); return false; }
    catch (_) { return true; }
  });
  if (!missing.length) return;
  console.log(`[MAFIA-SMD] Nayi dependencies lag rahi hain: ${missing.join(', ')}`);
  const r = spawnSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], {
    cwd: CORE_DIR, stdio: 'inherit', env: process.env,
  });
  if (r.status !== 0) throw new Error('Dependencies install nahi ho sakin.');
}

async function startBot() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error(
      'GITHUB_TOKEN variable nahi laga. Heroku Settings > Config Vars mein ' +
      'GITHUB_TOKEN naam ka variable lagao, value mein apna read-only token dalo, phir restart karo.'
    );
  }
  const slug = privateRepoSlug();
  const branch = process.env.PRIVATE_REPO_BRANCH || 'main';
  const url = `https://api.github.com/repos/${slug}/tarball/${encodeURIComponent(branch)}`;
  console.log('[MAFIA-SMD] Private repo se BOT ka code aa raha hai...');
  await download(url, token, TARBALL);
  extractTarball();
  fs.rmSync(TARBALL, { force: true });
  ensureDependencies();
  await stopStatusServer();
  console.log('[MAFIA-SMD] BOT start ho raha hai. Owners: ALI RAZA & AHMAD');

  const child = spawn(process.execPath, [
    '--max-old-space-size=400', '--optimize-for-size', '--expose-gc',
    path.join(CORE_DIR, 'index.js'),
  ], {
    cwd: CORE_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_PATH: [path.join(__dirname, 'node_modules'), path.join(CORE_DIR, 'node_modules'), process.env.NODE_PATH]
        .filter(Boolean).join(path.delimiter),
    },
  });
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => { try { child.kill(sig); } catch (_) {} });
  }
  child.on('exit', (code, signal) => {
    console.error(`[MAFIA-SMD] BOT band ho gaya (code=${code} signal=${signal || '-'}).`);
    process.exit(code == null ? 1 : code);
  });
}

if (require.main === module) {
  startStatusServer();
  startBot().catch((err) => {
    // Crash loop nahi banana: wajah saaf likho aur process zinda rakho,
    // taake variable theek karke restart karne par BOT chal jaye.
    statusText = `𝑴𝑨𝑭𝑰𝑨-𝑺𝑴𝑫 loader ruk gaya: ${err.message}`;
    console.error('[MAFIA-SMD] ' + err.message);
    startStatusServer();
    setInterval(() => {}, 1 << 30);
  });
}

module.exports = { privateRepoSlug, download, startBot };
