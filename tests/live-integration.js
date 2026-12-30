'use strict';
// Uses an isolated, disposable database on a local MongoDB replica set.
const assert = require('assert/strict');
const { spawn } = require('child_process');
const fs = require('fs');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { chromium } = require('playwright-core');
const dbName = 'campusfind_test_' + Date.now();
const uri = 'mongodb://127.0.0.1:27017/' + dbName + '?replicaSet=campusfind-rs';
const base = 'http://127.0.0.1:5017';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let server, browser;
async function api(route, method = 'GET', body, token) {
  const response = await fetch(base + '/api' + route, { method, headers: {
    ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {})
  }, body: body ? JSON.stringify(body) : undefined });
  const json = await response.json();
  assert(response.ok, method + ' ' + route + ': ' + JSON.stringify(json));
  return json.data;
}
async function login(page, email) {
  await page.goto(base + '/login.html');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill('TestPassword123');
  await page.locator('#login-submit').click();
  await page.waitForURL(url => !url.pathname.includes('login'));
}
async function main() {
  await mongoose.connect(uri);
  const { User, Category, Location, Item, Claim, Log, Counter } = require('../backend/models/live');
  await Promise.all([User.init(), Category.init(), Location.init(), Item.init(), Claim.init(), Log.init()]);
  await User.create({ id: 1, full_name: 'Test Admin', email: 'admin@test.example',
    password_hash: await bcrypt.hash('TestPassword123', 10), role: 'admin' });
  await Category.create({ id: 1, name: 'Electronics' });
  await Location.create({ id: 1, name: 'Library' });
  await Counter.insertMany(['users','categories','locations'].map(_id => ({ _id, value: 1 })));
  server = spawn(process.execPath, ['backend/server.js'], { env: { ...process.env, PORT: '5017', MONGODB_MODE: 'local', MONGODB_DB_NAME: dbName, MONGODB_URI: uri },
    stdio: ['ignore','pipe','pipe'], windowsHide: true });
  let output = '';
  server.stdout.on('data', d => { output += d; });
  server.stderr.on('data', d => { output += d; });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + '/api/health')).ok) break; } catch (_) {}
    if (i === 99) throw new Error('Server startup failed: ' + output);
    await sleep(300);
  }
  const a = await api('/auth/register', 'POST', { full_name: 'Test Reporter', email: 'reporter@test.example', password: 'TestPassword123' });
  const b = await api('/auth/register', 'POST', { full_name: 'Test Claimant', email: 'claimant@test.example', password: 'TestPassword123' });
  const admin = await api('/auth/login', 'POST', { email: 'admin@test.example', password: 'TestPassword123' });
  const executablePath = process.env.TEST_BROWSER_PATH || [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ].find(p => fs.existsSync(p));
  if (!executablePath) throw new Error('Set TEST_BROWSER_PATH to a Chromium browser executable.');
  browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  const first = await browser.newContext();
  const second = await browser.newContext();
  const page = await first.newPage();
  const observer = await second.newPage();
  await login(page, 'reporter@test.example');
  await observer.goto(base + '/browse.html');
  await observer.locator('#results-meta').getByText(/item\(s\) found/).waitFor();
  await page.goto(base + '/report-found.html');
  await page.locator('#category_id option[value="1"]').waitFor({ state: 'attached' });
  await page.locator('#title').fill('Browser test headphones');
  await page.locator('#category_id').selectOption('1');
  await page.locator('#location_id').selectOption('1');
  await page.locator('#description').fill('Black headphones found beside the library desk.');
  await page.locator('#submit-btn').click();
  await page.waitForURL('**/item-details.html?**');
  const created = await Item.findOne({ title: 'Browser test headphones' }).lean();
  assert(created && created.user_id === a.user.id);
  console.log('PASS 1 frontend creation persisted in MongoDB');
  await observer.getByText('Browser test headphones', { exact: true }).first().waitFor();
  console.log('PASS 8 second browser received creation without reload');
  const posted = await api('/items', 'POST', { report_type: 'found', title: 'API test phone',
    description: 'A blue phone found at the library.', category_id: 1, location_id: 1,
    event_date: new Date().toISOString().slice(0,10), contact_info: 'reporter@test.example' }, a.token);
  await observer.getByText('API test phone', { exact: true }).first().waitFor();
  assert((await api('/items?category=Electronics')).some(i => i.id === posted.id));
  console.log('PASS 2 API creation appeared in browser');
  await api('/items/' + posted.id, 'PUT', { title: 'Updated API phone' }, a.token);
  await observer.getByText('Updated API phone', { exact: true }).first().waitFor();
  assert.equal((await Item.findOne({ id: posted.id })).title, 'Updated API phone');
  console.log('PASS 3 API update appeared in browser');
  await page.locator('#delete-item-btn').waitFor();
  page.once('dialog', d => d.accept());
  await page.locator('#delete-item-btn').click();
  await page.waitForURL('**/my-reports.html');
  assert.equal((await Item.findOne({ id: created.id })).is_deleted, true);
  console.log('PASS 4 frontend deletion archived in MongoDB');
  const claim = await api('/claims', 'POST', { report_id: posted.report_code,
    ownership_explanation: 'These are my headphones and I lost them yesterday.', identifying_details: 'Blue case with initials' }, b.token);
  assert(await Claim.findOne({ id: claim.id }));
  console.log('PASS 5 claim persisted');
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await login(adminPage, 'admin@test.example');
  await adminPage.goto(base + '/admin-dashboard.html');
  await adminPage.locator('#admin-kpis .kpi-card').first().waitFor();
  await adminPage.waitForFunction(() => window.Chart && Object.keys(window.Chart.instances).length === 4);
  const liveReport = await api('/items', 'POST', { report_type: 'lost', title: 'Live dashboard test camera',
    description: 'Camera lost near the library entrance.', category_id: 1, location_id: 1,
    event_date: new Date().toISOString().slice(0,10), contact_info: 'reporter@test.example' }, a.token);
  await adminPage.getByText('Live dashboard test camera', { exact: true }).first().waitFor();
  await api('/items/' + liveReport.id, 'PUT', { status: 'Recovered' }, admin.token);
  await adminPage.waitForFunction(() => {
    const row = [...document.querySelectorAll('#admin-recent-items tr')].find(r => r.textContent.includes('Live dashboard test camera'));
    return row && row.textContent.includes('Recovered');
  });
  console.log('PASS dashboard charts and live report/recovery refresh');
  await adminPage.goto(base + '/manage-claims.html');
  await adminPage.getByText(claim.claim_code, { exact: true }).first().waitFor();
  await adminPage.locator('button[data-id="' + claim.claim_code + '"]').click();
  await adminPage.locator('#rv-status').selectOption('Approved');
  await adminPage.locator('#rv-save-btn').click();
  await adminPage.locator('.modal-backdrop').waitFor({ state: 'hidden' });
  assert.equal((await Claim.findOne({ id: claim.id })).status, 'Approved');
  assert.equal((await Item.findOne({ id: posted.id })).status, 'Verified');
  console.log('PASS 6 admin approval updated claim and item');
  const logs = await Log.find().lean();
  for (const action of ['USER_REGISTERED','USER_LOGIN','FOUND_ITEM_REPORTED','ITEM_UPDATED','ITEM_DELETED','CLAIM_SUBMITTED','CLAIM_APPROVED','ITEM_VIEWED'])
    assert(logs.some(l => l.action === action), 'Missing audit: ' + action);
  assert((await api('/logs?status=SUCCESS', 'GET', null, admin.token)).length);
  const forbidden = await fetch(base + '/api/logs/user/1', { headers: { Authorization: 'Bearer ' + b.token } });
  assert.equal(forbidden.status, 403);
  console.log('PASS 7 audit actions and log access controls');
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  await browser?.close();
  server?.kill();
  if (mongoose.connection.name === dbName && /^campusfind_test_\d+$/.test(dbName)) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
