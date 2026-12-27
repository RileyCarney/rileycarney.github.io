'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Curriculum = require('../curriculum-data.js');
const Engine = require('../education-engine.js');
const CarnSiAI = require('../../system/ai/ai-bridge.js');
const CarnSiAppAdapters = require('../../system/ai/app-adapters.js');

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

test('curriculum exposes strictly the 5 required subjects with subcategories', () => {
  assert.deepEqual(Array.from(Curriculum.SUBJECT_IDS), ['it', 'programming', 'mathematics', 'design', 'social-media']);
  assert.equal(Engine.isValidSubject('it'), true);
  assert.equal(Engine.isValidSubject('programming'), true);
  assert.equal(Engine.isValidSubject('mathematics'), true);
  assert.equal(Engine.isValidSubject('design'), true);
  assert.equal(Engine.isValidSubject('social-media'), true);
  assert.equal(Engine.isValidSubject('history'), false);
  assert.equal(Engine.isValidSubject('biology'), false);

  for (const id of Curriculum.SUBJECT_IDS) {
    const subj = Curriculum.SUBJECTS[id];
    assert.ok(subj, `Missing subject metadata for ${id}`);
    assert.ok(Array.isArray(subj.subcategories) && subj.subcategories.length >= 4, `Expected >=4 subcategories for ${id}`);
  }
});

test('all 20 built-in lessons have unique IDs, valid subjects, Human Guide, and AI Playbook', () => {
  assert.equal(Curriculum.LESSONS.length, 20);
  const ids = new Set();
  const counts = { it: 0, programming: 0, mathematics: 0, design: 0, 'social-media': 0 };

  for (const lesson of Curriculum.LESSONS) {
    assert.ok(lesson.id && !ids.has(lesson.id), `Duplicate or empty lesson id: ${lesson.id}`);
    ids.add(lesson.id);
    assert.ok(Engine.isValidSubject(lesson.subject), `Invalid subject on ${lesson.id}: ${lesson.subject}`);
    counts[lesson.subject]++;

    assert.ok(lesson.title && lesson.title.length >= 5);
    assert.ok(lesson.subcategory);
    assert.ok(['Beginner', 'Intermediate', 'Advanced'].includes(lesson.difficulty));
    assert.ok(lesson.summary);

    // Human Guide completeness
    assert.ok(lesson.humanGuide && lesson.humanGuide.context);
    assert.ok(Array.isArray(lesson.humanGuide.steps) && lesson.humanGuide.steps.length >= 4);
    for (const st of lesson.humanGuide.steps) {
      assert.ok(st.id && st.title && st.instruction);
    }
    assert.ok(lesson.humanGuide.practice && lesson.humanGuide.practice.prompt);

    // AI Playbook completeness
    const ai = lesson.aiPlaybook;
    assert.ok(ai && ai.role && ai.objective);
    assert.ok(Array.isArray(ai.inputs) && ai.inputs.length >= 1);
    assert.ok(Array.isArray(ai.outputs) && ai.outputs.length >= 1);
    assert.ok(Array.isArray(ai.procedure) && ai.procedure.length >= 4);
    assert.ok(Array.isArray(ai.guardrails) && ai.guardrails.length >= 2);
    assert.ok(Array.isArray(ai.antiPatterns) && ai.antiPatterns.length >= 2);
    assert.ok(ai.fewShotExample && ai.fewShotExample.input && ai.fewShotExample.output);
    assert.ok(Array.isArray(ai.evaluationRubric) && ai.evaluationRubric.length >= 3);
  }

  assert.deepEqual(counts, { it: 4, programming: 4, mathematics: 4, design: 4, 'social-media': 4 });
});

test('filterLessons filters by subject, subcategory, difficulty, and query', () => {
  const itOnly = Engine.filterLessons(Curriculum.LESSONS, { subject: 'it' });
  assert.equal(itOnly.length, 4);
  assert.ok(itOnly.every((l) => l.subject === 'it'));

  const dnsOnly = Engine.filterLessons(Curriculum.LESSONS, { subject: 'it', subcategory: 'Networking & DNS' });
  assert.equal(dnsOnly.length, 1);
  assert.equal(dnsOnly[0].id, 'it-dns-tls-triage');

  const beginners = Engine.filterLessons(Curriculum.LESSONS, { difficulty: 'Beginner' });
  assert.ok(beginners.length >= 4);
  assert.ok(beginners.every((l) => l.difficulty === 'Beginner'));

  const eigenSearch = Engine.filterLessons(Curriculum.LESSONS, { query: 'eigenvalue' });
  assert.equal(eigenSearch.length, 1);
  assert.equal(eigenSearch[0].id, 'math-matrix-eigenvalues');

  const none = Engine.filterLessons(Curriculum.LESSONS, { subject: 'history' });
  assert.equal(none.length, 0);

  const socialOnly = Engine.filterLessons(Curriculum.LESSONS, { subject: 'social-media' });
  assert.equal(socialOnly.length, 4);
  assert.ok(socialOnly.every((l) => l.subject === 'social-media'));
  const utmSearch = Engine.filterLessons(Curriculum.LESSONS, { subject: 'social-media', query: 'utm' });
  assert.equal(utmSearch.length, 1);
  assert.equal(utmSearch[0].id, 'social-utm-analytics-audit');
});

