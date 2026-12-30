'use strict';
const router = require('express').Router();
const mongoose = require('mongoose');
const { User, Category, Location, Item, Claim, Notification, Log, nextId } = require('../models/live');
const store = require('../services/liveStore');
const items = require('../services/liveItems');
const claims = require('../services/liveClaims');
const accounts = require('../services/liveAccounts');
const dash = require('../services/liveDashboard');
const { authenticate: auth, optionalAuth, roles, mutate, audit } = store;
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const validate = require('../middleware/validate');
const v = require('../utils/validators');
const { uploadItemPhoto, uploadProofFile, verifyUploadedFile } = require('../middleware/upload');
const files = require('../controllers/fileController');
const path = require('path');
const { streamFileToResponse, resolveSafeUploadPath } = require('../services/fileStreamService');
const send = (fn) => asyncHandler(async (req, res) => fn(req, res));
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

router.get('/health', send(async (_req, res) => {
  let connected = mongoose.connection.readyState === 1;
  if (connected) {
    try { await mongoose.connection.db.admin().command({ ping: 1, maxTimeMS: 2000 }); }
    catch (_) { connected = false; }
  }
  const sqlite = await require('../config/sqlite').checkSqliteHealth();
  res.status(connected ? 200 : 503).json({ success: connected, status: connected ? 'ok' : 'unavailable',
    databases: { mongodb: { connected, database: mongoose.connection.name || null }, sqlite } });
}));
router.use(store.requireDb);
router.post('/auth/register', v.registerRules, validate, send(async (r,s) => ok(s, await accounts.register(r.body, r.ip), 201)));
router.post('/auth/login', require('../middleware/rateLimit')({ windowMs: 900000, maxRequests: 60 }), v.loginRules, validate,
  send(async (r,s) => ok(s, await accounts.login(r.body.email, r.body.password, r.ip))));
router.post('/auth/logout', auth, send(async (r,s) => { await accounts.logout(r.user, r.ip); ok(s, null); }));
router.get('/auth/profile', auth, send(async (r,s) => ok(s, { user: store.safeUser(r.user), ...await dash.studentDashboard(r.user) })));
router.put('/auth/change-password', auth, send(async (r,s) => {
  await accounts.changePassword(r.user, r.body.current_password, r.body.new_password, r.ip); ok(s, null);
}));

async function list(r, s) {
  const result = await items.listItems(r.query, r.user);
  if (r.query.search || r.query.query || r.path === '/search') {
    await mutate(session => audit({ actor: r.user, action: 'ITEM_SEARCHED', entityType: 'item',
      description: 'Searched items', ip: r.ip }, session));
  }
  s.json({ success: true, data: result.items, pagination: result.pagination, source: 'mongodb' });
}
router.get('/items/search', optionalAuth, send(list));
router.get('/items', optionalAuth, v.itemQueryRules, validate, send(list));
router.post('/items/check-matches', auth, send(async (r,s) => {
  ok(s, await require('../services/liveMatches').checkMatches(r.body));
}));
router.get('/items/:id', optionalAuth, send(async (r,s) => {
  const item = await items.findItem(r.params.id, null, true);
  await mutate(session => audit({ actor: r.user, action: 'ITEM_VIEWED', entityType: 'item',
    entityId: item.report_code, itemId: item.id, description: 'Viewed ' + item.title, ip: r.ip }, session));
  const result = await items.present(item, r.user);
  result.possible_matches = await require('../services/liveMatches').matches(item, { excludeId: item.id });
  ok(s, result);
}));
router.post('/items', auth, uploadItemPhoto.single('photo'), verifyUploadedFile, v.createItemRules, validate,
  send(async (r,s) => { const matches = await require('../services/liveMatches').checkMatches(r.body);
    const item = await items.createItem(r.body, r.user, r.file, r.ip);
    s.status(201).json({ success: true, message: 'Item reported successfully.', data: item, ...matches }); }));
router.put('/items/:id', auth, uploadItemPhoto.single('photo'), verifyUploadedFile, v.updateItemRules, validate,
  send(async (r,s) => ok(s, await items.updateItem(r.params.id, r.body, r.user, r.file, r.ip))));
router.delete('/items/:id', auth, send(async (r,s) => ok(s, await items.deleteItem(r.params.id, r.user, r.ip))));

router.get('/claims', auth, send(async (r,s) => ok(s, await claims.listClaims(r.query, r.user))));
router.get('/claims/:id', auth, send(async (r,s) => ok(s, await claims.getClaim(r.params.id, r.user))));
router.post('/claims', auth, uploadProofFile.single('proof'), verifyUploadedFile, v.createClaimRules, validate,
  send(async (r,s) => ok(s, await claims.createClaim(r.body, r.user, r.file, r.ip), 201)));
router.put('/claims/:id/status', auth, roles('staff', 'admin'), v.updateClaimStatusRules, validate,
  send(async (r,s) => ok(s, await claims.updateClaim(r.params.id, r.body, r.user, r.ip))));

