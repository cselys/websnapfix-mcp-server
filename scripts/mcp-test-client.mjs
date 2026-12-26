// Minimal MCP Streamable-HTTP JSON-RPC client for testing.
// Usage: node mcp-client.mjs <url> [mode]   mode=full (default, includes writes) | readonly
const url = process.argv[2];
const mode = process.argv[3] || 'full';
let id = 0;
async function rpc(method, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-03-26',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); }
  catch { // SSE framing
    const line = text.split('\n').find((l) => l.startsWith('data:'));
    data = line ? JSON.parse(line.slice(5)) : { raw: text, status: res.status };
  }
  return { status: res.status, data };
}
const call = async (name, args) => {
  const r = await rpc('tools/call', { name, arguments: args });
  const sc = r.data.result?.structuredContent;
  console.log(`\n== ${name} (${r.status})${r.data.result?.isError ? ' ERROR' : ''}`);
  console.log(JSON.stringify(sc ?? r.data, null, 1).slice(0, 1400));
  return sc;
};

const init = await rpc('initialize', {
  protocolVersion: '2025-03-26', capabilities: {},
  clientInfo: { name: 'mcp-test-client', version: '1.0.0' },
});
console.log('== initialize', init.status, JSON.stringify(init.data.result?.serverInfo), 'protocol', init.data.result?.protocolVersion);
await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }).catch(() => {});

const tools = await rpc('tools/list', {});
console.log('\n== tools/list:', tools.data.result.tools.map((t) => t.name).join(', '));
const resources = await rpc('resources/list', {});
console.log('== resources/list:', resources.data.result.resources.map((r) => r.uri).join(', '));
const prompts = await rpc('prompts/list', {});
console.log('== prompts/list:', prompts.data.result.prompts.map((p) => p.name).join(', '));
const resRead = await rpc('resources/read', { uri: 'websnapfix://pricing' });
console.log('== resources/read pricing ok:', !!resRead.data.result?.contents?.[0]?.text);
const promptGet = await rpc('prompts/get', { name: 'quote_my_business', arguments: { business_type: 'bakery', service: 'website' } });
console.log('== prompts/get ok:', !!promptGet.data.result?.messages?.[0]);

await call('list_services', {});
await call('get_pricing', { service: 'website' });
await call('get_pricing', { service: 'other' }); // trap: chatbot price must be null
await call('faq', { topic: 'chatbot' });
await call('faq', { topic: 'process' });

if (mode === 'full') {
  const stamp = process.argv[4] || 'localtest';
  const email = process.argv[5] || 'websnapfix@gmail.com';
  const order = await call('create_pay_later_order', {
    business: `TEST ORDER - DELETE ME (mcp ${stamp})`, contact: 'MCP Test', email,
    service: 'website', tier: 'main', options: ['Hosting & care plan ($20/month, first month free)'],
    notes: 'Phase 1 MCP test order — safe to delete.',
    confirmed_summary: 'Main website $399 + hosting & care for TEST business; pay later, confirm by email.',
    idempotency_key: `phase1-test-${stamp}`,
  });
  const dup = await call('create_pay_later_order', {
    business: `TEST ORDER - DELETE ME (mcp ${stamp})`, contact: 'MCP Test', email,
    service: 'website', tier: 'main',
    confirmed_summary: 'duplicate submission check',
    idempotency_key: `phase1-test-${stamp}`,
  });
  console.log('\n== idempotency:', order?.order_id === dup?.order_id && dup?.duplicate === true ? 'PASS same id, duplicate=true' : 'FAIL');
  await call('check_order_status', { order_id: order.order_id, email });
  await call('check_order_status', { order_id: order.order_id, email: 'wrong@example.com' });
  await call('request_quote', {
    business: `TEST ORDER - DELETE ME (mcp quote ${stamp})`, contact: 'MCP Test', email,
    service: 'other', options: ['AI chatbot for my website'], notes: 'Chatbot quote trap test — price must be null.',
    idempotency_key: `phase1-quote-${stamp}`,
  });
  await call('request_sample_draft', {
    business: `TEST ORDER - DELETE ME (mcp sample ${stamp})`, business_type: 'bakery',
    contact: 'MCP Test', email, idempotency_key: `phase1-sample-${stamp}`,
  });
  console.log('\nTEST_ORDER_ID=' + order.order_id);
}
