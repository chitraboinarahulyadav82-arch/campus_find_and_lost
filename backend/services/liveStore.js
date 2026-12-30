'use strict';

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { User, Log, Notification, nextId } = require('../models/live');
let io;
function attachRealtime(server) {
  const { Server } = require('socket.io');
  io = new Server(server, { cors: { origin: env.corsOrigin === '*' ? false : env.corsOrigin.split(','), credentials: true } });
  io.on('connection', async (socket) => {
    try {
      const payload = jwt.verify(socket.handshake.auth?.token || '', env.jwtSecret);
      const user = await User.findOne({ id: payload.sub, is_active: true }).select('+token_version');
      if (!user || (payload.ver || 0) !== user.token_version) return;
      socket.join('user:' + user.id);
      if (user.role === 'admin') socket.join('admins');
    } catch (_) { /* Public clients receive only non-sensitive item changes. */ }
  });
}
function publish(event, recipientIds = []) {
  if (!io) return;
  if (event === 'items:changed') io.emit(event, {});
  if (event === 'activity:changed') io.to('admins').emit(event, {});
  if (event === 'notifications:changed') {
    for (const id of new Set(recipientIds)) io.to('user:' + id).emit(event, {});
  }
}
function requireDb(_req, _res, next) {
  if (mongoose.connection.readyState !== 1) return next(ApiError.unavailable('MongoDB is unavailable. Please retry shortly.'));
  next();
}
async function audit(data, session) {
  const actor = data.actor;
  const id = await nextId('activityLogs', session);
  const [entry] = await Log.create([{
    id,
    userId: actor?.id ?? null, username: actor?.full_name || 'Guest',
    actorId: actor?.id ?? null, actorName: actor?.full_name || 'Guest',
    actorEmail: actor?.email || '', actorRole: actor?.role || 'guest',
    action: data.action, entityType: data.entityType, entityId: String(data.entityId ?? ''),
    itemId: data.itemId ?? null, description: data.description, status: data.status || 'SUCCESS',
    severity: data.severity || 'info', ipAddress: data.ip || '', metadata: data.metadata || {},
  }], { session });
  return entry;
}
async function notify(userId, title, message, type, itemId, claimId, session) {
  if (!userId) return;
  const id = await nextId('notifications', session);
  await Notification.create([{ id, user_id: userId, title, message, type,
    related_report_id: itemId, related_claim_id: claimId }], { session });
}
async function notifyRoles(roles, title, message, type, itemId, claimId, session) {
  const users = await User.find({ role: { $in: roles }, is_active: true }).select('id').session(session).lean();
  for (const user of users) await notify(user.id, title, message, type, itemId, claimId, session);
  return users.map(u => u.id);
}
// MongoDB transactions require a replica set or sharded cluster.
async function transaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await work(session); },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    return result;
  } finally { await session.endSession(); }
}
async function mutate(work, events = []) {
  const result = await transaction(work);
  for (const event of events) publish(typeof event === 'string' ? event : event.type, event.ids || []);
  publish('activity:changed');
  return result;
}
const authenticate = async (req, _res, next) => {
  try {
    const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7)
      : (typeof req.query.token === 'string' ? req.query.token : '');
    if (!token) throw ApiError.unauthorized('Please sign in.');
    let payload;
    try { payload = jwt.verify(token, env.jwtSecret); } catch (_) { throw ApiError.unauthorized('Invalid or expired session.'); }
    const user = await User.findOne({ id: payload.sub, is_active: true }).select('+token_version').lean();
    if (!user || (payload.ver || 0) !== user.token_version) throw ApiError.unauthorized('Session is no longer valid.');
    req.user = user;
    req.token = token;
    next();
  } catch (err) { next(err); }
};
function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  authenticate(req, res, () => next());
}
const roles = (...allowed) => (req, _res, next) => allowed.includes(req.user?.role)
  ? next() : next(ApiError.forbidden('Insufficient permissions.'));
function safeUser(user) {
  const u = user.toObject ? user.toObject() : { ...user };
  delete u.password_hash; delete u.token_version;
  return u;
}
function tokenFor(user) {
  return jwt.sign({ sub: user.id, ver: user.token_version || 0, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}
module.exports = { attachRealtime, publish, requireDb, audit, notify, notifyRoles, transaction, mutate,
  authenticate, optionalAuth, roles, safeUser, tokenFor };
