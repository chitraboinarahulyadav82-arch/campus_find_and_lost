'use strict';

/**
 * CampusFind Automated End-to-End API Smoke Test
 * Requires the server to be running on http://localhost:5000
 * Run with: npm test
 */

const assert = require('assert');

const BASE = process.env.TEST_BASE_URL || 'http://localhost:5000/api';

async function api(method, endpoint, { token, body, expectStatus } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${BASE}${endpoint}`, {
    method,
    headers,
    body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) {}

  if (expectStatus !== undefined) {
    assert.strictEqual(
      res.status,
      expectStatus,
      `${method} ${endpoint} expected ${expectStatus}, got ${res.status}: ${text}`
    );
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function runTests() {
  console.log(`\nRunning CampusFind API smoke tests against ${BASE}...\n`);

  // 1. Health & Public Metadata
  const health = await api('GET', '/health', { expectStatus: 200 });
  assert.strictEqual(health.json.databases.sqlite.connected, true, 'SQLite should be connected');
  console.log(`✅ [1] Health OK (SQLite: connected, MongoDB: ${health.json.databases.mongodb.state})`);

  const overview = await api('GET', '/public/overview', { expectStatus: 200 });
  assert.ok(overview.json.data.stats.total_reports >= 1, 'Overview should return seeded reports');
  console.log('✅ [2] Public overview returns live database statistics');

  // 2. Auth guards
  await api('GET', '/auth/profile', { expectStatus: 401 });
  console.log('✅ [3] Unauthenticated /auth/profile rejected with 401');

  // 3. Login across all 3 roles
  const studentLogin = await api('POST', '/auth/login', {
    body: { email: 'aarav.sharma@campusfind.edu', password: 'Password123' },
    expectStatus: 200,
  });
  const studentToken = studentLogin.json.data.token;

  const staffLogin = await api('POST', '/auth/login', {
    body: { email: 'staff@campusfind.edu', password: 'Password123' },
    expectStatus: 200,
  });
  const staffToken = staffLogin.json.data.token;

  const adminLogin = await api('POST', '/auth/login', {
    body: { email: 'admin@campusfind.edu', password: 'Password123' },
    expectStatus: 200,
  });
  const adminToken = adminLogin.json.data.token;
  console.log('✅ [4] Student, Staff, and Admin JWT logins succeeded');

  // 4. Role-Based Access Control
  await api('GET', '/admin/activity', { token: studentToken, expectStatus: 403 });
  await api('GET', '/users', { token: studentToken, expectStatus: 403 });
  await api('PUT', '/claims/CLM-2026-9001A/status', {
    token: studentToken,
    body: { status: 'Approved' },
    expectStatus: 403,
  });
  console.log('✅ [5] RBAC properly blocks student from admin/staff routes (403)');

  // 5. Validation check
  await api('POST', '/auth/register', {
    body: { full_name: 'Bad', email: 'not-an-email', password: '123' },
    expectStatus: 400,
  });
  console.log('✅ [6] Request validation rejects malformed registration (400)');

  // 6. Search & Match Check
  const search = await api('GET', '/items?type=found&search=earbuds', { expectStatus: 200 });
  assert.ok(search.json.data.length >= 1, 'Search should find Sony earbuds');
  const matchCheck = await api('POST', '/items/check-matches', {
    token: studentToken,
    body: { report_type: 'lost', title: 'Sony Earbuds', category_id: 1, location_id: 1 },
    expectStatus: 200,
  });
  assert.ok(matchCheck.json.data.possible_matches.length >= 1, 'Should suggest matching found earbuds');
  console.log('✅ [7] Smart search & possible match suggestions working');

  // 7. Full CRUD lifecycle for an item (with cleanup)
  const created = await api('POST', '/items', {
    token: staffToken,
    body: {
      report_type: 'found',
      title: 'Smoke Test Blue Water Bottle',
      description: 'Automated smoke test item found near the science labs staircase.',
      category_id: 6,
      location_id: 9,
      event_date: new Date().toISOString().slice(0, 10),
      contact_info: 'staff@campusfind.edu',
      verification_question: 'Any sticker?',
      verification_answer: 'Blue star',
    },
    expectStatus: 201,
  });
  const code = created.json.data.report_code;

  await api('GET', `/items/${code}`, { token: studentToken, expectStatus: 200 });
  await api('PUT', `/items/${code}`, {
    token: staffToken,
    body: { status: 'Verified', recovery_notes: 'Smoke test verified' },
    expectStatus: 200,
  });
  await api('DELETE', `/items/${code}`, { token: adminToken, expectStatus: 200 });
  console.log(`✅ [8] Full Item CRUD lifecycle verified & cleaned up (${code})`);

  // 8. Admin Dashboard, Activity Logs & CSV Transform Stream
  const dash = await api('GET', '/admin/dashboard', { token: adminToken, expectStatus: 200 });
  assert.ok(dash.json.data.summary.total_users >= 5);
  const csv = await api('GET', '/admin/export/reports.csv', { token: adminToken, expectStatus: 200 });
  assert.ok(csv.text.startsWith('Report Code,'), 'CSV stream should start with headers');
  console.log('✅ [9] Admin dashboard aggregation & CSV Transform stream export working');

  // 9. Logout token revocation
  await api('POST', '/auth/logout', { token: studentToken, expectStatus: 200 });
  await api('GET', '/auth/profile', { token: studentToken, expectStatus: 401 });
  console.log('✅ [10] Logout revokes JWT server-side (subsequent use returns 401)');

  console.log('\n🎉 All 10 CampusFind end-to-end checks passed!\n');
}

runTests().catch((err) => {
  console.error('\n❌ Smoke test failed:', err.message);
  process.exit(1);
});
