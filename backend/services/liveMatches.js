'use strict';
const { Item, Category, Location } = require('../models/live');
const { extractKeywords } = require('../utils/sanitizer');
async function matches(draft, { excludeId, duplicate = false } = {}) {
  const type = draft.report_type === 'found' ? 'found' : 'lost';
  const filter = { is_deleted: false, report_type: duplicate ? type : type === 'lost' ? 'found' : 'lost',
    status: { $nin: ['Recovered', 'Closed'] } };
  if (excludeId) filter.id = { $ne: excludeId };
  const [rows, cats, locs] = await Promise.all([Item.find(filter).sort({ created_at: -1 }).limit(80).lean(),
    Category.find().lean(), Location.find().lean()]);
  const keywords = new Set(extractKeywords(draft.title || '', draft.description || '', draft.brand || '', draft.color || ''));
  return rows.map(r => {
    let score = 0;
    const reasons = [];
    if (draft.category_id && Number(draft.category_id) === r.category_id) { score += 32; reasons.push('Same category'); }
    if (draft.location_id && Number(draft.location_id) === r.location_id) { score += 20; reasons.push('Same location'); }
    const shared = extractKeywords(r.title, r.description, r.brand, r.color).filter(k => keywords.has(k));
    if (shared.length) { score += Math.min(36, Math.round(shared.length / Math.max(2, Math.min(keywords.size, 6)) * 36)); reasons.push('Shared keywords: ' + shared.slice(0,4).join(', ')); }
    const days = Math.abs(new Date(draft.event_date) - new Date(r.event_date)) / 86400000;
    if (days <= 3) { score += 12; reasons.push('Within 3 days'); }
    else if (days <= 14) { score += 7; reasons.push('Within 2 weeks'); }
    return { id: r.id, report_code: r.report_code, report_type: r.report_type, title: r.title, status: r.status,
      category_name: cats.find(c => c.id === r.category_id)?.name || '', location_name: locs.find(l => l.id === r.location_id)?.name || '',
      event_date: r.event_date, primary_image_url: r.primary_image_url, match_score: Math.min(100, score),
      similarity_score: Math.min(100, score), match_reasons: reasons };
  }).filter(r => r.match_score >= (duplicate ? 58 : 30)).sort((a,b) => b.match_score - a.match_score).slice(0,5);
}
async function checkMatches(draft, excludeId) {
  const [possible_matches, duplicate_warnings] = await Promise.all([
    matches(draft, { excludeId }), matches(draft, { excludeId, duplicate: true })]);
  return { possible_matches, duplicate_warnings };
}
module.exports = { matches, checkMatches };
