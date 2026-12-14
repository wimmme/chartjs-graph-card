// Smoke test: renders the test pages with the built dist/ in headless Chrome and fails on
// page errors, card errors and empty charts. No dependencies; set CHROME to override the browser.
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PAGES = [
  { path: '/test/index.html', charts: true },
  { path: '/test/unavail.html', charts: false }, // entity unavailable: no error, chart may be empty
  { path: '/test/regress.html', charts: false }, // history cache and colour escaping
];
const CHROME = [
  process.env.CHROME,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((p) => p && existsSync(p));
if (!CHROME) throw new Error('Chrome not found, set the CHROME environment variable');

// Runs in the page, before the card is loaded.
function probe(needCharts) {
  const errors = [];
  addEventListener('error', (e) => errors.push(e.message || `failed to load ${e.target?.src}`), true);
  addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
  const orig = console.error;
  console.error = (...a) => { errors.push(a.map(String).join(' ')); orig(...a); };

  const painted = (c) => {
    if (!c.width || !c.height) return false;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) return true;
    return false;
  };
  const check = () => {
    const cards = [...document.querySelectorAll('chartjs-graph-card')];
    const problems = [];
    if (!cards.length) problems.push('no cards on the page');
    cards.forEach((el, i) => {
      const name = `card ${i + 1} (${el._config?.header?.title ?? 'untitled'})`;
      const err = el.shadowRoot?.getElementById('err')?.textContent;
      if (err) problems.push(`${name}: ${err}`);
      const canvases = [...(el.shadowRoot?.querySelectorAll('canvas') ?? [])];
      if (needCharts && (!canvases.length || !canvases.every(painted))) problems.push(`${name}: empty chart`);
    });
    return { cards: cards.length, problems };
  };
  const t0 = performance.now();
  const timer = setInterval(() => {
    const r = check();
    const age = performance.now() - t0;
    if (age < 4000 || (r.problems.length && age < 20000) || (window.testsRunning && age < 50000)) return;
    if (window.testsRunning) errors.push('tests did not finish');
    clearInterval(timer);
    fetch('/result', { method: 'POST', body: JSON.stringify({ cards: r.cards, problems: [...errors, ...r.problems] }) });
  }, 500);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
let report;
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/result') {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.end();
    report(JSON.parse(body));
    return;
  }
  if (pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
  try {
    let data = await readFile(join(ROOT, normalize(pathname)));
    const page = PAGES.find((p) => p.path === pathname);
    if (page) data = data.toString().replace('<head>', () => `<head><script>(${probe})(${page.charts})</script>`);
    res.writeHead(200, { 'content-type': TYPES[extname(pathname)] ?? 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

async function run(page) {
  const profile = await mkdtemp(join(tmpdir(), 'cgc-smoke-'));
  const url = `http://127.0.0.1:${server.address().port}${page.path}`;
  const result = new Promise((r) => { report = r; });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--window-size=1000,9000', `--user-data-dir=${profile}`, url], { stdio: 'ignore' });
  const exited = new Promise((r) => { chrome.on('exit', r); chrome.on('error', r); });
  let timer;
  const timeout = new Promise((r) => { timer = setTimeout(r, 60000, { cards: 0, problems: ['no result within 60 s'] }); });
  const out = await Promise.race([result, timeout]);
  clearTimeout(timer);
  chrome.kill();
  await exited;
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {});
  return out;
}

let failed = false;
for (const page of PAGES) {
  const { cards, problems } = await run(page);
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${page.path} (${cards} cards)`);
  problems.forEach((p) => console.log(`     - ${p}`));
  failed ||= problems.length > 0;
}
server.close();
process.exit(failed ? 1 : 0);
