// Tool handlers for the WebSnapFix MCP server. Transport-agnostic: http.mjs
// and stdio.mjs both register these on an McpServer via server.mjs.
//
// Guardrails (also stated in tool descriptions, because the calling agent is
// the reader):
// - Prices come only from services-data.js (shared with the shop). Nothing
//   here computes or estimates a price. Chatbot/automation ('other') price
//   is always null — scope-quoted, never estimated.
// - No payment is taken. Write tools create a pay-later order; a human
//   confirms scope + final price by email before any Stripe link is sent.
// - Write tools are rate-limited per IP and idempotent; flagged spam still
//   lands in the admin (marked), never silently dropped.
import crypto from 'node:crypto';
import { z } from 'zod';
import { SERVICES, config } from './config.mjs';
import { FAQ, FAQ_TOPICS } from './faq.mjs';

export const SERVICE_IDS = Object.keys(SERVICES);

const GUARDRAIL =
  'Prices returned are exact published prices. Chatbot/automation has no fixed price — never estimate one. ' +
  'No payment is taken through this server; WebSnapFix confirms scope and final price by email before any payment.';

// ---------- pricing views (deterministic, from SERVICES only) ----------

function priceOrNull(n) { return n && n > 0 ? n : null; }

export function listServices() {
  return {
    business: 'WebSnapFix — websites, AI promo video, Google Business Profile, social content, AI agent connectors (MCP), and chatbots/automation for small businesses.',
    currency: 'USD',
    services: SERVICE_IDS.map((id) => {
      const s = SERVICES[id];
      return {
        id,
        name: s.name,
        from_price: priceOrNull(s.from),
        price_note: priceOrNull(s.from)
          ? `Starting price $${s.from}; final price confirmed by email before any payment.`
          : 'No fixed published price — scoped and quoted individually. Do not estimate a price.',
        blurb: s.blurb,
        order_url: `${config.shopUrl}/order/${id}`,
      };
    }),
    note: GUARDRAIL,
  };
}

export function getPricing(service) {
  const s = SERVICES[service];
  if (!s) return null;
  return {
    service,
    name: s.name,
    currency: 'USD',
    from_price: priceOrNull(s.from),
    tiers: s.tiers.map((t) => ({
      id: t.id,
      label: t.label,
      price: priceOrNull(t.price),
      price_note: priceOrNull(t.price)
        ? (t.id === 'custom' ? `From $${t.price}; scoped and quoted with you first.` : `Exact published price $${t.price}.`)
        : 'No fixed price — quoted after scope confirmation. Do not estimate.',
      description: t.desc,
    })),
    options: s.options.map((o) => ({ name: o, price: null, price_note: 'Priced in the final quote when scope is confirmed.' })),
    terms:
      'Pay later: no payment now. We confirm scope and final price by email first, then send a Stripe payment link; work starts after payment. ' +
      ((service === 'website' || service === 'mcp-adapter') ? 'Hosting & care plan is $20/month, first month free (optional). ' : '') +
      GUARDRAIL,
    order_url: `${config.shopUrl}/order/${service}`,
  };
}

// ---------- rate limiting (per IP, in-memory; stateless service) ----------

const buckets = new Map(); // key -> timestamps[]
function limited(key, max, windowMs) {
  const now = Date.now();
  const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) { buckets.set(key, list); return true; }
  list.push(now); buckets.set(key, list);
  return false;
}
export function readLimited(ip) { return limited(`r:${ip}`, 120, 60e3); }
export function writeLimited(ip) {
  // Check both windows without consuming the day bucket on an hour rejection.
  const now = Date.now();
  const hour = (buckets.get(`wh:${ip}`) || []).filter((t) => now - t < 3600e3);
  const day = (buckets.get(`wd:${ip}`) || []).filter((t) => now - t < 24 * 3600e3);
  if (hour.length >= 5 || day.length >= 20) { buckets.set(`wh:${ip}`, hour); buckets.set(`wd:${ip}`, day); return true; }
  hour.push(now); day.push(now);
  buckets.set(`wh:${ip}`, hour); buckets.set(`wd:${ip}`, day);
  return false;
}
// Test hook.
export function _resetRateLimits() { buckets.clear(); }

// ---------- spam heuristics (flag, never drop) ----------

