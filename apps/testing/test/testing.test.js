'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Catalog = require('../tests-data.js');
const Engine = require('../testing-engine.js');
const CarnSiAppAdapters = require('../../system/ai/app-adapters.js');

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function makeSeededRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('catalog exposes 5 areas and 30 valid built-in tests (6 per area) with study guides and per-option explanations', () => {
  assert.deepEqual(Array.from(Catalog.AREA_IDS), ['mathematics', 'ai', 'it', 'psychology', 'memory']);
  assert.equal(Catalog.TESTS.length, 30);

  const ids = new Set();
  const counts = { mathematics: 0, ai: 0, it: 0, psychology: 0, memory: 0 };

  for (const t of Catalog.TESTS) {
    assert.ok(t.id && !ids.has(t.id), `Duplicate or missing test id: ${t.id}`);
    ids.add(t.id);
    assert.ok(Engine.isValidArea(t.area), `Invalid area on ${t.id}: ${t.area}`);
    counts[t.area]++;
    assert.ok(t.title && t.summary && t.difficulty);

    // Rich Study Guide required on all 30 tests
    assert.ok(t.studyGuide && t.studyGuide.overview, `Missing studyGuide overview on ${t.id}`);
    assert.ok(Array.isArray(t.studyGuide.keyConcepts) && t.studyGuide.keyConcepts.length >= 3, `Expected >=3 keyConcepts on ${t.id}`);
    assert.ok(Array.isArray(t.studyGuide.workedExamples) && t.studyGuide.workedExamples.length >= 2, `Expected >=2 workedExamples on ${t.id}`);
    assert.ok(Array.isArray(t.studyGuide.commonPitfalls) && t.studyGuide.commonPitfalls.length >= 2, `Expected >=2 commonPitfalls on ${t.id}`);

    if (t.kind === 'knowledge') {
      assert.equal(t.questionsPerAttempt, 6, `Expected questionsPerAttempt=6 on ${t.id}`);
      assert.ok(Array.isArray(t.questions) && t.questions.length === 8, `Expected 8-question bank on ${t.id}`);
      for (const q of t.questions) {
        assert.ok(q.id && q.prompt && q.explanation);
        if (q.type === 'choice') {
          assert.ok(Array.isArray(q.options) && q.options.length >= 2);
          assert.ok(Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length);
          assert.ok(Array.isArray(q.optionExplanations) && q.optionExplanations.length === q.options.length, `optionExplanations mismatch on ${t.id}.${q.id}`);
          for (const oe of q.optionExplanations) assert.ok(oe && oe.length > 5);
        } else if (q.type === 'input') {
          assert.equal(typeof q.numericAnswer, 'number');
          assert.ok(q.commonMistake && q.commonMistake.length > 5, `Missing commonMistake on ${t.id}.${q.id}`);
        } else {
          assert.fail(`Unexpected question type: ${q.type}`);
        }
      }
    } else if (t.kind === 'psychology') {
      assert.ok(t.disclaimer && /not a medical diagnosis/i.test(t.disclaimer), `Missing disclaimer on ${t.id}`);
      assert.ok(t.disclaimer.includes('988'), `Missing crisis resource note on ${t.id}`);
      assert.ok(Array.isArray(t.scale) && t.scale.length >= 4);
      assert.ok(Array.isArray(t.items) && t.items.length >= 7);
      assert.ok(Array.isArray(t.bands) && t.bands.length >= 4);
    } else if (t.kind === 'memory') {
      assert.ok(['digit-span', 'reverse-digit-span', 'pattern-grid', 'word-recall', 'pair-match', 'sequence-order'].includes(t.memoryMode));
      assert.ok(t.config && typeof t.config === 'object');
    } else {
      assert.fail(`Unknown kind on ${t.id}: ${t.kind}`);
    }
  }

  assert.deepEqual(counts, { mathematics: 6, ai: 6, it: 6, psychology: 6, memory: 6 });
});

