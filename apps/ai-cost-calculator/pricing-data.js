/* Pricing data (USD per 1M tokens). DATA ONLY.
   DRAFT: gathered 2026-12-30 from secondary aggregator sites, NOT official pages.
   Every row is verified:false until checked against its `source` page. Edit freely. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AI_PRICING = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SRC = {
    openai: 'https://openai.com/api/pricing', anthropic: 'https://claude.com/pricing',
    google: 'https://ai.google.dev/gemini-api/docs/pricing', xai: 'https://docs.x.ai/docs/models',
    mistral: 'https://mistral.ai/pricing', deepseek: 'https://api-docs.deepseek.com/quick_start/pricing',
    cohere: 'https://cohere.com/pricing', together: 'https://www.together.ai/pricing',
    groq: 'https://groq.com/pricing', fireworks: 'https://fireworks.ai/pricing',
    bedrock: 'https://aws.amazon.com/bedrock/pricing', azure: 'https://azure.microsoft.com/pricing/details/phi-3/'
  };
  function M(p, id, name, inP, outP, cached, extra) {
    var m = { id: p + '/' + id, provider: p, name: name, inPerM: inP, outPerM: outP, cachedInPerM: cached,
      cacheWritePerM: null, batch: null, tiers: [], contextWindow: null, source: SRC[p], verified: false, notes: '' };
    for (var k in (extra || {})) m[k] = extra[k];
    return m;
  }
  var B = { batch: 0.5 };
  var models = [
    M('openai', 'gpt-6-astra', 'GPT-6.x Astra (flagship)', 8, 40, 0.4, { batch: 0.5, tiers: [{ overTokens: 272000, inPerM: 16, outPerM: 60 }], notes: 'Long-context tier values are placeholders; verify.' }),
    M('openai', 'gpt-6-sol', 'GPT-6.x Sol (mid)', 2, 10, 0.1, B),
    M('openai', 'gpt-6-terra', 'GPT-6.1 Terra (balanced)', 1, 5, 0.05, B),
    M('openai', 'gpt-6-luna', 'GPT-6 Luna (light)', 0.1, 0.5, 0.01, B),
    M('anthropic', 'opus', 'Claude Opus 5.x', 4, 20, 0.2, { batch: 0.5, cacheWritePerM: 5, notes: 'Cache write 1.25x (5 min).' }),
    M('anthropic', 'sonnet', 'Claude Sonnet 5.x', 2, 10, 0.1, { batch: 0.5, cacheWritePerM: 2.5, notes: 'Cache write 1.25x (5 min).' }),
    M('anthropic', 'haiku', 'Claude Haiku 5.5', 0.1, 0.5, 0.01, { batch: 0.5, tiers: [{ overTokens: 100000, inPerM: 0.5, outPerM: 2.5, cachedInPerM: 0.05 }] }),
    M('google', 'gemini-4-carbon', 'Gemini 4 Carbon', 4, 20, 0.2, B),
    M('google', 'gemini-4-neon', 'Gemini 4 Neon', 3, 15, 0.15, B),
    M('google', 'gemini-4-hydrogen', 'Gemini 4 Hydrogen / Helium', 1.5, 7.5, 0.075, B),
    M('google', 'gemini-flash', 'Gemini 3.6/3.8 Flash', 1.5, 7.5, null, { batch: 0.5, notes: 'Promo 0.75 / 3.75 until 2026-12-31.' }),
    M('google', 'gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite', 0.1, 0.4, null, B),
    M('xai', 'grok-4.7', 'Grok 4.7', 2, 6, 0.5, { tiers: [{ overTokens: 200000, inPerM: 4, outPerM: 12, cachedInPerM: 1 }] }),
    M('xai', 'grok-4.3', 'Grok 4.3 / 4.20', 1.25, 2.5, 0.2),
    M('xai', 'grok-build', 'Grok Build 0.1 (coding)', 1, 2, null),
    M('mistral', 'large', 'Mistral Large 3/4', 0.7, 2.1, 0.07, { notes: 'Reported range 0.70-1.36 in / 2.10-4.18 out; low end shown.' }),
    M('mistral', 'medium', 'Mistral Medium 3.5', 1.5, 7.5, null),
    M('mistral', 'small', 'Mistral Small 4', 0.15, 0.6, null),
    M('mistral', 'codestral', 'Codestral', 0.3, 0.9, 0.03),
    M('deepseek', 'v4-pro', 'DeepSeek V4 Pro', 1.32, 3.48, 0.132, { notes: 'Reported range 1.32-1.74 in / 3.48-3.96 out; low end shown.' }),
    M('deepseek', 'v4.1-flash', 'DeepSeek V4.1 Flash (peak)', 0.3, 1.2, 0.006, { notes: 'Off-peak is half price (0.15 / 0.60).' }),
    M('cohere', 'command-a', 'Cohere Command A / R+', 2.5, 10, null),
    M('cohere', 'command-r', 'Cohere Command R', 0.15, 0.6, null),
    M('cohere', 'command-r7b', 'Cohere Command R7B', 0.0375, 0.15, null),
    M('together', 'llama-3.3-70b', 'Together: Llama 3.3 70B', 0.88, 0.88, null, B),
    M('together', 'llama-3.1-8b', 'Together: Llama 3.1 8B Turbo', 0.18, 0.18, null, B),
    M('groq', 'llama-3.3-70b', 'Groq: Llama 3.3 70B', 0.59, 0.79, null, { batch: 0.5, notes: 'Public page may redirect to sales; verify.' }),
    M('groq', 'llama-3.1-8b', 'Groq: Llama 3.1 8B', 0.05, 0.08, null, B),
    M('fireworks', 'llama-3.1-8b', 'Fireworks: Llama 3.1 8B', 0.2, 0.2, null),
    M('fireworks', 'llama-3.3-70b', 'Fireworks: Llama 3.1/3.3 70B', 0.9, 0.9, null),
    M('fireworks', 'llama-3.1-405b', 'Fireworks: Llama 3.1 405B', 3, 3, null),
    M('bedrock', 'llama-3.1-8b', 'Bedrock: Llama 3.1 8B', 0.08, 0.32, null),
    M('bedrock', 'llama-3.1-70b', 'Bedrock: Llama 3.1 70B', 0.55, 2.2, null),
    M('bedrock', 'llama-3.1-405b', 'Bedrock: Llama 3.1 405B', 2.5, 10, null),
    M('bedrock', 'llama-4-maverick', 'Bedrock: Llama 4 Maverick', 0.24, 0.97, null),
    M('azure', 'llama-3.3-70b', 'Azure: Llama 3.3 70B (global)', 0.71, 0.71, null)
  ];
  var subscriptions = [
    ['openai', 'ChatGPT Plus', 20], ['openai', 'ChatGPT Pro (low)', 100], ['openai', 'ChatGPT Pro (mid)', 200], ['openai', 'ChatGPT Pro (high)', 500],
    ['anthropic', 'Claude Pro', 20], ['anthropic', 'Claude Max (5x)', 100], ['anthropic', 'Claude Max (20x)', 200],
    ['google', 'Google AI Pro', 19.99], ['google', 'Google AI Ultra (low)', 99.99], ['google', 'Google AI Ultra (high)', 199.99],
    ['xai', 'X/Grok Plus', 8], ['xai', 'X/Grok Premium', 30], ['xai', 'X/Grok Super', 100], ['xai', 'X/Grok Ultra', 200],
    ['perplexity', 'Perplexity Pro', 20], ['perplexity', 'Perplexity Max', 200],
    ['microsoft', 'Microsoft 365 Premium (Copilot)', 19.99], ['microsoft', 'Microsoft 365 Copilot (business, per user)', 30],
    ['cursor', 'Cursor Hobby', 0], ['cursor', 'Cursor Plus', 8], ['cursor', 'Cursor Premium', 30], ['cursor', 'Cursor Super', 100], ['cursor', 'Cursor Ultra', 200]
  ].map(function (s) {
    return { id: s[0] + '/' + s[1].toLowerCase().replace(/[^a-z0-9]+/g, '-'), provider: s[0], name: s[1], monthlyUsd: s[2], verified: false,
      usageNotes: 'Usage limits are soft and not published as token counts.' };
  });
  return {
    asOf: '2026-12-30', currency: 'USD', verified: false,
    note: 'Draft prices from third-party aggregators. Verify against each source page before relying on them. OpenRouter passes host prices through and Vertex AI mirrors Gemini API prices, so use a custom row for those.',
    models: models, subscriptions: subscriptions
  };
}));
