// Streamable HTTP transport (stateless) behind Caddy at
// https://shop.websnapfix.com/mcp -> 127.0.0.1:3100/mcp.
// Stateless: a fresh McpServer+transport per request, no session store —
// this is what Claude/ChatGPT custom connectors speak.
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from './server.mjs';
import { readLimited, logCall } from './tools.mjs';
import { config } from './config.mjs';

const app = express();
app.disable('x-powered-by');
// Behind Caddy on loopback: trust X-Forwarded-For from the local proxy only.
app.set('trust proxy', 'loopback');
app.use(express.json({ limit: '256kb' }));

app.get('/healthz', (_req, res) => res.json({ ok: true, service: 'websnapfix-mcp', writes_enabled: config.writesEnabled }));

app.post('/mcp', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (readLimited(ip)) {
    logCall('http', ip, 'rate-limited');
    return res.status(429).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Rate limit exceeded. Please slow down, or email websnapfix@gmail.com.' },
      id: null,
    });
  }
  try {
    const server = createServer(() => ip);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless
      enableJsonResponse: true,
    });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error(JSON.stringify({ at: new Date().toISOString(), error: String(err && err.message || err) }));
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  }
});

// Stateless mode: no server-initiated streams, no sessions to delete.
const methodNotAllowed = (_req, res) => res.status(405).json({
  jsonrpc: '2.0',
  error: { code: -32000, message: 'Method not allowed. POST JSON-RPC to /mcp.' },
  id: null,
});
app.get('/mcp', methodNotAllowed);
app.delete('/mcp', methodNotAllowed);

app.listen(config.port, config.host, () => {
  console.log(JSON.stringify({
    at: new Date().toISOString(), msg: 'websnapfix-mcp listening',
    host: config.host, port: config.port, writes_enabled: config.writesEnabled,
  }));
});
