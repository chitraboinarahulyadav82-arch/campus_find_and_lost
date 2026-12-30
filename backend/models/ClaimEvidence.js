'use strict';

const mongoose = require('mongoose');

/**
 * ClaimEvidence Schema (MongoDB)
 * Stores detailed claim verification answers, proof attachment metadata,
 * reviewer comments, and decision audit trail linked to SQLite `claims.id`.
 */
const claimEvidenceSchema = new mongoose.Schema(
  {
    sqliteClaimId: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    claimCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    sqliteReportId: {
      type: Number,
      required: true,
      index: true,
    },
    reportCode: {
      type: String,
      required: true,
      index: true,
    },
    claimantId: {
      type: Number,
      required: true,
      index: true,
    },
    claimantName: {
      type: String,
      required: true,
    },
    ownershipExplanation: {
      type: String,
      required: true,
    },
    identifyingDetails: {
      type: String,
      required: true,
    },
    verificationQuestionAsked: {
      type: String,
      default: '',
    },
    verificationAnswerProvided: {
      type: String,
      default: '',
    },
    proofAttachment: {
      originalName: { type: String, default: null },
      storedFilename: { type: String, default: null },
      filePath: { type: String, default: null },
      publicUrl: { type: String, default: null },
      mimeType: { type: String, default: null },
      sizeBytes: { type: Number, default: null },
      sha256Checksum: { type: String, default: null },
    },
    status: {
      type: String,
      enum: ['Pending', 'Under Review', 'Approved', 'Rejected'],
      default: 'Pending',
      index: true,
    },
    reviewerHistory: [
      {
        reviewerId: { type: Number, required: true },
        reviewerName: { type: String, required: true },
        reviewerRole: { type: String, required: true },
        status: { type: String, required: true },
        notes: { type: String, default: '' },
        reviewedAt: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
    collection: 'claim_evidence',
  }
);

module.exports = mongoose.model('ClaimEvidence', claimEvidenceSchema);
