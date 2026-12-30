'use strict';

const mongoose = require('mongoose');

const timelineEntrySchema = new mongoose.Schema(
  {
    stage: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      required: true,
      trim: true,
    },
    note: {
      type: String,
      default: '',
      trim: true,
    },
    actorId: {
      type: Number,
      default: null,
    },
    actorName: {
      type: String,
      default: 'System',
    },
    actorRole: {
      type: String,
      default: 'system',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

/**
 * ItemDetails Schema (MongoDB)
 * Stores rich, flexible item descriptions, private verification questions,
 * distinguishing marks, recovery notes, and the complete Item Recovery Timeline.
 * Linked to SQLite `reports.id` and `reports.report_code`.
 */
const itemDetailsSchema = new mongoose.Schema(
  {
    sqliteReportId: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    reportCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    reportType: {
      type: String,
      enum: ['lost', 'found'],
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    categoryId: { type: Number, required: true, index: true },
    categoryName: { type: String, required: true, trim: true },
    locationId: { type: Number, required: true, index: true },
    locationName: { type: String, required: true, trim: true },
    specificSpot: { type: String, default: '', trim: true },
    brand: { type: String, default: '', trim: true },
    color: { type: String, default: '', trim: true },
    estimatedValue: { type: String, default: '', trim: true },
    eventDate: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ['Lost', 'Found', 'Claim Pending', 'Verified', 'Recovered', 'Closed'],
      default: 'Lost',
      index: true,
    },
    reporterId: { type: Number, required: true, index: true },
    reporterName: { type: String, required: true, trim: true },
    contactInfo: { type: String, required: true, trim: true },
    // Hidden verification fields (visible only to reporter, staff, and admin)
    verificationQuestion: { type: String, default: '', trim: true },
    verificationExpectedAnswer: { type: String, default: '', trim: true },
    hiddenIdentifyingMarks: { type: String, default: '', trim: true },
    handoverLocation: { type: String, default: 'Main Gate & Reception Security Desk', trim: true },
    recoveryNotes: { type: String, default: '', trim: true },
    timeline: {
      type: [timelineEntrySchema],
      default: [],
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'item_details',
  }
);

module.exports = mongoose.model('ItemDetails', itemDetailsSchema);
