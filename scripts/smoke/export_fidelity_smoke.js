// ============================================================================
// Export fidelity (run manually; included in npm run smoke)
// ----------------------------------------------------------------------------
// 1. Does the right edge of a right-aligned panel label (tr / br) land at the same place in preview and export?
//    Export used to hard-code a 0.7em glyph width: I drifted left, M and W ran past the preview box.
// 2. Does downscaling a Gray panel on export avoid moiré on fine patterns?
//    Gray draws a converted canvas, so the default imageSmoothingQuality gave far stronger moiré than Color.
//
// Run:    node scripts/smoke/export_fidelity_smoke.js
// Output: scripts/smoke/out/export_fidelity_results.json
// ============================================================================
const playwright = require('playwright');
const path = require('path');
const fs = require('fs');

const ENGINE = process.env.SMOKE_ENGINE || 'chromium';
const OUT = path.join(__dirname, 'out');
const PAGE = path.resolve(__dirname, '../../index.html');
const FX = path.join(__dirname, 'fixtures');
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await playwright[ENGINE].launch();
  const context = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto('file://' + PAGE);
  await page.waitForTimeout(400);

  // --- 1. Label right edge ----------------------------------------------------
  await page.setInputFiles('#fileInput', [path.join(FX, 'ct_dummy.png')]);
  await page.waitForTimeout(500);

  for (const position of ['tr', 'br']) {
    for (const letter of ['I', 'M', 'W']) {
      // Is the exported text's ink (diff against no label) inside the preview label box (advance width)?
      // The box includes side bearings, so ink sits slightly inside it. Same relation as left-aligned (tl).
      const r = await page.evaluate(([pos, ch]) => {
        const set = (id, value) => {
          const el = document.getElementById(id);
          if (el.type === 'checkbox') el.checked = value; else el.value = value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.dispatchEvent(new Event('input', { bubbles: true }));
        };
        set('showLabel', false);
        const off = generateOutput();
        const offPx = off.getContext('2d').getImageData(0, 0, off.width, off.height).data;
        set('lblSingle', ch); set('lblPos', pos); set('showLabel', true);
        const on = generateOutput();
        const onPx = on.getContext('2d').getImageData(0, 0, on.width, on.height).data;
        // Make export coords cell-relative; look only inside the cell (drops the gap inset and other cells' text)
        const cellOut = window.FigureLayout.getCellRect(state.layout.cells[0], 1, getFigureMetrics());
        let minX = Infinity; let maxX = -1;
        for (let y = cellOut.y; y < cellOut.y + cellOut.height; y += 1) {
          for (let x = cellOut.x; x < cellOut.x + cellOut.width; x += 1) {
            const i = (y * on.width + x) * 4;
            if (Math.abs(onPx[i] - offPx[i]) + Math.abs(onPx[i + 1] - offPx[i + 1]) > 40) {
              minX = Math.min(minX, x - cellOut.x); maxX = Math.max(maxX, x - cellOut.x);
            }
          }
        }
        const badge = document.querySelector('.pov[data-panel-index="0"] .pbadge');
        const cell = badge.parentElement.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(badge);
        const box = range.getBoundingClientRect();
        return {
          text: badge.textContent,
          ink: [minX / cellOut.width, maxX / cellOut.width],
          box: [(box.left - cell.left) / cell.width, (box.right - cell.left) / cell.width],
        };
      }, [position, letter]);
      const slack = 0.004; // rounding margin (0.4% of cell width)
      const inside = r.text === letter && r.ink[0] >= r.box[0] - slack && r.ink[1] <= r.box[1] + slack;
      ok(`label ${position} "${letter}" stays within its preview position on export`, inside,
        `ink ${r.ink.map((v) => v.toFixed(3)).join('–')} / preview ${r.box.map((v) => v.toFixed(3)).join('–')}`);
    }
  }

  // --- 2. No moiré when Gray is downscaled -----------------------------------
  await page.goto('file://' + PAGE);
  await page.waitForTimeout(400);
  const stripes = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000; canvas.height = 4000;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 4000, 4000);
    ctx.fillStyle = '#fff';
    for (let x = 0; x < 4000; x += 3) ctx.fillRect(x, 0, 1, 4000);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.setInputFiles('#fileInput', { name: 'stripes.png', mimeType: 'image/png', buffer: Buffer.from(stripes, 'base64') });
  await page.waitForTimeout(1000);
  const spread = () => page.evaluate(() => {
    const canvas = generateOutput();
    const px = canvas.getContext('2d').getImageData(0, Math.floor(canvas.height / 2), canvas.width, 1).data;
    let s = 0; let s2 = 0;
    for (let i = 0; i < px.length; i += 4) { s += px[i]; s2 += px[i] * px[i]; }
    const n = px.length / 4; const m = s / n;
    return Math.sqrt(s2 / n - m * m);
  });
  const colorSpread = await spread();
  await page.locator('.pmode-opt[data-mode="gray"]').first().click();
  await page.waitForTimeout(400);
  const graySpread = await spread();
  // Before the fix: Color 23 / Gray 84. Gray within 1.5x of Color means the downscale is smooth
  ok('downscaled export of a Gray panel has moiré comparable to Color', graySpread <= colorSpread * 1.5,
    `pixel spread Color ${colorSpread.toFixed(1)} / Gray ${graySpread.toFixed(1)}`);

  ok('no JS errors', errors.length === 0, errors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'export_fidelity_results.json'), JSON.stringify({ engine: ENGINE, results }, null, 2));
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} pass (${ENGINE})`);
  process.exit(passed === results.length ? 0 : 1);
})();
