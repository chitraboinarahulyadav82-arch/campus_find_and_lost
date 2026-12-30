'use strict';

const { getAsync, allAsync, runAsync } = require('../config/sqlite');
const { isMongoConnected } = require('../config/mongodb');
const { ItemDetails, ItemImages, ItemSearchMetadata } = require('../models');
const { generateReferenceCode } = require('../utils/idGenerator');
const { cleanText, escapeRegex, extractKeywords, truncateText } = require('../utils/sanitizer');
const ApiError = require('../utils/ApiError');
const { logActivity } = require('./activityService');
const { createNotification, notifyRoles } = require('./notificationService');
const { findPossibleMatches, detectDuplicates } = require('./matchService');
const { safeDeleteFile } = require('./fileStreamService');

/**
 * Resolves an item identifier by numeric SQLite id OR report_code (e.g. CF-2026-AB12CD).
 */
async function resolveReportRow(idOrCode) {
  const isNumeric = /^\d+$/.test(String(idOrCode));
  const sql = `
    SELECT r.*,
           c.name AS category_name, c.icon AS category_icon,
           l.name AS location_name, l.building AS location_building, l.floor AS location_floor,
           u.full_name AS reporter_name, u.email AS reporter_email, u.department AS reporter_department,
           (SELECT COUNT(*) FROM claims cl WHERE cl.report_id = r.id) AS claim_count
    FROM reports r
    INNER JOIN item_categories c ON r.category_id = c.id
    INNER JOIN campus_locations l ON r.location_id = l.id
    INNER JOIN users u ON r.user_id = u.id
    WHERE ${isNumeric ? 'r.id = ?' : 'r.report_code = ?'} AND r.is_deleted = 0
    LIMIT 1;
  `;
  return getAsync(sql, [isNumeric ? Number(idOrCode) : String(idOrCode).trim()]);
}

/**
 * Filters private verification fields based on who is viewing the item.
 * Only the reporter, staff, and administrators can see expected answers & hidden marks.
 */
function sanitizeDetailsForViewer(details, reportRow, viewer) {
  if (!details) return null;
  const isPrivileged =
    viewer &&
    (viewer.role === 'admin' ||
      viewer.role === 'staff' ||
      Number(viewer.id) === Number(reportRow.user_id));

  const copy = { ...details };
  if (!isPrivileged) {
    delete copy.verificationExpectedAnswer;
    delete copy.hiddenIdentifyingMarks;
  }
  copy.hasVerificationQuestion = Boolean(details.verificationQuestion);
  return copy;
}

/**
 * Creates a new Lost or Found item report across BOTH SQLite and MongoDB
 * with consistent ID mapping and rollback safety.
 */
