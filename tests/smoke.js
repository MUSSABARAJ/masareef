// Opens the app in a real browser and checks what would hurt most if it broke: people's saved months.
// Run: node tests/smoke.js   (needs Playwright with Chromium)
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const types = { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' };
const server = http.createServer((q, r) => {
  const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(f));
});

(async () => {
  await new Promise(ok => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const errors = [];
  const open = async (ctx, before) => {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => { p.said = d.message(); d.accept(); });
    if (before) await p.addInitScript(before);
    await p.goto(url); return p;
  };
  const add = async (p, month, elec) => {
    await p.click('#t_addbtn'); await p.fill('#inMonth', month); await p.dispatchEvent('#inMonth', 'change');
    await p.fill('#inElec', String(elec)); await p.click('#t_save');
  };
  const stored = p => p.evaluate(() => JSON.parse(localStorage.masareef || '[]').map(m => m.month + ':' + m.elec).join(' '));

  let ctx = await browser.newContext({ locale: 'ar', viewport: { width: 390, height: 800 } });
  const a = await open(ctx), b = await open(ctx);
  await add(a, '2026-10', 30); await add(b, '2026-11', 40); await add(a, '2026-12', 50);
  assert.equal(await stored(a), '2026-10:30 2026-11:40 2026-12:50', 'two windows keep each other\'s months');
  await b.waitForFunction(() => data.length === 3);
  await add(a, '2026-10', 33);
  assert.equal(await stored(a), '2026-10:33 2026-11:40 2026-12:50', 'editing an old month changes only that month');
  assert.equal(await a.evaluate(() => csvCell('=1+1') + csvCell(-5)), "'=1+1-5", 'formulas in names are not run by Excel');
  for (const l of await a.$$eval('#langSel option', o => o.map(x => x.value))) {
    await a.selectOption('#langSel', l);
    assert(!/undefined|NaN/.test(await a.innerText('body')), 'broken text in ' + l);
  }
  await ctx.close();

  // Amounts in Arabic digits are read, a doubtful one is asked about, and saved months open as they were
  ctx = await browser.newContext({ locale: 'ar', viewport: { width: 390, height: 800 } });
  const old = [{ month: '2026-09', cur: 'JOD', elec: 35.5, water: 0, gas: 7.125, fuel: 1250, net: 22, food: 0.5, custom: { name: 'جوال', val: 12 } }];
  const e = await open(ctx, `if (!localStorage.masareef) localStorage.masareef = ${JSON.stringify(JSON.stringify(old))}`);
  const all = () => e.evaluate(() => JSON.parse(localStorage.masareef));
  await e.evaluate(() => openSheet('2026-09')); await e.click('#t_save');
  assert.deepEqual(await all(), old, 'opening and saving an old month changes nothing');
  await add(e, '2026-10', '١٬٢٣٤٫٥'); assert.equal((await all())[1].elec, 1234.5);
  await e.evaluate(() => openSheet('2026-10')); await e.fill('#inWater', '0,500'); await e.fill('#inElec', '1,250'); await e.click('#t_save');
  assert(await e.isVisible('#badamt')); assert.match(await e.innerText('#badamt'), /1250 \/ 1\.25/);
  assert.equal((await all())[1].elec, 1234.5, 'nothing is saved while an amount is in doubt');
  await e.fill('#inElec', '1250'); await e.click('#t_save'); assert.equal(await e.locator('#badamt').count(), 0);
  assert.deepEqual([(await all())[1].elec, (await all())[1].water], [1250, 0.5]);
  await e.click('#setBtn'); await e.fill('#goalList input', '٤٠'); await e.click('#t_done');
  assert.equal(await e.evaluate(() => loadSet().goals.elec), 40);
  await e.click('#setBtn'); await e.fill('#goalList input', 'abc'); await e.click('#t_done');
  assert(await e.isVisible('#ovSet')); assert.equal(await e.evaluate(() => loadSet().goals.elec), 40, 'an unreadable goal keeps the saved one');
  // Every field has a name for screen readers, in every language
  for (const l of await e.$$eval('#langSel option', o => o.map(x => x.value))) {
    await e.evaluate(x => { setLang(x); openSet(); }, l);
    assert.deepEqual(await e.$$eval('input:not([type=file]),select', els => els.filter(i => !i.getAttribute('aria-label') && ![...i.labels].some(x => x.textContent.trim())).map(i => i.id || i.dataset.k)), [], 'fields without a name in ' + l);
  }
  await ctx.close();

  // The phone refuses to save: say so, and never say "restored"
  ctx = await browser.newContext({ locale: 'en', viewport: { width: 390, height: 800 } });
  const c = await open(ctx, () => { Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); }; });
  await add(c, '2026-12', 20);
  assert(await c.isVisible('.remind.bad'), 'warning is shown when saving fails');
  await add(c, '2026-11', 10);
  assert.equal(await c.evaluate(() => data.length), 2, 'unsaved months stay on screen');
  await c.setInputFiles('#inImport', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('{"data":[{"month":"2026-01","elec":9}],"settings":{}}') });
  await c.waitForFunction(() => data.length === 3); await c.waitForTimeout(50);
  assert(/not saved/.test(c.said), 'failed restore is reported');
  await ctx.close();

  // Unreadable storage is set aside, not lost
  ctx = await browser.newContext();
  const d = await open(ctx, () => { if (!localStorage.masareef_damaged) localStorage.masareef = '[{"month":'; });
  await add(d, '2026-12', 5);
  assert.equal(await d.evaluate(() => localStorage.masareef_damaged), '[{"month":');
  await ctx.close();

  assert.deepEqual(errors, []);
  await browser.close(); server.close();
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
