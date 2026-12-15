// No packages or browser downloads: uses the installed Chrome and Node 22+.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = path.join(root, 'tmp');
await mkdir(tempRoot, { recursive: true });
const profile = await mkdtemp(path.join(tempRoot, 'portfolio-browser-'));
const browserPath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
let site = process.argv[2];
let server;
if (!site) {
  const docs = path.join(root, 'docs');
  server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const filename = path.resolve(docs, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!filename.startsWith(docs + path.sep)) { response.writeHead(403).end(); return; }
      const body = await readFile(filename);
      const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript', '.svg': 'image/svg+xml' };
      response.writeHead(200, { 'Content-Type': types[path.extname(filename)] || 'application/octet-stream' }); response.end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${server.address().port}/`;
}
assert.ok(existsSync(browserPath), 'Set CHROME_PATH to an existing Chrome executable.');
assert.ok(['http:', 'https:'].includes(new URL(site).protocol));
const child = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], {
  windowsHide: true, env: { ...process.env, TEMP: tempRoot, TMP: tempRoot }, stdio: ['ignore', 'ignore', 'pipe']
});
let browserSocket;
let browserError = '';
child.on('error', error => { browserError = error.message; });
child.stderr.on('data', chunk => { const match = String(chunk).match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) browserSocket = match[1]; });
const errors = [];
const sockets = [];
async function connect(address) {
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  sockets.push(socket);
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text + ': ' + (message.params.exceptionDetails.exception?.description || ''));
    if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) errors.push(`${message.params.response.status} ${message.params.response.url}`);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject, timer } = pending.get(message.id); clearTimeout(timer); pending.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    }
  });
  return async (method, params = {}) => {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 20000);
      pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
    });
  };
}
try {
  for (let i = 0; i < 100 && !browserSocket && !browserError; i++) await pause(100);
  assert.ok(browserSocket, browserError || 'Chrome did not start a debugging endpoint.');
  const browser = await connect(browserSocket);
  const { targetId } = await browser('Target.createTarget', { url: 'about:blank' });
  const address = new URL(browserSocket);
  const targets = await (await fetch(`http://${address.host}/json/list`)).json();
  const page = await connect(targets.find(target => target.id === targetId).webSocketDebuggerUrl);
  await page('Page.enable'); await page('Runtime.enable'); await page('Network.enable');
  async function evaluate(expression) {
    const result = await page('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async function ready() {
    for (let i = 0; i < 100; i++) {
      if (await evaluate("document.querySelector('#dashboard form') !== null")) return;
      await pause(100);
    }
    throw new Error('The interactive dashboard did not load. ' + JSON.stringify({ errors, body: await evaluate('document.body.innerText.slice(-1600)') }));
  }
  await page('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page('Page.navigate', { url: site }); await ready();
  assert.equal(await evaluate("document.querySelectorAll('.skill-card').length"), 6);
  const desktop = await page('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(tempRoot, 'portfolio-desktop.png'), Buffer.from(desktop.data, 'base64'));
  await evaluate("document.querySelector('#skill-search').value='python'; document.querySelector('#skill-search').dispatchEvent(new Event('input'))");
  assert.equal(await evaluate("document.querySelectorAll('.skill-card').length"), 1);
  await evaluate("document.querySelector('#skill-category').value='Creative'; document.querySelector('#skill-category').dispatchEvent(new Event('change'))");
  assert.equal(await evaluate("document.querySelectorAll('.skill-card').length"), 0);
  await evaluate("document.querySelector('#skill-search').value=''; document.querySelector('#skill-category').value=''; document.querySelector('#skill-search').dispatchEvent(new Event('input')); document.querySelector('[data-skill=\"4\"]').click()");
  assert.equal(await evaluate("document.querySelector('#booking-skill').value"), '4');
  await evaluate("document.querySelector('#session-slot').value='2000-01-01T10:00'; document.querySelector('[data-action=book]').requestSubmit()");
  assert.match(await evaluate("document.querySelector('#message').textContent"), /future session time/);
  assert.equal(await evaluate("document.querySelector('progress').value"), 0);
  await evaluate("document.querySelector('#session-slot').value=new Date(Date.now()+48*3600000).toISOString().slice(0,16); document.querySelector('[data-action=book]').requestSubmit()");
  assert.equal(await evaluate("document.querySelector('progress').value"), 1);
  assert.match(await evaluate("document.querySelector('#dashboard').textContent"), /Python for Problem Solving/);
  await evaluate("document.querySelector('[data-role=mentor]').click(); document.querySelector('[data-action=accept]').requestSubmit()");
  assert.equal(await evaluate("document.querySelector('progress').value"), 2);
  await evaluate("document.querySelector('[data-action=complete]').requestSubmit(); document.querySelector('[data-role=learner]').click()");
  assert.equal(await evaluate("document.querySelector('progress').value"), 3);
  await evaluate("document.querySelector('#review-rating').value='5'; document.querySelector('#review-comment').value='<img src=x onerror=alert(1)> Helpful session!'; document.querySelector('[data-action=review]').requestSubmit()");
  assert.equal(await evaluate("document.querySelector('progress').value"), 4);
  assert.equal(await evaluate("document.querySelectorAll('.review-box img').length"), 0);
  assert.match(await evaluate("document.querySelector('.review-box').textContent"), /<img src=x onerror=alert\(1\)>/);
  await evaluate("document.querySelector('[data-role=admin]').click(); document.querySelector('[data-action=badge]').requestSubmit(); document.querySelector('[data-role=learner]').click()");
  assert.equal(await evaluate("document.querySelector('progress').value"), 5);
  assert.match(await evaluate("document.querySelector('.badge-box').textContent"), /First Session badge/);
  await page('Page.reload');
  for (let i = 0; i < 100; i++) { if (await evaluate("document.querySelector('progress')?.value === 5 && document.readyState === 'complete'")) break; await pause(100); }
  assert.equal(await evaluate("document.querySelector('progress').value"), 5);
  for (const width of [1440, 768, 390, 320]) {
    await page('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 700 });
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `Horizontal overflow at ${width}px`);
  }
  await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('#demo').scrollIntoView({behavior:'instant'})");
  const mobile = await page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await writeFile(path.join(tempRoot, 'portfolio-mobile.png'), Buffer.from(mobile.data, 'base64'));
  await evaluate("document.querySelector('#reset-demo').click()");
  assert.equal(await evaluate("document.querySelector('progress').value"), 0);
  assert.ok(await evaluate("Boolean(document.querySelector('[data-action=book]'))"));
  await evaluate("sessionStorage.setItem('skillswap-public-demo-v1','invalid JSON')");
  await page('Page.reload'); await ready();
  assert.equal(await evaluate("document.querySelector('progress').value"), 0);
  assert.equal(await evaluate("document.querySelector('#storage-notice').hidden"), true);
  assert.deepEqual(errors, [], 'Browser exceptions or failed network requests');
  console.log(`PASS: ${site} — search, booking validation, all roles, review escaping, badges, refresh persistence, reset, state recovery, and responsive widths 320–1440px. No browser exceptions or failed HTTP requests.`);
  await browser('Browser.close');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  for (const socket of sockets) socket.close();
  if (child.exitCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve));
    await Promise.race([exited, pause(3000)]);
    if (child.exitCode === null) { child.kill(); await Promise.race([exited, pause(3000)]); }
  }
  // Only remove the disposable profile made by this test, inside this project.
  assert.equal(path.dirname(profile), tempRoot);
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}
