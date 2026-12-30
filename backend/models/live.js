'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;
const options = { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false };
const id = { type: Number, required: true, unique: true, index: true };
const str = (max, required = false) => ({ type: String, trim: true, maxlength: max, required, default: required ? undefined : '' });
const ref = (model) => ({ type: Number, ref: model, required: true, index: true });
const model = (name, collection, fields) => {
  const schema = new Schema({ id, ...fields }, { ...options, collection });
  if (name === 'LiveItem') schema.pre('save', function () { this.modifiedAt = new Date(); });
  return mongoose.model(name, schema);
};

const User = model('LiveUser', 'users', {
  full_name: str(100, true), email: { ...str(254, true), lowercase: true, unique: true },
  password_hash: { ...str(200, true), select: false },
  role: { type: String, enum: ['student', 'staff', 'admin'], default: 'student' },
  student_or_staff_id: { type: String, sparse: true, unique: true },
  department: str(80), phone: str(30), is_active: { type: Boolean, default: true },
  token_version: { type: Number, default: 0, select: false },
});
const Category = model('LiveCategory', 'categories', {
  name: { ...str(60, true), unique: true }, description: str(250), icon: str(30),
});
const Location = model('LiveLocation', 'locations', {
  name: { ...str(80, true), unique: true }, building: str(80), floor: str(50), description: str(250),
});
const timeline = new Schema({
  stage: str(120, true), status: str(40, true), note: str(1000),
  actorId: Number, actorName: str(100), timestamp: { type: Date, default: Date.now },
}, { _id: false });
const Item = model('LiveItem', 'items', {
  createdAt: { type: Date, default: Date.now }, modifiedAt: { type: Date, default: Date.now },
  report_code: { ...str(60, true), unique: true }, user_id: ref('LiveUser'),
  report_type: { type: String, enum: ['lost', 'found'], required: true },
  title: str(120, true), description: str(2000, true),
  category_id: ref('LiveCategory'), location_id: ref('LiveLocation'),
  event_date: { type: String, required: true },
  status: { type: String, enum: ['Lost', 'Found', 'Claim Pending', 'Verified', 'Recovered', 'Closed'], required: true },
  contact_info: str(150, true), specific_spot: str(150), brand: str(80), color: str(50),
  estimated_value: str(60), primary_image_url: str(300), verification_question: str(300),
  verification_answer: { ...str(300), select: false },
  hidden_identifying_marks: { ...str(500), select: false },
  handover_location: str(200), recovery_notes: str(1000), recovered_at: Date,
  is_deleted: { type: Boolean, default: false, index: true }, timeline: [timeline],
});
Item.schema.index({ is_deleted: 1, created_at: -1 });
Item.schema.index({ title: 'text', description: 'text', brand: 'text', color: 'text', report_code: 'text' });
const Claim = model('LiveClaim', 'claims', {
  claim_code: { ...str(60, true), unique: true }, report_id: ref('LiveItem'),
  claimant_id: ref('LiveUser'), ownership_explanation: str(2000, true),
  identifying_details: str(1000, true), verification_answer: { ...str(500), select: false },
  proof_file_url: str(300), status: { type: String, enum: ['Pending', 'Under Review', 'Approved', 'Rejected'], default: 'Pending' },
  reviewer_id: Number, reviewer_notes: str(1000), reviewed_at: Date,
  active: { type: Boolean, default: true },
});
Claim.schema.index({ report_id: 1, claimant_id: 1 }, { unique: true, partialFilterExpression: { active: true } });
const Notification = model('LiveNotification', 'notifications', {
  user_id: ref('LiveUser'), title: str(150, true), message: str(1000, true),
  type: str(40, true), related_report_id: Number, related_claim_id: Number,
  is_read: { type: Boolean, default: false },
});
const Log = model('LiveActivity', 'activityLogs', {
  userId: { type: Number, default: null }, username: str(100, true),
  createdAt: { type: Date, default: Date.now, index: true },
  actorId: { type: Number, default: null, index: true }, actorName: str(100, true),
  actorRole: str(30, true), actorEmail: str(254), action: { ...str(80, true), index: true },
  entityType: { type: String, enum: ['auth', 'user', 'item', 'claim', 'category', 'location', 'file', 'notification', 'system'], required: true, index: true },
  entityId: str(100), itemId: Number, description: str(1000, true),
  status: { type: String, enum: ['SUCCESS', 'FAILURE'], default: 'SUCCESS', index: true },
  severity: { type: String, enum: ['info', 'warning', 'error'], default: 'info' },
  ipAddress: str(100), metadata: { type: Schema.Types.Mixed, default: {} },
});
Log.schema.index({ created_at: -1 });
const Counter = mongoose.model('LiveCounter', new Schema({ _id: String, value: { type: Number, default: 0 } }), 'counters');
async function nextId(name, session) {
  const counter = await Counter.findOneAndUpdate({ _id: name }, { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after', session });
  return counter.value;
}
module.exports = { User, Category, Location, Item, Claim, Notification, Log, Counter, nextId };