test('prepareKnowledgeAttempt randomizes questions and options while preserving aligned explanations and grading', () => {
  const mathTest = Engine.getTestById(Catalog.TESTS, 'math-algebra-linear');
  const attemptA = Engine.prepareKnowledgeAttempt(mathTest, makeSeededRng(42));
  const attemptB = Engine.prepareKnowledgeAttempt(mathTest, makeSeededRng(99));

  assert.equal(attemptA.questions.length, 6);
  assert.equal(attemptB.questions.length, 6);

  // Different seeds yield different order or selection
  const idsA = attemptA.questions.map((q) => q.id).join(',');
  const idsB = attemptB.questions.map((q) => q.id).join(',');
  assert.notEqual(idsA, idsB);

  // Verify every shuffled choice question keeps its correct explanation aligned
  for (const q of attemptA.questions) {
    if (q.type === 'choice') {
      assert.match(q.optionExplanations[q.correctIndex], /^Correct:/);
      for (let i = 0; i < q.options.length; i++) {
        if (i !== q.correctIndex) {
          assert.match(q.optionExplanations[i], /^Incorrect:/);
        }
      }
    }
  }

  // Grading against the randomized attempt yields 100% and full optionBreakdowns
  const perfect = {};
  for (const q of attemptA.questions) {
    perfect[q.id] = q.type === 'choice' ? q.correctIndex : String(q.numericAnswer);
  }
  const graded = Engine.gradeKnowledgeTest(mathTest, perfect, attemptA.questions);
  assert.equal(graded.scorePct, 100);
  assert.equal(graded.details.length, 6);
  for (const det of graded.details) {
    if (det.type === 'choice') {
      assert.equal(det.optionBreakdowns.length, 4);
      assert.equal(det.optionBreakdowns.filter((o) => o.isCorrect).length, 1);
      assert.equal(det.optionBreakdowns.filter((o) => o.isSelected).length, 1);
    } else {
      assert.ok(det.expectedAnswer && det.explanation && det.commonMistake);
    }
  }
});

test('gradeKnowledgeTest passes correct answers and fails wrong answers for all 18 knowledge tests', () => {
  const knowledgeTests = Catalog.TESTS.filter((t) => t.kind === 'knowledge');
  assert.equal(knowledgeTests.length, 18);

  for (const t of knowledgeTests) {
    const perfect = {};
    const wrong = {};
    for (const q of t.questions) {
      if (q.type === 'choice') {
        perfect[q.id] = q.correctIndex;
        wrong[q.id] = (q.correctIndex + 1) % q.options.length;
      } else {
        perfect[q.id] = String(q.numericAnswer);
        wrong[q.id] = String(q.numericAnswer + 999);
      }
    }

    const okRes = Engine.gradeKnowledgeTest(t, perfect);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.scorePct, 100, `Expected 100% on ${t.id}`);
    assert.equal(okRes.letterGrade, 'A');
    assert.equal(okRes.passed, true);

    const badRes = Engine.gradeKnowledgeTest(t, wrong);
    assert.equal(badRes.ok, true);
    assert.equal(badRes.scorePct, 0, `Expected 0% on ${t.id}`);
    assert.equal(badRes.letterGrade, 'F');
    assert.equal(badRes.passed, false);
  }
});

test('preparePsychologyAttempt shuffles items and scorePsychologyTest validates all 6 screeners', () => {
  const psychTests = Catalog.TESTS.filter((t) => t.kind === 'psychology');
  assert.equal(psychTests.length, 6);

  for (const t of psychTests) {
    const prep = Engine.preparePsychologyAttempt(t, makeSeededRng(123));
    assert.equal(prep.items.length, t.items.length);

    const minVal = Math.min(...t.scale.map((s) => s.value));
    const maxVal = Math.max(...t.scale.map((s) => s.value));

    assert.equal(Engine.scorePsychologyTest(t, { [t.items[0].id]: minVal }).ok, false);

    const invalid = {};
    for (const item of t.items) invalid[item.id] = maxVal + 5;
    assert.equal(Engine.scorePsychologyTest(t, invalid).ok, false);

    const zeros = {};
    const maxes = {};
    for (const item of t.items) {
      zeros[item.id] = minVal;
      maxes[item.id] = maxVal;
    }

    const lowRes = Engine.scorePsychologyTest(t, zeros);
    assert.equal(lowRes.ok, true);
    assert.equal(lowRes.totalScore, 0);
    assert.equal(lowRes.band.label, t.bands[0].label);

    const highRes = Engine.scorePsychologyTest(t, maxes);
    assert.equal(highRes.ok, true);
    assert.equal(highRes.totalScore, t.items.length * maxVal);
    assert.equal(highRes.band.label, t.bands[t.bands.length - 1].label);
  }
});