async function createItemReport(payload, user, uploadedFile = null, ipAddress = null) {
  const reportType = payload.report_type.toLowerCase();
  const initialStatus = reportType === 'lost' ? 'Lost' : 'Found';

  // Validate foreign key references exist
  const category = await getAsync(
    'SELECT id, name FROM item_categories WHERE id = ? AND is_active = 1;',
    [Number(payload.category_id)]
  );
  if (!category) throw ApiError.badRequest('Selected category does not exist.');

  const location = await getAsync(
    'SELECT id, name FROM campus_locations WHERE id = ? AND is_active = 1;',
    [Number(payload.location_id)]
  );
  if (!location) throw ApiError.badRequest('Selected campus location does not exist.');

  // Run duplicate report check (return warning metadata with created item)
  const potentialDuplicates = await detectDuplicates({
    report_type: reportType,
    title: payload.title,
    description: payload.description,
    category_id: category.id,
    location_id: location.id,
    event_date: payload.event_date,
    brand: payload.brand,
    color: payload.color,
  });

  const reportCode = generateReferenceCode('CF');
  const cleanTitle = cleanText(payload.title);
  const cleanDescription = cleanText(payload.description);
  const shortDescription = truncateText(cleanDescription, 180);
  const cleanContact = cleanText(payload.contact_info);
  const primaryImageUrl = uploadedFile
    ? `/api/files/items/${uploadedFile.filename}`
    : null;

  // Step 1: Insert master relational record into SQLite
  const insertResult = await runAsync(
    `INSERT INTO reports (
        report_code, user_id, report_type, title, category_id, location_id,
        event_date, status, contact_info, primary_image_url, short_description
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      reportCode,
      user.id,
      reportType,
      cleanTitle,
      category.id,
      location.id,
      payload.event_date,
      initialStatus,
      cleanContact,
      primaryImageUrl,
      shortDescription,
    ]
  );

  const sqliteReportId = insertResult.lastID;
  let mongoItemId = null;

  // Step 2: Insert rich details, image metadata, and search metadata into MongoDB
  if (isMongoConnected()) {
    try {
      const keywords = extractKeywords(
        cleanTitle,
        cleanDescription,
        category.name,
        location.name,
        payload.brand,
        payload.color,
        payload.specific_spot
      );

      const itemDetailsDoc = await ItemDetails.create({
        sqliteReportId,
        reportCode,
        reportType,
        title: cleanTitle,
        description: cleanDescription,
        categoryId: category.id,
        categoryName: category.name,
        locationId: location.id,
        locationName: location.name,
        specificSpot: cleanText(payload.specific_spot || ''),
        brand: cleanText(payload.brand || ''),
        color: cleanText(payload.color || ''),
        estimatedValue: cleanText(payload.estimated_value || ''),
        eventDate: new Date(payload.event_date),
        status: initialStatus,
        reporterId: user.id,
        reporterName: user.full_name,
        contactInfo: cleanContact,
        verificationQuestion: cleanText(payload.verification_question || ''),
        verificationExpectedAnswer: cleanText(payload.verification_answer || ''),
        hiddenIdentifyingMarks: cleanText(payload.hidden_identifying_marks || ''),
        handoverLocation: 'Main Gate & Reception Security Desk',
        timeline: [
          {
            stage: reportType === 'lost' ? 'Lost Item Reported' : 'Found Item Reported',
            status: initialStatus,
            note: `Reported at ${location.name}${payload.specific_spot ? ` (${cleanText(payload.specific_spot)})` : ''}.`,
            actorId: user.id,
            actorName: user.full_name,
            actorRole: user.role,
            timestamp: new Date(),
          },
        ],
      });

      mongoItemId = String(itemDetailsDoc._id);

      // Persist SQLite <-> MongoDB cross-reference link
      await runAsync('UPDATE reports SET mongo_item_id = ? WHERE id = ?;', [
        mongoItemId,
        sqliteReportId,
      ]);

      await ItemSearchMetadata.create({
        sqliteReportId,
        reportCode,
        itemDetailsId: itemDetailsDoc._id,
        reportType,
        title: cleanTitle,
        titleLower: cleanTitle.toLowerCase(),
        categoryId: category.id,
        categoryName: category.name,
        locationId: location.id,
        locationName: location.name,
        status: initialStatus,
        eventDate: new Date(payload.event_date),
        keywords,
        searchBlob: `${cleanTitle} ${cleanDescription} ${category.name} ${location.name} ${payload.brand || ''} ${payload.color || ''}`.toLowerCase(),
        color: cleanText(payload.color || ''),
        brand: cleanText(payload.brand || ''),
        primaryImageUrl,
        shortDescription,
        reporterId: user.id,
        reporterName: user.full_name,
      });

      if (uploadedFile) {
        await ItemImages.create({
          sqliteReportId,
          reportCode,
          itemDetailsId: itemDetailsDoc._id,
          originalName: uploadedFile.originalname,
          storedFilename: uploadedFile.filename,
          filePath: uploadedFile.path,
          publicUrl: primaryImageUrl,
          mimeType: uploadedFile.mimetype,
          sizeBytes: uploadedFile.verifiedSizeBytes || uploadedFile.size,
          sha256Checksum: uploadedFile.sha256Checksum || 'unavailable',
          isPrimary: true,
          uploadedBy: user.id,
        });
      }
    } catch (mongoErr) {
      // Rollback SQLite insert to prevent inconsistent dual-database state
      await runAsync('DELETE FROM reports WHERE id = ?;', [sqliteReportId]);
      if (uploadedFile) await safeDeleteFile(uploadedFile.path).catch(() => {});
      throw mongoErr;
    }
  }

  // Step 3: Possible item match suggestions (opposite type)
  const possibleMatches = await findPossibleMatches(
    {
      report_type: reportType,
      title: cleanTitle,
      description: cleanDescription,
      category_id: category.id,
      location_id: location.id,
      event_date: payload.event_date,
      brand: payload.brand,
      color: payload.color,
    },
    { excludeReportId: sqliteReportId, limit: 5 }
  );

  // Step 4: Notifications & Activity Logs
  await createNotification({
    userId: user.id,
    title: `${reportType === 'lost' ? 'Lost' : 'Found'} report submitted`,
    message: `Your report "${cleanTitle}" (${reportCode}) has been published${possibleMatches.length ? ` with ${possibleMatches.length} possible match(es) found!` : '.'}`,
    type: 'item_reported',
    relatedReportId: sqliteReportId,
  });

  await notifyRoles(['staff', 'admin'], {
    title: `New ${reportType} item reported`,
    message: `${user.full_name} reported "${cleanTitle}" at ${location.name} (${reportCode}).`,
    type: 'item_reported',
    relatedReportId: sqliteReportId,
  });

  if (possibleMatches.length > 0 && reportType === 'lost') {
    await createNotification({
      userId: user.id,
      title: 'Possible match found!',
      message: `We found ${possibleMatches.length} existing found item(s) that may match "${cleanTitle}". Check them now!`,
      type: 'match_found',
      relatedReportId: sqliteReportId,
    });
  }

  await logActivity({
    actor: user,
    action: reportType === 'lost' ? 'LOST_ITEM_REPORTED' : 'FOUND_ITEM_REPORTED',
    entityType: 'item',
    entityId: reportCode,
    description: `${user.full_name} reported ${reportType} item "${cleanTitle}" at ${location.name}`,
    metadata: { sqliteReportId, mongoItemId, category: category.name, location: location.name, matchCount: possibleMatches.length },
    ipAddress,
  });

  const fullItem = await getItemById(sqliteReportId, user);
  return {
    item: fullItem,
    possible_matches: possibleMatches,
    duplicate_warnings: potentialDuplicates,
  };
}

/**
 * Queries items with filtering, case-insensitive search, sorting, and pagination.
 * Uses MongoDB ItemSearchMetadata when connected; seamlessly falls back to SQLite JOIN queries.
 */
async function listItems(query = {}, viewer = null) {
  const {
    search = '',
    type = 'all',
    category_id = '',
    location_id = '',
    status = '',
    date_from = '',
    date_to = '',
    mine = '',
    sort = 'newest',
    page = 1,
    limit = 12,
  } = query;

  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 12, 1), 100);
  const skip = (safePage - 1) * safeLimit;

  if (isMongoConnected()) {
    const mongoFilter = { isDeleted: false };
    if (type && type !== 'all') mongoFilter.reportType = type;
    if (category_id) mongoFilter.categoryId = Number(category_id);
    if (location_id) mongoFilter.locationId = Number(location_id);
    if (status && status !== 'all') mongoFilter.status = status;
    if (mine === 'true' && viewer) mongoFilter.reporterId = Number(viewer.id);

    if (date_from || date_to) {
      mongoFilter.eventDate = {};
      if (date_from) mongoFilter.eventDate.$gte = new Date(date_from);
      if (date_to) {
        const end = new Date(date_to);
        end.setHours(23, 59, 59, 999);
        mongoFilter.eventDate.$lte = end;
      }
    }

    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      mongoFilter.$or = [
        { title: rx },
        { searchBlob: rx },
        { categoryName: rx },
        { locationName: rx },
        { reportCode: rx },
      ];
    }

    let sortSpec = { eventDate: -1, createdAt: -1 };
    if (sort === 'oldest') sortSpec = { eventDate: 1, createdAt: 1 };
    else if (sort === 'title_asc') sortSpec = { titleLower: 1 };
    else if (sort === 'title_desc') sortSpec = { titleLower: -1 };

    const [docs, total] = await Promise.all([
      ItemSearchMetadata.find(mongoFilter).sort(sortSpec).skip(skip).limit(safeLimit).lean(),
      ItemSearchMetadata.countDocuments(mongoFilter),
    ]);

    const items = docs.map((d) => ({
      id: d.sqliteReportId,
      report_code: d.reportCode,
      mongo_item_id: d.itemDetailsId ? String(d.itemDetailsId) : null,
      report_type: d.reportType,
      title: d.title,
      category_id: d.categoryId,
      category_name: d.categoryName,
      location_id: d.locationId,
      location_name: d.locationName,
      status: d.status,
      event_date: d.eventDate ? new Date(d.eventDate).toISOString().slice(0, 10) : null,
      primary_image_url: d.primaryImageUrl,
      short_description: d.shortDescription,
      color: d.color,
      brand: d.brand,
      reporter_id: d.reporterId,
      reporter_name: d.reporterName,
      created_at: d.createdAt,
    }));

    return {
      items,
      pagination: {
        total,
        page: safePage,
        limit: safeLimit,
        pages: Math.ceil(total / safeLimit),
      },
      source: 'mongodb',
    };
  }

  // SQLite relational fallback if MongoDB is temporarily offline
  const conditions = ['r.is_deleted = 0'];
  const params = [];

  if (type && type !== 'all') {
    conditions.push('r.report_type = ?');
    params.push(type);
  }
  if (category_id) {
    conditions.push('r.category_id = ?');
    params.push(Number(category_id));
  }
  if (location_id) {
    conditions.push('r.location_id = ?');
    params.push(Number(location_id));
  }
  if (status && status !== 'all') {
    conditions.push('r.status = ?');
    params.push(status);
  }
  if (mine === 'true' && viewer) {
    conditions.push('r.user_id = ?');
    params.push(Number(viewer.id));
  }
  if (date_from) {
    conditions.push('r.event_date >= ?');
    params.push(date_from);
  }
  if (date_to) {
    conditions.push('r.event_date <= ?');
    params.push(date_to);
  }
  if (search && search.trim()) {
    const like = `%${search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(r.title) LIKE ? OR LOWER(r.short_description) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(l.name) LIKE ? OR LOWER(r.report_code) LIKE ?)'
    );
    params.push(like, like, like, like, like);
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;
  let orderBy = 'ORDER BY r.event_date DESC, r.id DESC';
  if (sort === 'oldest') orderBy = 'ORDER BY r.event_date ASC, r.id ASC';
  else if (sort === 'title_asc') orderBy = 'ORDER BY LOWER(r.title) ASC';
  else if (sort === 'title_desc') orderBy = 'ORDER BY LOWER(r.title) DESC';

  const countRow = await getAsync(
    `SELECT COUNT(*) AS total
     FROM reports r
     INNER JOIN item_categories c ON r.category_id = c.id
     INNER JOIN campus_locations l ON r.location_id = l.id
     ${whereSql};`,
    params
  );

  const items = await allAsync(
    `SELECT r.id, r.report_code, r.mongo_item_id, r.report_type, r.title,
            r.category_id, c.name AS category_name,
            r.location_id, l.name AS location_name,
            r.status, r.event_date, r.primary_image_url, r.short_description,
            r.user_id AS reporter_id, u.full_name AS reporter_name, r.created_at
     FROM reports r
     INNER JOIN item_categories c ON r.category_id = c.id
     INNER JOIN campus_locations l ON r.location_id = l.id
     INNER JOIN users u ON r.user_id = u.id
     ${whereSql}
     ${orderBy}
     LIMIT ? OFFSET ?;`,
    [...params, safeLimit, skip]
  );

  return {
    items,
    pagination: {
      total: countRow?.total || 0,
      page: safePage,
      limit: safeLimit,
      pages: Math.ceil((countRow?.total || 0) / safeLimit),
    },
    source: 'sqlite',
  };
}

