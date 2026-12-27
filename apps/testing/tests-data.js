/* ==========================================================================
   apps/testing/tests-data.js
   Combined catalog exposing 30 client-side tests (6 per area):
   - Mathematics, Artificial Intelligence, IT Concepts (tests-data-knowledge.js)
   - Psychological Screeners & Memory Tests (tests-data-mind.js)
   Zero external dependencies. UMD: window.TestingCatalog / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TestingCatalog = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const AREA_IDS = Object.freeze(['mathematics', 'ai', 'it', 'psychology', 'memory']);

  const AREAS = Object.freeze({
    mathematics: {
      id: 'mathematics',
      name: 'Mathematics',
      shortName: 'Math',
      kind: 'knowledge',
      accentVar: '--test-mathematics',
      description: 'Algebra, linear systems, calculus, probability, discrete logic, number theory, geometry, and transforms.'
    },
    ai: {
      id: 'ai',
      name: 'Artificial Intelligence',
      shortName: 'AI',
      kind: 'knowledge',
      accentVar: '--test-ai',
      description: 'ML fundamentals, transformers, LLMs/RAG/agents, safety & evals, computer vision, and reinforcement learning.'
    },
    it: {
      id: 'it',
      name: 'IT Concepts',
      shortName: 'IT',
      kind: 'knowledge',
      accentVar: '--test-it',
      description: 'Networking, Linux, cybersecurity/IAM, cloud/DevOps, databases/SQL, and distributed web APIs.'
    },
    psychology: {
      id: 'psychology',
      name: 'Psychological Screeners',
      shortName: 'Psychology',
      kind: 'psychology',
      accentVar: '--test-psychology',
      description: 'Educational, non-diagnostic self-assessments covering mood, anxiety, ADHD, OCD/burnout, sleep, and trauma stress.'
    },
    memory: {
      id: 'memory',
      name: 'Memory Tests',
      shortName: 'Memory',
      kind: 'memory',
      accentVar: '--test-memory',
      description: 'Randomized digit span, reverse span, spatial matrix, word recall, pair matching, and serial order exercises.'
    }
  });

  function loadKnowledge() {
    if (root && root.TestingCatalogKnowledge) return root.TestingCatalogKnowledge;
    if (typeof require === 'function') return require('./tests-data-knowledge.js');
    return { KNOWLEDGE_TESTS: [] };
  }

  function loadMind() {
    if (root && root.TestingCatalogMind) return root.TestingCatalogMind;
    if (typeof require === 'function') return require('./tests-data-mind.js');
    return { PSYCH_DISCLAIMER: '', MIND_TESTS: [] };
  }

  const k = loadKnowledge();
  const m = loadMind();
  const TESTS = Object.freeze([].concat(k.KNOWLEDGE_TESTS || [], m.MIND_TESTS || []));

  return Object.freeze({
    AREA_IDS,
    AREAS,
    PSYCH_DISCLAIMER: m.PSYCH_DISCLAIMER || '',
    TESTS
  });
});