router.get('/logs/recent', auth, send(async (r,s) => s.json({ success: true, ...await dash.activity({ ...r.query, limit: 10 }, r.user) })));
router.get('/logs/user/:userId', auth, send(async (r,s) => s.json({ success: true, ...await dash.activity(r.query, r.user, r.params.userId) })));
router.get('/logs', auth, send(async (r,s) => s.json({ success: true, ...await dash.activity(r.query, r.user) })));
router.get('/logs/:id', auth, send(async (r,s) => {
  const id = r.params.id;
  if (!/^\d+$/.test(id) && !mongoose.isValidObjectId(id)) throw ApiError.badRequest('Invalid log ID.');
  const log = await Log.findOne(/^\d+$/.test(id) ? { id: Number(id) } : { _id: id }).lean();
  if (!log) throw ApiError.notFound('Log not found.');
  if (r.user.role !== 'admin' && log.actorId !== r.user.id) throw ApiError.forbidden();
  ok(s, { ...log, createdAt: log.created_at });
}));
router.get('/admin/activity', auth, roles('admin'), send(async (r,s) => s.json({ success: true, ...await dash.activity(r.query, r.user) })));
router.get('/admin/dashboard', auth, roles('staff','admin'), send(async (r,s) => ok(s, await dash.dashboard(r.user, r.query))));
router.get('/admin/statistics', auth, roles('staff','admin'), send(async (r,s) => {
  const { summary, charts, health } = await dash.dashboard(r.user); ok(s, { summary, charts, health });
}));
router.get('/dashboard/stats', auth, roles('staff','admin'), send(async (r,s) => ok(s, await dash.getSummary())));
router.get('/dashboard/recent-items', auth, roles('staff','admin'), send(async (r,s) => ok(s, (await items.listItems({ limit: 5 }, r.user)).items)));
router.get('/dashboard/recent-activity', auth, roles('admin'), send(async (r,s) => ok(s, (await dash.activity({ ...r.query, limit: 10 }, r.user)).data)));
router.get('/public/overview', send(async (_r,s) => ok(s, { stats: await dash.publicStats(), recent_items: (await items.listItems({ limit: 6 })).items })));

for (const [route, Model, itemField, rules] of [
  ['categories', Category, 'category_id', v.createCategoryRules], ['locations', Location, 'location_id', v.createLocationRules]
]) {
  router.get('/' + route, send(async (_r,s) => {
    const rows = await Model.find().sort({ name: 1 }).lean();
    const data = await Promise.all(rows.map(async row => ({ ...row, is_active: true,
      item_count: await Item.countDocuments({ [itemField]: row.id, is_deleted: false }) })));
    ok(s, data);
  }));
  router.post('/admin/' + route, auth, roles('admin'), rules, validate, send(async (r,s) => {
    const doc = await mutate(async session => {
      const id = await nextId(route, session);
      const [d] = await Model.create([{ id, name: r.body.name, description: r.body.description,
        icon: r.body.icon, building: r.body.building, floor: r.body.floor }], { session });
      await audit({ actor: r.user, action: 'ADMIN_' + route.toUpperCase() + '_CREATED', entityType: route === 'categories' ? 'category' : 'location',
        entityId: id, description: 'Created ' + d.name, ip: r.ip }, session);
      return d;
    }); ok(s, doc, 201);
  }));
  router.delete('/admin/' + route + '/:id', auth, roles('admin'), send(async (r,s) => {
    await mutate(async session => {
      if (await Item.exists({ [itemField]: Number(r.params.id) }).session(session)) throw ApiError.conflict('Record is linked to items.');
      const doc = await Model.findOneAndDelete({ id: Number(r.params.id) }, { session });
      if (!doc) throw ApiError.notFound();
      await audit({ actor: r.user, action: 'ADMIN_REFERENCE_DELETED', entityType: route === 'categories' ? 'category' : 'location',
        entityId: doc.id, description: 'Deleted ' + doc.name, ip: r.ip }, session);
    }); ok(s, null);
  }));
}
router.get('/notifications', auth, send(async (r,s) => {
  const f = { user_id: r.user.id };
  if (r.query.unread === 'true') f.is_read = false;
  const [data, unread_count] = await Promise.all([Notification.find(f).sort({ created_at: -1 }).limit(100).lean(),
    Notification.countDocuments({ user_id: r.user.id, is_read: false })]);
  const related = await Item.find({ id: { $in: data.map(n => n.related_report_id).filter(Boolean) } })
    .select('id report_code title report_type').lean();
  const byId = new Map(related.map(i => [i.id, i]));
  s.json({ success: true, data: data.map(n => ({ ...n, report_code: byId.get(n.related_report_id)?.report_code,
    report_title: byId.get(n.related_report_id)?.title, report_type: byId.get(n.related_report_id)?.report_type })), unread_count });
}));
router.put('/notifications/read-all', auth, send(async (r,s) => {
  await mutate(async session => {
    await Notification.updateMany({ user_id: r.user.id }, { $set: { is_read: true } }, { session });
    await audit({ actor: r.user, action: 'NOTIFICATIONS_READ', entityType: 'notification', description: 'Marked notifications read', ip: r.ip }, session);
  }, [{ type: 'notifications:changed', ids: [r.user.id] }]); ok(s, null);
}));
router.put('/notifications/:id/read', auth, send(async (r,s) => {
  await mutate(async session => {
    const n = await Notification.findOneAndUpdate({ id: Number(r.params.id), user_id: r.user.id }, { $set: { is_read: true } }, { session });
    if (!n) throw ApiError.notFound();
    await audit({ actor: r.user, action: 'NOTIFICATION_READ', entityType: 'notification', entityId: n.id, description: 'Read notification', ip: r.ip }, session);
  }, [{ type: 'notifications:changed', ids: [r.user.id] }]); ok(s, null);
}));

