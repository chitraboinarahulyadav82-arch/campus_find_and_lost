'use strict';

const ROLES = Object.freeze({
  STUDENT: 'student',
  STAFF: 'staff',
  ADMIN: 'admin',
});

const REPORT_TYPES = Object.freeze({
  LOST: 'lost',
  FOUND: 'found',
});

const ITEM_STATUSES = Object.freeze([
  'Lost',
  'Found',
  'Claim Pending',
  'Verified',
  'Recovered',
  'Closed',
]);

const CLAIM_STATUSES = Object.freeze([
  'Pending',
  'Under Review',
  'Approved',
  'Rejected',
]);

const NOTIFICATION_TYPES = Object.freeze({
  ITEM_REPORTED: 'item_reported',
  CLAIM_SUBMITTED: 'claim_submitted',
  CLAIM_UPDATED: 'claim_updated',
  ITEM_RECOVERED: 'item_recovered',
  MATCH_FOUND: 'match_found',
  SYSTEM: 'system',
});

const ALLOWED_IMAGE_MIME = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const ALLOWED_PROOF_MIME = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

// Magic byte signatures for strict Buffer-based file content verification
const FILE_SIGNATURES = Object.freeze({
  'image/jpeg': [Buffer.from([0xff, 0xd8, 0xff])],
  'image/png': [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  'image/gif': [Buffer.from('GIF87a'), Buffer.from('GIF89a')],
  'image/webp': [Buffer.from('RIFF')],
  'application/pdf': [Buffer.from('%PDF-')],
});

const DEFAULT_CATEGORIES = Object.freeze([
  { name: 'Electronics', description: 'Phones, laptops, earbuds, chargers, smartwatches, calculators', icon: 'laptop' },
  { name: 'ID & Cards', description: 'Student ID cards, library cards, debit/credit cards, bus passes', icon: 'id-card' },
  { name: 'Books & Notes', description: 'Textbooks, lab manuals, notebooks, journals, folders', icon: 'book' },
  { name: 'Bags & Wallets', description: 'Backpacks, handbags, laptop sleeves, purses, wallets', icon: 'bag' },
  { name: 'Keys', description: 'Hostel keys, bike/car keys, locker keys, keychains', icon: 'key' },
  { name: 'Accessories', description: 'Glasses, watches, jewelry, bottles, umbrellas, caps', icon: 'watch' },
  { name: 'Clothing', description: 'Jackets, hoodies, lab coats, sweaters, shoes, sportswear', icon: 'shirt' },
  { name: 'Sports Equipment', description: 'Rackets, balls, gym gear, yoga mats, water flasks', icon: 'trophy' },
  { name: 'Other', description: 'Miscellaneous items not listed in standard categories', icon: 'box' },
]);

const DEFAULT_LOCATIONS = Object.freeze([
  { name: 'Central Library', building: 'Knowledge Block', floor: 'Ground–3rd Floor', description: 'Reading hall, digital section, issue counter, and study rooms' },
  { name: 'Cafeteria', building: 'Student Center', floor: 'Ground Floor', description: 'Main dining hall, juice corner, and outdoor seating area' },
  { name: 'Parking Area', building: 'Campus Gate 2', floor: 'Outdoor', description: 'Two-wheeler and four-wheeler student and staff parking bays' },
  { name: 'Computer Laboratories', building: 'Academic Block B', floor: '2nd Floor', description: 'CSE, AI/ML, and Backend Development labs (Lab 201–208)' },
  { name: 'Classrooms Block A', building: 'Academic Block A', floor: '1st–3rd Floor', description: 'Lecture halls A-101 through A-310' },
  { name: 'Classrooms Block C', building: 'Academic Block C', floor: '1st–2nd Floor', description: 'Seminar rooms and tutorial classrooms' },
  { name: 'Sports Ground', building: 'Athletics Complex', floor: 'Outdoor', description: 'Football field, cricket pitch, basketball court, and pavilion' },
  { name: 'Main Auditorium', building: 'Admin & Events Wing', floor: 'Ground Floor', description: 'Main stage, balcony seating, foyer, and backstage rooms' },
  { name: 'Science Laboratories', building: 'Academic Block D', floor: '1st Floor', description: 'Physics, Chemistry, and Electronics labs' },
  { name: 'Main Gate & Reception', building: 'Entrance Plaza', floor: 'Ground Floor', description: 'Security desk, visitor lounge, and campus bus stop' },
]);

module.exports = {
  ROLES,
  REPORT_TYPES,
  ITEM_STATUSES,
  CLAIM_STATUSES,
  NOTIFICATION_TYPES,
  ALLOWED_IMAGE_MIME,
  ALLOWED_PROOF_MIME,
  FILE_SIGNATURES,
  DEFAULT_CATEGORIES,
  DEFAULT_LOCATIONS,
};
