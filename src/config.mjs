// Config from environment. No secrets in code; INTERNAL_API_SECRET is
// injected by systemd on the VM and shared only with the shop process.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// services-data.js is the single source of truth for prices, shared with the
// shop. On the VM, SERVICES_DATA_PATH points at the shop's copy
// (/home/ubuntu/websnapfix/services-data.js) so the two can never drift.
// Locally it falls back to the copy in this repo (kept in sync at deploy).
const servicesPath = process.env.SERVICES_DATA_PATH
  ? path.resolve(process.env.SERVICES_DATA_PATH)
  : path.join(here, '..', 'services-data.cjs');
const require = createRequire(import.meta.url);
export const { SERVICES } = require(servicesPath);

export const config = {
  port: parseInt(process.env.PORT || '3100', 10),
  host: process.env.HOST || '127.0.0.1',
  shopInternalUrl: process.env.SHOP_INTERNAL_URL || 'http://127.0.0.1:3000',
  internalSecret: process.env.INTERNAL_API_SECRET || '',
  // Kill switch: MCP_WRITES_ENABLED=0 turns write tools into pointers to the
  // web order pages, without redeploying code (systemctl restart applies).
  writesEnabled: process.env.MCP_WRITES_ENABLED !== '0',
  siteUrl: 'https://websnapfix.com',
  shopUrl: 'https://shop.websnapfix.com',
  contactEmail: 'websnapfix@gmail.com',
};