test('prepareMemoryAttempt and scoreMemoryResult work for all 6 memory modes with answerExplanations', () => {
  const byId = (id) => Engine.getTestById(Catalog.TESTS, id);

  const digitRes = Engine.scoreMemoryResult(byId('mem-digit-span'), {
    roundsPassed: 5, totalRounds: 5, digitsCorrect: 30, totalDigits: 30,
    rounds: [{ shown: '1234', expected: '1234', given: '1234', matched: 4, exact: true }]
  });
  assert.equal(digitRes.scorePct, 100);
  assert.ok(digitRes.answerExplanations.length >= 1);

  const revRes = Engine.scoreMemoryResult(byId('mem-reverse-digit-span'), {
    roundsPassed: 4, totalRounds: 5, digitsCorrect: 22, totalDigits: 25,
    rounds: [{ shown: '492', expected: '294', given: '294', matched: 3, exact: true }]
  });
  assert.equal(revRes.ok, true);
  assert.ok(revRes.scorePct >= 80);
  assert.ok(revRes.answerExplanations[0].expected.includes('294'));

  const patRes = Engine.scoreMemoryResult(byId('mem-pattern-grid'), {
    correctTiles: 25, totalTiles: 25, wrongClicks: 2,
    rounds: [{ needed: 3, hits: 3, wrong: 0, targetLabels: ['R1C1', 'R2C2', 'R3C3'] }]
  });
  assert.equal(patRes.scorePct, 92);
  assert.ok(patRes.answerExplanations.length >= 1);

  const wordPrep = Engine.prepareMemoryAttempt(byId('mem-word-recall'), makeSeededRng(7));
  assert.equal(wordPrep.studyWords.length, 10);
  assert.equal(wordPrep.recognitionOptions.length, 12);
  assert.equal(wordPrep.targetsInRecognition.length, 9);
  const wordRes = Engine.scoreMemoryResult(byId('mem-word-recall'), {
    hits: 9, totalTargets: 9, falseAlarms: 0, usedFreeRecall: false,
    wordDetails: wordPrep.recognitionOptions.map((w) => ({
      word: w, isTarget: wordPrep.targetsInRecognition.includes(w), selected: wordPrep.targetsInRecognition.includes(w)
    }))
  });
  assert.equal(wordRes.scorePct, 100);
  assert.equal(wordRes.answerExplanations.length, 12);

  const pairPrep = Engine.prepareMemoryAttempt(byId('mem-pair-match'), makeSeededRng(11));
  assert.equal(pairPrep.pairs.length, 8);
  assert.equal(pairPrep.deck.length, 16);
  const pairRes = Engine.scoreMemoryResult(byId('mem-pair-match'), {
    optimalMoves: 8, moves: 13, pairsMatched: 8, totalPairs: 8,
    pairsFound: [{ symbol: '☀', label: 'Sun', moveNumber: 1 }]
  });
  assert.equal(pairRes.scorePct, 80);
  assert.ok(pairRes.answerExplanations.length >= 2);

  const seqPrep = Engine.prepareMemoryAttempt(byId('mem-sequence-order'), makeSeededRng(19));
  assert.equal(seqPrep.rounds.length, 5);
  assert.equal(seqPrep.rounds[0].sequence.length, 4);
  const seqRes = Engine.scoreMemoryResult(byId('mem-sequence-order'), {
    roundsPassed: 5, totalRounds: 5, positionsCorrect: 26, totalPositions: 26,
    rounds: [{ expected: seqPrep.rounds[0].sequence, given: seqPrep.rounds[0].sequence, matched: 4, exact: true }]
  });
  assert.equal(seqRes.scorePct, 100);
  assert.ok(seqRes.answerExplanations.length >= 1);
});

