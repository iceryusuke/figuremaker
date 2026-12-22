// ============================================================================
// Browser check for the distributed ZIP (run manually; not part of npm test)
// ----------------------------------------------------------------------------
// Opens dist/index.html from file:// in WebKit, the engine Safari uses, and checks the main flows.
// Enabling WebDriver on real Safari needs admin rights, so Playwright's WebKit is used here.
//
// Setup (once): cd scripts/smoke && npm i --no-save playwright@1.56.1 && npx playwright install webkit
// Run:          npm run dist && uv run scripts/smoke/make_fixtures.py scripts/smoke/fixtures && node scripts/smoke/webkit_smoke.js
// Output:       scripts/smoke/out/ (results JSON, screenshots, exported PNG)
// ============================================================================
const { webkit } = require('playwright');
const path = require('path');
const fs = require('fs');

const S = path.join(__dirname, 'out'); fs.mkdirSync(S, { recursive: true });
const DIST = path.resolve(__dirname, '../../dist/index.html');
const FX = path.join(__dirname, 'fixtures');
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

(async () => {
  const browser = await webkit.launch({ headless: false });
  const context = await browser.newContext({ locale: 'ja-JP', acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const warns = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); if (m.type() === 'warning') warns.push(m.text()); });

  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('file://' + DIST);
  await page.waitForTimeout(500);

  // 1. Are all scripts loaded over file://?
  const globals = ['FigureLayout','Annotations','AnnotationState','PngExport','HistoryManager','RuntimeBridge','I18n','TiffDecoder','PanelIO','PanelRendering','AppSnapshot','SelectionState','EditorInteractions','ArrowOverlay','Renderer','AnnotationControls','AppFileLoader','AppOutput','AppEvents','AppDom','AppConstants','AppViewHelpers','AppState','AppHistory','AppSelectionHelpers','AppOutputHelpers','AppFileHelpers'];
  const missing = await page.evaluate((g) => g.filter((n) => typeof window[n] === 'undefined'), globals);
  ok('all scripts load from file://', missing.length === 0, missing.length ? 'missing: ' + missing.join(',') : `${globals.length} modules`);

  // 2. Starts with the Japanese UI
  const addLabel = await page.locator('#emptyAddBtn').innerText();
  ok('Japanese UI appears in a ja-JP environment', /画像/.test(addLabel), `empty-canvas button text: "${addLabel.trim()}"`);

  // 3. Set the panel count to 2 and load a PNG + a JPEG
  await page.locator('#cntRow button', { hasText: /^2$/ }).first().click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'ct_dummy.png'), path.join(FX, 'endo_dummy.jpg')]);
  await page.waitForFunction(() => !document.getElementById('exportBtn').disabled, null, { timeout: 5000 }).catch(() => {});
  const canvasCount = await page.locator('#figWrap canvas').count();
  const noticeOk = await page.locator('#pnotice .notice.ok').count();
  ok('PNG / JPEG load into 2 panels', canvasCount >= 2 && noticeOk === 1, `canvas=${canvasCount}, ready notice=${noticeOk}`);

  // 4. Dragging a panel moves the image (rendered pixels change)
  const pixelHash = async () => page.evaluate(() => {
    const c = document.querySelector('#figWrap canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h;
  });
  const before = await pixelHash();
  const c0 = await page.locator('#figWrap canvas').first().boundingBox();
  await page.mouse.move(c0.x + c0.width / 2, c0.y + c0.height / 2);
  await page.mouse.down();
  await page.mouse.move(c0.x + c0.width / 2 + 60, c0.y + c0.height / 2 + 40, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const after = await pixelHash();
  ok('panel image can be moved by dragging', before !== after, `pixel hash ${before} → ${after}`);

  // 5. Gray/Color toggle (set panel 1 to Gray)
  const pixelHash2 = async () => page.evaluate(() => {
    const c = document.querySelectorAll('#figWrap canvas')[1];
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h;
  });
  const grayBtn = page.locator('.pmode-opt', { hasText: /gray/i }).nth(1); // Gray of the 2nd image (the color one)
  const grayExists = (await grayBtn.count()) > 0;
  let grayChanged = false, activeText = '';
  if (grayExists) { const b = await pixelHash2(); await grayBtn.click(); await page.waitForTimeout(200); grayChanged = (await pixelHash2()) !== b; activeText = await page.locator('.pmode-row').nth(1).locator('.pmode-opt.active').innerText(); }
  ok('switching to Gray changes the rendering (2nd, color image)', grayExists && grayChanged && /gray/i.test(activeText), grayExists ? `active="${activeText.trim()}", rendering changed=${grayChanged}` : 'Gray button not found');

  // 6. Add an annotation and drag it
  await page.locator('#figWrap canvas').first().click({ position: { x: 10, y: 10 } });
  await page.locator('#addArrowBtn').click();
  await page.waitForTimeout(200);
  const arrowCount = await page.locator('.parrow').count();
  const a0 = await page.locator('.parrow').first().boundingBox().catch(() => null);
  let arrowMoved = false;
  if (a0) {
    await page.mouse.move(a0.x + a0.width / 2, a0.y + a0.height / 2);
    await page.mouse.down(); await page.mouse.move(a0.x + a0.width / 2 + 50, a0.y + a0.height / 2 + 30, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(200);
    const a1 = await page.locator('.parrow').first().boundingBox();
    arrowMoved = Math.abs(a1.x - a0.x) > 20;
  }
  ok('an annotation (arrowhead) can be added and dragged', arrowCount === 1 && arrowMoved, `parrow=${arrowCount}, moved=${arrowMoved}`);

  // 7. Copy to clipboard (success judged by the button text)
  const copiedText = await page.evaluate(() => window.I18n.t('export.copied'));
  const failedText = await page.evaluate(() => window.I18n.t('export.copyFailed'));
  await page.locator('#copyBtn').click();
  await page.waitForTimeout(800);
  const copyLabel = (await page.locator('#copyBtn .out-btn-copy-label').innerText()).trim();
  ok('PNG can be copied to the clipboard (via the app button)', copyLabel === copiedText, `label: "${copyLabel}"  warn: ${warns.slice(-1).join(' ')}`);

  // 7b. Probe: does passing Promise<Blob> to ClipboardItem synchronously in the user gesture work? (in-page only)
  await page.evaluate(() => {
    window.__copyProbe = null; window.__probeMode = 'promise';
    document.getElementById('copyBtn').addEventListener('click', (ev) => {
      if (window.__probeMode !== 'promise') return;
      ev.stopImmediatePropagation();
      const canvas = document.querySelector('#figWrap canvas');
      const blobPromise = new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })])
        .then(() => { window.__copyProbe = 'ok'; })
        .catch((e) => { window.__copyProbe = `${e.name}: ${e.message}`; });
    }, { capture: true });
  });
  await page.locator('#copyBtn').click();
  await page.waitForFunction(() => window.__copyProbe !== null, null, { timeout: 5000 }).catch(() => {});
  const probe = await page.evaluate(() => window.__copyProbe);
  ok('(probe) copy works when passing a Promise<Blob>', probe === 'ok', `result: ${probe}`);

  // 7c. Probe: does a write made after awaiting the Blob fail? (to isolate the cause)
  await page.evaluate(() => {
    window.__copyProbe2 = null; window.__probeMode = 'await';
    document.getElementById('copyBtn').addEventListener('click', async (ev) => {
      if (window.__probeMode !== 'await') return;
      ev.stopImmediatePropagation();
      const canvas = document.querySelector('#figWrap canvas');
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); window.__copyProbe2 = 'ok'; }
      catch (e) { window.__copyProbe2 = `${e.name}: ${e.message}`; }
    }, { capture: true });
  });
  await page.locator('#copyBtn').click();
  await page.waitForFunction(() => window.__copyProbe2 !== null, null, { timeout: 5000 }).catch(() => {});
  const probe2 = await page.evaluate(() => window.__copyProbe2);
  ok('(isolation) write after awaiting the Blob fails (the ordering used before the fix)', probe2 !== null && probe2 !== 'ok', `result: ${probe2}`);

  // 8. PNG export (Safari has no showSaveFilePicker, so the download path)
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
    page.locator('#exportBtn').click(),
  ]);
  let pngOk = false, pngPath = '';
  if (download) { pngPath = path.join(S, 'webkit_export.png'); await download.saveAs(pngPath); const b = fs.readFileSync(pngPath); pngOk = b.slice(1, 4).toString() === 'PNG' && b.includes('pHYs'); }
  ok('PNG export (download path) works and includes pHYs', pngOk, download ? `${pngPath}` : 'no download event fired');

  // 9. Load an LZW TIFF as the 3rd image
  await page.locator('#cntRow button', { hasText: /^3$/ }).first().click();
  await page.setInputFiles('#fileInput', [path.join(FX, 'ct_dummy_lzw.tif')]);
  await page.waitForTimeout(800);
  const canvasCount3 = await page.locator('#figWrap canvas').count();
  const warn = await page.locator('#pnotice .notice.warn').allInnerTexts();
  const thumbs3 = await page.locator('#plist img').count();
  ok('LZW-compressed TIFF loads (no conversion notice)', thumbs3 === 3 && warn.length === 0, `images=${thumbs3}, notice=${JSON.stringify(warn)}`);

  // 10. Undo works
  await page.locator('#undoBtn').click(); await page.waitForTimeout(200);
  const thumbsAfterUndo = await page.locator('#plist img').count();
  ok('Undo works', thumbsAfterUndo === 2, `images 3 → ${thumbsAfterUndo}`);

  await page.screenshot({ path: path.join(S, 'webkit_final.png'), fullPage: false });
  ok('no page or console errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  // blob: is a URL pointing to a loaded image file within the page. It is not external communication
  const nonFile = requests.filter((u) => !u.startsWith('file://') && !u.startsWith('blob:'));
  ok('no requests other than file://', nonFile.length === 0, nonFile.length ? nonFile.slice(0,3).join(',') : `${requests.length} requests, all file://`);

  const ua = await page.evaluate(() => navigator.userAgent);
  console.log('\nUA:', ua);
  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} pass`);
  fs.writeFileSync(path.join(S, 'webkit_results.json'), JSON.stringify({ ua, results, errors }, null, 2));
  await browser.close();
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(1); });
