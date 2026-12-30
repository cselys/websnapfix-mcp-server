# WebSnapFix MCP Server

[![M8ven Verified](https://m8ven.ai/badge/mcp/cselys/websnapfix-mcp-server?variant=verified)](https://m8ven.ai/mcp/cselys/websnapfix-mcp-server?s=readme)

A production [Model Context Protocol](https://modelcontextprotocol.io) server
for a real small-business services company. AI agents (Claude, ChatGPT, any
MCP client) can list services, get **exact published pricing**, request a
quote or a free sample draft, place a **pay-later order**, and check order
status — against the live WebSnapFix shop backend, not a demo database.

**Live endpoint:** `https://shop.websnapfix.com/mcp` (Streamable HTTP, stateless, no auth for read tools)

Add it in Claude as a custom connector with that URL, then try:
*"I run a nail salon — what would a website cost?"* or
*"Order the Main website package for my bakery"* (it will ask you to confirm
a summary first; no payment is taken — scope and final price are confirmed
by email before any Stripe payment link is sent).

## Connect

**Claude:** Settings → Connectors → Add custom connector → paste
`https://shop.websnapfix.com/mcp`.

**ChatGPT:** Settings → Apps & Connectors → Advanced settings → Developer
mode → Create app/connector with the same URL (plan/eligibility per OpenAI).

**Any MCP client:** Streamable HTTP transport, endpoint above, no auth
needed for read tools.

Example prompts:

- "I run a nail salon — what would a website cost?"
- "How much is an AI chatbot for my restaurant?" *(answer: scope-quoted,
  no fixed price — the tools return `null` so the agent cannot invent one)*
- "Request a free sample website draft for my bakery, email me at …"
- "Order the Main website package" *(agent confirms a summary with you
  first; pay-later, nothing is charged)*
- "What's the status of order #12?" *(needs the order email)*

## Architecture

```
Claude / ChatGPT / any MCP client
        |  Streamable HTTP (stateless)
        v
Caddy  shop.websnapfix.com/mcp
        v
websnapfix-mcp (this repo, Node, 127.0.0.1:3100, systemd)
        |  localhost + shared secret
        v
WebSnapFix shop backend (Express + sql.js)
   service_orders (source=mcp) + email notification
        |
   human confirms scope/final price by email -> Stripe link
```

Honest scope: this is the production server for our own business
(WebSnapFix, small-business websites and AI services), built and operated
by us — not a client case study. It is deliberately free to call; it sells
services, not tool calls. Contact: websnapfix@gmail.com.

## Tools

| Tool | What it does |
|---|---|
| `list_services` | All 5 services with exact published starting prices + order URLs |
| `get_pricing` | Exact tiers/prices for one service, customization options, pay-later terms |
| `faq` | Curated answers by topic (pricing, process, timeline, revisions, hosting, chatbot, diy, contact) |
| `check_order_status` | Coarse order status; requires order id + matching email (mismatch = "not found") |
| `request_quote` | Creates a pay-later order (status `new`, source `mcp`); human confirms scope/price by email |
| `request_sample_draft` | Free sample website draft request (same order path, flagged) |
| `create_pay_later_order` | Like `request_quote`, but requires the exact summary the user approved (`confirmed_summary`) |

Resources: `websnapfix://services`, `websnapfix://pricing`, `websnapfix://faq`.
Prompt: `quote_my_business`.

## Design notes

- **One price source of truth.** Prices live in `services-data.js`, shared
  with the shop's order pages (on the VM the MCP server imports the shop's
  copy directly via `SERVICES_DATA_PATH`). A price change can never drift
  between website and MCP answers. A snapshot test pins every emitted price.
- **Chatbot/automation has no fixed price** — it is scope-quoted. The tools
  return `price: null` with "do not estimate" wording, and tool descriptions
  tell the calling agent never to invent one.
- **No payment data ever touches this server.** No card fields in any schema,
  no Stripe keys in its environment. Payment flow is unchanged: human
  confirms scope + final price by email, then sends a Stripe link.
- **One writer to the database.** Orders go through a localhost-only internal
  endpoint on the shop (`POST /internal/service-order`, shared-secret header),
  reusing the existing insert + email-notification path. Orders are tagged
  `source=mcp` so the channel is countable in the admin.
- **Abuse controls:** write tools rate-limited per IP (5/hour, 20/day; reads
  120/min), idempotency keys (explicit, or auto hash of email+service+tier
  per day — duplicates return the existing order id), strict zod validation
  with enum-only service/tier/options, spam heuristics that flag (never
  silently drop) suspicious orders, and an env kill switch
  (`MCP_WRITES_ENABLED=0`) that turns write tools into web-order pointers.
  The real spam filter is the flow itself: nothing is charged or built until
  a human confirms by email.
- **Logging:** one structured JSON line per tool call (tool, result, hashed
  IP) to journald. No PII beyond what the order itself stores.
- **Transports:** Streamable HTTP (stateless) for the public endpoint, plus a
  stdio entrypoint (`npm run stdio`) with the same tool handlers for local
  testing / directory sandboxes.

## Run locally

```sh
npm install
npm test                      # pricing snapshot + guardrail tests
PORT=3100 \
SHOP_INTERNAL_URL=http://127.0.0.1:3000 \
INTERNAL_API_SECRET=<shared with shop> \
npm start                     # POST JSON-RPC to http://127.0.0.1:3100/mcp
curl http://127.0.0.1:3100/healthz
```

Read tools work without the shop; write tools and `check_order_status` need
the shop internal API reachable.

## Environment

| Var | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | `3100` / `127.0.0.1` | Bind address (behind Caddy in production) |
| `SHOP_INTERNAL_URL` | `http://127.0.0.1:3000` | Shop backend base URL (localhost only) |
| `INTERNAL_API_SECRET` | — | Shared secret for the shop internal API |
| `SERVICES_DATA_PATH` | `./services-data.cjs` | Catalog module; on the VM points at the shop's `services-data.js` |
| `MCP_WRITES_ENABLED` | `1` | Kill switch: `0` pauses write tools |

## Production deployment (OCI VM)

- `/home/ubuntu/websnapfix-mcp/` — this repo (without `node_modules`; `npm ci` on the VM)
- systemd unit `websnapfix-mcp` (Node 22 via nvm, `Restart=on-failure`, `MemoryMax=512M`)
- Caddy: `handle /mcp*` on `shop.websnapfix.com` → `127.0.0.1:3100`
  (path routing — same pattern as `/chat-api`)
- Shop side: `services-data.js` extracted from `service-orders.js`;
  `service_orders.source` column; internal endpoints in `service-orders.js`
  (localhost + secret; `INTERNAL_API_SECRET` in both units' environments)

Deploy = rsync this folder, `npm ci --omit=dev`, `systemctl restart websnapfix-mcp`.
Price changes: edit the shop's `services-data.js`, restart shop + MCP.
