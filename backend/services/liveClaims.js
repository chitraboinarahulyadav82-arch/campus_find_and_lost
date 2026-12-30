'use strict';
const { Claim, User, nextId } = require('../models/live');
const { mutate, audit, notify, notifyRoles } = require('./liveStore');
const { findItem, idFilter } = require('./liveItems');
const { generateReferenceCode } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');

async function presentClaim(doc, session, reviewerView = false) {
  const c = doc.toObject ? doc.toObject() : { ...doc };
  const item = await require('../models/live').Item.findOne({ id: c.report_id }).session(session || null).lean();
  const claimant = await User.findOne({ id: c.claimant_id }).session(session || null).lean();
  const reviewer = c.reviewer_id ? await User.findOne({ id: c.reviewer_id }).session(session || null).lean() : null;
  let verification = {};
  if (reviewerView && item) {
    const privateClaim = await Claim.findOne({ id: c.id }).select('+verification_answer').session(session || null).lean();
    const privateItem = await require('../models/live').Item.findOne({ id: item.id })
      .select('+verification_answer +hidden_identifying_marks').session(session || null).lean();
    verification = { verification_question_asked: item.verification_question,
      verification_answer_provided: privateClaim?.verification_answer, verification_expected_answer: privateItem?.verification_answer,
      hidden_identifying_marks: privateItem?.hidden_identifying_marks };
  }
  delete c.verification_answer;
  return { ...c, ...verification, report_code: item?.report_code, item_title: item?.title, item_status: item?.status,
    item_image_url: item?.primary_image_url, item_event_date: item?.event_date,
    claimant_name: claimant?.full_name, claimant_email: claimant?.email, claimant_department: claimant?.department,
    reviewer_name: reviewer?.full_name };
}
async function findClaim(id, session) {
  const c = await Claim.findOne(idFilter(id, 'claim_code')).session(session || null);
  if (!c) throw ApiError.notFound('Claim not found.');
  return c;
}
function canRead(c, user) {
  return ['admin', 'staff'].includes(user.role) || c.claimant_id === user.id;
}
async function getClaim(id, user) {
  const c = await findClaim(id);
  if (!canRead(c, user)) throw ApiError.forbidden();
  return presentClaim(c, null, ['admin', 'staff'].includes(user.role));
}
async function listClaims(query, user) {
  const f = {};
  if (!['admin', 'staff'].includes(user.role) || query.mine === 'true') f.claimant_id = user.id;
  if (query.status && query.status !== 'all') f.status = query.status;
  if (query.report_id) {
    const item = await findItem(query.report_id);
    f.report_id = item.id;
  }
  let rows = await Claim.find(f).sort({ created_at: -1 }).limit(500).lean();
  rows = await Promise.all(rows.map(c => presentClaim(c)));
  if (query.search) rows = rows.filter(c => [c.claim_code, c.item_title, c.claimant_name].join(' ').toLowerCase().includes(String(query.search).toLowerCase()));
  return rows;
}
async function createClaim(body, user, file, ip) {
  const recipients = [];
  return mutate(async session => {
    const item = await findItem(body.report_id, session);
    if (item.report_type !== 'found' || ['Verified', 'Recovered', 'Closed'].includes(item.status))
      throw ApiError.conflict('This item cannot be claimed.');
    if (item.user_id === user.id) throw ApiError.forbidden('You cannot claim your own report.');
    const id = await nextId('claims', session);
    const [c] = await Claim.create([{ id, claim_code: generateReferenceCode('CL'), report_id: item.id,
      claimant_id: user.id, ownership_explanation: body.ownership_explanation, identifying_details: body.identifying_details,
      verification_answer: body.verification_answer, proof_file_url: file ? '/api/files/proofs/' + file.filename : '' }], { session });
    item.status = 'Claim Pending';
    item.timeline.push({ stage: 'Ownership Claim Submitted', status: item.status, note: c.claim_code,
      actorId: user.id, actorName: user.full_name });
    await item.save({ session });
    await audit({ actor: user, action: 'CLAIM_SUBMITTED', entityType: 'claim', entityId: c.claim_code,
      itemId: item.id, description: user.full_name + ' submitted a claim for ' + item.title, ip }, session);
    await notify(item.user_id, 'New ownership claim', 'A claim was submitted for ' + item.report_code,
      'claim_submitted', item.id, c.id, session);
    recipients.push(item.user_id);
    recipients.push(...await notifyRoles(['staff', 'admin'], 'Claim awaiting review', c.claim_code,
      'claim_submitted', item.id, c.id, session));
    return presentClaim(c, session);
  }, ['items:changed', { type: 'notifications:changed', ids: recipients }]);
}
async function updateClaim(id, body, user, ip) {
  const recipients = [];
  return mutate(async session => {
    const c = await findClaim(id, session);
    if (!c.active) throw ApiError.conflict('This claim has already been decided.');
    const item = await findItem(c.report_id, session);
    if (['Recovered', 'Closed'].includes(item.status)) throw ApiError.conflict('Item is closed.');
    c.status = body.status;
    c.active = ['Pending', 'Under Review'].includes(body.status);
    c.reviewer_id = user.id; c.reviewer_notes = body.reviewer_notes || ''; c.reviewed_at = new Date();
    await c.save({ session });
    if (body.status === 'Approved') {
      item.status = 'Verified';
      const others = await Claim.find({ report_id: item.id, id: { $ne: c.id }, active: true }).session(session);
      for (const other of others) {
        other.status = 'Rejected'; other.active = false; other.reviewer_id = user.id;
        other.reviewed_at = new Date(); other.reviewer_notes = 'Another claim was approved.';
        await other.save({ session });
        await audit({ actor: user, action: 'CLAIM_REJECTED', entityType: 'claim', entityId: other.claim_code,
          itemId: item.id, description: 'Competing claim rejected after approval', ip }, session);
        await notify(other.claimant_id, 'Claim rejected', other.claim_code + ' was rejected.', 'claim_updated', item.id, other.id, session);
        recipients.push(other.claimant_id);
      }
    } else if (body.status === 'Rejected') {
      if (!await Claim.exists({ report_id: item.id, active: true }).session(session) && item.status !== 'Verified') item.status = 'Found';
    } else item.status = 'Claim Pending';
    if (body.handover_location) item.handover_location = body.handover_location;
    item.timeline.push({ stage: 'Claim ' + body.status, status: item.status, note: body.reviewer_notes || c.claim_code,
      actorId: user.id, actorName: user.full_name });
    await item.save({ session });
    await audit({ actor: user, action: 'CLAIM_' + body.status.toUpperCase().replace(/ /g, '_'), entityType: 'claim',
      entityId: c.claim_code, itemId: item.id, description: user.full_name + ' marked ' + c.claim_code + ' ' + body.status, ip }, session);
    await notify(c.claimant_id, 'Claim ' + body.status, c.claim_code + ' has been updated.', 'claim_updated', item.id, c.id, session);
    recipients.push(c.claimant_id);
    return presentClaim(c, session);
  }, ['items:changed', { type: 'notifications:changed', ids: recipients }]);
}
module.exports = { presentClaim, getClaim, listClaims, createClaim, updateClaim };
