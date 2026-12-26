'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const AI = require('../builtin-ai-adapter.js');

test('probeStatus reports unavailable cleanly when Chrome Built-in AI is absent', async () => {
  const status = await AI.probeStatus({});
  assert.equal(status.available, false);
  assert.equal(status.languageModel, 'unavailable');
  assert.equal(status.summarizer, 'unavailable');
  assert.match(status.badgeText, /Unavailable/);
});

test('probeStatus handles available, downloadable, and throwing API states', async () => {
  const avail = await AI.probeStatus({
    LanguageModel: { availability: async () => 'available' },
    Summarizer: { availability: async () => 'downloadable' }
  });
  assert.equal(avail.available, true);
  assert.equal(avail.languageModel, 'available');
  assert.equal(avail.summarizer, 'downloadable');

  const legacy = await AI.probeStatus({
    ai: { languageModel: { capabilities: async () => ({ available: 'after-download' }) } }
  });
  assert.equal(legacy.downloadable, true);
  assert.equal(legacy.languageModel, 'downloadable');

  const throwing = await AI.probeStatus({
    LanguageModel: { availability: async () => { throw new Error('boom'); } }
  });
  assert.equal(throwing.available, false);
  assert.equal(throwing.languageModel, 'unavailable');
});

test('critique, condense, and draftStarter fall back deterministically without throwing', async () => {
  const crit = await AI.critique('# Test\n\nHandle things appropriately.', 'agents', { env: {} });
  assert.equal(crit.source, 'rule-based');
  assert.match(crit.text, /Quality Score/);

  const cond = await AI.condense('# Title\n\n\n\nLine 1.\n\n\nLine 2.', 'agents', { env: {} });
  assert.equal(cond.source, 'rule-based');
  assert.ok(cond.condensed.includes('Line 1.'));

  const draft = await AI.draftStarter('Security checklist', 'skill', { env: {} });
  assert.equal(draft.source, 'rule-based');
  assert.match(draft.text, /^---\nname: security-checklist/);
});

test('critique uses on-device LanguageModel when available and destroys session', async () => {
  let destroyed = false;
  const env = {
    LanguageModel: {
      availability: async () => 'available',
      create: async () => ({
        prompt: async () => 'Looks crisp and concise.',
        destroy: () => { destroyed = true; }
      })
    }
  };
  const res = await AI.critique('# AGENTS.md', 'agents', { env });
  assert.equal(res.source, 'builtin-ai');
  assert.equal(res.text, 'Looks crisp and concise.');
  assert.equal(destroyed, true);
});
