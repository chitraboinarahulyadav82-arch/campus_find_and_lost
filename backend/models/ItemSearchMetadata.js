'use strict';

const mongoose = require('mongoose');

/**
 * ItemSearchMetadata Schema (MongoDB)
 * Optimized document for case-insensitive search, filtering, sorting,
 * possible match suggestions, and duplicate report detection.
 */
const itemSearchMetadataSchema = new mongoose.Schema(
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
    },
    itemDetailsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ItemDetails',
      default: null,
    },
    reportType: {
      type: String,
      enum: ['lost', 'found'],
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    titleLower: { type: String, required: true, index: true },
    categoryId: { type: Number, required: true, index: true },
    categoryName: { type: String, required: true, trim: true },
    locationId: { type: Number, required: true, index: true },
    locationName: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['Lost', 'Found', 'Claim Pending', 'Verified', 'Recovered', 'Closed'],
      required: true,
      index: true,
    },
    eventDate: { type: Date, required: true, index: true },
    keywords: {
      type: [String],
      default: [],
      index: true,
    },
    searchBlob: {
      type: String,
      required: true,
    },
    color: { type: String, default: '' },
    brand: { type: String, default: '' },
    primaryImageUrl: { type: String, default: null },
    shortDescription: { type: String, default: '' },
    reporterId: { type: Number, required: true },
    reporterName: { type: String, required: true },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'item_search_metadata',
  }
);

// Compound text index for full-text search
itemSearchMetadataSchema.index({ title: 'text', searchBlob: 'text', categoryName: 'text', locationName: 'text' });

module.exports = mongoose.model('ItemSearchMetadata', itemSearchMetadataSchema);
