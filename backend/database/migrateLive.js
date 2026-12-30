'use strict';
// One-time, non-destructive import of the previous SQLite database.
const fs = require('fs');
const sqlite3 = require('sqlite3');
const mongoose = require('mongoose');
const env = require('../config/env');
const { connectMongo, describeMongoError } = require('../config/mongoConnection');
const { User, Category, Location, Item, Claim, Notification, Log, Counter } = require('../models/live');
const { transaction } = require('../services/liveStore');
const date = value => value ? new Date(String(value).replace(' ', 'T') + (/Z$|[+-]\d\d:\d\d$/.test(String(value)) ? '' : 'Z')) : new Date();
async function main() {
  if (!fs.existsSync(env.sqliteDbPath)) throw new Error('Legacy SQLite file not found.');
  const db = await new Promise((resolve, reject) => {
    const conn = new sqlite3.Database(env.sqliteDbPath, sqlite3.OPEN_READONLY, e => e ? reject(e) : resolve(conn));
  });
  const all = sql => new Promise((resolve, reject) => db.all(sql, (e, rows) => e ? reject(e) : resolve(rows)));
  try {
    const [users, cats, locs, reports, claims, notifications] = await Promise.all([
      all('SELECT u.*, r.name AS role FROM users u JOIN user_roles r ON u.role_id=r.id'),
      all('SELECT * FROM item_categories'), all('SELECT * FROM campus_locations'), all('SELECT * FROM reports'),
      all('SELECT * FROM claims'), all('SELECT * FROM notifications')]);
    await connectMongo();
    const models = [User, Category, Location, Item, Claim, Notification, Log];
    for (const m of models) await m.init();
    const marker = await Counter.findById('legacy-import');
    if (!marker) {
      for (const m of models) if (await m.countDocuments()) throw new Error('Target collections are not empty. Import stopped to protect existing data.');
    } else { console.log('Legacy import already completed.'); return; }
    const details = await mongoose.connection.db.collection('item_details').find().toArray();
    const detailMap = new Map(details.map(d => [d.sqliteReportId, d]));
    const oldLogs = await mongoose.connection.db.collection('activity_logs').find().toArray();
    await transaction(async session => {
      const insert = async (model, rows) => {
        if (rows.length) await model.insertMany(rows, { session, timestamps: false });
      };
      const times = r => ({ created_at: date(r.created_at), updated_at: date(r.updated_at || r.created_at) });
      await insert(User, users.map(u => ({ id: u.id, full_name: u.full_name, email: u.email, password_hash: u.password_hash,
        role: u.role, ...(u.student_or_staff_id ? { student_or_staff_id: u.student_or_staff_id } : {}),
        department: u.department || '', phone: u.phone || '', is_active: Boolean(u.is_active), ...times(u) })));
      await insert(Category, cats.map(c => ({ id: c.id, name: c.name, description: c.description || '', icon: c.icon || 'box', ...times(c) })));
      await insert(Location, locs.map(l => ({ id: l.id, name: l.name, building: l.building || '', floor: l.floor || '',
        description: l.description || '', ...times(l) })));
      await insert(Item, reports.map(r => {
        const d = detailMap.get(r.id) || {};
        return { id: r.id, report_code: r.report_code, user_id: r.user_id, report_type: r.report_type, title: r.title,
          description: d.description || r.short_description, category_id: r.category_id, location_id: r.location_id,
          event_date: r.event_date, status: r.status, contact_info: r.contact_info, primary_image_url: r.primary_image_url || '',
          specific_spot: d.specificSpot || '', brand: d.brand || '', color: d.color || '', estimated_value: d.estimatedValue || '',
          verification_question: d.verificationQuestion || '', verification_answer: d.verificationExpectedAnswer || '',
          hidden_identifying_marks: d.hiddenIdentifyingMarks || '', handover_location: d.handoverLocation || '',
          recovery_notes: d.recoveryNotes || '', recovered_at: r.recovered_at ? date(r.recovered_at) : undefined,
          is_deleted: Boolean(r.is_deleted), createdAt: date(r.created_at), modifiedAt: date(r.updated_at || r.created_at),
          timeline: d.timeline || [{ stage: 'Report imported', status: r.status,
            actorId: r.user_id, timestamp: date(r.created_at) }], ...times(r) };
      }));
      await insert(Claim, claims.map(c => ({ id: c.id, claim_code: c.claim_code, report_id: c.report_id,
        claimant_id: c.claimant_id, ownership_explanation: c.ownership_explanation, identifying_details: c.identifying_details,
        proof_file_url: c.proof_file_url || '', status: c.status, active: ['Pending','Under Review'].includes(c.status),
        reviewer_id: c.reviewer_id || undefined, reviewer_notes: c.reviewer_notes || '',
        reviewed_at: c.reviewed_at ? date(c.reviewed_at) : undefined, ...times(c) })));
      await insert(Notification, notifications.map(n => ({ id: n.id, user_id: n.user_id, title: n.title, message: n.message,
        type: n.type, related_report_id: n.related_report_id, related_claim_id: n.related_claim_id,
        is_read: Boolean(n.is_read), ...times(n) })));
      await insert(Log, oldLogs.map((l, index) => ({ id: index + 1, userId: l.actorId, username: l.actorName || 'System',
        createdAt: l.createdAt || new Date(), actorId: l.actorId, actorName: l.actorName || 'System', actorRole: l.actorRole || 'system',
        actorEmail: l.actorEmail || '', action: l.action, entityType: l.entityType, entityId: l.entityId || '',
        description: l.description, severity: l.severity || 'info', ipAddress: l.ipAddress || '',
        metadata: l.metadata || {}, status: 'SUCCESS', created_at: l.createdAt || new Date(), updated_at: l.updatedAt || new Date() })));
      for (const [name, rows] of [['users', users], ['categories', cats], ['locations', locs], ['items', reports],
        ['claims', claims], ['notifications', notifications], ['activityLogs', oldLogs]]) {
        const value = name === 'activityLogs' ? rows.length : rows.reduce((max, r) => Math.max(max, r.id), 0);
        await Counter.updateOne({ _id: name }, { $set: { value } }, { upsert: true, session });
      }
      await Counter.create([{ _id: 'legacy-import', value: 1 }], { session });
    });
    console.log('Imported legacy records into MongoDB.', { users: users.length, items: reports.length, claims: claims.length, logs: oldLogs.length });
  } finally { await new Promise(resolve => db.close(resolve)); await mongoose.disconnect(); }
}
main().catch(err => { console.error(describeMongoError(err)); process.exitCode = 1; });