test('verifyPractice passes valid answers and rejects invalid answers for all 20 lessons', () => {
  for (const lesson of Curriculum.LESSONS) {
    const p = lesson.humanGuide.practice;
    if (p.type === 'choice') {
      const okRes = Engine.verifyPractice(lesson, p.correctIndex);
      assert.equal(okRes.ok, true);
      assert.equal(okRes.correct, true, `Expected correctIndex to pass for ${lesson.id}`);

      const wrongIdx = (p.correctIndex + 1) % p.options.length;
      const badRes = Engine.verifyPractice(lesson, wrongIdx);
      assert.equal(badRes.ok, true);
      assert.equal(badRes.correct, false, `Expected wrong choice to fail for ${lesson.id}`);
    } else if (p.type === 'input') {
      const okRes = Engine.verifyPractice(lesson, String(p.numericAnswer));
      assert.equal(okRes.ok, true);
      assert.equal(okRes.correct, true, `Expected numeric answer to pass for ${lesson.id}`);

      const badRes = Engine.verifyPractice(lesson, 'definitely-wrong-answer-999999');
      assert.equal(badRes.ok, true);
      assert.equal(badRes.correct, false, `Expected bogus input to fail for ${lesson.id}`);
    }
  }
});

test('AI playbook exporters produce complete SKILL.md, JSON, system prompt, and WebMCP outputs', () => {
  const lesson = Engine.getLessonById(Curriculum.LESSONS, 'prog-binary-search-invariants');
  assert.ok(lesson);

  const md = Engine.toSkillMarkdown(lesson);
  assert.match(md, /^---\nname: prog-binary-search-invariants/m);
  assert.match(md, /subject: programming/);
  assert.match(md, /audience: human\+ai/);
  assert.match(md, /## Agent Execution Procedure/);
  assert.match(md, /## Guardrails/);
  assert.match(md, /## Evaluation Rubric/);

  const json = JSON.parse(Engine.toAiPlaybookJson(lesson));
  assert.equal(json.schemaVersion, '1.0.0');
  assert.equal(json.id, 'prog-binary-search-invariants');
  assert.equal(json.subject, 'programming');
  assert.ok(json.aiPlaybook.procedure.length >= 4);

  const sysPrompt = Engine.toSystemPrompt(lesson);
  assert.ok(sysPrompt.includes(lesson.aiPlaybook.role));
  assert.ok(sysPrompt.includes('Mandatory guardrails:'));

  const webmcp = Engine.toWebMcpSnippet(lesson);
  assert.ok(webmcp.includes('window.CarnSiAI.call'));
  assert.ok(webmcp.includes('window.CarnSiHubAI.call'));
  assert.ok(webmcp.includes('prog-binary-search-invariants'));
});

test('validateLessonDraft strictly restricts subjects and normalizeLesson builds complete dual-audience object', () => {
  const badSubject = Engine.validateLessonDraft({
    title: 'Ancient Rome Timeline',
    subject: 'history',
    steps: [{ title: 'Read chapter', instruction: 'Take notes' }]
  });
  assert.equal(badSubject.valid, false);
  assert.ok(badSubject.errors.some((e) => /IT|Programming|Mathematics|Design|Social Media/.test(e)));

  const missingSteps = Engine.validateLessonDraft({
    title: 'Valid IT Task',
    subject: 'it',
    steps: []
  });
  assert.equal(missingSteps.valid, false);

  const good = Engine.normalizeLesson({
    title: 'Rotate TLS Keys Safely',
    subject: 'it',
    subcategory: 'Security & IAM',
    summary: 'Zero-downtime certificate rotation.',
    steps: [
      { title: 'Generate CSR', instruction: 'Create a new key and CSR.' },
      { title: 'Stage fullchain', instruction: 'Deploy alongside active cert.' }
    ]
  });
  assert.equal(good.subject, 'it');
  assert.equal(good.custom, true);
  assert.equal(good.humanGuide.steps.length, 2);
  assert.equal(good.aiPlaybook.procedure.length, 2);
});

test('progress and custom lesson stores persist, update, and round-trip JSON', () => {
  const storage = makeMemoryStorage();
  const prog = Engine.createProgressStore(storage);
  const custom = Engine.createCustomLessonStore(storage);

  const lesson = Curriculum.LESSONS[0];
  for (const st of lesson.humanGuide.steps) {
    prog.toggleStep(lesson.id, st.id);
  }
  assert.equal(Engine.isLessonComplete(lesson, prog.getProgress()), false);

  prog.markPracticePassed(lesson.id);
  assert.equal(Engine.isLessonComplete(lesson, prog.getProgress()), true);

  const exportedProg = prog.exportJson();
  prog.resetAll();
  assert.equal(Engine.isLessonComplete(lesson, prog.getProgress()), false);
  prog.importJson(exportedProg);
  assert.equal(Engine.isLessonComplete(lesson, prog.getProgress()), true);

  const saved = custom.save({
    title: 'Design Accessible Focus Ring',
    subject: 'design',
    steps: [{ title: 'Set outline', instruction: 'Use >= 3:1 outline on :focus-visible.' }]
  });
  assert.equal(custom.list().length, 1);

  const exportedCustom = custom.exportJson();
  custom.remove(saved.id);
  assert.equal(custom.list().length, 0);

  const imp = custom.importJson(exportedCustom);
  assert.equal(imp.imported, 1);
  assert.equal(custom.list().length, 1);
});

test('CarnSiAppAdapters education adapter registers and executes all 6 read-only actions', async () => {
  const def = CarnSiAppAdapters.getAdapterDefinition('education', {});
  assert.ok(def);
  assert.equal(def.slug, 'education');
  assert.equal(def.protected, false);

  CarnSiAI.reset();
  const desc = CarnSiAI.registerApp(Object.assign({}, def, { relayToRi: false, mountUI: false }));
  assert.equal(desc.actions.length, 6);

  const subjRes = await CarnSiAI.call('listSubjects', {});
  assert.equal(subjRes.ok, true);
  assert.equal(subjRes.data.subjects.length, 5);

  const listRes = await CarnSiAI.call('listLessons', { subject: 'mathematics' });
  assert.equal(listRes.ok, true);
  assert.equal(listRes.data.total, 4);

  const socialRes = await CarnSiAI.call('listLessons', { subject: 'social-media' });
  assert.equal(socialRes.ok, true);
  assert.equal(socialRes.data.total, 4);

  const getRes = await CarnSiAI.call('getLesson', { id: 'design-wcag-contrast-audit' });
  assert.equal(getRes.ok, true);
  assert.equal(getRes.data.lesson.subject, 'design');

  const expRes = await CarnSiAI.call('exportSkillMd', { id: 'it-dns-tls-triage', format: 'skill_md' });
  assert.equal(expRes.ok, true);
  assert.match(expRes.data.content, /name: it-dns-tls-triage/);

  const pracRes = await CarnSiAI.call('verifyPractice', { id: 'math-bayes-posterior', answer: '16.7' });
  assert.equal(pracRes.ok, true);
  assert.equal(pracRes.data.correct, true);

  const progRes = await CarnSiAI.call('getProgress', {});
  assert.equal(progRes.ok, true);
  assert.equal(progRes.data.totalLessons, 20);

  CarnSiAI.reset();
});

test('custom lesson sanitizer strips ReDoS acceptedPatterns and progress import skips prototype keys', () => {
  const norm = Engine.normalizeLesson({
    title: 'Safe Pattern Check',
    subject: 'programming',
    steps: [{ title: 'Step 1', instruction: 'Test' }],
    practice: {
      type: 'input',
      acceptedPatterns: ['(a+)+$', 'a**', '^ok$']
    }
  });
  assert.deepEqual(norm.humanGuide.practice.acceptedPatterns, ['^ok$']);

  const storage = makeMemoryStorage();
  const prog = Engine.createProgressStore(storage);
  const imported = prog.importJson('{"progress":{"__proto__":{"completed":true},"constructor":{"completed":true},"safe-id":{"completed":true,"checkedSteps":{"__proto__":true,"s1":true}}}}');
  assert.equal(Object.getPrototypeOf(imported), null);
  assert.equal(imported['safe-id'].completed, true);
  assert.equal(Object.getPrototypeOf(imported['safe-id'].checkedSteps), null);
  assert.equal(imported['safe-id'].checkedSteps.s1, true);
  assert.equal(Object.prototype.hasOwnProperty.call(imported, 'constructor'), false);
});
