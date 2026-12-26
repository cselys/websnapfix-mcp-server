// WebSnapFix service catalog — SINGLE SOURCE OF TRUTH for services/prices.
// Extracted from service-orders.js 2026-12-25 for the MCP server (Phase 1).
// Imported by: shop (service-orders.js) and MCP server (websnapfix-mcp).
// Change a price here and both the website order pages and MCP answers move.
// Chatbot/automation ('other') intentionally has NO published price: from=0,
// tier price=0 means scope-quoted — never present it as $0 or estimate a price.
'use strict';

const SERVICES = {
  website: {
    name: 'One-page website',
    from: 199,
    blurb: 'A fast one-page site with your services, prices, photos, hours, map, and tap-to-call / booking.',
    tiers: [
      { id: 'starter', label: 'Starter — $199', price: 199, desc: 'Clean template page using your own photos and text.' },
      { id: 'main', label: 'Main — $399', price: 399, desc: 'We help with copy, pick the best photos, add your booking link, and check your Google listing.' },
      { id: 'custom', label: 'Fully custom — from $1,500', price: 1500, desc: 'Bigger build, scoped and quoted with you first.' },
    ],
    options: [
      'Hosting & care plan ($20/month, first month free)',
      'Booking link / online booking setup',
      'Extra pages',
      'Gift-card page',
      'Second language version',
      'Review showcase + local SEO basics',
      'AI promo video add-on',
      'AI chatbot for the site',
    ],
  },
  video: {
    name: 'AI promo video',
    from: 75,
    blurb: 'A short promo video / commercial ad for social media, made for your business.',
    tiers: [
      { id: 'basic', label: 'Basic — $75', price: 75, desc: 'One short promo video for social media.' },
      { id: 'standard', label: 'Standard — $150', price: 150, desc: 'Longer / more polished cut with more scenes.' },
      { id: 'premium', label: 'Premium — $300', price: 300, desc: 'Full commercial-style package, scoped with you.' },
    ],
    options: [
      'Captions / subtitles',
      'Voiceover',
      'Vertical + horizontal versions',
      'Your logo and branding',
      'Multiple videos (series)',
      'Rush delivery',
    ],
  },
  gbp: {
    name: 'Google Business Profile setup & optimization',
    from: 80,
    blurb: 'Get found on Google Maps and Search: correct hours, photos, services, and review setup.',
    tiers: [
      { id: 'basic', label: 'Basic — $80', price: 80, desc: 'Profile setup / cleanup: info, hours, categories, photos.' },
      { id: 'standard', label: 'Standard — $150', price: 150, desc: 'Full optimization: services, description, photos, review setup.' },
      { id: 'premium', label: 'Premium — $250', price: 250, desc: 'Optimization plus posts and review-response setup.' },
    ],
    options: [
      'Fix wrong hours / dead links',
      'Add services and price list',
      'Photo selection and upload',
      'Review request setup',
      'Google posts',
      'Link it to my website',
    ],
  },
  social: {
    name: 'Social media content pack',
    from: 80,
    blurb: 'A month of ready-to-post content for your business — posts written and designed for you.',
    tiers: [
      { id: 'basic', label: 'Basic — $80', price: 80, desc: 'Starter pack of posts for one platform.' },
      { id: 'standard', label: 'Standard — $150', price: 150, desc: 'A fuller month of content.' },
      { id: 'premium', label: 'Premium — $300', price: 300, desc: 'Content plus video posts, scoped with you.' },
    ],
    options: [
      'Instagram',
      'Facebook',
      'Short video posts',
      'Promo / offer posts',
      'Holiday / seasonal posts',
      'Captions in a second language',
    ],
  },
  // Chatbot/automation/other via chat intake or /order/other.
  // No published price: scoped and quoted after confirmation.
  other: {
    name: 'Chatbot, automation, or something else',
    from: 0,
    blurb: 'Tell us what you need — a chatbot, automation, or a bigger build. If we can do it, we will quote it.',
    tiers: [
      { id: 'discuss', label: 'Discuss first — quoted after we confirm scope', price: 0, desc: 'No fixed price published; we confirm scope and price with you before any payment.' },
    ],
    options: ['AI chatbot for my website', 'Workflow automation', 'Something else'],
  },
};

module.exports = { SERVICES };
