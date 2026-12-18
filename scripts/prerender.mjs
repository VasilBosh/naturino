/**
 * PRERENDER — прави „снимка“ на готовата страница след build.
 *
 * Защо: сайтът е React. Без JavaScript (както го четат ChatGPT, Claude, Perplexity
 * и част от Google) страницата е празна. Този скрипт отваря сайта в Chrome/Edge,
 * взима готовия HTML и го записва в dist/index.html (и в dist/privacy, dist/terms).
 *
 * За хората нищо не се променя: React зарежда и рисува страницата точно както досега.
 * Текстът на фунията НЕ се пипа — копира се 1:1 от това, което React рисува.
 *
 * Безопасност: ако нещо се обърка (няма Chrome/Edge, грешка), скриптът само пише
 * предупреждение и build-ът продължава с обикновения index.html — деплойът не спира.
 * Изключване: set SKIP_PRERENDER=1 (Windows) преди npm run deploy.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '..', 'dist');
const SITE = 'https://kids.naturinokids.bg';
const ROUTES = ['/', '/privacy', '/terms'];

const log = (m) => console.log(`[prerender] ${m}`);

if (process.env.SKIP_PRERENDER === '1') {
  log('пропуснат (SKIP_PRERENDER=1)');
  process.exit(0);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain',
  '.xml': 'application/xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4',
};

function findBrowser() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(local, 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function startServer(template) {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    let file = path.join(DIST, urlPath);
    if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      return fs.createReadStream(file).pipe(res);
    }
    // SPA: всеки друг път връща оригиналния (празен) index.html
    res.writeHead(200, { 'Content-Type': MIME['.html'] });
    res.end(template);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function snapshot(browser, origin, route) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.setRequestInterception(true);
  // Само нашите файлове — без Facebook Pixel, Google Ads, Clarity, видео и т.н.
  // (за да не се броят фалшиви посещения и да е бързо).
  page.on('request', (r) => (r.url().startsWith(origin) ? r.continue() : r.abort()));
  page.on('pageerror', (e) => log(`грешка в страницата ${route}: ${e.message}`));

  await page.goto(origin + route, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction(
    () => (document.getElementById('root')?.innerText || '').trim().length > 500,
    { timeout: 30000 },
  );
  await new Promise((r) => setTimeout(r, 1500));

  const result = await page.evaluate(() => {
    const root = document.getElementById('root');
    const clone = root.cloneNode(true);
    // Махаме плаващите елементи (бисквитки, чат, sticky бутон, попъпи),
    // за да не „мигнат“ преди React да зареди. React ги показва както досега.
    const live = root.querySelectorAll('*');
    const cl = clone.querySelectorAll('*');
    const toRemove = [];
    live.forEach((el, i) => {
      if (getComputedStyle(el).position === 'fixed') toRemove.push(cl[i]);
    });
    toRemove.forEach((el) => el.remove());
    clone.querySelectorAll('script, iframe, noscript').forEach((el) => el.remove());
    return { html: clone.innerHTML, text: clone.innerText.length, title: document.title };
  });
  await page.close();
  return result;
}

function setCanonical(html, url) {
  return html
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`)
    .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" />`);
}

async function main() {
  const indexPath = path.join(DIST, 'index.html');
  if (!fs.existsSync(indexPath)) throw new Error('няма dist/index.html — първо vite build');
  const template = fs.readFileSync(indexPath, 'utf8');
  if (!template.includes('<div id="root"></div>')) throw new Error('не намирам <div id="root"></div>');

  const executablePath = findBrowser();
  if (!executablePath) throw new Error('не намирам Chrome или Edge на компютъра');

  let puppeteer;
  try { puppeteer = (await import('puppeteer-core')).default; }
  catch { throw new Error('липсва puppeteer-core — пусни веднъж: npm install'); }

  const server = await startServer(template);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });

  const outputs = [];
  try {
    for (const route of ROUTES) {
      const snap = await snapshot(browser, origin, route);
      if (snap.text < 500) throw new Error(`страницата ${route} излезе почти празна (${snap.text} знака)`);
      const url = SITE + (route === '/' ? '/' : route + '/');
      let html = template.replace('<div id="root"></div>', `<div id="root">${snap.html}</div>`);
      html = setCanonical(html, url);
      if (route !== '/') {
        html = html.replace(/<title>[^<]*<\/title>/, `<title>${snap.title}</title>`);
        // данните за продукта/фирмата остават само на главната страница
        html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/g, '');
      }
      const out = route === '/' ? indexPath : path.join(DIST, route.slice(1), 'index.html');
      outputs.push({ out, html, route, text: snap.text });
    }
  } finally {
    await browser.close();
    server.close();
  }

  // Записваме чак накрая — или всичко, или нищо.
  for (const o of outputs) {
    fs.mkdirSync(path.dirname(o.out), { recursive: true });
    fs.writeFileSync(o.out, o.html);
    log(`готово ${o.route} → ${path.relative(DIST, o.out)} (${o.text} знака текст)`);
  }
}

main().catch((e) => {
  console.warn(`[prerender] ⚠️ ПРОПУСНАТ: ${e.message}`);
  console.warn('[prerender] Сайтът ще се деплойне както досега (без снимката за AI/Google).');
  process.exit(0);
});
