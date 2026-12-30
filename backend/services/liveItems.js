'use strict';

const { Item, Claim, Category, Location, User, nextId } = require('../models/live');
const { mutate, audit, notify, notifyRoles } = require('./liveStore');
const ApiError = require('../utils/ApiError');
const { generateReferenceCode } = require('../utils/idGenerator');
const { escapeRegex } = require('../utils/sanitizer');

function idFilter(value, codeField = 'report_code') {
  const s = String(value);
  if (/^\d+$/.test(s)) return { id: Number(s) };
  if (/^[a-f\d]{24}$/i.test(s)) return { $or: [{ _id: s }, { [codeField]: s }] };
  return { [codeField]: s };
}
async function findItem(id, session, privateFields = false) {
  const q = Item.findOne({ ...idFilter(id), is_deleted: false }).session(session || null);
  if (privateFields) q.select('+verification_answer +hidden_identifying_marks');
  const item = await q;
  if (!item) throw ApiError.notFound('Item not found.');
  return item;
}
async function references(categoryId, locationId, session) {
  const category = await Category.findOne({ id: Number(categoryId) }).session(session || null);
  const location = await Location.findOne({ id: Number(locationId) }).session(session || null);
  if (!category || !location) throw ApiError.badRequest('Category or location does not exist.');
  return { category, location };
}
async function present(item, viewer, session) {
  const obj = item.toObject ? item.toObject() : { ...item };
  const category = await Category.findOne({ id: obj.category_id }).session(session || null).lean();
  const location = await Location.findOne({ id: obj.location_id }).session(session || null).lean();
  const user = await User.findOne({ id: obj.user_id }).session(session || null).lean();
  const claimCount = await Claim.countDocuments({ report_id: obj.id }).session(session || null);
  const privileged = viewer && (viewer.id === obj.user_id || ['admin', 'staff'].includes(viewer.role));
  const result = { ...obj, mongo_item_id: String(obj._id), category_name: category?.name || '',
    category_icon: category?.icon || 'box', location_name: location?.name || '',
    location_building: location?.building || '', location_floor: location?.floor || '',
    reporter_id: obj.user_id, reporter_name: user?.full_name || '', reporter_department: user?.department || '',
    short_description: obj.description.slice(0, 180), claim_count: claimCount,
    handover_location: obj.handover_location || 'Main Gate & Reception Security Desk',
    has_verification_question: Boolean(obj.verification_question), can_edit: Boolean(privileged),
    can_claim: obj.report_type === 'found' && !['Recovered', 'Closed', 'Verified'].includes(obj.status) && viewer?.id !== obj.user_id,
  };
  delete result.verification_answer;
  delete result.hidden_identifying_marks;
  delete result.contact_info;
  if (privileged) {
    result.verification_expected_answer = obj.verification_answer || '';
    result.hidden_identifying_marks = obj.hidden_identifying_marks || '';
    result.contact_info = obj.contact_info;
    result.reporter_email = user?.email;
  }
  return result;
}
async function listItems(query = {}, viewer = null) {
  const filter = { is_deleted: false };
  const search = String(query.query || query.search || '').trim().slice(0, 120);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const [cats, locs] = await Promise.all([Category.find({ name: rx }).select('id').lean(), Location.find({ name: rx }).select('id').lean()]);
    filter.$or = [{ title: rx }, { description: rx }, { brand: rx }, { color: rx }, { report_code: rx },
      { category_id: { $in: cats.map(c => c.id) } }, { location_id: { $in: locs.map(c => c.id) } }];
  }
  if (query.type && query.type !== 'all') filter.report_type = query.type;
  if (query.status && query.status !== 'all') filter.status = query.status;
  for (const [key, Model, name] of [['category_id', Category, 'category'], ['location_id', Location, 'location']]) {
    if (query[key]) {
      if (!/^\d+$/.test(String(query[key]))) throw ApiError.badRequest('Invalid ' + key);
      filter[key] = Number(query[key]);
    } else if (query[name]) {
      const found = await Model.findOne({ name: new RegExp('^' + escapeRegex(String(query[name])) + '$', 'i') }).lean();
      if (!found) return { items: [], pagination: { total: 0, page: 1, limit: 12, pages: 0 }, source: 'mongodb' };
      filter[key] = found.id;
    }
  }
  if (query.mine === 'true') {
    if (!viewer) throw ApiError.unauthorized();
    filter.user_id = viewer.id;
  }
  if (query.date_from || query.date_to) {
    filter.event_date = {};
    if (query.date_from) filter.event_date.$gte = String(query.date_from);
    if (query.date_to) filter.event_date.$lte = String(query.date_to);
  }
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 12));
  const sort = query.sort === 'title_asc' ? { title: 1 } : query.sort === 'title_desc' ? { title: -1 }
    : query.sort === 'oldest' || query.order === 'asc' ? { created_at: 1, id: 1 } : { created_at: -1, id: -1 };
  const [docs, total] = await Promise.all([
    Item.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(), Item.countDocuments(filter),
  ]);
  const items = await Promise.all(docs.map(d => present(d, viewer)));
  return { items, pagination: { total, page, limit, pages: Math.ceil(total / limit) }, source: 'mongodb' };
}
async function createItem(body, user, file, ip) {
  const recipients = [user.id];
  return mutate(async session => {
    await references(body.category_id, body.location_id, session);
    const duplicate = await Item.exists({ user_id: user.id, report_type: body.report_type, title: body.title,
      event_date: body.event_date, is_deleted: false }).session(session);
    if (duplicate) throw ApiError.conflict('You have already reported this item for that date.');
    const id = await nextId('items', session);
    const status = body.report_type === 'lost' ? 'Lost' : 'Found';
    const [item] = await Item.create([{
      id, report_code: generateReferenceCode('CF'), user_id: user.id, report_type: body.report_type,
      title: body.title, description: body.description, category_id: Number(body.category_id),
      location_id: Number(body.location_id), event_date: String(body.event_date).slice(0, 10),
      contact_info: body.contact_info, status, specific_spot: body.specific_spot, brand: body.brand,
      color: body.color, estimated_value: body.estimated_value, verification_question: body.verification_question,
      verification_answer: body.verification_answer, hidden_identifying_marks: body.hidden_identifying_marks,
      primary_image_url: file ? '/api/files/items/' + file.filename : '',
      timeline: [{ stage: status + ' Item Reported', status, actorId: user.id, actorName: user.full_name }],
    }], { session });
    await audit({ actor: user, action: status.toUpperCase() + '_ITEM_REPORTED', entityType: 'item',
      entityId: item.report_code, itemId: id, description: user.full_name + ' reported ' + body.title, ip }, session);
    await notify(user.id, 'Report submitted', 'Your report ' + item.report_code + ' is published.', 'item_reported', id, null, session);
    recipients.push(...await notifyRoles(['staff', 'admin'], 'New item report', item.title,
      'item_reported', id, null, session));
    return present(item, user, session);
  }, ['items:changed', { type: 'notifications:changed', ids: recipients }]);
}
async function updateItem(id, body, user, file, ip) {
  const recipients = [];
  return mutate(async session => {
    const item = await findItem(id, session, true);
    const privileged = ['staff', 'admin'].includes(user.role);
    if (!privileged && item.user_id !== user.id) throw ApiError.forbidden();
    if (!privileged && ['Recovered', 'Closed'].includes(item.status)) throw ApiError.forbidden('This report is closed.');
    if (!privileged && body.status && body.status !== item.status) throw ApiError.forbidden('Only staff can change status.');
    await references(body.category_id || item.category_id, body.location_id || item.location_id, session);
    const previous = item.status;
    const fields = ['title', 'description', 'category_id', 'location_id', 'event_date', 'contact_info', 'status',
      'specific_spot', 'brand', 'color', 'estimated_value', 'verification_question', 'verification_answer',
      'hidden_identifying_marks', 'handover_location', 'recovery_notes'];
    for (const field of fields) if (body[field] !== undefined) item[field] = body[field];
    if (file) item.primary_image_url = '/api/files/items/' + file.filename;
    if (item.status === 'Recovered' && previous !== 'Recovered') item.recovered_at = new Date();
    item.timeline.push({ stage: previous !== item.status ? 'Status Updated to ' + item.status : 'Report Updated',
      status: item.status, note: body.recovery_notes || '', actorId: user.id, actorName: user.full_name });
    await item.save({ session });
    await audit({ actor: user, action: item.status === 'Recovered' && previous !== item.status ? 'ITEM_RECOVERED' : 'ITEM_UPDATED',
      entityType: 'item', entityId: item.report_code, itemId: item.id, description: user.full_name + ' updated ' + item.title, ip }, session);
    await notify(item.user_id, 'Report updated', item.report_code + ' is now ' + item.status, 'item_recovered', item.id, null, session);
    recipients.push(item.user_id);
    return present(item, user, session);
  }, ['items:changed', { type: 'notifications:changed', ids: recipients }]);
}
async function deleteItem(id, user, ip) {
  let owner;
  const result = await mutate(async session => {
    const item = await findItem(id, session);
    owner = item.user_id;
    if (owner !== user.id && !['staff', 'admin'].includes(user.role)) throw ApiError.forbidden();
    if (user.role === 'student' && ['Claim Pending', 'Verified', 'Recovered'].includes(item.status))
      throw ApiError.conflict('Reports with active claims or recovery cannot be removed.');
    item.is_deleted = true;
    await item.save({ session });
    await audit({ actor: user, action: 'ITEM_DELETED', entityType: 'item', entityId: item.report_code,
      itemId: item.id, description: user.full_name + ' archived ' + item.title, ip, severity: 'warning' }, session);
    return { id: item.id, report_code: item.report_code, deleted: true };
  }, ['items:changed']);
  return result;
}
module.exports = { idFilter, findItem, present, listItems, createItem, updateItem, deleteItem };
