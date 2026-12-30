'use strict';

const mongoose = require('mongoose');

/**
 * ActivityLogs Schema (MongoDB)
 * Centralized audit log recording authentication, reporting, claims,
 * verification, admin management, and file access events.
 */
const activityLogsSchema = new mongoose.Schema(
  {
    actorId: {
      type: Number,
      default: null,
      index: true,
    },
    actorName: {
      type: String,
      default: 'Guest',
      trim: true,
    },
    actorEmail: {
      type: String,
      default: null,
      trim: true,
    },
    actorRole: {
      type: String,
      default: 'guest',
      index: true,
    },
    action: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    entityType: {
      type: String,
      enum: ['auth', 'user', 'item', 'claim', 'category', 'location', 'file', 'notification', 'system'],
      required: true,
      index: true,
    },
    entityId: {
      type: String,
      default: null,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      default: null,
    },
    severity: {
      type: String,
      enum: ['info', 'warning', 'error'],
      default: 'info',
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'activity_logs',
  }
);

activityLogsSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ActivityLogs', activityLogsSchema);
