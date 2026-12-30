'use strict';

const { getAsync, allAsync, runAsync } = require('../config/sqlite');
const { isMongoConnected } = require('../config/mongodb');
const { ItemDetails, ItemSearchMetadata, ClaimEvidence } = require('../models');
const { generateReferenceCode } = require('../utils/idGenerator');
const { cleanText } = require('../utils/sanitizer');
const ApiError = require('../utils/ApiError');
const { resolveReportRow } = require('./itemService');
const { createNotification, notifyRoles } = require('./notificationService');
const { logActivity } = require('./activityService');

/**
 * Submits a new ownership claim for a found item across SQLite + MongoDB.
 */
async function createClaim(payload, user, proofFile = null, ipAddress = null) {
  const report = await resolveReportRow(payload.report_id);
  if (!report) throw ApiError.notFound('Target item report not found.');

  if (report.report_type !== 'found') {
    throw ApiError.badRequest('Ownership claims can only be submitted on Found item reports.');
  }

  if (['Recovered', 'Closed'].includes(report.status)) {
    throw ApiError.badRequest('This item has already been recovered or closed.');
  }

  if (Number(report.user_id) === Number(user.id)) {
    throw ApiError.badRequest('You cannot submit a claim on an item you reported yourself.');
  }

  // Prevent duplicate active claim by the same user on the same item
  const duplicateClaim = await getAsync(
    `SELECT id, claim_code, status FROM claims
     WHERE report_id = ? AND claimant_id = ? AND status IN ('Pending', 'Under Review')
     LIMIT 1;`,
    [report.id, user.id]
  );
  if (duplicateClaim) {
    throw ApiError.conflict(
      `You already have an active claim (${duplicateClaim.claim_code}) with status "${duplicateClaim.status}" for this item.`
    );
  }

  const claimCode = generateReferenceCode('CLM');
  const cleanExplanation = cleanText(payload.ownership_explanation);
  const cleanIdentifying = cleanText(payload.identifying_details);
  const cleanVerificationAnswer = cleanText(payload.verification_answer || '');
  const proofUrl = proofFile ? `/api/files/proofs/${proofFile.filename}` : null;

  const insertResult = await runAsync(
    `INSERT INTO claims (
        claim_code, report_id, claimant_id, ownership_explanation,
        identifying_details, proof_file_url, status
     ) VALUES (?, ?, ?, ?, ?, ?, 'Pending');`,
    [claimCode, report.id, user.id, cleanExplanation, cleanIdentifying, proofUrl]
  );

  const sqliteClaimId = insertResult.lastID;
  let mongoEvidenceId = null;

  if (isMongoConnected()) {
    const itemDetails = await ItemDetails.findOne({ sqliteReportId: report.id });

    const evidenceDoc = await ClaimEvidence.create({
      sqliteClaimId,
      claimCode,
      sqliteReportId: report.id,
      reportCode: report.report_code,
      claimantId: user.id,
      claimantName: user.full_name,
      ownershipExplanation: cleanExplanation,
      identifyingDetails: cleanIdentifying,
      verificationQuestionAsked: itemDetails?.verificationQuestion || '',
      verificationAnswerProvided: cleanVerificationAnswer,
      proofAttachment: proofFile
        ? {
            originalName: proofFile.originalname,
            storedFilename: proofFile.filename,
            filePath: proofFile.path,
            publicUrl: proofUrl,
            mimeType: proofFile.mimetype,
            sizeBytes: proofFile.verifiedSizeBytes || proofFile.size,
            sha256Checksum: proofFile.sha256Checksum || 'unavailable',
          }
        : undefined,
      status: 'Pending',
    });

    mongoEvidenceId = String(evidenceDoc._id);
    await runAsync('UPDATE claims SET mongo_evidence_id = ? WHERE id = ?;', [
      mongoEvidenceId,
      sqliteClaimId,
    ]);

    // Update item recovery timeline
    if (itemDetails) {
      itemDetails.status = 'Claim Pending';
      itemDetails.timeline.push({
        stage: 'Ownership Claim Submitted',
        status: 'Claim Pending',
        note: `Claim ${claimCode} submitted by ${user.full_name}.`,
        actorId: user.id,
        actorName: user.full_name,
        actorRole: user.role,
        timestamp: new Date(),
      });
      await itemDetails.save();
    }

    await ItemSearchMetadata.updateOne(
      { sqliteReportId: report.id },
      { $set: { status: 'Claim Pending' } }
    );
  }

  // Update SQLite report status to Claim Pending
  if (report.status === 'Found') {
    await runAsync(
      `UPDATE reports SET status = 'Claim Pending', updated_at = datetime('now') WHERE id = ?;`,
      [report.id]
    );
  }

  // Notifications
  await createNotification({
    userId: user.id,
    title: 'Ownership claim submitted',
    message: `Your claim (${claimCode}) for "${report.title}" is now Pending review by campus staff.`,
    type: 'claim_submitted',
    relatedReportId: report.id,
    relatedClaimId: sqliteClaimId,
  });

  await createNotification({
    userId: report.user_id,
    title: 'Someone claimed your found item',
    message: `An ownership claim (${claimCode}) has been submitted for "${report.title}". Staff will verify ownership.`,
    type: 'claim_submitted',
    relatedReportId: report.id,
    relatedClaimId: sqliteClaimId,
  });

  await notifyRoles(['staff', 'admin'], {
    title: 'New ownership claim pending verification',
    message: `${user.full_name} submitted claim ${claimCode} for "${report.title}" (${report.report_code}).`,
    type: 'claim_submitted',
    relatedReportId: report.id,
    relatedClaimId: sqliteClaimId,
  });

  await logActivity({
    actor: user,
    action: 'CLAIM_SUBMITTED',
    entityType: 'claim',
    entityId: claimCode,
    description: `${user.full_name} submitted claim ${claimCode} for "${report.title}"`,
    metadata: { reportCode: report.report_code, hasProof: Boolean(proofFile) },
    ipAddress,
  });

  return getClaimById(sqliteClaimId, user);
}

