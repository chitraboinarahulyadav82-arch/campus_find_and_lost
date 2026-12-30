'use strict';

const { allAsync } = require('../config/sqlite');
const { isMongoConnected } = require('../config/mongodb');
const { ItemSearchMetadata } = require('../models');
const { extractKeywords } = require('../utils/sanitizer');

/**
 * Calculates similarity score (0–100) between a source item and a candidate item.
 * Combines category match, location match, keyword overlap, color/brand hints, and date proximity.
 */
function computeMatchScore(source, candidate) {
  let score = 0;
  const reasons = [];

  if (Number(source.category_id || source.categoryId) === Number(candidate.category_id || candidate.categoryId)) {
    score += 32;
    reasons.push('Same category');
  }

  if (Number(source.location_id || source.locationId) === Number(candidate.location_id || candidate.locationId)) {
    score += 20;
    reasons.push('Same campus location');
  }

  const sourceKeywords = new Set(
    extractKeywords(source.title, source.description, source.brand, source.color)
  );
  const candidateKeywords = new Set(
    candidate.keywords && candidate.keywords.length
      ? candidate.keywords
      : extractKeywords(candidate.title, candidate.short_description || candidate.shortDescription, candidate.brand, candidate.color)
  );

  const shared = [];
  for (const kw of sourceKeywords) {
    if (candidateKeywords.has(kw)) shared.push(kw);
  }

  if (shared.length > 0) {
    const keywordScore = Math.min(36, Math.round((shared.length / Math.max(2, Math.min(sourceKeywords.size, 6))) * 36));
    score += keywordScore;
    reasons.push(`Matching keywords: ${shared.slice(0, 4).join(', ')}`);
  }

  // Date proximity bonus (within 14 days)
  const d1 = source.event_date || source.eventDate ? new Date(source.event_date || source.eventDate) : null;
  const d2 = candidate.event_date || candidate.eventDate ? new Date(candidate.event_date || candidate.eventDate) : null;
  if (d1 && d2 && !Number.isNaN(d1.getTime()) && !Number.isNaN(d2.getTime())) {
    const diffDays = Math.abs(d1.getTime() - d2.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays <= 3) {
      score += 12;
      reasons.push('Within 3 days');
    } else if (diffDays <= 14) {
      score += 7;
      reasons.push('Within 2 weeks');
    }
  }

  return {
    score: Math.min(100, score),
    reasons,
    sharedKeywords: shared.slice(0, 6),
  };
}

/**
 * Finds possible opposite-type item matches (lost <-> found) for a given report or draft payload.
 * Uses MongoDB ItemSearchMetadata when connected; falls back seamlessly to SQLite LIKE queries.
 */
async function findPossibleMatches(sourceItem, { excludeReportId = null, limit = 6 } = {}) {
  const targetType = sourceItem.report_type === 'lost' ? 'found' : 'lost';
  let candidates = [];

  if (isMongoConnected()) {
    const filter = {
      reportType: targetType,
      isDeleted: false,
      status: { $nin: ['Recovered', 'Closed'] },
    };
    if (excludeReportId) {
      filter.sqliteReportId = { $ne: Number(excludeReportId) };
    }
    candidates = await ItemSearchMetadata.find(filter).sort({ eventDate: -1 }).limit(80).lean();
  } else {
    const params = [targetType];
    let excludeClause = '';
    if (excludeReportId) {
      excludeClause = 'AND r.id != ?';
      params.push(Number(excludeReportId));
    }
    candidates = await allAsync(
      `SELECT r.id AS sqliteReportId, r.report_code AS reportCode, r.report_type AS reportType,
              r.title, r.category_id AS categoryId, c.name AS categoryName,
              r.location_id AS locationId, l.name AS locationName,
              r.status, r.event_date AS eventDate, r.primary_image_url AS primaryImageUrl,
              r.short_description AS shortDescription, r.user_id AS reporterId, u.full_name AS reporterName
       FROM reports r
       INNER JOIN item_categories c ON r.category_id = c.id
       INNER JOIN campus_locations l ON r.location_id = l.id
       INNER JOIN users u ON r.user_id = u.id
       WHERE r.report_type = ? AND r.is_deleted = 0
         AND r.status NOT IN ('Recovered', 'Closed') ${excludeClause}
       ORDER BY r.event_date DESC
       LIMIT 80;`,
      params
    );
  }

  return candidates
    .map((candidate) => {
      const { score, reasons, sharedKeywords } = computeMatchScore(sourceItem, candidate);
      return {
        id: candidate.sqliteReportId,
        report_code: candidate.reportCode,
        report_type: candidate.reportType,
        title: candidate.title,
        category_id: candidate.categoryId,
        category_name: candidate.categoryName,
        location_id: candidate.locationId,
        location_name: candidate.locationName,
        status: candidate.status,
        event_date: candidate.eventDate,
        primary_image_url: candidate.primaryImageUrl,
        short_description: candidate.shortDescription,
        match_score: score,
        match_reasons: reasons,
        shared_keywords: sharedKeywords,
      };
    })
    .filter((m) => m.match_score >= 30)
    .sort((a, b) => b.match_score - a.match_score)
    .slice(0, limit);
}

/**
 * Duplicate Report Detection:
 * Checks active reports of the SAME type (lost vs lost, found vs found)
 * and flags likely duplicates before or during submission.
 */
async function detectDuplicates(draftItem, { excludeReportId = null, threshold = 58 } = {}) {
  const sameType = draftItem.report_type || 'lost';
  const params = [sameType];
  let excludeClause = '';
  if (excludeReportId) {
    excludeClause = 'AND r.id != ?';
    params.push(Number(excludeReportId));
  }

  const candidates = await allAsync(
    `SELECT r.id AS sqliteReportId, r.report_code AS reportCode, r.report_type AS reportType,
            r.title, r.category_id AS categoryId, c.name AS categoryName,
            r.location_id AS locationId, l.name AS locationName,
            r.status, r.event_date AS eventDate, r.primary_image_url AS primaryImageUrl,
            r.short_description AS shortDescription, r.created_at
     FROM reports r
     INNER JOIN item_categories c ON r.category_id = c.id
     INNER JOIN campus_locations l ON r.location_id = l.id
     WHERE r.report_type = ? AND r.is_deleted = 0
       AND r.status NOT IN ('Closed') ${excludeClause}
     ORDER BY r.created_at DESC
     LIMIT 60;`,
    params
  );

  return candidates
    .map((candidate) => {
      const { score, reasons } = computeMatchScore(draftItem, candidate);
      return {
        id: candidate.sqliteReportId,
        report_code: candidate.reportCode,
        report_type: candidate.reportType,
        title: candidate.title,
        category_name: candidate.categoryName,
        location_name: candidate.locationName,
        status: candidate.status,
        event_date: candidate.eventDate,
        primary_image_url: candidate.primaryImageUrl,
        similarity_score: score,
        reasons,
      };
    })
    .filter((d) => d.similarity_score >= threshold)
    .sort((a, b) => b.similarity_score - a.similarity_score)
    .slice(0, 5);
}

module.exports = {
  computeMatchScore,
  findPossibleMatches,
  detectDuplicates,
};
