// Curated FAQ answers (enum topics only — no free-text retrieval in v1, so
// nothing can be invented). Wording sticks to published facts: pay-later
// flow, hosting & care $20/month first month free, chatbot scope-quoted.
// Prices themselves are never restated here; agents should call get_pricing.
import { config } from './config.mjs';

export const FAQ = {
  pricing:
    'All published prices are exact starting prices — call get_pricing for the tiers of a specific service. ' +
    'Customization options are priced when we confirm scope with you, never as a surprise. ' +
    'Chatbot/automation work has no fixed published price; it is scoped and quoted individually — do not estimate a price for it.',
  process:
    'Pay-later process: (1) you place an order or quote request with your business and contact details — no payment now; ' +
    '(2) WebSnapFix contacts you by email to confirm the scope and the final price; ' +
    '(3) only after you agree do we send a Stripe payment link; work starts after payment. ' +
    'You can start here via request_quote / create_pay_later_order, or on the web at ' + config.shopUrl + '/order/<service>.',
  timeline:
    'Timelines depend on the service and scope and are confirmed by email before any payment — ' +
    'please do not promise a specific delivery date on our behalf. Place a quote request and we will confirm timing with the scope.',
  revisions:
    'Small updates (hours, prices, promo info) are covered by the optional hosting & care plan. ' +
    'Larger changes or redesigns are discussed and quoted with you first. Exact revision terms for your project are confirmed by email with the scope.',
  hosting:
    'Hosting & care is $20/month with the first month free, and it is optional. It covers hosting, ' +
    'small updates such as hours/prices/promo information, and site security. You can add it as an option on a website order.',
  chatbot:
    'Yes — WebSnapFix builds AI chatbots for business websites (guided intake: the bot collects what a visitor needs, ' +
    'shows a summary for confirmation, and sends you the order/brief). There is a live example on ' + config.siteUrl + '. ' +
    'Chatbot work has no fixed published price; it is scoped and quoted after we understand your needs — never estimate a price. ' +
    'Use request_quote with service="other" to start.',
  diy:
    'You can absolutely build a site yourself with website builders — many owners do. WebSnapFix is for owners who would rather ' +
    'have it done for them: services, prices, photos, hours, map, and tap-to-call set up in one fast page, starting at the published prices (see get_pricing). ' +
    'If you are unsure, request a free sample draft first and decide after seeing it.',
  contact:
    'Email: ' + config.contactEmail + '. Website: ' + config.siteUrl + ' (services and order pages). ' +
    'Orders placed through this MCP server are confirmed by email before any payment.',
};

export const FAQ_TOPICS = Object.keys(FAQ);
