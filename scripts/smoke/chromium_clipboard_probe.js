// ============================================================================
// Check clipboard copy on the main target, Chromium (installed Google Chrome) (run manually)
// Tries both the app's button and passing a Promise<Blob> directly in the page. Setup as in webkit_smoke.js.
// ============================================================================
const { chromium } = require('playwright');
const path = require('path');
const FX = path.join(__dirname, 'fixtures');
(async () => {
  const browser = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const ctx = await browser.newContext({ locale: 'ja-JP' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  const warns = []; page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') warns.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '../../dist/index.html'));
  await page.locator('#cntRow button', { hasText: /^2$/ }).first().click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'ct_dummy.png'), path.join(FX, 'endo_dummy.jpg')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled);

  // Current implementation
  await page.locator('#copyBtn').click(); await page.waitForTimeout(800);
  const label = (await page.locator('#copyBtn .out-btn-copy-label').innerText()).trim();
  const copied = await page.evaluate(() => window.I18n.t('export.copied'));
  console.log(`${label === copied ? 'PASS' : 'FAIL'}  Chrome copy via the app button — "${label}" ${warns.join(' | ')}`);
  // Read the clipboard back and confirm it is a PNG
  const readBack = await page.evaluate(async () => { try { const items = await navigator.clipboard.read(); return items.map((i) => i.types.join(',')).join(';'); } catch (e) { return `${e.name}: ${e.message}`; } });
  console.log(`${/image\/png/.test(readBack) ? 'PASS' : 'FAIL'}  Chrome clipboard read-back — ${readBack}`);

  // Promise<Blob> approach
  await page.evaluate(() => {
    window.__copyProbe = null;
    document.getElementById('copyBtn').addEventListener('click', (ev) => {
      ev.stopImmediatePropagation();
      const canvas = document.querySelector('#figWrap canvas');
      const blobPromise = new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })])
        .then(() => { window.__copyProbe = 'ok'; }).catch((e) => { window.__copyProbe = `${e.name}: ${e.message}`; });
    }, { capture: true });
  });
  await page.locator('#copyBtn').click();
  await page.waitForFunction(() => window.__copyProbe !== null, null, { timeout: 5000 }).catch(() => {});
  const probe = await page.evaluate(() => window.__copyProbe);
  console.log(`${probe === 'ok' ? 'PASS' : 'FAIL'}  Chrome copy with Promise<Blob> — ${probe}`);
  console.log('UA:', await page.evaluate(() => navigator.userAgent));
  await browser.close();
})().catch((e) => { console.error('SCRIPT ERROR', e.message); process.exit(1); });
