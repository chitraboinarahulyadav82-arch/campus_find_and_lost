'use strict';
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { User, nextId } = require('../models/live');
const { mutate, audit, notify, safeUser, tokenFor } = require('./liveStore');

async function register(body, ip, admin = null) {
  const email = body.email.trim().toLowerCase();
  const hash = await bcrypt.hash(body.password, env.bcryptSaltRounds);
  return mutate(async session => {
    if (await User.exists({ email }).session(session)) throw ApiError.conflict('Email already registered.');
    const id = await nextId('users', session);
    const values = { id, full_name: body.full_name, email, password_hash: hash,
      role: admin ? (body.role || 'student') : 'student', department: body.department, phone: body.phone };
    if (body.student_or_staff_id) values.student_or_staff_id = body.student_or_staff_id;
    const [user] = await User.create([values], { session });
    await audit({ actor: admin || user, action: admin ? 'ADMIN_USER_CREATED' : 'USER_REGISTERED',
      entityType: 'user', entityId: id, description: 'Account created for ' + user.full_name, ip }, session);
    await notify(id, 'Welcome to CampusFind', 'Your account is ready.', 'system', null, null, session);
    return { user: safeUser(user), token: tokenFor(user) };
  }, [{ type: 'notifications:changed', ids: [] }]);
}
async function login(email, password, ip) {
  const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select('+password_hash +token_version');
  const valid = user && await bcrypt.compare(password, user.password_hash);
  if (!valid || !user.is_active) {
    await mutate(session => audit({ actor: user, action: 'LOGIN_FAILED', entityType: 'auth',
      description: 'Failed login attempt', status: 'FAILURE', severity: 'warning', ip }, session));
    throw ApiError.unauthorized('Invalid email or password.');
  }
  await mutate(session => audit({ actor: user, action: 'USER_LOGIN', entityType: 'auth',
    entityId: user.id, description: user.full_name + ' logged in', ip }, session));
  return { user: safeUser(user), token: tokenFor(user) };
}
async function logout(user, ip) {
  return mutate(async session => {
    await User.updateOne({ id: user.id }, { $inc: { token_version: 1 } }, { session });
    await audit({ actor: user, action: 'USER_LOGOUT', entityType: 'auth', entityId: user.id,
      description: user.full_name + ' logged out', ip }, session);
  });
}
async function changePassword(user, current, next, ip) {
  if (typeof next !== 'string' || next.length < 6 || next.length > 100 || !/[A-Za-z]/.test(next) || !/\d/.test(next))
    throw ApiError.badRequest('Password must contain letters and numbers and be 6–100 characters.');
  const doc = await User.findOne({ id: user.id }).select('+password_hash +token_version');
  if (!doc || !await bcrypt.compare(String(current || ''), doc.password_hash)) throw ApiError.badRequest('Current password is incorrect.');
  const hash = await bcrypt.hash(next, env.bcryptSaltRounds);
  await mutate(async session => {
    await User.updateOne({ id: user.id }, { $set: { password_hash: hash }, $inc: { token_version: 1 } }, { session });
    await audit({ actor: user, action: 'PASSWORD_CHANGED', entityType: 'auth', entityId: user.id,
      description: 'Account password changed', ip }, session);
  });
}
async function updateUser(id, body, actor, ip, archive = false) {
  if (Number(id) === actor.id && (archive || body.is_active === false || body.role && body.role !== actor.role))
    throw ApiError.forbidden('You cannot deactivate or demote your own account.');
  return mutate(async session => {
    const user = await User.findOne({ id: Number(id) }).session(session);
    if (!user) throw ApiError.notFound('User not found.');
    const allowed = ['full_name', 'department', 'phone', 'student_or_staff_id'];
    if (actor.role === 'admin') allowed.push('role', 'is_active');
    for (const key of allowed) if (body[key] !== undefined) user[key] = body[key];
    if (archive) user.is_active = false;
    await user.save({ session });
    if (archive || body.is_active === false || body.role) await User.updateOne({ id: user.id }, { $inc: { token_version: 1 } }, { session });
    await audit({ actor, action: archive ? 'ADMIN_USER_DEACTIVATED' : 'USER_UPDATED', entityType: 'user',
      entityId: user.id, description: actor.full_name + ' updated ' + user.full_name, ip }, session);
    return safeUser(user);
  });
}
module.exports = { register, login, logout, changePassword, updateUser };
