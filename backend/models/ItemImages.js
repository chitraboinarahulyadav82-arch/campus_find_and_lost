'use strict';

const mongoose = require('mongoose');

/**
 * ItemImages Schema (MongoDB)
 * Tracks uploaded photographs linked to ItemDetails & SQLite reports.
 * Demonstrates Buffer usage via SHA-256 checksum & small header metadata.
 */
const itemImagesSchema = new mongoose.Schema(
  {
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
    itemDetailsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ItemDetails',
      default: null,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
    },
    storedFilename: {
      type: String,
      required: true,
      unique: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    publicUrl: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
    },
    sha256Checksum: {
      type: String,
      required: true,
      index: true,
    },
    isPrimary: {
      type: Boolean,
      default: true,
    },
    uploadedBy: {
      type: Number,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'item_images',
  }
);

module.exports = mongoose.model('ItemImages', itemImagesSchema);
