'use strict';
const mongoose = require('mongoose');
const { User, Item, Claim, Notification, Category, Location, Log } = require('../models/live');
const { listItems } = require('./liveItems');
const { listClaims } = require('./liveClaims');
const { escapeRegex } = require('../utils/sanitizer');
const ApiError = require('../utils/ApiError');
const { checkSqliteHealth } = require('../config/sqlite');

async function activity(query = {}, user, forceUser = null) {
  const f = {};
  if (user.role !== 'admin') f.actorId = user.id;
  if (forceUser !== null || query.userId) {
    const id = Number(forceUser ?? query.userId);
    if (!Number.isInteger(id) || id < 1) throw ApiError.badRequest('Invalid user ID.');
    if (user.role !== 'admin' && id !== user.id) throw ApiError.forbidden();
    f.actorId = id;
  }
  if (query.entityType && query.entityType !== 'all') f.entityType = query.entityType;
  if (query.action) f.action = new RegExp(escapeRegex(String(query.action).slice(0, 80)), 'i');
  if (query.scope === 'admin') f.actorRole = 'admin';
  if (query.scope === 'user') f.entityType = { $in: ['user', 'auth'] };
  if (query.status) f.status = query.status;
  if (query.severity && query.severity !== 'all') f.severity = query.severity;
  if (query.actorRole && query.actorRole !== 'all') f.actorRole = query.actorRole;
  if (query.dateFrom || query.dateTo) {
    f.created_at = {};
    for (const [key, op] of [['dateFrom', '$gte'], ['dateTo', '$lte']]) {
      if (!query[key]) continue;
      const date = new Date(query[key]);
      if (Number.isNaN(date.getTime())) throw ApiError.badRequest('Invalid date.');
      if (key === 'dateTo') date.setUTCHours(23, 59, 59, 999);
      f.created_at[op] = date;
    }
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(String(query.search).slice(0, 120)), 'i');
    f.$or = [{ description: rx }, { action: rx }, { actorName: rx }, { entityId: rx }];
  }
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
  const [logs, total] = await Promise.all([Log.find(f).sort({ created_at: -1, id: -1 }).skip((page - 1) * limit).limit(limit).lean(), Log.countDocuments(f)]);
  return { data: logs.map(l => ({ ...l, createdAt: l.created_at })), pagination: { total, page, limit, pages: Math.ceil(total / limit) }, mongo_connected: true };
}
async function publicStats() {
  const base = { is_deleted: false };
  const [total_reports, total_lost, total_found, total_recovered, active_users, approved_claims, categories_count] =
    await Promise.all([Item.countDocuments(base), Item.countDocuments({ ...base, report_type: 'lost' }),
      Item.countDocuments({ ...base, report_type: 'found' }), Item.countDocuments({ ...base, status: 'Recovered' }),
      User.countDocuments({ is_active: true }), Claim.countDocuments({ status: 'Approved' }), Category.countDocuments()]);
  return { total_reports, total_lost, total_found, total_recovered, active_users, approved_claims, categories_count,
    recovery_rate: total_reports ? Math.round(total_recovered / total_reports * 100) : 0 };
}
async function studentDashboard(user) {
  const [items, claims, unread] = await Promise.all([listItems({ mine: 'true', limit: 100 }, user),
    listClaims({ mine: 'true' }, user), Notification.countDocuments({ user_id: user.id, is_read: false })]);
  const base = { user_id: user.id, is_deleted: false };
  const [my_reports, my_lost, my_found, my_recovered, my_claims, pending_claims, approved_claims] = await Promise.all([
    Item.countDocuments(base), Item.countDocuments({ ...base, report_type: 'lost' }), Item.countDocuments({ ...base, report_type: 'found' }),
    Item.countDocuments({ ...base, status: 'Recovered' }), Claim.countDocuments({ claimant_id: user.id }),
    Claim.countDocuments({ claimant_id: user.id, status: 'Pending' }), Claim.countDocuments({ claimant_id: user.id, status: 'Approved' })]);
  return { stats: { my_reports, my_lost, my_found, my_recovered, my_claims, pending_claims, approved_claims,
    unread_notifications: unread }, recent_reports: items.items.slice(0, 5), recent_claims: claims.slice(0, 5) };
}
async function getSummary() {
  const base = { is_deleted: false };
  const counts = await Promise.all([
    User.countDocuments(), User.countDocuments({ role: 'student' }), User.countDocuments({ role: 'staff' }),
    User.countDocuments({ role: 'admin' }), User.countDocuments({ is_active: true }),
    Item.countDocuments(base), Item.countDocuments({ ...base, report_type: 'lost' }), Item.countDocuments({ ...base, report_type: 'found' }),
    Item.countDocuments({ ...base, status: 'Recovered' }), Item.countDocuments({ ...base, status: 'Verified' }),
    Item.countDocuments({ ...base, status: 'Claim Pending' }), Claim.countDocuments(),
    Claim.countDocuments({ status: 'Pending' }), Claim.countDocuments({ status: 'Under Review' }),
    Claim.countDocuments({ status: 'Approved' }), Claim.countDocuments({ status: 'Rejected' }), Log.countDocuments(),
  ]);
  const [total_users, students, staff, admins, active_users, total_items, lost_items, found_items, recovered_items,
    verified_items, claim_pending_items, total_claims, pending_claims, under_review_claims, approved_claims, rejected_claims, total_activity_logs] = counts;
  return { total_users, students, staff, admins, active_users, total_items, lost_items, found_items,
    recovered_items, verified_items, claim_pending_items, total_claims, pending_claims, under_review_claims,
    approved_claims, rejected_claims, total_activity_logs, recovery_rate: total_items ? Math.round(recovered_items / total_items * 100) : 0 };
}
async function dashboard(admin, query = {}) {
  const base = { is_deleted: false };
  const summary = await getSummary();
  const [recent, claims, by_status, by_cat, by_loc, monthly] = await Promise.all([
    listItems({ limit: 5 }, admin), listClaims({}, admin),
    Item.aggregate([{ $match: base }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Item.aggregate([{ $match: base }, { $group: { _id: '$category_id', count: { $sum: 1 } } }]),
    Item.aggregate([{ $match: base }, { $group: { _id: '$location_id', count: { $sum: 1 } } }]),
    Item.aggregate([{ $match: base }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$created_at', timezone: 'UTC' } },
      lost: { $sum: { $cond: [{ $eq: ['$report_type', 'lost'] }, 1, 0] } },
      found: { $sum: { $cond: [{ $eq: ['$report_type', 'found'] }, 1, 0] } },
      recovered: { $sum: 0 } } }, { $sort: { _id: -1 } }, { $limit: 12 }]),
  ]);
  const recoveryMonths = await Item.aggregate([
    { $match: { ...base, recovered_at: { $type: 'date' } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$recovered_at', timezone: 'UTC' } }, count: { $sum: 1 } } },
    { $sort: { _id: -1 } }, { $limit: 12 }
  ]);
  const monthMap = new Map(monthly.map(r => [r._id, r]));
  for (const r of recoveryMonths) {
    if (!monthMap.has(r._id)) monthMap.set(r._id, { _id: r._id, lost: 0, found: 0, recovered: 0 });
    monthMap.get(r._id).recovered = r.count;
  }
  const trend = [...monthMap.values()].sort((a,b) => a._id.localeCompare(b._id)).slice(-12);
  const [cats, locs] = await Promise.all([Category.find().lean(), Location.find().lean()]);
  const named = (rows, names) => names.map(n => ({
    name: n.name, count: rows.find(r => r._id === n.id)?.count || 0
  })).sort((a,b) => b.count-a.count || a.name.localeCompare(b.name));
  const recent_activity = admin.role === 'admin' ? (await activity({ limit: 10, entityType: query.entityType, scope: query.scope }, admin)).data : [];
  return { summary,
    charts: { by_status: by_status.map(r => ({ status: r._id, count: r.count })), by_category: named(by_cat, cats),
      by_location: named(by_loc, locs), monthly: trend.map(r => ({ month: r._id, lost: r.lost, found: r.found, recovered: r.recovered })) },
    recent_reports: recent.items, recent_claims: claims.slice(0, 6), recent_activity,
    health: { mongodb: { connected: mongoose.connection.readyState === 1 }, sqlite: await checkSqliteHealth(),
      synchronized_at: new Date().toISOString() } };
}
module.exports = { activity, publicStats, studentDashboard, dashboard, getSummary };