const DISPOSABLE = new Set([
  'mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com',
  'throwaway.email', 'yopmail.com', 'sharklasers.com', 'getnada.com',
  'dispostable.com', 'fakeinbox.com', 'trashmail.com', 'maildrop.cc',
]);
export function spamFlags({ email, notes, link }) {
  const flags = [];
  const domain = String(email || '').split('@')[1]?.toLowerCase();
  if (domain && DISPOSABLE.has(domain)) flags.push('disposable-email');
  const links = (String(notes || '').match(/https?:\/\//g) || []).length;
  if (links > 2) flags.push('many-links-in-notes');
  if (link && !/^https?:\/\//i.test(link)) flags.push('link-not-url');
  return flags;
}

// ---------- internal shop API ----------

async function shopPost(pathname, body) {
  const res = await fetch(config.shopInternalUrl + pathname, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-internal-secret': config.internalSecret },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`shop internal ${pathname} -> ${res.status} ${data.error || ''}`.trim());
  return data;
}
async function shopGet(pathname) {
  const res = await fetch(config.shopInternalUrl + pathname, {
    headers: { 'x-internal-secret': config.internalSecret },
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`shop internal ${pathname} -> ${res.status} ${data.error || ''}`.trim());
  return data;
}

function hash(s) { return crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 12); }
export function logCall(tool, ip, result, extra = {}) {
  // Structured one-line log to journald. IPs/emails hashed; no PII beyond
  // what the order itself stores.
  console.log(JSON.stringify({ at: new Date().toISOString(), tool, ip: hash(ip || 'unknown'), result, ...extra }));
}

// ---------- write path shared by quote / sample / order ----------

const emailSchema = z.string().trim().toLowerCase().max(160)
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'a valid email is required');

export const writeShape = {
  business: z.string().trim().min(1).max(120).describe('Business name'),
  contact: z.string().trim().min(1).max(120).describe('Contact person name'),
  email: emailSchema.describe('Contact email — scope and final price are confirmed here before any payment'),
  phone: z.string().trim().max(40).optional().describe('Optional phone'),
  service: z.enum(SERVICE_IDS).describe('Service id from list_services. Use "other" for chatbot/automation (scope-quoted, no fixed price).'),
  tier: z.string().trim().max(40).optional().describe('Tier id from get_pricing for the chosen service (optional)'),
  options: z.array(z.string().max(120)).max(12).optional()
    .describe('Customization options, exactly as listed by get_pricing. Priced in the final quote.'),
  link: z.string().trim().max(300).optional().describe('Current website or social link, if any'),
  notes: z.string().trim().max(2000).optional().describe('Anything else we should know'),
  idempotency_key: z.string().trim().max(128).optional()
    .describe('Optional client key: resubmitting with the same key returns the existing order instead of creating a duplicate'),
};

async function createOrder(args, ip, kind) {
  if (!config.writesEnabled) {
    return {
      ok: false,
      message: `Online ordering via MCP is temporarily paused. Please order on the web at ${config.shopUrl}/order/${args.service} or email ${config.contactEmail}.`,
    };
  }
  if (writeLimited(ip)) {
    return { ok: false, message: `Too many submissions from this connection. Please wait, or email ${config.contactEmail} instead.` };
  }
  const svc = SERVICES[args.service];
  const tier = svc.tiers.find((t) => t.id === args.tier) || svc.tiers[0];
  const options = (args.options || []).filter((o) => svc.options.includes(o));
  const flags = spamFlags(args);
  let notes = args.notes || '';
  if (kind === 'sample') notes = `[sample draft request] ${notes}`.trim();
  if (args.confirmed_summary) notes = `${notes}\n[confirmed summary] ${args.confirmed_summary}`.trim();
  if (flags.length) notes = `[mcp-flagged: ${flags.join(', ')}] ${notes}`.trim();
  // Default idempotency: same email+service+tier within a day is one order,
  // unless the caller supplies its own key.
  const idem = args.idempotency_key
    || `auto:${hash(`${args.email}|${args.service}|${tier.id}|${new Date().toISOString().slice(0, 10)}`)}`;
  const data = await shopPost('/internal/service-order', {
    service: args.service, tier: tier.id, options,
    business: args.business, contact: args.contact, email: args.email,
    phone: args.phone || '', link: args.link || '', notes: notes.slice(0, 2000),
    source: 'mcp', idempotency_key: idem,
  });
  const o = data.order;
  return {
    ok: true,
    duplicate: !!data.duplicate,
    order_id: o.id,
    service: o.service,
    tier: o.tier,
    tier_price: priceOrNull(o.tier_price),
    price_note: priceOrNull(o.tier_price)
      ? `Published tier price $${o.tier_price}; final price confirmed by email before any payment.`
      : 'No fixed price for this service — quoted after scope confirmation. Do not estimate a price.',
    next_step:
      `Received. No payment now. WebSnapFix will email ${args.email} to confirm scope and final price; ` +
      'only after agreement do we send a Stripe payment link. ' +
      (data.duplicate ? 'This matches an order already received today, so no duplicate was created. ' : '') +
      `Reference order #${o.id} in any follow-up.`,
  };
}

// ---------- tool definitions ----------

// MCP tool annotations (all four hints explicit; OpenAI's directory
// rejects tools missing any). Read tools only read our own catalog/order
// backend. Write tools create a pay-later order (never delete/overwrite)
// and are idempotent via the dedupe key in createOrder. Everything is
// closed-world: our own shop backend, no open web.
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export function toolDefs() {
  return [
    {
      name: 'list_services',
      annotations: READ_ONLY,
      title: 'List WebSnapFix services',
      description:
        'List all WebSnapFix small-business services with exact published starting prices and order URLs. ' + GUARDRAIL,
      inputSchema: {},
      handler: async (_args, ip) => { logCall('list_services', ip, 'ok'); return listServices(); },
    },
    {
      name: 'get_pricing',
      annotations: READ_ONLY,
      title: 'Get exact pricing for a service',
      description:
        'Exact published tiers and prices for one service, plus customization options (priced in the final quote) and pay-later terms. ' + GUARDRAIL,
      inputSchema: { service: z.enum(SERVICE_IDS).describe('Service id from list_services') },
      handler: async ({ service }, ip) => { logCall('get_pricing', ip, 'ok', { service }); return getPricing(service); },
    },
    {
      name: 'faq',
      annotations: READ_ONLY,
      title: 'WebSnapFix FAQ',
      description:
        'Curated answers about pricing, process, timeline, revisions, hosting, chatbots, DIY, and contact. ' +
        'For actual prices call get_pricing. ' + GUARDRAIL,
      inputSchema: { topic: z.enum(FAQ_TOPICS).describe('FAQ topic') },
      handler: async ({ topic }, ip) => { logCall('faq', ip, 'ok', { topic }); return { topic, answer: FAQ[topic] }; },
    },
    {
      name: 'check_order_status',
      annotations: READ_ONLY,
      title: 'Check order status',
      description:
        'Coarse status of a pay-later order. Requires the order id and the email used on the order; ' +
        'a mismatch returns "not found" (no details are revealed).',
      inputSchema: {
        order_id: z.number().int().positive().describe('Order id from a previous order/quote confirmation'),
        email: emailSchema.describe('Email used on the order'),
      },
      handler: async ({ order_id, email }, ip) => {
        const data = await shopGet(`/internal/order-status?id=${order_id}&email=${encodeURIComponent(email)}`);
        logCall('check_order_status', ip, data.found ? 'found' : 'not-found');
        if (!data.found) {
          return { found: false, message: 'No order found for that id + email combination. Check both, or email ' + config.contactEmail + '.' };
        }
        const next = {
          received: 'We have your order and will email you to confirm scope and final price before any payment.',
          confirmed: 'Scope/price confirmed. Watch your email for the payment link or next steps.',
          in_progress: 'Work is in progress. We will email you with updates.',
          done: 'This order is complete.',
          cancelled: 'This order was cancelled. Email us if that is unexpected.',
        }[data.status] || 'We will email you with next steps.';
        return { found: true, order_id: data.id, service: data.service, status: data.status, next_step: next };
      },
    },
    {
      name: 'request_quote',
      annotations: WRITE,
      title: 'Request a quote (pay later)',
      description:
        'Request a quote / start a pay-later order. Creates an order in the WebSnapFix backend (status: new); ' +
        'a human confirms scope and final price by email before any payment. Confirm the details with the user before calling. ' + GUARDRAIL,
      inputSchema: writeShape,
      handler: async (args, ip) => {
        const r = await createOrder(args, ip, 'quote');
        logCall('request_quote', ip, r.ok ? (r.duplicate ? 'duplicate' : 'created') : 'rejected', { service: args.service });
        return r;
      },
    },
    {
      name: 'request_sample_draft',
      annotations: WRITE,
      title: 'Request a free sample draft',
      description:
        'Request a free sample draft of a one-page website for the business, so the owner can see it before deciding. ' +
        'No payment now; we email the draft/next steps. Confirm details with the user before calling.',
      inputSchema: {
        business: writeShape.business,
        business_type: z.string().trim().min(1).max(120).describe('Type of business, e.g. nail salon, bakery, auto detailing'),
        contact: writeShape.contact,
        email: writeShape.email,
        phone: writeShape.phone,
        link: writeShape.link,
        notes: writeShape.notes,
        idempotency_key: writeShape.idempotency_key,
      },
      handler: async (args, ip) => {
        const r = await createOrder(
          { ...args, service: 'website', tier: 'starter', notes: `Business type: ${args.business_type}. ${args.notes || ''}`.trim() },
          ip, 'sample');
        logCall('request_sample_draft', ip, r.ok ? (r.duplicate ? 'duplicate' : 'created') : 'rejected');
        if (r.ok) {
          r.next_step =
            `Sample draft requested (order #${r.order_id}). No payment now. WebSnapFix will email ${args.email} about the free sample draft; ` +
            'if you like it, scope and final price are confirmed before any payment.';
          delete r.tier_price; delete r.price_note;
        }
        return r;
      },
    },
    {
      name: 'create_pay_later_order',
      annotations: WRITE,
      title: 'Create a pay-later order',
      description:
        'Place a pay-later order. IMPORTANT: first show the user a summary of service, tier, options, business and email, ' +
        'get their explicit confirmation, and pass that exact summary as confirmed_summary. No payment is taken; ' +
        'WebSnapFix confirms scope and final price by email before sending a Stripe payment link. ' + GUARDRAIL,
      inputSchema: {
        ...writeShape,
        confirmed_summary: z.string().trim().min(1).max(1000)
          .describe('The exact order summary the user explicitly approved in this conversation'),
      },
      handler: async (args, ip) => {
        const r = await createOrder(args, ip, 'order');
        logCall('create_pay_later_order', ip, r.ok ? (r.duplicate ? 'duplicate' : 'created') : 'rejected', { service: args.service });
        return r;
      },
    },
  ];
}
