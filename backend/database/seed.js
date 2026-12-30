'use strict';

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { getAsync, allAsync, runAsync, closeSqlite } = require('../config/sqlite');
const { initSqlite } = require('./initSqlite');
const { connectMongoDB, isMongoConnected, closeMongoDB } = require('../config/mongodb');
const {
  ItemDetails,
  ItemImages,
  ItemSearchMetadata,
  ClaimEvidence,
  ActivityLogs,
} = require('../models');
const { extractKeywords, truncateText } = require('../utils/sanitizer');
const { sha256 } = require('../utils/idGenerator');
const { ensureDirectories } = require('../services/fileStreamService');

function buildSampleSvg({ title, subtitle, bg1, bg2, iconPath }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420" width="640" height="420">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
    <filter id="s" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#071930" flood-opacity="0.22"/>
    </filter>
  </defs>
  <rect width="640" height="420" fill="url(#g)"/>
  <circle cx="560" cy="70" r="110" fill="rgba(255,255,255,0.08)"/>
  <circle cx="90" cy="370" r="130" fill="rgba(255,255,255,0.06)"/>
  <rect x="210" y="72" width="220" height="190" rx="28" fill="rgba(255,255,255,0.96)" filter="url(#s)"/>
  <g transform="translate(268, 114)" fill="none" stroke="#0B2545" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round">
    ${iconPath}
  </g>
  <rect x="44" y="294" width="552" height="86" rx="18" fill="rgba(7,25,48,0.45)"/>
  <text x="320" y="330" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="23" font-weight="700" fill="#FFFFFF">${title}</text>
  <text x="320" y="358" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="rgba(255,255,255,0.86)">${subtitle}</text>
</svg>`;
}

const SAMPLE_ARTWORK = [
  {
    filename: 'sample-earbuds.svg',
    title: 'Sony Wireless Earbuds',
    subtitle: 'CampusFind Verified Sample Photo • Electronics',
    bg1: '#0B2545',
    bg2: '#2B8AE2',
    iconPath: '<rect x="10" y="20" width="84" height="66" rx="20"/><path d="M10 46h84"/><circle cx="34" cy="68" r="3" fill="#2B8AE2"/><circle cx="70" cy="68" r="3" fill="#2B8AE2"/><circle cx="52" cy="14" r="12" opacity="0.25"/>',
  },
  {
    filename: 'sample-id-card.svg',
    title: 'Student Campus ID Card',
    subtitle: 'CampusFind Verified Sample Photo • ID &amp; Cards',
    bg1: '#10355F',
    bg2: '#1E74C9',
    iconPath: '<rect x="4" y="16" width="96" height="72" rx="10"/><circle cx="34" cy="48" r="12"/><path d="M18 74c3-9 29-9 32 0"/><path d="M60 40h28M60 54h22M60 68h18"/>',
  },
  {
    filename: 'sample-backpack.svg',
    title: 'Navy Dell Laptop Backpack',
    subtitle: 'CampusFind Verified Sample Photo • Bags &amp; Wallets',
    bg1: '#16324F',
    bg2: '#3A7CA5',
    iconPath: '<path d="M32 24v-8a20 20 0 0 1 40 0v8"/><rect x="16" y="24" width="72" height="72" rx="18"/><path d="M16 54h72M36 54v16h32V54"/>',
  },
  {
    filename: 'sample-calculator.svg',
    title: 'Casio Scientific Calculator',
    subtitle: 'CampusFind Verified Sample Photo • Electronics',
    bg1: '#0D2B4E',
    bg2: '#3581B8',
    iconPath: '<rect x="20" y="6" width="64" height="92" rx="10"/><rect x="30" y="18" width="44" height="22" rx="4"/><circle cx="34" cy="54" r="4"/><circle cx="52" cy="54" r="4"/><circle cx="70" cy="54" r="4"/><circle cx="34" cy="70" r="4"/><circle cx="52" cy="70" r="4"/><circle cx="70" cy="70" r="4"/><path d="M34 86h36"/>',
  },
  {
    filename: 'sample-bottle.svg',
    title: 'Steel Insulated Flask',
    subtitle: 'CampusFind Verified Sample Photo • Accessories',
    bg1: '#0B3A5B',
    bg2: '#22A2DC',
    iconPath: '<rect x="38" y="6" width="28" height="14" rx="4"/><path d="M34 20h36l6 18v52a10 10 0 0 1-10 10H38a10 10 0 0 1-10-10V38z"/><path d="M28 52h48"/>',
  },
  {
    filename: 'sample-keys.svg',
    title: 'Hostel &amp; Bike Keychain',
    subtitle: 'CampusFind Verified Sample Photo • Keys',
    bg1: '#152B4A',
    bg2: '#3B6FA0',
    iconPath: '<circle cx="34" cy="36" r="20"/><path d="M48 50l40 40M72 74l-10 10M84 86l-8 8"/>',
  },
  {
    filename: 'sample-textbook.svg',
    title: 'Backend Engineering Textbook',
    subtitle: 'CampusFind Verified Sample Photo • Books &amp; Notes',
    bg1: '#0F2E52',
    bg2: '#2B7BBB',
    iconPath: '<path d="M18 14h56a12 12 0 0 1 12 12v64H30a12 12 0 0 0-12 12V14z"/><path d="M18 100a12 12 0 0 1 12-12h56"/><path d="M36 36h34M36 52h24"/>',
  },
  {
    filename: 'sample-wallet.svg',
    title: 'Brown Leather Wallet',
    subtitle: 'CampusFind Verified Sample Photo • Bags &amp; Wallets',
    bg1: '#1B2D48',
    bg2: '#557A9E',
    iconPath: '<rect x="10" y="22" width="84" height="62" rx="12"/><path d="M10 38h84"/><rect x="62" y="48" width="32" height="20" rx="6"/><circle cx="72" cy="58" r="2.5" fill="#0B2545"/>',
  },
];

async function generateSampleArtworkFiles() {
  const sampleDir = path.join(env.uploadDir, 'samples');
  await fs.promises.mkdir(sampleDir, { recursive: true });

  const fileMeta = {};
  for (const art of SAMPLE_ARTWORK) {
    const filePath = path.join(sampleDir, art.filename);
    const svg = buildSampleSvg(art);
    await fs.promises.writeFile(filePath, svg, 'utf8');
    const buf = Buffer.from(svg, 'utf8');
    fileMeta[art.filename] = {
      filePath,
      publicUrl: `/api/files/samples/${art.filename}`,
      sizeBytes: buf.length,
      sha256Checksum: sha256(buf),
    };
  }
  return fileMeta;
}

async function seedDatabaseIfEmpty({ mongoConnected = isMongoConnected(), force = false } = {}) {
  await ensureDirectories();
  const sampleMeta = await generateSampleArtworkFiles();

  const existingUsers = await getAsync('SELECT COUNT(*) AS count FROM users;');
  const mongoNeedsSeed = mongoConnected && (await ItemDetails.countDocuments()) === 0;
  if (existingUsers.count > 0 && !force && !mongoNeedsSeed) {
    console.log('[Seed] Database already contains users and MongoDB is synced; skipping auto-seed.');
    return;
  }

  console.log(
    existingUsers.count > 0 && mongoNeedsSeed
      ? '[Seed] Syncing existing SQLite demonstration data into MongoDB collections...'
      : '[Seed] Populating CampusFind with realistic campus demonstration data...'
  );

  const roles = await allAsync('SELECT id, name FROM user_roles;');
  const roleMap = Object.fromEntries(roles.map((r) => [r.name, r.id]));

  const categories = await allAsync('SELECT id, name FROM item_categories;');
  const catMap = Object.fromEntries(categories.map((c) => [c.name, c.id]));

  const locations = await allAsync('SELECT id, name FROM campus_locations;');
  const locMap = Object.fromEntries(locations.map((l) => [l.name, l.id]));

  // Seed Demo Users (Admin, Staff, Students) with bcrypt-hashed passwords
  const demoUsers = [
    {
      full_name: 'Dr. Ananya Rao',
      email: 'admin@campusfind.edu',
      password: 'Password123',
      role: 'admin',
      student_or_staff_id: 'ADM-001',
      department: 'Campus Administration',
      phone: '+91 98480 11001',
    },
    {
      full_name: 'Mr. Vikram Nair',
      email: 'staff@campusfind.edu',
      password: 'Password123',
      role: 'staff',
      student_or_staff_id: 'STF-104',
      department: 'Security & Lost-Found Desk',
      phone: '+91 98480 22002',
    },
    {
      full_name: 'Aarav Sharma',
      email: 'aarav.sharma@campusfind.edu',
      password: 'Password123',
      role: 'student',
      student_or_staff_id: 'CS24B1012',
      department: 'Computer Science',
      phone: '+91 98480 33003',
    },
    {
      full_name: 'Priya Reddy',
      email: 'priya.reddy@campusfind.edu',
      password: 'Password123',
      role: 'student',
      student_or_staff_id: 'EC24B1045',
      department: 'Electronics & Comm.',
      phone: '+91 98480 44004',
    },
    {
      full_name: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@campusfind.edu',
      password: 'Password123',
      role: 'student',
      student_or_staff_id: 'ME23B1078',
      department: 'Mechanical Engineering',
      phone: '+91 98480 55005',
    },
  ];

  const userIds = {};
  for (const u of demoUsers) {
    const existing = await getAsync('SELECT id FROM users WHERE email = ?;', [u.email]);
    if (existing) {
      userIds[u.email] = existing.id;
      continue;
    }
    const hash = await bcrypt.hash(u.password, env.bcryptSaltRounds);
    const res = await runAsync(
      `INSERT INTO users (full_name, email, password_hash, role_id, student_or_staff_id, department, phone)
       VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [u.full_name, u.email, hash, roleMap[u.role], u.student_or_staff_id, u.department, u.phone]
    );
    userIds[u.email] = res.lastID;
  }

  // Seed Lost & Found Items (designed to showcase match suggestions, timeline, and monthly charts)
  const sampleReports = [
    {
      report_code: 'CF-2026-1001A',
      reporter: 'priya.reddy@campusfind.edu',
      report_type: 'found',
      title: 'Sony WF-C500 Wireless Earbuds (Black Case)',
      category: 'Electronics',
      location: 'Central Library',
      specific_spot: '2nd floor quiet reading table near window',
      brand: 'Sony',
      color: 'Matte Black',
      event_date: '2026-12-18',
      status: 'Found',
      contact_info: 'securitydesk@campusfind.edu | Ext. 204',
      image: 'sample-earbuds.svg',
      description: 'Found a matte black Sony wireless earbuds charging case with both earbuds inside on a wooden study desk in the Central Library reading hall. Turned in to the security desk.',
      verification_question: 'What small sticker or mark is on the bottom of the charging case?',
      verification_answer: 'Blue lightning sticker',
      hidden_marks: 'Tiny scratch beside USB-C port and a small blue lightning decal underneath.',
    },
    {
      report_code: 'CF-2026-1002B',
      reporter: 'aarav.sharma@campusfind.edu',
      report_type: 'lost',
      title: 'Black Sony Wireless Earbuds Case',
      category: 'Electronics',
      location: 'Central Library',
      specific_spot: 'Second floor study bay',
      brand: 'Sony',
      color: 'Black',
      event_date: '2026-12-18',
      status: 'Lost',
      contact_info: 'aarav.sharma@campusfind.edu | +91 98480 33003',
      image: 'sample-earbuds.svg',
      description: 'Misplaced my black Sony WF-C500 earbuds after afternoon exam prep at the Central Library. It has a very recognizable sticker on the bottom.',
      verification_question: '',
      verification_answer: '',
      hidden_marks: 'Blue lightning sticker on the bottom hinge.',
    },
    {
      report_code: 'CF-2026-1003C',
      reporter: 'staff@campusfind.edu',
      report_type: 'found',
      title: 'University Student ID Card (ECE Dept)',
      category: 'ID & Cards',
      location: 'Cafeteria',
      specific_spot: 'Billing counter bench',
      brand: 'Aurora University',
      color: 'Navy & White',
      event_date: '2026-12-16',
      status: 'Claim Pending',
      contact_info: 'staff@campusfind.edu | Ext. 101',
      image: 'sample-id-card.svg',
      description: 'Found a laminated student campus ID card with a blue lanyard near the cafeteria billing counter. Partial details masked for privacy until verified by staff.',
      verification_question: 'State the last 4 digits of your roll number and lanyard logo.',
      verification_answer: '1045, IEEE club lanyard',
      hidden_marks: 'Attached to an IEEE Student Branch woven lanyard.',
    },
    {
      report_code: 'CF-2026-1004D',
      reporter: 'rohan.kulkarni@campusfind.edu',
      report_type: 'found',
      title: 'Casio FX-991ES Plus Scientific Calculator',
      category: 'Electronics',
      location: 'Computer Laboratories',
      specific_spot: 'Lab 204 desk row 3',
      brand: 'Casio',
      color: 'Silver & Black',
      event_date: '2026-12-14',
      status: 'Found',
      contact_info: 'rohan.kulkarni@campusfind.edu | +91 98480 55005',
      image: 'sample-calculator.svg',
      description: 'Discovered a Casio scientific calculator left under the keyboard tray after the Backend Development lab session in Lab 204.',
      verification_question: 'What is written with permanent marker inside the slide cover?',
      verification_answer: 'Initials AK',
      hidden_marks: 'Faded initials AK in black marker inside lid.',
    },
    {
      report_code: 'CF-2026-1005E',
      reporter: 'staff@campusfind.edu',
      report_type: 'found',
      title: 'Navy Dell Laptop Backpack',
      category: 'Bags & Wallets',
      location: 'Main Auditorium',
      specific_spot: 'Balcony row D seat 14',
      brand: 'Dell',
      color: 'Navy Blue',
      event_date: '2026-12-10',
      status: 'Verified',
      contact_info: 'staff@campusfind.edu | Security Desk',
      image: 'sample-backpack.svg',
      description: 'Found a navy blue Dell backpack containing a charger, notebook, and pen pouch after the annual tech symposium in the Main Auditorium.',
      verification_question: 'List two notebooks or items kept inside the front zipper pocket.',
      verification_answer: 'Red spiral diary and 65W charger',
      hidden_marks: 'Silver keychain clip on left shoulder strap.',
    },
    {
      report_code: 'CF-2026-1006F',
      reporter: 'aarav.sharma@campusfind.edu',
      report_type: 'found',
      title: 'Stainless Steel Insulated Water Flask (750ml)',
      category: 'Accessories',
      location: 'Sports Ground',
      specific_spot: 'Basketball court bleachers',
      brand: 'Milton',
      color: 'Matte Teal',
      event_date: '2026-11-28',
      status: 'Recovered',
      contact_info: 'securitydesk@campusfind.edu',
      image: 'sample-bottle.svg',
      description: 'Found a matte teal insulated steel water bottle near the east bleachers after evening basketball practice. Returned to its verified owner.',
      verification_question: 'Which dent or engraving is on the flask?',
      verification_answer: 'Small dent near base',
      hidden_marks: 'Small dent on the lower rim.',
    },
    {
      report_code: 'CF-2026-1007G',
      reporter: 'priya.reddy@campusfind.edu',
      report_type: 'lost',
      title: 'Hostel & Bike Keychain with Silver Tag',
      category: 'Keys',
      location: 'Parking Area',
      specific_spot: 'Two-wheeler row B near Gate 2',
      brand: 'Honda',
      color: 'Silver',
      event_date: '2026-11-22',
      status: 'Lost',
      contact_info: 'priya.reddy@campusfind.edu | +91 98480 44004',
      image: 'sample-keys.svg',
      description: 'Lost a ring containing two brass hostel room keys and one black Honda scooter key with a brushed silver campus tag.',
      verification_question: '',
      verification_answer: '',
      hidden_marks: 'Engraved room number on the reverse side of tag.',
    },
    {
      report_code: 'CF-2026-1008H',
      reporter: 'rohan.kulkarni@campusfind.edu',
      report_type: 'found',
      title: 'Node.js & Express Backend Reference Textbook',
      category: 'Books & Notes',
      location: 'Classrooms Block A',
      specific_spot: 'Lecture hall A-204',
      brand: 'Pearson',
      color: 'Blue Cover',
      event_date: '2026-10-19',
      status: 'Found',
      contact_info: 'rohan.kulkarni@campusfind.edu',
      image: 'sample-textbook.svg',
      description: 'Hardcover Backend Development reference textbook with yellow sticky notes found on the front bench of classroom A-204.',
      verification_question: 'What name is signed on the top right corner of page 1?',
      verification_answer: 'S. Verma',
      hidden_marks: 'Highlighted chapter 6 stream notes.',
    },
    {
      report_code: 'CF-2026-1009I',
      reporter: 'staff@campusfind.edu',
      report_type: 'found',
      title: 'Brown Leather Bifold Wallet',
      category: 'Bags & Wallets',
      location: 'Main Gate & Reception',
      specific_spot: 'Campus bus drop-off point',
      brand: 'Woodland',
      color: 'Dark Brown',
      event_date: '2026-09-25',
      status: 'Recovered',
      contact_info: 'staff@campusfind.edu',
      image: 'sample-wallet.svg',
      description: 'Recovered dark brown leather wallet handed over by a campus bus driver. Owner verified contents and collected the wallet.',
      verification_question: 'Name one non-bank card inside the wallet.',
      verification_answer: 'Metro smart card',
      hidden_marks: 'Worn corner stitching.',
    },
    {
      report_code: 'CF-2026-1010J',
      reporter: 'aarav.sharma@campusfind.edu',
      report_type: 'lost',
      title: 'Blue Casio Scientific Calculator',
      category: 'Electronics',
      location: 'Computer Laboratories',
      specific_spot: 'Lab 204',
      brand: 'Casio',
      color: 'Silver & Black',
      event_date: '2026-12-15',
      status: 'Lost',
      contact_info: 'aarav.sharma@campusfind.edu',
      image: 'sample-calculator.svg',
      description: 'Forgot my Casio FX-991ES Plus scientific calculator after the lab practical exam in Block B computer lab 204.',
      verification_question: '',
      verification_answer: '',
      hidden_marks: 'Initials AK written inside the cover.',
    },
  ];

  const reportIds = {};
  for (const r of sampleReports) {
    const existing = await getAsync('SELECT id FROM reports WHERE report_code = ?;', [r.report_code]);
    const reporterId = userIds[r.reporter];
    const reporter = demoUsers.find((u) => u.email === r.reporter);
    const catId = catMap[r.category];
    const locId = locMap[r.location];
    const imageInfo = sampleMeta[r.image];

    let sqliteReportId;
    if (existing) {
      sqliteReportId = existing.id;
      reportIds[r.report_code] = sqliteReportId;
      if (!mongoConnected) continue;
    } else {
      const insertRes = await runAsync(
        `INSERT INTO reports (
           report_code, user_id, report_type, title, category_id, location_id,
           event_date, status, contact_info, primary_image_url, short_description,
           recovered_at, recovered_by_user_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          r.report_code,
          reporterId,
          r.report_type,
          r.title,
          catId,
          locId,
          r.event_date,
          r.status,
          r.contact_info,
          imageInfo?.publicUrl || null,
          truncateText(r.description, 180),
          r.status === 'Recovered' ? `${r.event_date} 16:30:00` : null,
          r.status === 'Recovered' ? userIds['staff@campusfind.edu'] : null,
        ]
      );
      sqliteReportId = insertRes.lastID;
      reportIds[r.report_code] = sqliteReportId;
    }

    if (mongoConnected) {
      const timeline = [
        {
          stage: r.report_type === 'lost' ? 'Lost Item Reported' : 'Found Item Reported',
          status: r.report_type === 'lost' ? 'Lost' : 'Found',
          note: `Submitted at ${r.location} (${r.specific_spot}).`,
          actorId: reporterId,
          actorName: reporter.full_name,
          actorRole: reporter.role,
          timestamp: new Date(`${r.event_date}T10:15:00Z`),
        },
      ];

      if (['Claim Pending', 'Verified', 'Recovered'].includes(r.status)) {
        timeline.push({
          stage: 'Ownership Claim Submitted',
          status: 'Claim Pending',
          note: 'A claimant submitted verification details for review.',
          actorId: userIds['priya.reddy@campusfind.edu'],
          actorName: 'Priya Reddy',
          actorRole: 'student',
          timestamp: new Date(`${r.event_date}T13:00:00Z`),
        });
      }
      if (['Verified', 'Recovered'].includes(r.status)) {
        timeline.push({
          stage: 'Claim Verified & Approved',
          status: 'Verified',
          note: 'Ownership proof verified by Security Desk.',
          actorId: userIds['staff@campusfind.edu'],
          actorName: 'Mr. Vikram Nair',
          actorRole: 'staff',
          timestamp: new Date(`${r.event_date}T15:00:00Z`),
        });
      }
      if (r.status === 'Recovered') {
        timeline.push({
          stage: 'Status Updated to Recovered',
          status: 'Recovered',
          note: 'Item handed over to verified owner with campus ID check.',
          actorId: userIds['staff@campusfind.edu'],
          actorName: 'Mr. Vikram Nair',
          actorRole: 'staff',
          timestamp: new Date(`${r.event_date}T16:30:00Z`),
        });
      }

      const detailsDoc = await ItemDetails.findOneAndUpdate(
        { sqliteReportId },
        {
          $setOnInsert: {
            sqliteReportId,
            reportCode: r.report_code,
            reportType: r.report_type,
            title: r.title,
            description: r.description,
            categoryId: catId,
            categoryName: r.category,
            locationId: locId,
            locationName: r.location,
            specificSpot: r.specific_spot,
            brand: r.brand,
            color: r.color,
            eventDate: new Date(r.event_date),
            status: r.status,
            reporterId,
            reporterName: reporter.full_name,
            contactInfo: r.contact_info,
            verificationQuestion: r.verification_question,
            verificationExpectedAnswer: r.verification_answer,
            hiddenIdentifyingMarks: r.hidden_marks,
            handoverLocation: 'Main Gate & Reception Security Desk',
            timeline,
          },
        },
        { upsert: true, new: true }
      );

      await runAsync('UPDATE reports SET mongo_item_id = ? WHERE id = ?;', [
        String(detailsDoc._id),
        sqliteReportId,
      ]);

      await ItemSearchMetadata.findOneAndUpdate(
        { sqliteReportId },
        {
          $setOnInsert: {
            sqliteReportId,
            reportCode: r.report_code,
            itemDetailsId: detailsDoc._id,
            reportType: r.report_type,
            title: r.title,
            titleLower: r.title.toLowerCase(),
            categoryId: catId,
            categoryName: r.category,
            locationId: locId,
            locationName: r.location,
            status: r.status,
            eventDate: new Date(r.event_date),
            keywords: extractKeywords(r.title, r.description, r.category, r.location, r.brand, r.color),
            searchBlob: `${r.title} ${r.description} ${r.category} ${r.location} ${r.brand} ${r.color}`.toLowerCase(),
            color: r.color,
            brand: r.brand,
            primaryImageUrl: imageInfo?.publicUrl || null,
            shortDescription: truncateText(r.description, 180),
            reporterId,
            reporterName: reporter.full_name,
          },
        },
        { upsert: true }
      );

      if (imageInfo) {
        await ItemImages.findOneAndUpdate(
          { storedFilename: `${r.report_code}-${r.image}` },
          {
            $setOnInsert: {
              sqliteReportId,
              reportCode: r.report_code,
              itemDetailsId: detailsDoc._id,
              originalName: r.image,
              storedFilename: `${r.report_code}-${r.image}`,
              filePath: imageInfo.filePath,
              publicUrl: imageInfo.publicUrl,
              mimeType: 'image/svg+xml',
              sizeBytes: imageInfo.sizeBytes,
              sha256Checksum: imageInfo.sha256Checksum,
              isPrimary: true,
              uploadedBy: reporterId,
            },
          },
          { upsert: true }
        );
      }
    }
  }

  // Seed Sample Claims
  const sampleClaims = [
    {
      claim_code: 'CLM-2026-9001A',
      report_code: 'CF-2026-1003C',
      claimant: 'priya.reddy@campusfind.edu',
      explanation: 'I misplaced my laminated ECE student ID card while buying lunch at the cafeteria counter on Dec 16 around 1:15 PM.',
      identifying_details: 'Roll number ends in 1045 with an IEEE Student Branch blue woven lanyard attached.',
      verification_answer: '1045, IEEE club lanyard',
      status: 'Under Review',
      reviewer: 'staff@campusfind.edu',
      notes: 'Checking lanyard tag and department register before final approval.',
    },
    {
      claim_code: 'CLM-2026-9002B',
      report_code: 'CF-2026-1005E',
      claimant: 'aarav.sharma@campusfind.edu',
      explanation: 'That is my navy Dell backpack left in the balcony after attending the cloud engineering keynote.',
      identifying_details: 'Contains a 65W Dell adapter, red spiral diary, and silver carabiner clip on the left strap.',
      verification_answer: 'Red spiral diary and 65W charger',
      status: 'Approved',
      reviewer: 'staff@campusfind.edu',
      notes: 'Ownership verified! Ready for collection at Main Gate Security Desk.',
    },
    {
      claim_code: 'CLM-2026-9003C',
      report_code: 'CF-2026-1006F',
      claimant: 'rohan.kulkarni@campusfind.edu',
      explanation: 'My matte teal Milton water bottle stayed on the bleachers after basketball practice.',
      identifying_details: '750ml bottle with a slight dent along the bottom rim.',
      verification_answer: 'Small dent near base',
      status: 'Approved',
      reviewer: 'admin@campusfind.edu',
      notes: 'Verified and handed over.',
    },
  ];

  for (const cl of sampleClaims) {
    const existing = await getAsync('SELECT id FROM claims WHERE claim_code = ?;', [cl.claim_code]);
    const reportId = reportIds[cl.report_code];
    const claimantId = userIds[cl.claimant];
    const reviewerId = userIds[cl.reviewer];

    let sqliteClaimId;
    if (existing) {
      sqliteClaimId = existing.id;
      if (!mongoConnected) continue;
    } else {
      const res = await runAsync(
        `INSERT INTO claims (
           claim_code, report_id, claimant_id, ownership_explanation,
           identifying_details, status, reviewer_id, reviewer_notes, reviewed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'));`,
        [cl.claim_code, reportId, claimantId, cl.explanation, cl.identifying_details, cl.status, reviewerId, cl.notes]
      );
      sqliteClaimId = res.lastID;
    }

    if (mongoConnected) {
      const ev = await ClaimEvidence.findOneAndUpdate(
        { sqliteClaimId },
        {
          $setOnInsert: {
            sqliteClaimId,
            claimCode: cl.claim_code,
            sqliteReportId: reportId,
            reportCode: cl.report_code,
            claimantId,
            claimantName: demoUsers.find((u) => u.email === cl.claimant).full_name,
            ownershipExplanation: cl.explanation,
            identifyingDetails: cl.identifying_details,
            verificationAnswerProvided: cl.verification_answer,
            status: cl.status,
            reviewerHistory: [
              {
                reviewerId,
                reviewerName: demoUsers.find((u) => u.email === cl.reviewer).full_name,
                reviewerRole: demoUsers.find((u) => u.email === cl.reviewer).role,
                status: cl.status,
                notes: cl.notes,
                reviewedAt: new Date(),
              },
            ],
          },
        },
        { upsert: true, new: true }
      );
      await runAsync('UPDATE claims SET mongo_evidence_id = ? WHERE id = ?;', [String(ev._id), sqliteClaimId]);
    }
  }

  // Seed helpful Notifications
  const notifCount = await getAsync('SELECT COUNT(*) AS count FROM notifications;');
  if (notifCount.count === 0) {
    const notifications = [
      [
        userIds['aarav.sharma@campusfind.edu'],
        'Possible match found!',
        'We detected a matching found report for your "Black Sony Wireless Earbuds Case" (CF-2026-1001A at Central Library).',
        'match_found',
        reportIds['CF-2026-1001A'],
      ],
      [
        userIds['aarav.sharma@campusfind.edu'],
        'Claim Approved: CLM-2026-9002B',
        'Your claim for "Navy Dell Laptop Backpack" has been approved! Collect it at Main Gate & Reception Security Desk.',
        'claim_updated',
        reportIds['CF-2026-1005E'],
      ],
      [
        userIds['priya.reddy@campusfind.edu'],
        'Claim Under Review: CLM-2026-9001A',
        'Mr. Vikram Nair is reviewing your verification details for the Student Campus ID Card.',
        'claim_updated',
        reportIds['CF-2026-1003C'],
      ],
      [
        userIds['staff@campusfind.edu'],
        'New verification task',
        '1 claim is currently Under Review and several found items are ready for matching.',
        'claim_submitted',
        reportIds['CF-2026-1003C'],
      ],
    ];
    for (const n of notifications) {
      await runAsync(
        `INSERT INTO notifications (user_id, title, message, type, related_report_id) VALUES (?, ?, ?, ?, ?);`,
        n
      );
    }
  }

  if (mongoConnected) {
    const logCount = await ActivityLogs.countDocuments();
    if (logCount === 0) {
      await ActivityLogs.insertMany([
        {
          actorId: userIds['admin@campusfind.edu'],
          actorName: 'Dr. Ananya Rao',
          actorEmail: 'admin@campusfind.edu',
          actorRole: 'admin',
          action: 'SYSTEM_INITIALIZED',
          entityType: 'system',
          entityId: 'CampusFind',
          description: 'CampusFind dual-database environment seeded with sample campus reports and accounts.',
          severity: 'info',
        },
        {
          actorId: userIds['priya.reddy@campusfind.edu'],
          actorName: 'Priya Reddy',
          actorEmail: 'priya.reddy@campusfind.edu',
          actorRole: 'student',
          action: 'FOUND_ITEM_REPORTED',
          entityType: 'item',
          entityId: 'CF-2026-1001A',
          description: 'Priya Reddy reported found item "Sony WF-C500 Wireless Earbuds (Black Case)" at Central Library.',
          severity: 'info',
        },
        {
          actorId: userIds['staff@campusfind.edu'],
          actorName: 'Mr. Vikram Nair',
          actorEmail: 'staff@campusfind.edu',
          actorRole: 'staff',
          action: 'CLAIM_APPROVED',
          entityType: 'claim',
          entityId: 'CLM-2026-9002B',
          description: 'Mr. Vikram Nair approved ownership claim CLM-2026-9002B for Navy Dell Laptop Backpack.',
          severity: 'info',
        },
        {
          actorId: userIds['staff@campusfind.edu'],
          actorName: 'Mr. Vikram Nair',
          actorEmail: 'staff@campusfind.edu',
          actorRole: 'staff',
          action: 'ITEM_RECOVERED',
          entityType: 'item',
          entityId: 'CF-2026-1006F',
          description: 'Stainless Steel Insulated Water Flask successfully returned to verified owner.',
          severity: 'info',
        },
      ]);
    }
  }

  console.log('[Seed] Done! Demo credentials (password: Password123):');
  console.log('       Admin:   admin@campusfind.edu');
  console.log('       Staff:   staff@campusfind.edu');
  console.log('       Student: aarav.sharma@campusfind.edu');
}

if (require.main === module) {
  (async () => {
    try {
      await initSqlite();
      const mongoConnected = await connectMongoDB();
      await seedDatabaseIfEmpty({ mongoConnected, force: true });
      await Promise.allSettled([closeSqlite(), closeMongoDB()]);
      process.exit(0);
    } catch (err) {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    }
  })();
}

module.exports = { seedDatabaseIfEmpty, generateSampleArtworkFiles };