test('getGradingSummary computes completion % across 30 total tests and per-area summaries', () => {
  const empty = Engine.getGradingSummary(Catalog.TESTS, {});
  assert.equal(empty.totalTests, 30);
  assert.equal(empty.completedTests, 0);
  assert.equal(empty.completionPct, 0);
  assert.equal(empty.completionGrade, '—');

  let results = {};
  results = Engine.recordResult(results, 'math-algebra-linear', { status: 'completed', completed: true, scorePct: 100 });
  results = Engine.recordResult(results, 'ai-ml-fundamentals', { status: 'completed', completed: true, scorePct: 80 });
  results = Engine.recordResult(results, 'psych-anxiety-screen', { status: 'completed', completed: true, scorePct: 24 });
  results = Engine.recordResult(results, 'mem-digit-span', { status: 'completed', completed: true, scorePct: 90 });
  results = Engine.recordResult(results, 'mem-reverse-digit-span', { status: 'completed', completed: true, scorePct: 86 });
  results = Engine.recordResult(results, 'it-networking-dns', { status: 'completed', completed: true, scorePct: 94 });

  const sum = Engine.getGradingSummary(Catalog.TESTS, results);
  assert.equal(sum.completedTests, 6);
  assert.equal(sum.completionPct, 20); // 6 / 30
  assert.equal(sum.scoredCompletedCount, 5);
  assert.equal(sum.averageScorePct, 90); // (100+80+90+86+94)/5
  assert.equal(sum.averageLetterGrade, 'A');
  assert.equal(sum.psychologyCompletedCount, 1);

  const mathArea = sum.areas.find((a) => a.id === 'mathematics');
  assert.equal(mathArea.totalTests, 6);
  assert.equal(mathArea.completedTests, 1);
  assert.equal(mathArea.completionPct, 17);
});

test('persistence and JSON import/export round-trip cleanly', () => {
  const storage = makeMemoryStorage();
  const results = Engine.recordResult({}, 'math-algebra-linear', { status: 'completed', completed: true, scorePct: 83 });
  assert.equal(Engine.saveResults(results, storage), true);
  assert.equal(Engine.loadResults(storage)['math-algebra-linear'].scorePct, 83);

  const imported = Engine.importResultsJson(Engine.exportResultsJson(results));
  assert.equal(imported.ok, true);
  assert.equal(imported.results['math-algebra-linear'].scorePct, 83);

  assert.equal(Engine.importResultsJson('not-json').ok, false);
  Engine.clearResults(storage);
  assert.deepEqual(Engine.loadResults(storage), {});
});

test('CarnSiAppAdapters testing adapter works with 30 tests', async () => {
  const def = CarnSiAppAdapters.getAdapterDefinition('testing', {});
  assert.ok(def);
  const areasRes = await def.actions.listAreas.handler({});
  assert.equal(areasRes.areas.length, 5);

  const mathList = await def.actions.listTests.handler({ area: 'mathematics' });
  assert.equal(mathList.total, 6);

  const summaryRes = await def.actions.getGradeSummary.handler({});
  assert.equal(summaryRes.totalTests, 30);
});

test('importResultsJson strips prototype keys and malformed null detail entries', () => {
  const payload = '{"type":"carnsi-testing-results","results":{"__proto__":{"completed":true},"constructor":{"completed":true},"math-algebra-linear":{"completed":true,"details":[null,{"id":"q1","correct":true},"bad"]}}}';
  const res = Engine.importResultsJson(payload);
  assert.equal(res.ok, true);
  assert.equal(Object.getPrototypeOf(res.results), null);
  assert.equal(Object.prototype.hasOwnProperty.call(res.results, 'constructor'), false);
  assert.deepEqual(res.results['math-algebra-linear'].details, [{ id: 'q1', correct: true }]);
});
