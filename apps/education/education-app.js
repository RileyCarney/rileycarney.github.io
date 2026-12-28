/* ==========================================================================
   apps/education/education-app.js
   Safe DOM-only controller for the dual-audience Education application.
   Teaches humans and AI agents across IT, Programming, Mathematics, & Design.
   Zero innerHTML with dynamic data. Zero external dependencies.
   ========================================================================== */
(function (root) {
  'use strict';

  const Curriculum = root.EducationCurriculum;
  const Engine = root.EducationEngine;
  if (!Curriculum || !Engine) return;

  const progressStore = Engine.createProgressStore();
  const customStore = Engine.createCustomLessonStore();

  const state = {
    subject: 'all',
    subcategory: 'all',
    difficulty: 'all',
    query: '',
    mode: 'split',
    exportFormat: 'skill_md',
    selectedId: null,
    practiceAnswers: Object.create(null),
    practiceResults: Object.create(null),
    hintVisible: Object.create(null)
  };

  let lastTriggerEl = null;
  let toastTimer = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function getAllLessons() {
    const builtIn = Array.isArray(Curriculum.LESSONS) ? Curriculum.LESSONS : [];
    const custom = customStore.list();
    return builtIn.concat(custom);
  }

  function showToast(msg) {
    const toast = document.getElementById('edu-toast');
    if (!toast) return;
    toast.textContent = String(msg);
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 2400);
  }

  function copyText(text, label) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        showToast('Copied ' + label + ' to clipboard');
      }).catch(function () {
        fallbackCopy(text, label);
      });
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'edu-sr-copy';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('Copied ' + label + ' to clipboard');
    } catch (_e) {
      showToast('Copy failed — select text manually');
    }
  }

  function downloadFile(filename, content, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('Downloaded ' + filename);
    } catch (_e) {
      showToast('Download failed');
    }
  }

  function getExportPayload(lesson, format) {
    if (format === 'json') {
      return { content: Engine.toAiPlaybookJson(lesson), ext: '.playbook.json', mime: 'application/json;charset=utf-8', label: 'AI Playbook JSON' };
    }
    if (format === 'system_prompt') {
      return { content: Engine.toSystemPrompt(lesson), ext: '.system-prompt.txt', mime: 'text/plain;charset=utf-8', label: 'System Prompt' };
    }
    if (format === 'webmcp') {
      return { content: Engine.toWebMcpSnippet(lesson), ext: '.webmcp.js', mime: 'text/javascript;charset=utf-8', label: 'WebMCP snippet' };
    }
    return { content: Engine.toSkillMarkdown(lesson), ext: '.SKILL.md', mime: 'text/markdown;charset=utf-8', label: 'SKILL.md' };
  }

  function renderHeaderProgress(lessons, progress) {
    const stats = Engine.getOverallStats(lessons, progress);
    const label = document.getElementById('edu-progress-label');
    const pct = document.getElementById('edu-progress-pct');
    const fill = document.getElementById('edu-progress-fill');
    const track = document.getElementById('edu-progress-track');
    if (label) label.textContent = stats.completedLessons + ' / ' + stats.totalLessons + ' completed';
    if (pct) pct.textContent = stats.percentComplete + '%';
    if (fill) fill.style.width = stats.percentComplete + '%';
    if (track) track.setAttribute('aria-valuenow', String(stats.percentComplete));
  }

  function renderSubjectCards(lessons, progress) {
    const container = document.getElementById('edu-subject-cards');
    if (!container) return;
    container.textContent = '';

    const stats = Engine.getOverallStats(lessons, progress);
    const allCard = el('button', 'edu-subject-card' + (state.subject === 'all' ? ' is-active' : ''));
    allCard.type = 'button';
    allCard.setAttribute('data-subject', 'all');
    allCard.setAttribute('aria-pressed', String(state.subject === 'all'));
    const allTop = el('div', 'edu-subject-card-top');
    allTop.appendChild(el('span', 'edu-subject-name', 'All Subjects'));
    allTop.appendChild(el('span', 'edu-subject-stat', stats.completedLessons + '/' + stats.totalLessons));
    allCard.appendChild(allTop);
    allCard.appendChild(el('p', 'edu-subject-desc', 'Browse IT, Programming, Mathematics, and Design playbooks together.'));
    allCard.addEventListener('click', function () {
      state.subject = 'all';
      state.subcategory = 'all';
      renderAll();
    });
    container.appendChild(allCard);

    stats.bySubject.forEach(function (subj) {
      const card = el('button', 'edu-subject-card' + (state.subject === subj.id ? ' is-active' : ''));
      card.type = 'button';
      card.setAttribute('data-subject', subj.id);
      card.setAttribute('aria-pressed', String(state.subject === subj.id));
      const top = el('div', 'edu-subject-card-top');
      top.appendChild(el('span', 'edu-subject-name', subj.name));
      top.appendChild(el('span', 'edu-subject-stat', subj.completedLessons + '/' + subj.totalLessons));
      card.appendChild(top);
      card.appendChild(el('p', 'edu-subject-desc', subj.description));
      card.addEventListener('click', function () {
        state.subject = subj.id;
        state.subcategory = 'all';
        renderAll();
      });
      container.appendChild(card);
    });
  }

  function renderSubcategoryOptions(lessons, progress) {
    const select = document.getElementById('edu-subcategory');
    if (!select) return;
    const summary = Engine.getSubjectsSummary(lessons, progress);
    const subSet = new Set();
    summary.forEach(function (s) {
      if (state.subject === 'all' || state.subject === s.id) {
        s.subcategories.forEach(function (sub) { subSet.add(sub); });
      }
    });
    const options = Array.from(subSet);
    if (state.subcategory !== 'all' && !subSet.has(state.subcategory)) {
      state.subcategory = 'all';
    }
    select.textContent = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All subcategories';
    select.appendChild(allOpt);
    options.forEach(function (sub) {
      const opt = document.createElement('option');
      opt.value = sub;
      opt.textContent = sub;
      select.appendChild(opt);
    });
    select.value = state.subcategory;
  }

  function renderLessonList(filtered, progress) {
    const listEl = document.getElementById('edu-lesson-list');
    const emptyEl = document.getElementById('edu-list-empty');
    const countEl = document.getElementById('edu-list-count');
    if (!listEl) return;

    listEl.textContent = '';
    if (countEl) countEl.textContent = filtered.length + (filtered.length === 1 ? ' task' : ' tasks');
    if (emptyEl) emptyEl.hidden = filtered.length > 0;

    if (filtered.length && !filtered.some(function (l) { return l.id === state.selectedId; })) {
      state.selectedId = filtered[0].id;
    } else if (!filtered.length) {
      state.selectedId = null;
    }

    filtered.forEach(function (lesson) {
      const done = Engine.isLessonComplete(lesson, progress);
      const item = el('button', 'edu-lesson-item' + (lesson.id === state.selectedId ? ' is-selected' : ''));
      item.type = 'button';
      item.setAttribute('role', 'listitem');
      item.setAttribute('data-lesson-id', lesson.id);

      const meta = el('div', 'edu-lesson-item-meta');
      const badge = el('span', 'edu-badge edu-badge-' + lesson.subject, lesson.subject.toUpperCase());
      meta.appendChild(badge);
      meta.appendChild(el('span', '', done ? 'DONE' : (lesson.difficulty || '')));
      item.appendChild(meta);

      item.appendChild(el('span', 'edu-lesson-item-title', lesson.title));
      item.appendChild(el('span', 'edu-lesson-item-sub', (lesson.subcategory || '') + (lesson.custom ? ' · Custom' : ' · ' + (lesson.estimatedMinutes || 15) + 'm')));

      item.addEventListener('click', function () {
        state.selectedId = lesson.id;
        renderLessonList(filtered, progressStore.getProgress());
        renderDetail(lesson, progressStore.getProgress());
      });

      listEl.appendChild(item);
    });
  }

  function buildHumanPane(lesson, progress) {
    const pane = el('article', 'edu-pane');
    pane.setAttribute('aria-label', 'Human Guide');
    const head = el('div', 'edu-pane-head');
    head.appendChild(el('h2', '', 'Human Guide'));
    head.appendChild(el('span', 'edu-pane-tag', 'Interactive Checklist'));
    pane.appendChild(head);

    const hg = lesson.humanGuide || {};
    if (hg.context) {
      pane.appendChild(el('div', 'edu-context-box', hg.context));
    }

    if (Array.isArray(lesson.prerequisites) && lesson.prerequisites.length) {
      pane.appendChild(el('h3', 'edu-section-title', 'Prerequisites'));
      const ul = el('ul', 'edu-compact-list');
      lesson.prerequisites.forEach(function (p) { ul.appendChild(el('li', '', p)); });
      pane.appendChild(ul);
    }

    pane.appendChild(el('h3', 'edu-section-title', 'Step-by-Step Walkthrough'));
    const entry = progress[lesson.id] || { checkedSteps: {}, practicePassed: false, completed: false };
    const checkedMap = entry.checkedSteps || {};

    const stepsWrap = el('div', 'edu-steps');
    (Array.isArray(hg.steps) ? hg.steps : []).forEach(function (st, idx) {
      const isChecked = Boolean(checkedMap[st.id]);
      const card = el('div', 'edu-step-card' + (isChecked ? ' is-checked' : ''));

      const lbl = el('label', 'edu-step-label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isChecked;
      cb.addEventListener('change', function () {
        progressStore.toggleStep(lesson.id, st.id);
        renderAll();
      });
      lbl.appendChild(cb);
      lbl.appendChild(el('span', '', (idx + 1) + '. ' + st.title));
      card.appendChild(lbl);

      const body = el('div', 'edu-step-body');
      body.appendChild(el('div', '', st.instruction));
      if (st.snippet) {
        body.appendChild(el('pre', 'edu-code-block', st.snippet));
      }
      if (st.pitfall) {
        const pf = el('div', 'edu-note-row');
        pf.appendChild(el('strong', '', 'Pitfall: '));
        pf.appendChild(document.createTextNode(st.pitfall));
        body.appendChild(pf);
      }
      if (st.tip) {
        const tp = el('div', 'edu-note-row');
        tp.appendChild(el('strong', '', 'Tip: '));
        tp.appendChild(document.createTextNode(st.tip));
        body.appendChild(tp);
      }
      card.appendChild(body);
      stepsWrap.appendChild(card);
    });
    pane.appendChild(stepsWrap);

    if (hg.practice) {
      pane.appendChild(el('h3', 'edu-section-title', 'Hands-On Check'));
      const pBox = el('div', 'edu-practice');
      pBox.appendChild(el('p', 'edu-practice-prompt', hg.practice.prompt));

      if (hg.practice.type === 'choice' && Array.isArray(hg.practice.options)) {
        const optsWrap = el('div', 'edu-practice-options');
        hg.practice.options.forEach(function (opt, idx) {
          const optLbl = el('label', 'edu-radio-option');
          const radio = document.createElement('input');
          radio.type = 'radio';
          radio.name = 'practice-' + lesson.id;
          radio.value = String(idx);
          radio.checked = state.practiceAnswers[lesson.id] === idx;
          radio.addEventListener('change', function () {
            state.practiceAnswers[lesson.id] = idx;
          });
          optLbl.appendChild(radio);
          optLbl.appendChild(el('span', '', opt));
          optsWrap.appendChild(optLbl);
        });
        pBox.appendChild(optsWrap);
      } else {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'edu-practice-input';
        inp.placeholder = 'Enter your answer...';
        inp.value = state.practiceAnswers[lesson.id] !== undefined ? String(state.practiceAnswers[lesson.id]) : '';
        inp.addEventListener('input', function () {
          state.practiceAnswers[lesson.id] = inp.value;
        });
        pBox.appendChild(inp);
      }

      const actions = el('div', 'edu-practice-actions');
      const checkBtn = el('button', 'edu-btn edu-btn-primary edu-btn-sm', 'Check Answer');
      checkBtn.type = 'button';
      checkBtn.addEventListener('click', function () {
        const res = Engine.verifyPractice(lesson, state.practiceAnswers[lesson.id]);
        state.practiceResults[lesson.id] = res;
        if (res.correct) {
          progressStore.markPracticePassed(lesson.id);
          showToast('Practice check passed!');
        }
        renderAll();
      });
      actions.appendChild(checkBtn);

      if (hg.practice.hint) {
        const hintBtn = el('button', 'edu-btn edu-btn-sm', state.hintVisible[lesson.id] ? 'Hide Hint' : 'Show Hint');
        hintBtn.type = 'button';
        hintBtn.addEventListener('click', function () {
          state.hintVisible[lesson.id] = !state.hintVisible[lesson.id];
          renderDetail(lesson, progressStore.getProgress());
        });
        actions.appendChild(hintBtn);
      }

      if (entry.practicePassed) {
        actions.appendChild(el('span', 'edu-badge edu-badge-done', 'Verified'));
      }
      pBox.appendChild(actions);

      if (state.hintVisible[lesson.id] && hg.practice.hint) {
        pBox.appendChild(el('p', 'edu-feedback', 'Hint: ' + hg.practice.hint));
      }

      const prevRes = state.practiceResults[lesson.id];
      if (prevRes) {
        const fb = el('p', 'edu-feedback ' + (prevRes.correct ? 'is-correct' : 'is-wrong'), prevRes.feedback + (prevRes.explanation ? ' ' + prevRes.explanation : ''));
        pBox.appendChild(fb);
      }
      pane.appendChild(pBox);
    }

    return pane;
  }

  function buildAiPane(lesson) {
    const pane = el('article', 'edu-pane');
    pane.setAttribute('aria-label', 'AI Playbook');
    const head = el('div', 'edu-pane-head');
    head.appendChild(el('h2', '', 'AI Playbook'));
    head.appendChild(el('span', 'edu-pane-tag', 'Agent Protocol'));
    pane.appendChild(head);

    const ai = lesson.aiPlaybook || {};
    const roleCard = el('div', 'edu-ai-card');
    const roleLine = el('div', '');
    roleLine.appendChild(el('strong', '', 'Role: '));
    roleLine.appendChild(document.createTextNode(ai.role || 'Domain Agent'));
    roleCard.appendChild(roleLine);
    const objLine = el('div', '');
    objLine.appendChild(el('strong', '', 'Objective: '));
    objLine.appendChild(document.createTextNode(ai.objective || lesson.summary || ''));
    roleCard.appendChild(objLine);
    pane.appendChild(roleCard);

    if (Array.isArray(ai.inputs) && ai.inputs.length) {
      pane.appendChild(el('h3', 'edu-section-title', 'Inputs & Outputs'));
      const ioCard = el('div', 'edu-ai-card');
      ai.inputs.forEach(function (inp) {
        const row = el('div', 'edu-ai-meta-line');
        row.appendChild(el('strong', '', 'IN ' + inp.name + ' (' + (inp.type || 'string') + (inp.required ? '*' : '') + '): '));
        row.appendChild(document.createTextNode(inp.description || ''));
        ioCard.appendChild(row);
      });
      (Array.isArray(ai.outputs) ? ai.outputs : []).forEach(function (out) {
        const row = el('div', 'edu-ai-meta-line');
        row.appendChild(el('strong', '', 'OUT ' + out.name + ' (' + (out.type || 'string') + '): '));
        row.appendChild(document.createTextNode(out.description || ''));
        ioCard.appendChild(row);
      });
      pane.appendChild(ioCard);
    }

    if (Array.isArray(ai.procedure) && ai.procedure.length) {
      pane.appendChild(el('h3', 'edu-section-title', 'Deterministic Agent Procedure'));
      const procWrap = el('div', 'edu-ai-steps-list');
      ai.procedure.forEach(function (st, idx) {
        const card = el('div', 'edu-ai-step');
        card.appendChild(el('strong', '', (st.step || idx + 1) + '. ' + st.action));
        if (st.toolHint) card.appendChild(el('div', 'edu-ai-meta-line', 'Tool Hint: ' + st.toolHint));
        if (st.verification) card.appendChild(el('div', 'edu-ai-meta-line', 'Verify: ' + st.verification));
        if (st.fallback) card.appendChild(el('div', 'edu-ai-meta-line', 'Fallback: ' + st.fallback));
        procWrap.appendChild(card);
      });
      pane.appendChild(procWrap);
    }

    if (Array.isArray(ai.guardrails) && ai.guardrails.length) {
      pane.appendChild(el('h3', 'edu-section-title', 'Guardrails'));
      const ul = el('ul', 'edu-compact-list');
      ai.guardrails.forEach(function (g) { ul.appendChild(el('li', '', g)); });
      pane.appendChild(ul);
    }

    if (Array.isArray(ai.antiPatterns) && ai.antiPatterns.length) {
      pane.appendChild(el('h3', 'edu-section-title', 'Anti-Patterns to Avoid'));
      const ul = el('ul', 'edu-compact-list');
      ai.antiPatterns.forEach(function (a) { ul.appendChild(el('li', '', a)); });
      pane.appendChild(ul);
    }

    if (ai.fewShotExample && (ai.fewShotExample.input || ai.fewShotExample.output)) {
      pane.appendChild(el('h3', 'edu-section-title', 'Worked Few-Shot Example'));
      const exCard = el('div', 'edu-ai-card');
      const r1 = el('div', ''); r1.appendChild(el('strong', '', 'Input: ')); r1.appendChild(document.createTextNode(ai.fewShotExample.input || ''));
      exCard.appendChild(r1);
      if (ai.fewShotExample.reasoning) {
        const r2 = el('div', ''); r2.appendChild(el('strong', '', 'Reasoning: ')); r2.appendChild(document.createTextNode(ai.fewShotExample.reasoning));
        exCard.appendChild(r2);
      }
      const r3 = el('div', ''); r3.appendChild(el('strong', '', 'Output: ')); r3.appendChild(document.createTextNode(ai.fewShotExample.output || ''));
      exCard.appendChild(r3);
      pane.appendChild(exCard);
    }

    // Export Box
    pane.appendChild(el('h3', 'edu-section-title', 'Teach an AI Directly (Export)'));
    const exportBox = el('div', 'edu-export-box');
    const bar = el('div', 'edu-export-tabs');
    const tabs = el('div', 'edu-tab-group');
    const formats = [
      { id: 'skill_md', label: 'SKILL.md' },
      { id: 'json', label: 'JSON' },
      { id: 'system_prompt', label: 'System Prompt' },
      { id: 'webmcp', label: 'WebMCP' }
    ];
    formats.forEach(function (fmt) {
      const btn = el('button', 'edu-tab-btn' + (state.exportFormat === fmt.id ? ' is-active' : ''), fmt.label);
      btn.type = 'button';
      btn.addEventListener('click', function () {
        state.exportFormat = fmt.id;
        renderDetail(lesson, progressStore.getProgress());
      });
      tabs.appendChild(btn);
    });
    bar.appendChild(tabs);

    const payload = getExportPayload(lesson, state.exportFormat);
    const exportBtns = el('div', 'edu-tab-group');
    const copyBtn = el('button', 'edu-btn edu-btn-sm', 'Copy');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', function () { copyText(payload.content, payload.label); });
    const dlBtn = el('button', 'edu-btn edu-btn-sm', 'Download');
    dlBtn.type = 'button';
    dlBtn.addEventListener('click', function () { downloadFile(lesson.id + payload.ext, payload.content, payload.mime); });
    exportBtns.appendChild(copyBtn);
    exportBtns.appendChild(dlBtn);
    bar.appendChild(exportBtns);
    exportBox.appendChild(bar);
    exportBox.appendChild(el('pre', 'edu-code-block edu-export-pre', payload.content));
    pane.appendChild(exportBox);

    return pane;
  }

  function renderDetail(lesson, progress) {
    const detail = document.getElementById('edu-detail');
    if (!detail) return;
    detail.textContent = '';

    if (!lesson) {
      detail.appendChild(el('p', 'edu-empty', 'Select a task playbook from the list, or adjust your filters.'));
      return;
    }

    const done = Engine.isLessonComplete(lesson, progress);
    const head = el('div', 'edu-detail-head');
    const left = el('div', '');

    const badges = el('div', 'edu-detail-badges');
    const subjMeta = Curriculum.SUBJECTS && Curriculum.SUBJECTS[lesson.subject];
    badges.appendChild(el('span', 'edu-badge edu-badge-' + lesson.subject, subjMeta ? subjMeta.name : lesson.subject));
    badges.appendChild(el('span', 'edu-badge', lesson.subcategory || 'General'));
    badges.appendChild(el('span', 'edu-badge', lesson.difficulty || 'Intermediate'));
    badges.appendChild(el('span', 'edu-badge', (lesson.estimatedMinutes || 15) + ' min'));
    if (done) badges.appendChild(el('span', 'edu-badge edu-badge-done', 'Completed'));
    left.appendChild(badges);

    left.appendChild(el('h2', 'edu-detail-title', lesson.title));
    left.appendChild(el('p', 'edu-detail-summary', lesson.summary || ''));

    if (Array.isArray(lesson.tags) && lesson.tags.length) {
      const tagsRow = el('div', 'edu-tags-row');
      lesson.tags.forEach(function (t) { tagsRow.appendChild(el('span', 'edu-tag', '#' + t)); });
      left.appendChild(tagsRow);
    }
    head.appendChild(left);

    const actions = el('div', 'edu-detail-actions');
    const completeBtn = el('button', 'edu-btn ' + (done ? '' : 'edu-btn-primary'), done ? 'Mark Incomplete' : 'Mark Complete');
    completeBtn.type = 'button';
    completeBtn.addEventListener('click', function () {
      progressStore.markLessonComplete(lesson.id, !done);
      renderAll();
    });
    actions.appendChild(completeBtn);

    if (lesson.custom) {
      const editBtn = el('button', 'edu-btn', 'Edit');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () { openAuthorModal(lesson); });
      const delBtn = el('button', 'edu-btn edu-btn-danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', function () {
        customStore.remove(lesson.id);
        progressStore.resetLesson(lesson.id);
        state.selectedId = null;
        showToast('Deleted custom task');
        renderAll();
      });
      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
    }

    head.appendChild(actions);
    detail.appendChild(head);

    const panes = el('div', 'edu-panes' + (state.mode === 'split' ? ' is-split' : ''));
    if (state.mode === 'human' || state.mode === 'split') {
      panes.appendChild(buildHumanPane(lesson, progress));
    }
    if (state.mode === 'ai' || state.mode === 'split') {
      panes.appendChild(buildAiPane(lesson));
    }
    detail.appendChild(panes);
  }

  function renderModeTabs() {
    const buttons = document.querySelectorAll('.edu-mode-btn');
    buttons.forEach(function (btn) {
      const active = btn.getAttribute('data-mode') === state.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function renderAll() {
    const lessons = getAllLessons();
    const progress = progressStore.getProgress();
    renderHeaderProgress(lessons, progress);
    renderSubjectCards(lessons, progress);
    renderSubcategoryOptions(lessons, progress);
    renderModeTabs();

    const filtered = Engine.filterLessons(lessons, {
      subject: state.subject,
      subcategory: state.subcategory,
      difficulty: state.difficulty,
      query: state.query
    });
    renderLessonList(filtered, progress);
    const activeLesson = filtered.find(function (l) { return l.id === state.selectedId; }) || null;
    renderDetail(activeLesson, progress);
  }

  /* ---- Author Modal ---- */
  function parseAuthorDraftFromForm() {
    const idVal = document.getElementById('author-id').value.trim();
    const stepsRaw = document.getElementById('author-steps').value;
    const steps = stepsRaw.split('\n').map(function (line) {
      const clean = line.trim();
      if (!clean) return null;
      const parts = clean.split('|');
      if (parts.length >= 2) {
        return { title: parts[0].trim(), instruction: parts.slice(1).join('|').trim() };
      }
      return { title: clean, instruction: clean };
    }).filter(Boolean);

    return {
      id: idVal || undefined,
      title: document.getElementById('author-title').value,
      subject: document.getElementById('author-subject').value,
      subcategory: document.getElementById('author-subcategory').value,
      difficulty: document.getElementById('author-difficulty').value,
      tags: document.getElementById('author-tags').value,
      estimatedMinutes: Number(document.getElementById('author-minutes').value) || 15,
      summary: document.getElementById('author-summary').value,
      steps: steps,
      aiRole: document.getElementById('author-ai-role').value,
      aiGuardrails: document.getElementById('author-ai-guardrails').value
    };
  }

  function updateAuthorPreview() {
    const preview = document.getElementById('edu-author-skill-preview');
    if (!preview) return;
    const draft = parseAuthorDraftFromForm();
    const check = Engine.validateLessonDraft(draft);
    if (!check.valid) {
      preview.textContent = '# Draft incomplete\n\n' + check.errors.map(function (e) { return '- ' + e; }).join('\n');
      return;
    }
    try {
      const norm = Engine.normalizeLesson(draft);
      preview.textContent = Engine.toSkillMarkdown(norm);
    } catch (err) {
      preview.textContent = err.message;
    }
  }

  function openAuthorModal(existingLesson) {
    lastTriggerEl = document.activeElement;
    const modal = document.getElementById('edu-author-modal');
    if (!modal) return;
    document.getElementById('author-error').hidden = true;
    document.getElementById('author-id').value = existingLesson ? existingLesson.id : '';
    document.getElementById('author-title').value = existingLesson ? existingLesson.title : '';
    document.getElementById('author-subject').value = existingLesson ? existingLesson.subject : (state.subject !== 'all' ? state.subject : 'it');
    document.getElementById('author-subcategory').value = existingLesson ? (existingLesson.subcategory || '') : '';
    document.getElementById('author-difficulty').value = existingLesson ? (existingLesson.difficulty || 'Intermediate') : 'Intermediate';
    document.getElementById('author-tags').value = existingLesson && Array.isArray(existingLesson.tags) ? existingLesson.tags.join(', ') : '';
    document.getElementById('author-minutes').value = existingLesson ? String(existingLesson.estimatedMinutes || 15) : '15';
    document.getElementById('author-summary').value = existingLesson ? (existingLesson.summary || '') : '';
    const stepsText = existingLesson && existingLesson.humanGuide && Array.isArray(existingLesson.humanGuide.steps)
      ? existingLesson.humanGuide.steps.map(function (s) { return s.title + ' | ' + s.instruction; }).join('\n')
      : '';
    document.getElementById('author-steps').value = stepsText;
    document.getElementById('author-ai-role').value = existingLesson && existingLesson.aiPlaybook ? (existingLesson.aiPlaybook.role || '') : '';
    document.getElementById('author-ai-guardrails').value = existingLesson && existingLesson.aiPlaybook && Array.isArray(existingLesson.aiPlaybook.guardrails)
      ? existingLesson.aiPlaybook.guardrails.join('\n')
      : '';
    updateAuthorPreview();
    modal.hidden = false;
    document.getElementById('author-title').focus();
  }

  function closeAuthorModal() {
    const modal = document.getElementById('edu-author-modal');
    if (modal) modal.hidden = true;
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') lastTriggerEl.focus();
  }

  function openBackupModal() {
    lastTriggerEl = document.activeElement;
    const modal = document.getElementById('edu-backup-modal');
    if (!modal) return;
    document.getElementById('edu-backup-status').hidden = true;
    modal.hidden = false;
    document.getElementById('edu-export-progress').focus();
  }

  function closeBackupModal() {
    const modal = document.getElementById('edu-backup-modal');
    if (modal) modal.hidden = true;
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') lastTriggerEl.focus();
  }

  function focusLesson(id) {
    const all = getAllLessons();
    const target = Engine.getLessonById(all, id);
    if (!target) return false;
    state.subject = 'all';
    state.subcategory = 'all';
    state.difficulty = 'all';
    state.query = '';
    state.selectedId = target.id;
    const searchEl = document.getElementById('edu-search');
    const diffEl = document.getElementById('edu-difficulty');
    if (searchEl) searchEl.value = '';
    if (diffEl) diffEl.value = 'all';
    renderAll();
    const detail = document.getElementById('edu-detail');
    if (detail && typeof detail.scrollIntoView === 'function') {
      detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    return true;
  }

  function bindEvents() {
    const subcat = document.getElementById('edu-subcategory');
    const diff = document.getElementById('edu-difficulty');
    const search = document.getElementById('edu-search');

    if (subcat) {
      subcat.addEventListener('change', function () {
        state.subcategory = subcat.value;
        renderAll();
      });
    }
    if (diff) {
      diff.addEventListener('change', function () {
        state.difficulty = diff.value;
        renderAll();
      });
    }
    if (search) {
      search.addEventListener('input', function () {
        state.query = search.value;
        renderAll();
      });
    }

    document.querySelectorAll('.edu-mode-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.getAttribute('data-mode') || 'split';
        renderModeTabs();
        const active = Engine.getLessonById(getAllLessons(), state.selectedId);
        renderDetail(active, progressStore.getProgress());
      });
    });

    document.getElementById('edu-btn-author').addEventListener('click', function () { openAuthorModal(null); });
    document.getElementById('edu-author-close').addEventListener('click', closeAuthorModal);
    document.getElementById('edu-author-cancel').addEventListener('click', closeAuthorModal);
    document.getElementById('edu-author-backdrop').addEventListener('click', closeAuthorModal);

    document.getElementById('edu-author-form').addEventListener('input', updateAuthorPreview);
    document.getElementById('edu-author-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const draft = parseAuthorDraftFromForm();
      const check = Engine.validateLessonDraft(draft);
      const errEl = document.getElementById('author-error');
      if (!check.valid) {
        errEl.textContent = check.errors.join(' ');
        errEl.hidden = false;
        return;
      }
      try {
        const saved = customStore.save(draft);
        state.subject = saved.subject;
        state.selectedId = saved.id;
        closeAuthorModal();
        showToast('Saved task playbook: ' + saved.title);
        renderAll();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });

    document.getElementById('edu-btn-backup').addEventListener('click', openBackupModal);
    document.getElementById('edu-backup-close').addEventListener('click', closeBackupModal);
    document.getElementById('edu-backup-backdrop').addEventListener('click', closeBackupModal);

    document.getElementById('edu-export-progress').addEventListener('click', function () {
      downloadFile('education-progress.json', progressStore.exportJson(), 'application/json;charset=utf-8');
    });
    document.getElementById('edu-export-custom').addEventListener('click', function () {
      downloadFile('education-custom-tasks.json', customStore.exportJson(), 'application/json;charset=utf-8');
    });

    document.getElementById('edu-import-file').addEventListener('change', function (ev) {
      const file = ev.target.files && ev.target.files[0];
      const statusEl = document.getElementById('edu-backup-status');
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        if (statusEl) {
          statusEl.textContent = 'Import file exceeds 2 MB limit.';
          statusEl.hidden = false;
        }
        ev.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        document.getElementById('edu-import-json').value = String(reader.result || '');
      };
      reader.onerror = function () {
        if (statusEl) {
          statusEl.textContent = 'Failed to read selected file.';
          statusEl.hidden = false;
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('edu-import-submit').addEventListener('click', function () {
      const raw = document.getElementById('edu-import-json').value.trim();
      const statusEl = document.getElementById('edu-backup-status');
      if (!raw) {
        statusEl.textContent = 'Paste JSON or load a .json file first.';
        statusEl.hidden = false;
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.type === 'education-custom-lessons' || Array.isArray(parsed.lessons) || Array.isArray(parsed))) {
          const res = customStore.importJson(parsed);
          statusEl.textContent = 'Imported ' + res.imported + ' custom task(s).';
        } else {
          progressStore.importJson(parsed);
          statusEl.textContent = 'Progress imported and merged.';
        }
        statusEl.hidden = false;
        renderAll();
      } catch (err) {
        statusEl.textContent = 'Import failed: ' + err.message;
        statusEl.hidden = false;
      }
    });

    document.getElementById('edu-btn-reset').addEventListener('click', function () {
      progressStore.resetAll();
      state.practiceResults = Object.create(null);
      showToast('Progress reset');
      renderAll();
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        const authorModal = document.getElementById('edu-author-modal');
        const backupModal = document.getElementById('edu-backup-modal');
        if (authorModal && !authorModal.hidden) closeAuthorModal();
        else if (backupModal && !backupModal.hidden) closeBackupModal();
      }
    });
  }

  root.EducationApp = Object.freeze({
    focusLesson: focusLesson,
    getState: function () { return Object.assign({}, state); },
    getAllLessons: getAllLessons,
    getProgress: function () { return progressStore.getProgress(); }
  });

  bindEvents();
  renderAll();

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('carnsi:auth-changed', function () {
      renderAll();
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