/**
 * Retrieves full item details including MongoDB timeline, images, and possible matches.
 */
async function getItemById(idOrCode, viewer = null) {
  const row = await resolveReportRow(idOrCode);
  if (!row) throw ApiError.notFound('Item report not found.');

  let details = null;
  let images = [];
  if (isMongoConnected()) {
    const [detailsDoc, imageDocs] = await Promise.all([
      ItemDetails.findOne({ sqliteReportId: row.id, isDeleted: false }).lean(),
      ItemImages.find({ sqliteReportId: row.id }).sort({ isPrimary: -1, createdAt: -1 }).lean(),
    ]);
    details = sanitizeDetailsForViewer(detailsDoc, row, viewer);
    images = imageDocs;
  }

  const isOwner = viewer && Number(viewer.id) === Number(row.user_id);
  const isPrivileged = viewer && (viewer.role === 'staff' || viewer.role === 'admin');

  const possibleMatches = await findPossibleMatches(
    {
      report_type: row.report_type,
      title: row.title,
      description: details?.description || row.short_description,
      category_id: row.category_id,
      location_id: row.location_id,
      event_date: row.event_date,
      brand: details?.brand || '',
      color: details?.color || '',
    },
    { excludeReportId: row.id, limit: 4 }
  );

  return {
    id: row.id,
    report_code: row.report_code,
    mongo_item_id: row.mongo_item_id,
    report_type: row.report_type,
    title: row.title,
    short_description: row.short_description,
    description: details?.description || row.short_description,
    category_id: row.category_id,
    category_name: row.category_name,
    category_icon: row.category_icon,
    location_id: row.location_id,
    location_name: row.location_name,
    location_building: row.location_building,
    location_floor: row.location_floor,
    specific_spot: details?.specificSpot || '',
    brand: details?.brand || '',
    color: details?.color || '',
    estimated_value: details?.estimatedValue || '',
    event_date: row.event_date,
    status: row.status,
    contact_info: row.contact_info,
    primary_image_url: row.primary_image_url,
    images,
    reporter_id: row.user_id,
    reporter_name: row.reporter_name,
    reporter_department: row.reporter_department,
    reporter_email: isOwner || isPrivileged ? row.reporter_email : undefined,
    claim_count: row.claim_count,
    handover_location: details?.handoverLocation || 'Main Gate & Reception Security Desk',
    recovery_notes: details?.recoveryNotes || '',
    verification_question: details?.verificationQuestion || '',
    has_verification_question: Boolean(details?.verificationQuestion),
    verification_expected_answer: details?.verificationExpectedAnswer,
    hidden_identifying_marks: details?.hiddenIdentifyingMarks,
    timeline: details?.timeline || [
      {
        stage: row.report_type === 'lost' ? 'Lost Item Reported' : 'Found Item Reported',
        status: row.status,
        note: `Recorded in SQLite (${row.report_code})`,
        actorName: row.reporter_name,
        timestamp: row.created_at,
      },
    ],
    recovered_at: row.recovered_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    can_edit: Boolean(isOwner || isPrivileged),
    can_claim: Boolean(
      row.report_type === 'found' &&
      !['Recovered', 'Closed'].includes(row.status) &&
      (!viewer || Number(viewer.id) !== Number(row.user_id))
    ),
    possible_matches: possibleMatches,
  };
}