router.get('/users', auth, roles('admin'), send(async (r,s) => {
  const f = {};
  if (r.query.role && r.query.role !== 'all') f.role = r.query.role;
  if (r.query.search) f.full_name = new RegExp(require('../utils/sanitizer').escapeRegex(String(r.query.search).slice(0,100)), 'i');
  const users = await User.find(f).limit(500).lean();
  ok(s, await Promise.all(users.map(async u => ({ ...store.safeUser(u),
    reports_count: await Item.countDocuments({ user_id: u.id, is_deleted: false }), claims_count: await Claim.countDocuments({ claimant_id: u.id }) }))));
}));
router.post('/users', auth, roles('admin'), v.registerRules, validate, send(async (r,s) => {
  const { user } = await accounts.register(r.body, r.ip, r.user); ok(s, user, 201);
}));
router.get('/users/:id', auth, send(async (r,s) => {
  if (r.user.role !== 'admin' && r.user.id !== Number(r.params.id)) throw ApiError.forbidden();
  const u = await User.findOne({ id: Number(r.params.id) }).lean();
  if (!u) throw ApiError.notFound(); ok(s, store.safeUser(u));
}));
router.put('/users/:id', auth, v.updateUserRules, validate, send(async (r,s) => {
  if (r.user.role !== 'admin' && (r.user.id !== Number(r.params.id) || r.body.role !== undefined || r.body.is_active !== undefined))
    throw ApiError.forbidden();
  ok(s, await accounts.updateUser(r.params.id, r.body, r.user, r.ip));
}));
router.delete('/users/:id', auth, roles('admin'), send(async (r,s) => ok(s, await accounts.updateUser(r.params.id, {}, r.user, r.ip, true))));

router.get('/files/items/:filename', files.serveItemImage);
router.get('/files/samples/:filename', files.serveSampleImage);
router.get('/files/buffer-preview/:folder/:filename', auth, files.getItemBufferPreview);
router.get('/files/proofs/:filename', auth, send(async (r,s) => {
  const filename = path.basename(r.params.filename);
  const c = await Claim.findOne({ proof_file_url: '/api/files/proofs/' + filename });
  if (!c) throw ApiError.notFound();
  if (c.claimant_id !== r.user.id && !['staff','admin'].includes(r.user.role)) throw ApiError.forbidden();
  const mime = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
  await streamFileToResponse(resolveSafeUploadPath('proofs', filename), mime[path.extname(filename).toLowerCase()], filename, s, r.query.download === 'true');
}));
router.get('/admin/logs', auth, roles('admin'), require('../controllers/adminController').getServerLogs);
router.get('/admin/export/reports.csv', auth, roles('staff','admin'), send(async (_r,s) => {
  const rows = await Item.aggregate([
    { $match: { is_deleted: false } },
    { $lookup: { from: 'categories', localField: 'category_id', foreignField: 'id', as: 'category' } },
    { $lookup: { from: 'locations', localField: 'location_id', foreignField: 'id', as: 'location' } },
    { $sort: { created_at: -1 } },
    { $project: { id: 1, report_code: 1, title: 1, report_type: 1, status: 1, created_at: 1,
      category: { $arrayElemAt: ['$category.name', 0] }, location: { $arrayElemAt: ['$location.name', 0] } } }
  ]);
  const data = rows.map(r => ({ ...r, created_at: r.created_at?.toISOString() || '' }));
  const columns = [['id','Item ID'], ['report_code','Report code'], ['title','Item name'], ['category','Category'],
    ['report_type','Report type'], ['location','Location'], ['status','Recovery status'], ['created_at','Created date']]
    .map(([key,label]) => ({ key, label }));
  await require('../services/fileStreamService').streamObjectsAsCsv(data, columns, 'campusfind-reports.csv', s);
}));
module.exports = router;