/**
 * Lists claims scoped by role:
 * - Students see only their own claims (or claims on their own found reports if needed).
 * - Staff and Admins see all claims with filtering.
 */
async function listClaims(query = {}, user) {
  const { status = 'all', search = '', report_id = '', mine = '' } = query;
  const isPrivileged = ['staff', 'admin'].includes(user.role);

  const conditions = [];
  const params = [];

  if (!isPrivileged || mine === 'true') {
    conditions.push('cl.claimant_id = ?');
    params.push(user.id);
  }
  if (status && status !== 'all') {
    conditions.push('cl.status = ?');
    params.push(status);
  }
  if (report_id) {
    if (/^\d+$/.test(String(report_id))) {
      conditions.push('cl.report_id = ?');
      params.push(Number(report_id));
    } else {
      conditions.push('r.report_code = ?');
      params.push(String(report_id).trim());
    }
  }
  if (search && search.trim()) {
    const like = `%${search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(cl.claim_code) LIKE ? OR LOWER(r.title) LIKE ? OR LOWER(r.report_code) LIKE ? OR LOWER(cu.full_name) LIKE ?)'
    );
    params.push(like, like, like, like);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await allAsync(
    `SELECT cl.*,
            r.report_code, r.title AS item_title, r.status AS item_status,
            r.primary_image_url AS item_image_url, r.event_date AS item_event_date,
            c.name AS category_name, l.name AS location_name,
            cu.full_name AS claimant_name, cu.email AS claimant_email,
            cu.student_or_staff_id AS claimant_student_id, cu.department AS claimant_department,
            rv.full_name AS reviewer_name
     FROM claims cl
     INNER JOIN reports r ON cl.report_id = r.id
     INNER JOIN item_categories c ON r.category_id = c.id
     INNER JOIN campus_locations l ON r.location_id = l.id
     INNER JOIN users cu ON cl.claimant_id = cu.id
     LEFT JOIN users rv ON cl.reviewer_id = rv.id
     ${whereSql}
     ORDER BY cl.created_at DESC, cl.id DESC;`,
    params
  );

  // Merge verification answer metadata from MongoDB if connected
  if (isMongoConnected() && rows.length > 0) {
    const claimIds = rows.map((r) => r.id);
    const evidenceDocs = await ClaimEvidence.find({ sqliteClaimId: { $in: claimIds } }).lean();
    const map = new Map(evidenceDocs.map((d) => [d.sqliteClaimId, d]));

    return rows.map((row) => {
      const ev = map.get(row.id);
      return {
        ...row,
        verification_question_asked: ev?.verificationQuestionAsked || '',
        verification_answer_provided: ev?.verificationAnswerProvided || '',
        proof_original_name: ev?.proofAttachment?.originalName || null,
      };
    });
  }

  return rows;
}

/**
 * Fetches a single claim with strict access control (claimant, staff, or admin).
 */
async function getClaimById(idOrCode, user) {
  const isNumeric = /^\d+$/.test(String(idOrCode));
  const row = await getAsync(
    `SELECT cl.*,
            r.report_code, r.title AS item_title, r.status AS item_status,
            r.primary_image_url AS item_image_url, r.event_date AS item_event_date,
            r.user_id AS reporter_id, r.contact_info AS reporter_contact,
            c.name AS category_name, l.name AS location_name,
            cu.full_name AS claimant_name, cu.email AS claimant_email,
            cu.student_or_staff_id AS claimant_student_id, cu.department AS claimant_department,
            cu.phone AS claimant_phone,
            rv.full_name AS reviewer_name
     FROM claims cl
     INNER JOIN reports r ON cl.report_id = r.id
     INNER JOIN item_categories c ON r.category_id = c.id
     INNER JOIN campus_locations l ON r.location_id = l.id
     INNER JOIN users cu ON cl.claimant_id = cu.id
     LEFT JOIN users rv ON cl.reviewer_id = rv.id
     WHERE ${isNumeric ? 'cl.id = ?' : 'cl.claim_code = ?'}
     LIMIT 1;`,
    [isNumeric ? Number(idOrCode) : String(idOrCode).trim()]
  );

  if (!row) throw ApiError.notFound('Claim record not found.');

  const isClaimant = Number(row.claimant_id) === Number(user.id);
  const isPrivileged = ['staff', 'admin'].includes(user.role);
  if (!isClaimant && !isPrivileged) {
    throw ApiError.forbidden('You do not have permission to view this claim.');
  }

  let evidence = null;
  let verificationExpectedAnswer;
  let hiddenIdentifyingMarks;

  if (isMongoConnected()) {
    const [evDoc, itemDoc] = await Promise.all([
      ClaimEvidence.findOne({ sqliteClaimId: row.id }).lean(),
      ItemDetails.findOne({ sqliteReportId: row.report_id }).lean(),
    ]);
    evidence = evDoc;
    // Only staff/admin see expected verification answers when reviewing claims
    if (isPrivileged && itemDoc) {
      verificationExpectedAnswer = itemDoc.verificationExpectedAnswer;
      hiddenIdentifyingMarks = itemDoc.hiddenIdentifyingMarks;
    }
  }

  return {
    ...row,
    evidence,
    verification_question_asked: evidence?.verificationQuestionAsked || '',
    verification_answer_provided: evidence?.verificationAnswerProvided || '',
    verification_expected_answer: verificationExpectedAnswer,
    hidden_identifying_marks: hiddenIdentifyingMarks,
    reviewer_history: evidence?.reviewerHistory || [],
  };
}

/**
 * Updates claim verification status (Pending -> Under Review -> Approved / Rejected).
 * Automatically updates the linked item's recovery status & MongoDB timeline.
 */
async function updateClaimStatus(idOrCode, { status, reviewer_notes = '', handover_location = '' }, reviewer, ipAddress = null) {
  const claim = await getClaimById(idOrCode, reviewer);
  const cleanNotes = cleanText(reviewer_notes);
  const cleanHandover = cleanText(handover_location);

  await runAsync(
    `UPDATE claims
     SET status = ?, reviewer_id = ?, reviewer_notes = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
     WHERE id = ?;`,
    [status, reviewer.id, cleanNotes || claim.reviewer_notes, claim.id]
  );

  // Determine linked item's updated status
  let newItemStatus = null;
  let timelineStage = null;
  if (status === 'Under Review') {
    newItemStatus = 'Claim Pending';
    timelineStage = 'Claim Under Review';
  } else if (status === 'Approved') {
    newItemStatus = 'Verified';
    timelineStage = 'Claim Verified & Approved';
    // Automatically reject other still-open competing claims on the same item
    await runAsync(
      `UPDATE claims
       SET status = 'Rejected', reviewer_id = ?,
           reviewer_notes = COALESCE(NULLIF(reviewer_notes, ''), 'Another ownership claim was verified and approved for this item.'),
           reviewed_at = datetime('now'), updated_at = datetime('now')
       WHERE report_id = ? AND id != ? AND status IN ('Pending', 'Under Review');`,
      [reviewer.id, claim.report_id, claim.id]
    );
  } else if (status === 'Rejected') {
    const remainingOpen = await getAsync(
      `SELECT COUNT(*) AS count FROM claims
       WHERE report_id = ? AND status IN ('Pending', 'Under Review', 'Approved');`,
      [claim.report_id]
    );
    if (!remainingOpen?.count) {
      newItemStatus = 'Found';
    }
    timelineStage = 'Claim Rejected';
  }

  if (newItemStatus) {
    await runAsync(
      `UPDATE reports SET status = ?, updated_at = datetime('now') WHERE id = ?;`,
      [newItemStatus, claim.report_id]
    );
  }

  if (isMongoConnected()) {
    await ClaimEvidence.findOneAndUpdate(
      { sqliteClaimId: claim.id },
      {
        $set: { status },
        $push: {
          reviewerHistory: {
            reviewerId: reviewer.id,
            reviewerName: reviewer.full_name,
            reviewerRole: reviewer.role,
            status,
            notes: cleanNotes,
            reviewedAt: new Date(),
          },
        },
      }
    );

    const itemDetails = await ItemDetails.findOne({ sqliteReportId: claim.report_id });
    if (itemDetails) {
      if (newItemStatus) itemDetails.status = newItemStatus;
      if (cleanHandover) itemDetails.handoverLocation = cleanHandover;
      itemDetails.timeline.push({
        stage: timelineStage || `Claim ${status}`,
        status: newItemStatus || itemDetails.status,
        note: cleanNotes || `Claim ${claim.claim_code} marked as ${status} by ${reviewer.full_name}.`,
        actorId: reviewer.id,
        actorName: reviewer.full_name,
        actorRole: reviewer.role,
        timestamp: new Date(),
      });
      await itemDetails.save();
    }

    if (newItemStatus) {
      await ItemSearchMetadata.updateOne(
        { sqliteReportId: claim.report_id },
        { $set: { status: newItemStatus } }
      );
    }
  }

  // Notify claimant
  await createNotification({
    userId: claim.claimant_id,
    title: `Claim ${status}: ${claim.claim_code}`,
    message:
      status === 'Approved'
        ? `Congratulations! Your claim for "${claim.item_title}" was approved. Please collect it from ${cleanHandover || 'Main Gate & Reception Security Desk'} with your Campus ID.`
        : `Your claim for "${claim.item_title}" has been updated to "${status}".${cleanNotes ? ` Note: ${cleanNotes}` : ''}`,
    type: 'claim_updated',
    relatedReportId: claim.report_id,
    relatedClaimId: claim.id,
  });

  await logActivity({
    actor: reviewer,
    action: `CLAIM_${status.toUpperCase().replace(/\s+/g, '_')}`,
    entityType: 'claim',
    entityId: claim.claim_code,
    description: `${reviewer.full_name} (${reviewer.role}) set claim ${claim.claim_code} to "${status}"`,
    metadata: { reportCode: claim.report_code, notes: cleanNotes },
    ipAddress,
  });

  return getClaimById(claim.id, reviewer);
}

module.exports = {
  createClaim,
  listClaims,
  getClaimById,
  updateClaimStatus,
};