/**
 * Updates an existing report in both SQLite and MongoDB with role/ownership checks.
 */
async function updateItemReport(idOrCode, payload, user, uploadedFile = null, ipAddress = null) {
  const existing = await resolveReportRow(idOrCode);
  if (!existing) throw ApiError.notFound('Item report not found.');

  const isOwner = Number(existing.user_id) === Number(user.id);
  const isStaffOrAdmin = ['staff', 'admin'].includes(user.role);

  if (!isOwner && !isStaffOrAdmin) {
    throw ApiError.forbidden('You can only edit your own reports.');
  }

  if (isOwner && !isStaffOrAdmin && ['Recovered', 'Closed'].includes(existing.status)) {
    throw ApiError.badRequest('Recovered or closed reports can no longer be edited by students.');
  }

  // Only staff/admin can change workflow recovery status
  if (payload.status && payload.status !== existing.status && !isStaffOrAdmin) {
    throw ApiError.forbidden('Only campus staff or administrators can change item recovery status.');
  }

  let categoryId = existing.category_id;
  let categoryName = existing.category_name;
  if (payload.category_id) {
    const cat = await getAsync('SELECT id, name FROM item_categories WHERE id = ?;', [Number(payload.category_id)]);
    if (!cat) throw ApiError.badRequest('Invalid category selected.');
    categoryId = cat.id;
    categoryName = cat.name;
  }

  let locationId = existing.location_id;
  let locationName = existing.location_name;
  if (payload.location_id) {
    const loc = await getAsync('SELECT id, name FROM campus_locations WHERE id = ?;', [Number(payload.location_id)]);
    if (!loc) throw ApiError.badRequest('Invalid location selected.');
    locationId = loc.id;
    locationName = loc.name;
  }

  const nextTitle = payload.title ? cleanText(payload.title) : existing.title;
  const nextDescription = payload.description ? cleanText(payload.description) : existing.short_description;
  const nextShortDesc = truncateText(nextDescription, 180);
  const nextStatus = payload.status || existing.status;
  const nextEventDate = payload.event_date || existing.event_date;
  const nextContact = payload.contact_info ? cleanText(payload.contact_info) : existing.contact_info;
  const nextImageUrl = uploadedFile ? `/api/files/items/${uploadedFile.filename}` : existing.primary_image_url;

  const isMarkingRecovered = nextStatus === 'Recovered' && existing.status !== 'Recovered';

  await runAsync(
    `UPDATE reports
     SET title = ?, category_id = ?, location_id = ?, event_date = ?, status = ?,
         contact_info = ?, primary_image_url = ?, short_description = ?,
         recovered_at = CASE WHEN ? = 1 THEN datetime('now') ELSE recovered_at END,
         recovered_by_user_id = CASE WHEN ? = 1 THEN ? ELSE recovered_by_user_id END,
         updated_at = datetime('now')
     WHERE id = ?;`,
    [
      nextTitle,
      categoryId,
      locationId,
      nextEventDate,
      nextStatus,
      nextContact,
      nextImageUrl,
      nextShortDesc,
      isMarkingRecovered ? 1 : 0,
      isMarkingRecovered ? 1 : 0,
      user.id,
      existing.id,
    ]
  );

  if (isMongoConnected()) {
    const detailsDoc = await ItemDetails.findOne({ sqliteReportId: existing.id });
    const statusChanged = nextStatus !== existing.status;
    const timelineAddition = statusChanged
      ? {
          stage: `Status Updated to ${nextStatus}`,
          status: nextStatus,
          note: cleanText(payload.recovery_notes || `Updated by ${user.full_name} (${user.role})`),
          actorId: user.id,
          actorName: user.full_name,
          actorRole: user.role,
          timestamp: new Date(),
        }
      : {
          stage: 'Report Updated',
          status: nextStatus,
          note: `Report details updated by ${user.full_name}.`,
          actorId: user.id,
          actorName: user.full_name,
          actorRole: user.role,
          timestamp: new Date(),
        };

    const fullDesc = payload.description ? cleanText(payload.description) : detailsDoc?.description || existing.short_description;
    const brand = payload.brand !== undefined ? cleanText(payload.brand) : detailsDoc?.brand || '';
    const color = payload.color !== undefined ? cleanText(payload.color) : detailsDoc?.color || '';

    if (detailsDoc) {
      detailsDoc.title = nextTitle;
      detailsDoc.description = fullDesc;
      detailsDoc.categoryId = categoryId;
      detailsDoc.categoryName = categoryName;
      detailsDoc.locationId = locationId;
      detailsDoc.locationName = locationName;
      detailsDoc.eventDate = new Date(nextEventDate);
      detailsDoc.status = nextStatus;
      detailsDoc.contactInfo = nextContact;
      detailsDoc.brand = brand;
      detailsDoc.color = color;
      if (payload.specific_spot !== undefined) detailsDoc.specificSpot = cleanText(payload.specific_spot);
      if (payload.recovery_notes !== undefined) detailsDoc.recoveryNotes = cleanText(payload.recovery_notes);
      if (payload.handover_location !== undefined) detailsDoc.handoverLocation = cleanText(payload.handover_location);
      if (payload.verification_question !== undefined) detailsDoc.verificationQuestion = cleanText(payload.verification_question);
      if (payload.verification_answer !== undefined) detailsDoc.verificationExpectedAnswer = cleanText(payload.verification_answer);
      if (payload.hidden_identifying_marks !== undefined) detailsDoc.hiddenIdentifyingMarks = cleanText(payload.hidden_identifying_marks);
      detailsDoc.timeline.push(timelineAddition);
      await detailsDoc.save();
    }

    const keywords = extractKeywords(nextTitle, fullDesc, categoryName, locationName, brand, color);
    await ItemSearchMetadata.findOneAndUpdate(
      { sqliteReportId: existing.id },
      {
        $set: {
          title: nextTitle,
          titleLower: nextTitle.toLowerCase(),
          categoryId,
          categoryName,
          locationId,
          locationName,
          status: nextStatus,
          eventDate: new Date(nextEventDate),
          keywords,
          searchBlob: `${nextTitle} ${fullDesc} ${categoryName} ${locationName} ${brand} ${color}`.toLowerCase(),
          brand,
          color,
          primaryImageUrl: nextImageUrl,
          shortDescription: truncateText(fullDesc, 180),
        },
      }
    );

    if (uploadedFile) {
      await ItemImages.updateMany({ sqliteReportId: existing.id }, { $set: { isPrimary: false } });
      await ItemImages.create({
        sqliteReportId: existing.id,
        reportCode: existing.report_code,
        itemDetailsId: detailsDoc?._id || null,
        originalName: uploadedFile.originalname,
        storedFilename: uploadedFile.filename,
        filePath: uploadedFile.path,
        publicUrl: nextImageUrl,
        mimeType: uploadedFile.mimetype,
        sizeBytes: uploadedFile.verifiedSizeBytes || uploadedFile.size,
        sha256Checksum: uploadedFile.sha256Checksum || 'unavailable',
        isPrimary: true,
        uploadedBy: user.id,
      });
    }
  }

  if (isMarkingRecovered) {
    await createNotification({
      userId: existing.user_id,
      title: 'Item marked as Recovered!',
      message: `Great news! "${nextTitle}" (${existing.report_code}) has been marked as Recovered.`,
      type: 'item_recovered',
      relatedReportId: existing.id,
    });
  }

  await logActivity({
    actor: user,
    action: isMarkingRecovered ? 'ITEM_RECOVERED' : 'ITEM_UPDATED',
    entityType: 'item',
    entityId: existing.report_code,
    description: `${user.full_name} updated "${nextTitle}" (status: ${nextStatus})`,
    metadata: { previousStatus: existing.status, newStatus: nextStatus },
    ipAddress,
  });

  return getItemById(existing.id, user);
}

