// Stdio entrypoint for local testing / directory sandboxes. Same tools as
// the HTTP transport. Note: write tools still call the shop internal API
// (SHOP_INTERNAL_URL + INTERNAL_API_SECRET), so locally they need a shop
// instance reachable; read tools work standalone.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.mjs';

const server = createServer(() => 'stdio');
await server.connect(new StdioServerTransport());
