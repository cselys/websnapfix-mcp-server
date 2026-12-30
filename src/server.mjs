// Builds an McpServer with the 7 tools, 3 resources, 1 prompt.
// `getIp` supplies the caller IP for rate limiting/logging (HTTP transport);
// stdio passes a constant.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { toolDefs, listServices, getPricing, SERVICE_IDS } from './tools.mjs';
import { FAQ } from './faq.mjs';

export function createServer(getIp = () => 'stdio') {
  const server = new McpServer(
    { name: 'websnapfix', version: '1.0.0' },
    {
      instructions:
        'WebSnapFix sells small-business services (websites from $199, AI promo video from $75, Google Business Profile from $80, ' +
        'social content from $80, chatbots/automation scope-quoted). Prices from these tools are exact published prices; ' +
        'chatbot/automation has no fixed price — never estimate one. Orders are pay-later: confirm details with the user, ' +
        'then a human confirms scope and final price by email before any payment.',
    });

  for (const def of toolDefs()) {
    server.registerTool(def.name, {
      title: def.title,
      description: def.description,
      inputSchema: def.inputSchema,
      annotations: def.annotations,
    }, async (args) => {
      try {
        const result = await def.handler(args || {}, getIp());
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result };
      } catch (err) {
        console.error(JSON.stringify({ at: new Date().toISOString(), tool: def.name, error: String(err && err.message || err) }));
        return {
          isError: true,
          content: [{ type: 'text', text: 'Sorry — that request could not be completed right now. Please try again, or email websnapfix@gmail.com.' }],
        };
      }
    });
  }

  const jsonResource = (uri, data) => ({
    contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
  });
  server.registerResource('services', 'websnapfix://services',
    { title: 'WebSnapFix services', description: 'All services with exact published starting prices', mimeType: 'application/json' },
    async (uri) => jsonResource(uri.href, listServices()));
  server.registerResource('pricing', 'websnapfix://pricing',
    { title: 'WebSnapFix pricing', description: 'Exact published tiers/prices for every service', mimeType: 'application/json' },
    async (uri) => jsonResource(uri.href, Object.fromEntries(SERVICE_IDS.map((id) => [id, getPricing(id)]))));
  server.registerResource('faq', 'websnapfix://faq',
    { title: 'WebSnapFix FAQ', description: 'Curated FAQ answers by topic', mimeType: 'application/json' },
    async (uri) => jsonResource(uri.href, FAQ));

  server.registerPrompt('quote_my_business', {
    title: 'Get a WebSnapFix quote for my business',
    description: 'Walk through collecting business details and requesting a pay-later quote.',
    argsSchema: {
      business_type: z.string().optional().describe('Type of business, e.g. nail salon'),
      service: z.string().optional().describe('Service of interest, e.g. website, video, chatbot'),
    },
  }, async ({ business_type, service }) => ({
    messages: [{
      role: 'user',
      content: {
        type: 'text',
        text:
          `I run a ${business_type || 'small business'} and I'm interested in ${service || 'WebSnapFix services'}. ` +
          'Use list_services and get_pricing to show me exact published prices (never estimate a chatbot price). ' +
          'Then ask me for my business name, contact name, and email, show me a summary, and only after I confirm, ' +
          'call request_quote. Remind me no payment is taken now — scope and final price are confirmed by email first.',
      },
    }],
  }));

  return server;
}