/**
 * Soft-deletes a report across SQLite and MongoDB so audit/history remains traceable.
 */
async function deleteItemReport(idOrCode, user, ipAddress = null) {
  const existing = await resolveReportRow(idOrCode);
  if (!existing) throw ApiError.notFound('Item report not found.');

  const isOwner = Number(existing.user_id) === Number(user.id);
  const isAdmin = user.role === 'admin';
  const isStaff = user.role === 'staff';

  if (!isOwner && !isAdmin && !isStaff) {
    throw ApiError.forbidden('You do not have permission to delete this report.');
  }

  if (isOwner && !isAdmin && !isStaff && ['Claim Pending', 'Verified', 'Recovered'].includes(existing.status)) {
    throw ApiError.badRequest('Reports with active claims or recovered items cannot be deleted.');
  }

  await runAsync(`UPDATE reports SET is_deleted = 1, updated_at = datetime('now') WHERE id = ?;`, [existing.id]);

  if (isMongoConnected()) {
    await Promise.all([
      ItemDetails.updateOne({ sqliteReportId: existing.id }, { $set: { isDeleted: true } }),
      ItemSearchMetadata.updateOne({ sqliteReportId: existing.id }, { $set: { isDeleted: true } }),
    ]);
  }

  await logActivity({
    actor: user,
    action: 'ITEM_DELETED',
    entityType: 'item',
    entityId: existing.report_code,
    description: `${user.full_name} (${user.role}) removed report "${existing.title}" (${existing.report_code})`,
    ipAddress,
    severity: 'warning',
  });

  return { id: existing.id, report_code: existing.report_code, deleted: true };
}

module.exports = {
  resolveReportRow,
  createItemReport,
  listItems,
  getItemById,
  updateItemReport,
  deleteItemReport,
};
