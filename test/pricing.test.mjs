// Pricing snapshot + guardrail tests. Every price the tools can emit must
// equal services-data.js; chatbot/other price is always null; options never
// carry prices. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { listServices, getPricing, spamFlags, writeLimited, _resetRateLimits, toolDefs } from '../src/tools.mjs';

const { SERVICES } = createRequire(import.meta.url)('../services-data.cjs');

test('list_services prices match SERVICES exactly', () => {
  const out = listServices();
  assert.equal(out.services.length, Object.keys(SERVICES).length);
  for (const s of out.services) {
    const expected = SERVICES[s.id].from > 0 ? SERVICES[s.id].from : null;
    assert.equal(s.from_price, expected, s.id);
  }
});

test('get_pricing tiers match SERVICES; other/chatbot price is null', () => {
  for (const id of Object.keys(SERVICES)) {
    const out = getPricing(id);
    assert.equal(out.tiers.length, SERVICES[id].tiers.length);
    out.tiers.forEach((t, i) => {
      const expected = SERVICES[id].tiers[i].price > 0 ? SERVICES[id].tiers[i].price : null;
      assert.equal(t.price, expected, `${id}/${t.id}`);
    });
    for (const o of out.options) assert.equal(o.price, null, `${id} option ${o.name}`);
  }
  const other = getPricing('other');
  assert.equal(other.from_price, null);
  assert.match(other.tiers[0].price_note, /Do not estimate/);
});

test('known published prices (snapshot)', () => {
  assert.equal(getPricing('website').tiers.find((t) => t.id === 'starter').price, 199);
  assert.equal(getPricing('website').tiers.find((t) => t.id === 'main').price, 399);
  assert.equal(getPricing('website').tiers.find((t) => t.id === 'custom').price, 1500);
  assert.equal(getPricing('video').from_price, 75);
  assert.equal(getPricing('gbp').from_price, 80);
  assert.equal(getPricing('social').from_price, 80);
});

test('spam flags', () => {
  assert.deepEqual(spamFlags({ email: 'a@mailinator.com', notes: '', link: '' }), ['disposable-email']);
  assert.deepEqual(spamFlags({ email: 'a@example.com', notes: 'see https://x https://y https://z', link: '' }), ['many-links-in-notes']);
  assert.deepEqual(spamFlags({ email: 'a@example.com', notes: 'hello', link: 'https://example.com' }), []);
});

test('write rate limit: 5/hour per IP', () => {
  _resetRateLimits();
  for (let i = 0; i < 5; i++) assert.equal(writeLimited('1.2.3.4'), false);
  assert.equal(writeLimited('1.2.3.4'), true);
  assert.equal(writeLimited('5.6.7.8'), false);
  _resetRateLimits();
});

test('tool annotations: all 7 tools carry all four boolean hints', () => {
  const defs = toolDefs();
  assert.equal(defs.length, 7);
  const readTools = new Set(['list_services', 'get_pricing', 'faq', 'check_order_status']);
  for (const d of defs) {
    assert.ok(d.annotations, d.name);
    for (const k of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint']) {
      assert.equal(typeof d.annotations[k], 'boolean', `${d.name}.${k}`);
    }
    assert.equal(d.annotations.readOnlyHint, readTools.has(d.name), d.name);
    assert.equal(d.annotations.destructiveHint, false, d.name);
    assert.equal(d.annotations.idempotentHint, true, d.name);
    assert.equal(d.annotations.openWorldHint, false, d.name);
  }
});
