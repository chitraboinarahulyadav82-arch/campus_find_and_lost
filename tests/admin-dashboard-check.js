'use strict';
const { chromium } = require('playwright-core');
const fs = require('fs');
const assert = require('assert/strict');
const executablePath = process.env.TEST_BROWSER_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].find(p => fs.existsSync(p));
async function main() {
  const browser = await chromium.launch({ executablePath, headless: !process.env.SHOW_DEVTOOLS,
    devtools: Boolean(process.env.SHOW_DEVTOOLS) });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    const errors = [], failures = [], assets = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', r => failures.push('Request failed: ' + r.url() + ' ' + r.failure()?.errorText));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', r => {
      if (r.status() >= 400) failures.push(r.status() + ' ' + r.url());
      if (/\.(css|js)(\?|$)/.test(r.url())) assets.push(r.status() + ' ' + new URL(r.url()).pathname);
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Log.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    cdp.on('Log.entryAdded', ({ entry }) => { if (entry.level === 'error') errors.push(entry.text); });
    await page.goto('http://localhost:5000/login.html');
    await page.locator('#email').fill('admin@campusfind.edu');
    await page.locator('#password').fill('Password123');
    await page.locator('#login-submit').click();
    await page.waitForURL('**/admin-dashboard.html');
    await page.locator('#admin-kpis .kpi-card').first().waitFor();
    console.log('Desktop', await page.evaluate(() => ({
      background: getComputedStyle(document.body).backgroundColor,
      sidebar: getComputedStyle(document.querySelector('.sidebar')).position,
      canvases: [...document.querySelectorAll('canvas')].map(c => ({ id: c.id, width: c.clientWidth, height: c.clientHeight })),
      chartJs: typeof window.Chart
    })));
    console.log('Assets', assets.join('\n'));
    console.log('Failures', failures, 'Console', errors);
    if (process.env.CHECK_CHARTS) {
      assert.equal(await page.evaluate(() => typeof window.Chart), 'function');
      assert.equal(await page.evaluate(() => Object.keys(window.Chart.instances).length), 4);
      assert.deepEqual(await page.evaluate(() => ['chart-monthly','chart-status','chart-category','chart-location']
        .map(id => Chart.getChart(id).config.type)), ['line','doughnut','bar','bar']);
      const chartCheck = await page.evaluate(async () => {
        const response = await CampusAPI.get('/admin/dashboard');
        const rows = response.data.charts.by_category;
        const chart = Chart.getChart('chart-category');
        const empty = document.createElement('div');
        empty.className = 'chart-canvas-wrap';
        const canvas = document.createElement('canvas'); canvas.id = 'empty-test';
        empty.appendChild(canvas); document.body.appendChild(empty);
        CampusCharts.drawBarChart(canvas, [], []);
        const emptyVisible = !empty.querySelector('.chart-empty').hidden && canvas.hidden;
        empty.remove();
        return { matches: JSON.stringify(chart.data.datasets[0].data) === JSON.stringify(rows.map(r => r.count)), emptyVisible };
      });
      assert(chartCheck.matches && chartCheck.emptyVisible);
      await page.screenshot({ path: 'tests/admin-dashboard-desktop.png', fullPage: true });
      const downloadPromise = page.waitForEvent('download');
      await page.locator('#export-csv-btn').click();
      const download = await downloadPromise;
      console.log('CSV', download.suggestedFilename());
      const csv = fs.readFileSync(await download.path(), 'utf8');
      assert(csv.includes('report_code') || csv.includes('Item ID'));
      for (const label of ['Item name', 'Category', 'Report type', 'Location', 'Recovery status', 'Created date'])
        assert(csv.includes(label), 'Missing CSV column ' + label);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(800);
      console.log('Mobile', await page.evaluate(() => ({
        viewport: innerWidth, pageWidth: document.documentElement.scrollWidth,
        canvases: [...document.querySelectorAll('canvas')].map(c => [c.id, c.clientWidth, c.clientHeight]),
        overflow: [...document.querySelectorAll('body *')].filter(el => {
          const r = el.getBoundingClientRect(); return r.right > innerWidth + 1 && r.width > 0;
        }).slice(0, 12).map(el => [el.tagName, el.className, Math.round(el.getBoundingClientRect().right)])
      })));
      await page.screenshot({ path: 'tests/admin-dashboard-mobile.png', fullPage: true });
      assert.equal(errors.length, 0, errors.join('\n'));
      assert.equal(failures.length, 0, failures.join('\n'));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('#sidebar-toggle-btn').click();
      assert(await page.locator('#app-sidebar').evaluate(el => el.classList.contains('open')));
      await page.mouse.click(330, 300);
      assert(!(await page.locator('#app-sidebar').evaluate(el => el.classList.contains('open'))));
      if (process.env.SHOW_DEVTOOLS) await page.waitForTimeout(1500);
    }
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
