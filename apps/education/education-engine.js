/* ==========================================================================
   apps/education/education-engine.js
   Pure client-side engine for filtering, verifying practice exercises,
   exporting AI-ready playbooks (SKILL.md, JSON, System Prompt, WebMCP),
   authoring custom tasks, and persisting progress in localStorage.
   Zero external dependencies. UMD: window.EducationEngine / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.EducationEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const PROGRESS_STORAGE_KEY = 'rc_education_progress_v1';
  const CUSTOM_STORAGE_KEY = 'rc_education_custom_v1';
  const ALLOWED_SUBJECTS = Object.freeze(['it', 'programming', 'mathematics', 'design', 'social-media']);
  const ALLOWED_SUBJECT_SET = new Set(ALLOWED_SUBJECTS);
  const ALLOWED_DIFFICULTIES = new Set(['Beginner', 'Intermediate', 'Advanced']);
  const UNSAFE_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const MAX_ACCEPTED_PATTERNS = 10;
  const MAX_PATTERN_LENGTH = 200;

  function isSafeRegexPattern(pattern) {
    if (typeof pattern !== 'string') return false;
    const p = pattern.trim();
    if (!p || p.length > MAX_PATTERN_LENGTH) return false;
    // Reject obvious catastrophic-backtracking constructs (nested quantifiers / quantified groups containing quantifiers)
    if (/\([^)]*[+*?{][^)]*\)\s*[+*?{]/.test(p)) return false;
    if (/([+*?]|\{\d+,?\d*\})\s*([+*?]|\{\d+,?\d*\})/.test(p)) return false;
    try {
      // eslint-disable-next-line no-new
      new RegExp(p, 'i');
      return true;
    } catch (_e) {
      return false;
    }
  }

  function sanitizePractice(rawPractice, title) {
    const fallback = {
      type: 'input',
      prompt: 'Briefly enter "done" after verifying all checklist steps for "' + title + '".',
      acceptedPatterns: ['^(done|yes|verified|complete|completed)$'],
      hint: 'Type "done" once you have walked through every step.',
      explanation: 'Custom task marked verified by self-check.'
    };
    if (!rawPractice || typeof rawPractice !== 'object') return fallback;
    const copy = Object.assign({}, rawPractice);
    if (Array.isArray(rawPractice.acceptedPatterns)) {
      const safePatterns = [];
      for (let i = 0; i < rawPractice.acceptedPatterns.length && safePatterns.length < MAX_ACCEPTED_PATTERNS; i++) {
        const pat = rawPractice.acceptedPatterns[i];
        if (isSafeRegexPattern(pat)) safePatterns.push(pat);
      }
      copy.acceptedPatterns = safePatterns;
    }
    return copy;
  }

  function getDefaultCurriculum() {
    if (root && root.EducationCurriculum) return root.EducationCurriculum;
    if (typeof require === 'function') {
      try {
        return require('./curriculum-data.js');
      } catch (_e) { /* ignore */ }
    }
    return { SUBJECT_IDS: ALLOWED_SUBJECTS, SUBJECTS: {}, LESSONS: [] };
  }

  function isValidSubject(subject) {
    return typeof subject === 'string' && ALLOWED_SUBJECT_SET.has(subject.trim().toLowerCase());
  }

  function normalizeSubject(subject) {
    const clean = String(subject || '').trim().toLowerCase();
    return ALLOWED_SUBJECT_SET.has(clean) ? clean : null;
  }

  function slugifyId(input) {
    const s = String(input || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    return s || ('task-' + Date.now().toString(36));
  }

  function isLessonComplete(lesson, progressMap) {
    if (!lesson || !progressMap) return false;
    const entry = progressMap[lesson.id];
    if (!entry) return false;
    if (entry.completed === true) return true;
    const steps = (lesson.humanGuide && Array.isArray(lesson.humanGuide.steps))
      ? lesson.humanGuide.steps
      : [];
    const checked = entry.checkedSteps && typeof entry.checkedSteps === 'object' ? entry.checkedSteps : {};
    const allStepsDone = steps.length > 0 && steps.every(function (st) { return Boolean(checked[st.id]); });
    return allStepsDone && Boolean(entry.practicePassed);
  }

  function getSubjectsSummary(lessons, progressMap) {
    const curriculum = getDefaultCurriculum();
    const list = Array.isArray(lessons) ? lessons : [];
    const prog = progressMap && typeof progressMap === 'object' ? progressMap : {};

    return ALLOWED_SUBJECTS.map(function (id) {
      const meta = curriculum.SUBJECTS && curriculum.SUBJECTS[id] ? curriculum.SUBJECTS[id] : {
        id: id,
        name: id.toUpperCase(),
        shortName: id.toUpperCase(),
        description: '',
        accentHint: '#0000ee',
        subcategories: []
      };
      const matching = list.filter(function (l) { return l && l.subject === id; });
      const completedCount = matching.filter(function (l) { return isLessonComplete(l, prog); }).length;
      const subSet = new Set(Array.isArray(meta.subcategories) ? meta.subcategories : []);
      matching.forEach(function (l) {
        if (l && l.subcategory) subSet.add(l.subcategory);
      });
      return {
        id: meta.id,
        name: meta.name,
        shortName: meta.shortName || meta.name,
        description: meta.description || '',
        accentHint: meta.accentHint || '#0000ee',
        subcategories: Array.from(subSet),
        totalLessons: matching.length,
        completedLessons: completedCount
      };
    });
  }

  function filterLessons(lessons, filters) {
    const list = Array.isArray(lessons) ? lessons : [];
    const f = filters && typeof filters === 'object' ? filters : {};
    const subj = f.subject && f.subject !== 'all' ? String(f.subject).trim().toLowerCase() : '';
    const subcat = f.subcategory && f.subcategory !== 'all' ? String(f.subcategory).trim().toLowerCase() : '';
    const diff = f.difficulty && f.difficulty !== 'all' ? String(f.difficulty).trim().toLowerCase() : '';
    const q = f.query ? String(f.query).trim().toLowerCase() : '';

    return list.filter(function (lesson) {
      if (!lesson || !isValidSubject(lesson.subject)) return false;
      if (subj && lesson.subject.toLowerCase() !== subj) return false;
      if (subcat && String(lesson.subcategory || '').toLowerCase() !== subcat) return false;
      if (diff && String(lesson.difficulty || '').toLowerCase() !== diff) return false;
      if (q) {
        const haystackParts = [
          lesson.id,
          lesson.title,
          lesson.subject,
          lesson.subcategory,
          lesson.summary,
          Array.isArray(lesson.tags) ? lesson.tags.join(' ') : '',
          lesson.humanGuide && lesson.humanGuide.context ? lesson.humanGuide.context : '',
          lesson.aiPlaybook && lesson.aiPlaybook.objective ? lesson.aiPlaybook.objective : ''
        ];
        if (lesson.humanGuide && Array.isArray(lesson.humanGuide.steps)) {
          lesson.humanGuide.steps.forEach(function (st) {
            haystackParts.push(st.title || '', st.instruction || '');
          });
        }
        if (haystackParts.join(' ').toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function getLessonById(lessons, id) {
    const list = Array.isArray(lessons) ? lessons : [];
    const target = String(id || '');
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === target) return list[i];
    }
    return null;
  }

  function verifyPractice(lesson, answer) {
    if (!lesson || !lesson.humanGuide || !lesson.humanGuide.practice) {
      return { ok: false, correct: false, feedback: 'No practice check defined for this task.', hint: '', explanation: '' };
    }
    const practice = lesson.humanGuide.practice;
    const hint = practice.hint || '';
    const explanation = practice.explanation || '';

    if (practice.type === 'choice') {
      const opts = Array.isArray(practice.options) ? practice.options : [];
      let selectedIndex = -1;
      if (typeof answer === 'number' && Number.isInteger(answer)) {
        selectedIndex = answer;
      } else if (typeof answer === 'string') {
        const trimmed = answer.trim();
        if (/^\d+$/.test(trimmed)) {
          selectedIndex = Number(trimmed);
        } else {
          const lower = trimmed.toLowerCase();
          selectedIndex = opts.findIndex(function (opt) { return String(opt).trim().toLowerCase() === lower; });
        }
      }
      if (selectedIndex < 0 || selectedIndex >= opts.length) {
        return {
          ok: true,
          correct: false,
          feedback: 'Please select a valid answer choice.',
          hint: hint,
          explanation: ''
        };
      }
      const correct = selectedIndex === practice.correctIndex;
      return {
        ok: true,
        correct: correct,
        feedback: correct ? 'Correct! Great work.' : 'Not quite — review the hint and try again.',
        hint: correct ? '' : hint,
        explanation: correct ? explanation : ''
      };
    }

    if (practice.type === 'input') {
      const raw = String(answer === undefined || answer === null ? '' : answer).trim();
      if (!raw) {
        return {
          ok: true,
          correct: false,
          feedback: 'Enter an answer before checking.',
          hint: hint,
          explanation: ''
        };
      }
      let matched = false;
      if (Array.isArray(practice.acceptedPatterns)) {
        for (let i = 0; i < practice.acceptedPatterns.length; i++) {
          const pat = practice.acceptedPatterns[i];
          if (!isSafeRegexPattern(pat)) continue;
          try {
            const re = new RegExp(pat, 'i');
            if (re.test(raw)) {
              matched = true;
              break;
            }
          } catch (_e) { /* skip invalid pattern */ }
        }
      }
      if (!matched && typeof practice.numericAnswer === 'number') {
        const numericStr = raw.replace(/%/g, '').trim();
        const parsed = Number(numericStr);
        const tol = typeof practice.tolerance === 'number' ? practice.tolerance : 0;
        if (Number.isFinite(parsed) && Math.abs(parsed - practice.numericAnswer) <= tol) {
          matched = true;
        }
      }
      return {
        ok: true,
        correct: matched,
        feedback: matched ? 'Correct! Verified against the expected solution.' : 'That does not match the expected answer yet.',
        hint: matched ? '' : hint,
        explanation: matched ? explanation : ''
      };
    }

    return { ok: false, correct: false, feedback: 'Unsupported practice check type.', hint: hint, explanation: '' };
  }

  function yamlQuote(val) {
    return JSON.stringify(String(val === undefined || val === null ? '' : val));
  }

  function toSkillMarkdown(lesson) {
    if (!lesson) return '';
    const ai = lesson.aiPlaybook || {};
    const hg = lesson.humanGuide || {};
    const lines = [];

    lines.push('---');
    lines.push('name: ' + lesson.id);
    lines.push('title: ' + yamlQuote(lesson.title));
    lines.push('description: ' + yamlQuote(lesson.summary || ''));
    lines.push('subject: ' + lesson.subject);
    lines.push('subcategory: ' + yamlQuote(lesson.subcategory || ''));
    lines.push('difficulty: ' + (lesson.difficulty || 'Intermediate'));
    lines.push('audience: human+ai');
    lines.push('estimatedMinutes: ' + (Number(lesson.estimatedMinutes) || 15));
    if (Array.isArray(lesson.tags) && lesson.tags.length) {
      lines.push('tags: [' + lesson.tags.map(yamlQuote).join(', ') + ']');
    }
    lines.push('---');
    lines.push('');
    lines.push('# ' + lesson.title);
    lines.push('');
    lines.push('## Objective');
    lines.push('');
    lines.push(ai.objective || lesson.summary || '');
    lines.push('');
    if (ai.role) {
      lines.push('**Agent Role:** ' + ai.role);
      lines.push('');
    }
    lines.push('## Inputs');
    lines.push('');
    if (Array.isArray(ai.inputs) && ai.inputs.length) {
      ai.inputs.forEach(function (inp) {
        lines.push('- `' + inp.name + '` (`' + (inp.type || 'string') + '`, ' + (inp.required ? 'required' : 'optional') + '): ' + (inp.description || ''));
      });
    } else {
      lines.push('- None specified.');
    }
    lines.push('');
    lines.push('## Outputs');
    lines.push('');
    if (Array.isArray(ai.outputs) && ai.outputs.length) {
      ai.outputs.forEach(function (out) {
        lines.push('- `' + out.name + '` (`' + (out.type || 'string') + '`): ' + (out.description || ''));
      });
    } else {
      lines.push('- Structured completion summary.');
    }
    lines.push('');
    lines.push('## Agent Execution Procedure');
    lines.push('');
    if (Array.isArray(ai.procedure) && ai.procedure.length) {
      ai.procedure.forEach(function (st, idx) {
        lines.push((st.step || idx + 1) + '. **' + st.action + '**');
        if (st.toolHint) lines.push('   - Tool Hint: ' + st.toolHint);
        if (st.verification) lines.push('   - Verification: ' + st.verification);
        if (st.fallback) lines.push('   - Fallback: ' + st.fallback);
      });
    } else if (Array.isArray(hg.steps)) {
      hg.steps.forEach(function (st, idx) {
        lines.push((idx + 1) + '. **' + st.title + '** — ' + st.instruction);
      });
    }
    lines.push('');
    if (Array.isArray(ai.guardrails) && ai.guardrails.length) {
      lines.push('## Guardrails');
      lines.push('');
      ai.guardrails.forEach(function (g) { lines.push('- ' + g); });
      lines.push('');
    }
    if (Array.isArray(ai.antiPatterns) && ai.antiPatterns.length) {
      lines.push('## Anti-Patterns to Avoid');
      lines.push('');
      ai.antiPatterns.forEach(function (a) { lines.push('- ' + a); });
      lines.push('');
    }
    if (ai.fewShotExample && (ai.fewShotExample.input || ai.fewShotExample.output)) {
      lines.push('## Worked Example');
      lines.push('');
      lines.push('- **Input:** ' + (ai.fewShotExample.input || ''));
      if (ai.fewShotExample.reasoning) lines.push('- **Reasoning:** ' + ai.fewShotExample.reasoning);
      lines.push('- **Output:** ' + (ai.fewShotExample.output || ''));
      lines.push('');
    }
    if (Array.isArray(ai.evaluationRubric) && ai.evaluationRubric.length) {
      lines.push('## Evaluation Rubric');
      lines.push('');
      ai.evaluationRubric.forEach(function (r) { lines.push('- [ ] ' + r); });
      lines.push('');
    }
    return lines.join('\n').trim() + '\n';
  }

  function toAiPlaybookJson(lesson) {
    if (!lesson) return '{}';
    const payload = {
      schemaVersion: '1.0.0',
      id: lesson.id,
      title: lesson.title,
      subject: lesson.subject,
      subcategory: lesson.subcategory,
      difficulty: lesson.difficulty,
      estimatedMinutes: lesson.estimatedMinutes,
      tags: lesson.tags || [],
      summary: lesson.summary || '',
      prerequisites: lesson.prerequisites || [],
      learningOutcomes: lesson.learningOutcomes || [],
      humanSteps: (lesson.humanGuide && Array.isArray(lesson.humanGuide.steps))
        ? lesson.humanGuide.steps.map(function (st) {
          return { id: st.id, title: st.title, instruction: st.instruction };
        })
        : [],
      aiPlaybook: lesson.aiPlaybook || {}
    };
    return JSON.stringify(payload, null, 2);
  }

  function toSystemPrompt(lesson) {
    if (!lesson) return '';
    const ai = lesson.aiPlaybook || {};
    const parts = [];
    parts.push('You are acting as: ' + (ai.role || ('Technical specialist in ' + lesson.subject)) + '.');
    parts.push('Task: ' + lesson.title + ' (' + lesson.subject + ' / ' + (lesson.subcategory || 'General') + ').');
    parts.push('Objective: ' + (ai.objective || lesson.summary || ''));
    parts.push('');
    if (Array.isArray(ai.procedure) && ai.procedure.length) {
      parts.push('Follow this procedure in order:');
      ai.procedure.forEach(function (st, idx) {
        parts.push((st.step || idx + 1) + '. ' + st.action + (st.verification ? ' [Verify: ' + st.verification + ']' : ''));
      });
      parts.push('');
    }
    if (Array.isArray(ai.guardrails) && ai.guardrails.length) {
      parts.push('Mandatory guardrails:');
      ai.guardrails.forEach(function (g) { parts.push('- ' + g); });
      parts.push('');
    }
    if (Array.isArray(ai.antiPatterns) && ai.antiPatterns.length) {
      parts.push('Avoid:');
      ai.antiPatterns.forEach(function (a) { parts.push('- ' + a); });
      parts.push('');
    }
    parts.push('Return structured output covering: ' + (
      Array.isArray(ai.outputs) && ai.outputs.length
        ? ai.outputs.map(function (o) { return o.name; }).join(', ')
        : 'diagnosis, steps executed, verification, and next actions'
    ) + '.');
    return parts.join('\n');
  }

  function toWebMcpSnippet(lesson) {
    const id = lesson ? lesson.id : '<lesson-id>';
    return [
      '// Inside the Education app (or via Hub dispatcher)',
      'const skill = await window.CarnSiAI.call("exportSkillMd", {',
      '  id: ' + JSON.stringify(id) + ',',
      '  format: "skill_md"',
      '});',
      'console.log(skill.data.content);',
      '',
      '// From the APPS.EXE Hub parent window:',
      'const res = await window.CarnSiHubAI.call("education", "getLesson", {',
      '  id: ' + JSON.stringify(id) + ',',
      '  focus: true',
      '});',
      'console.log(res.data);'
    ].join('\n');
  }

  function validateLessonDraft(draft) {
    const errors = [];
    if (!draft || typeof draft !== 'object') {
      return { valid: false, errors: ['Task draft must be an object.'] };
    }
    const title = String(draft.title || '').trim();
    if (!title || title.length < 3) {
      errors.push('Title must be at least 3 characters.');
    }
    const subj = normalizeSubject(draft.subject);
    if (!subj) {
      errors.push('Subject must be one of: IT (it), Programming (programming), Mathematics (mathematics), Design (design), or Social Media (social-media).');
    }
    const steps = Array.isArray(draft.steps)
      ? draft.steps
      : (draft.humanGuide && Array.isArray(draft.humanGuide.steps) ? draft.humanGuide.steps : []);
    const validSteps = steps.filter(function (st) {
      return st && (String(st.title || '').trim() || String(st.instruction || '').trim());
    });
    if (validSteps.length === 0) {
      errors.push('Provide at least one step with a title or instruction.');
    }
    return { valid: errors.length === 0, errors: errors };
  }

  function normalizeLesson(draft) {
    const validation = validateLessonDraft(draft);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }
    const curriculum = getDefaultCurriculum();
    const subject = normalizeSubject(draft.subject);
    const subjMeta = curriculum.SUBJECTS && curriculum.SUBJECTS[subject];
    const defaultSubcat = subjMeta && Array.isArray(subjMeta.subcategories) && subjMeta.subcategories.length
      ? subjMeta.subcategories[0]
      : 'General';
    const title = String(draft.title).trim();
    const id = draft.id ? slugifyId(draft.id) : slugifyId(subject + '-' + title);
    const difficulty = ALLOWED_DIFFICULTIES.has(draft.difficulty) ? draft.difficulty : 'Intermediate';
    const rawSteps = Array.isArray(draft.steps)
      ? draft.steps
      : (draft.humanGuide && Array.isArray(draft.humanGuide.steps) ? draft.humanGuide.steps : []);
    const steps = rawSteps
      .filter(function (st) { return st && (String(st.title || '').trim() || String(st.instruction || '').trim()); })
      .map(function (st, idx) {
        return {
          id: st.id ? slugifyId(st.id) : (id + '-s' + (idx + 1)),
          title: String(st.title || ('Step ' + (idx + 1))).trim(),
          instruction: String(st.instruction || st.title || '').trim(),
          snippet: String(st.snippet || '').trim(),
          pitfall: String(st.pitfall || '').trim(),
          tip: String(st.tip || '').trim()
        };
      });

    const summary = String(draft.summary || ('Custom ' + subject + ' task playbook: ' + title)).trim();
    const tags = Array.isArray(draft.tags)
      ? draft.tags.map(function (t) { return String(t).trim().toLowerCase(); }).filter(Boolean)
      : String(draft.tags || subject).split(',').map(function (t) { return t.trim().toLowerCase(); }).filter(Boolean);

    const practice = sanitizePractice((draft.humanGuide && draft.humanGuide.practice) || draft.practice, title);

    const rawAi = draft.aiPlaybook && typeof draft.aiPlaybook === 'object' ? draft.aiPlaybook : {};
    const aiProcedure = Array.isArray(rawAi.procedure) && rawAi.procedure.length
      ? rawAi.procedure
      : steps.map(function (st, idx) {
        return {
          step: idx + 1,
          action: st.title + (st.instruction && st.instruction !== st.title ? ' — ' + st.instruction : ''),
          toolHint: st.snippet ? 'See snippet' : 'Standard tooling',
          verification: 'Confirm expected result before proceeding.',
          fallback: 'Stop and report blocker with exact context.'
        };
      });

    return {
      id: id,
      custom: true,
      title: title,
      subject: subject,
      subcategory: String(draft.subcategory || defaultSubcat).trim() || defaultSubcat,
      difficulty: difficulty,
      estimatedMinutes: Math.max(5, Math.min(240, Number(draft.estimatedMinutes) || 15)),
      tags: tags.length ? tags : [subject],
      summary: summary,
      prerequisites: Array.isArray(draft.prerequisites) && draft.prerequisites.length
        ? draft.prerequisites
        : ['Basic familiarity with ' + (subjMeta ? subjMeta.name : subject)],
      learningOutcomes: Array.isArray(draft.learningOutcomes) && draft.learningOutcomes.length
        ? draft.learningOutcomes
        : ['Complete "' + title + '" reliably using verified steps.'],
      humanGuide: {
        context: String((draft.humanGuide && draft.humanGuide.context) || summary).trim(),
        steps: steps,
        practice: practice
      },
      aiPlaybook: {
        role: String(rawAi.role || draft.aiRole || ((subjMeta ? subjMeta.name : subject) + ' Execution Agent')).trim(),
        objective: String(rawAi.objective || draft.aiObjective || summary).trim(),
        inputs: Array.isArray(rawAi.inputs) && rawAi.inputs.length
          ? rawAi.inputs
          : [{ name: 'context', type: 'string', required: true, description: 'Relevant task input or state.' }],
        outputs: Array.isArray(rawAi.outputs) && rawAi.outputs.length
          ? rawAi.outputs
          : [{ name: 'result', type: 'string', description: 'Completed outcome with verification notes.' }],
        procedure: aiProcedure,
        guardrails: Array.isArray(rawAi.guardrails) && rawAi.guardrails.length
          ? rawAi.guardrails
          : (draft.aiGuardrails
            ? String(draft.aiGuardrails).split('\n').map(function (s) { return s.trim(); }).filter(Boolean)
            : ['Verify each step before moving to the next.', 'Avoid destructive changes without explicit confirmation.']),
        antiPatterns: Array.isArray(rawAi.antiPatterns) ? rawAi.antiPatterns : [],
        fewShotExample: rawAi.fewShotExample || { input: '', reasoning: '', output: '' },
        evaluationRubric: Array.isArray(rawAi.evaluationRubric) && rawAi.evaluationRubric.length
          ? rawAi.evaluationRubric
          : ['Completes every procedure step cleanly.', 'Verifies output against task objective.']
      }
    };
  }

  function resolveStorage(explicit) {
    if (explicit) return explicit;
    if (root) {
      const candidates = ['self', 'parent', 'opener'];
      for (let i = 0; i < candidates.length; i++) {
        try {
          const win = candidates[i] === 'self' ? root : root[candidates[i]];
          if (win && (candidates[i] === 'self' || win !== root) &&
              win.RCSecureStore && win.RCSecureStore.localStorage &&
              typeof win.RCSecureStore.localStorage.getItem === 'function') {
            return win.RCSecureStore.localStorage;
          }
        } catch (_e) { /* ignore cross-origin */ }
      }
    }
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (_e) { /* ignore */ }
    const mem = new Map();
    return {
      getItem: function (k) { return mem.has(k) ? mem.get(k) : null; },
      setItem: function (k, v) { mem.set(k, String(v)); },
      removeItem: function (k) { mem.delete(k); }
    };
  }

  function createProgressStore(explicitStorage) {
    const store = resolveStorage(explicitStorage);

    function readAll() {
      try {
        const raw = store.getItem(PROGRESS_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch (_e) {
        return {};
      }
    }

    function writeAll(map) {
      try {
        store.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
        return true;
      } catch (_e) {
        return false;
      }
    }

    function ensureEntry(map, lessonId) {
      if (!map[lessonId] || typeof map[lessonId] !== 'object') {
        map[lessonId] = { checkedSteps: {}, practicePassed: false, completed: false, updatedAt: null };
      }
      if (!map[lessonId].checkedSteps || typeof map[lessonId].checkedSteps !== 'object') {
        map[lessonId].checkedSteps = {};
      }
      return map[lessonId];
    }

    return {
      key: PROGRESS_STORAGE_KEY,
      getProgress: readAll,
      toggleStep: function (lessonId, stepId) {
        const map = readAll();
        const entry = ensureEntry(map, String(lessonId));
        const sid = String(stepId);
        entry.checkedSteps[sid] = !entry.checkedSteps[sid];
        if (!entry.checkedSteps[sid]) delete entry.checkedSteps[sid];
        entry.updatedAt = new Date().toISOString();
        writeAll(map);
        return map;
      },
      markPracticePassed: function (lessonId) {
        const map = readAll();
        const entry = ensureEntry(map, String(lessonId));
        entry.practicePassed = true;
        entry.updatedAt = new Date().toISOString();
        writeAll(map);
        return map;
      },
      markLessonComplete: function (lessonId, completed) {
        const map = readAll();
        const entry = ensureEntry(map, String(lessonId));
        entry.completed = Boolean(completed);
        entry.updatedAt = new Date().toISOString();
        writeAll(map);
        return map;
      },
      resetLesson: function (lessonId) {
        const map = readAll();
        delete map[String(lessonId)];
        writeAll(map);
        return map;
      },
      resetAll: function () {
        writeAll({});
        return {};
      },
      exportJson: function () {
        return JSON.stringify({ schemaVersion: '1.0.0', type: 'education-progress', progress: readAll() }, null, 2);
      },
      importJson: function (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const incoming = parsed && typeof parsed === 'object' && parsed.progress ? parsed.progress : parsed;
        if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
          throw new Error('Invalid progress JSON format.');
        }
        const merged = Object.assign(Object.create(null), readAll());
        Object.keys(incoming).forEach(function (id) {
          if (UNSAFE_PROTO_KEYS.has(id)) return;
          const val = incoming[id];
          if (val && typeof val === 'object' && !Array.isArray(val)) {
            const safeChecked = Object.create(null);
            if (val.checkedSteps && typeof val.checkedSteps === 'object' && !Array.isArray(val.checkedSteps)) {
              Object.keys(val.checkedSteps).forEach(function (sid) {
                if (!UNSAFE_PROTO_KEYS.has(sid) && val.checkedSteps[sid]) {
                  safeChecked[sid] = true;
                }
              });
            }
            merged[id] = {
              checkedSteps: safeChecked,
              practicePassed: Boolean(val.practicePassed),
              completed: Boolean(val.completed),
              updatedAt: typeof val.updatedAt === 'string' ? val.updatedAt : new Date().toISOString()
            };
          }
        });
        if (!writeAll(merged)) {
          throw new Error('Could not save imported progress (storage full or blocked).');
        }
        return merged;
      }
    };
  }

  function createCustomLessonStore(explicitStorage) {
    const store = resolveStorage(explicitStorage);

    function readList() {
      try {
        const raw = store.getItem(CUSTOM_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(function (item) { return item && isValidSubject(item.subject); });
      } catch (_e) {
        return [];
      }
    }

    function writeList(list) {
      try {
        store.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(list));
        return true;
      } catch (_e) {
        return false;
      }
    }

    return {
      key: CUSTOM_STORAGE_KEY,
      list: readList,
      save: function (draft) {
        const normalized = normalizeLesson(draft);
        const list = readList();
        const idx = list.findIndex(function (item) { return item.id === normalized.id; });
        if (idx >= 0) list[idx] = normalized;
        else list.push(normalized);
        writeList(list);
        return normalized;
      },
      remove: function (id) {
        const target = String(id || '');
        const list = readList().filter(function (item) { return item.id !== target; });
        writeList(list);
        return list;
      },
      exportJson: function () {
        return JSON.stringify({ schemaVersion: '1.0.0', type: 'education-custom-lessons', lessons: readList() }, null, 2);
      },
      importJson: function (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const incoming = Array.isArray(parsed)
          ? parsed
          : (parsed && Array.isArray(parsed.lessons) ? parsed.lessons : null);
        if (!incoming) {
          throw new Error('Invalid custom lessons JSON format.');
        }
        const current = readList();
        const byId = new Map();
        current.forEach(function (l) { byId.set(l.id, l); });
        let importedCount = 0;
        incoming.forEach(function (draft) {
          const norm = normalizeLesson(draft);
          byId.set(norm.id, norm);
          importedCount++;
        });
        const merged = Array.from(byId.values());
        if (!writeList(merged)) {
          throw new Error('Could not save imported custom tasks (storage full or blocked).');
        }
        return { imported: importedCount, lessons: merged };
      }
    };
  }

  function getOverallStats(lessons, progressMap) {
    const list = Array.isArray(lessons) ? lessons : [];
    const prog = progressMap && typeof progressMap === 'object' ? progressMap : {};
    const completed = list.filter(function (l) { return isLessonComplete(l, prog); }).length;
    const percent = list.length ? Math.round((completed / list.length) * 100) : 0;
    return {
      totalLessons: list.length,
      completedLessons: completed,
      percentComplete: percent,
      bySubject: getSubjectsSummary(list, prog)
    };
  }

  return Object.freeze({
    PROGRESS_STORAGE_KEY,
    CUSTOM_STORAGE_KEY,
    ALLOWED_SUBJECTS,
    isValidSubject,
    normalizeSubject,
    isLessonComplete,
    getSubjectsSummary,
    getOverallStats,
    filterLessons,
    getLessonById,
    verifyPractice,
    toSkillMarkdown,
    toAiPlaybookJson,
    toSystemPrompt,
    toWebMcpSnippet,
    validateLessonDraft,
    normalizeLesson,
    createProgressStore,
    createCustomLessonStore
  });
});
