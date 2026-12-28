/* ==========================================================================
   apps/testing/testing-app.js
   Safe DOM-only controller for the Testing application.
   Supports randomized question/option/item order, collapsible Study Guides,
   per-answer explanations for Math, AI, IT, and Memory, and 6 memory modes.
   Exposes window.TestingApp for AI adapter integration.
   ========================================================================== */
(function () {
  'use strict';

  const Catalog = window.TestingCatalog;
  const Engine = window.TestingEngine;
  if (!Catalog || !Engine) return;

  const ALL_TESTS = Catalog.TESTS.slice();
  const state = {
    area: 'all',
    difficulty: 'all',
    status: 'all',
    query: '',
    selectedId: ALL_TESTS.length ? ALL_TESTS[0].id : '',
    results: Engine.loadResults(),
    draftAnswers: {},
    attempts: {},
    memory: null
  };

  let activeTimers = [];
  let toastTimer = null;

  function clearActiveTimers() {
    while (activeTimers.length) {
      const item = activeTimers.pop();
      if (item.kind === 'interval') clearInterval(item.id);
      else clearTimeout(item.id);
    }
  }

  function addTimeout(fn, ms) {
    const id = setTimeout(fn, ms);
    activeTimers.push({ kind: 'timeout', id: id });
    return id;
  }

  function addInterval(fn, ms) {
    const id = setInterval(fn, ms);
    activeTimers.push({ kind: 'interval', id: id });
    return id;
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const val = attrs[k];
        if (val === undefined || val === null || val === false) return;
        if (k === 'className') node.className = String(val);
        else if (k === 'textContent') node.textContent = String(val);
        else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden' || k === 'open') {
          node[k] = Boolean(val);
        } else if (k.startsWith('on') && typeof val === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), val);
        } else {
          node.setAttribute(k, String(val));
        }
      });
    }
    if (children !== undefined && children !== null) {
      const list = Array.isArray(children) ? children : [children];
      list.forEach(function (child) {
        if (child === undefined || child === null || child === false) return;
        if (typeof child === 'string' || typeof child === 'number') {
          node.appendChild(document.createTextNode(String(child)));
        } else {
          node.appendChild(child);
        }
      });
    }
    return node;
  }

  function showToast(msg) {
    const toast = document.getElementById('tst-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 2600);
  }

  function persistResults() {
    if (!Engine.saveResults(state.results)) {
      showToast('Warning: could not save results to local storage.');
    }
  }

  function ensureKnowledgeAttempt(test, forceNew) {
    if (forceNew || !state.attempts[test.id]) {
      state.attempts[test.id] = Engine.prepareKnowledgeAttempt(test);
    }
    return state.attempts[test.id];
  }

  function ensurePsychologyAttempt(test, forceNew) {
    if (forceNew || !state.attempts[test.id]) {
      state.attempts[test.id] = Engine.preparePsychologyAttempt(test);
    }
    return state.attempts[test.id];
  }

  function saveDraftProgress(testId, answersMap) {
    const existing = state.results[testId];
    if (existing && existing.completed) return;
    const hasAny = Object.keys(answersMap || {}).some(function (k) {
      return answersMap[k] !== undefined && answersMap[k] !== null && String(answersMap[k]).trim() !== '';
    });
    if (!hasAny) return;
    state.results = Engine.recordResult(state.results, testId, {
      status: 'in_progress',
      completed: false,
      draftAnswers: Object.assign({}, answersMap)
    });
    persistResults();
    renderHeader();
    renderAreas();
    renderSidebar();
  }

  function getWorkingDraft(test) {
    if (!state.draftAnswers[test.id]) {
      const existing = state.results[test.id];
      state.draftAnswers[test.id] = existing && existing.draftAnswers
        ? Object.assign({}, existing.draftAnswers)
        : (existing && existing.responses ? Object.assign({}, existing.responses) : {});
    }
    return state.draftAnswers[test.id];
  }

  function renderHeader() {
    const summary = Engine.getGradingSummary(ALL_TESTS, state.results);
    const compGradeEl = document.getElementById('tst-completion-grade');
    const avgGradeEl = document.getElementById('tst-avg-grade');
    const avgPctEl = document.getElementById('tst-avg-pct');
    const labelEl = document.getElementById('tst-progress-label');
    const pctEl = document.getElementById('tst-progress-pct');
    const trackEl = document.getElementById('tst-progress-track');
    const fillEl = document.getElementById('tst-progress-fill');

    if (compGradeEl) compGradeEl.textContent = summary.completionGrade;
    if (avgGradeEl) avgGradeEl.textContent = summary.averageLetterGrade;
    if (avgPctEl) {
      avgPctEl.textContent = summary.averageScorePct !== null
        ? (summary.averageScorePct + '% across ' + summary.scoredCompletedCount + ' scored')
        : 'No scored tests';
    }
    if (labelEl) {
      labelEl.textContent = summary.completedTests + ' / ' + summary.totalTests + ' tests done';
    }
    if (pctEl) pctEl.textContent = summary.completionPct + '%';
    if (trackEl) trackEl.setAttribute('aria-valuenow', String(summary.completionPct));
    if (fillEl) fillEl.style.width = summary.completionPct + '%';
  }

  function renderAreas() {
    const host = document.getElementById('tst-area-cards');
    if (!host) return;
    host.textContent = '';
    const summary = Engine.getGradingSummary(ALL_TESTS, state.results);

    function makeAreaCard(opts) {
      const miniFill = el('div', { className: 'tst-mini-fill' });
      miniFill.style.width = opts.pct + '%';
      return el('button', {
        type: 'button',
        className: 'tst-area-card' + (state.area === opts.id ? ' is-active' : ''),
        'data-area': opts.id,
        onClick: function () {
          state.area = opts.id;
          const filtered = Engine.filterTests(ALL_TESTS, state, state.results);
          if (filtered.length && !filtered.some(function (t) { return t.id === state.selectedId; })) {
            selectTest(filtered[0].id);
            return;
          }
          renderAll();
        }
      }, [
        el('div', { className: 'tst-area-card-head' }, [
          el('span', { className: 'tst-area-card-title', textContent: opts.title }),
          el('span', { className: 'tst-area-grade', textContent: opts.grade })
        ]),
        el('div', { className: 'tst-area-card-meta', textContent: opts.meta }),
        el('div', { className: 'tst-mini-track' }, miniFill)
      ]);
    }

    host.appendChild(makeAreaCard({
      id: 'all',
      title: 'All Areas',
      grade: summary.completionGrade,
      meta: summary.completedTests + '/' + summary.totalTests + ' done (' + summary.completionPct + '%)',
      pct: summary.completionPct
    }));

    summary.areas.forEach(function (a) {
      const scoreSuffix = (a.kind !== 'psychology' && a.averageScorePct !== null)
        ? (' • avg ' + a.averageScorePct + '%')
        : '';
      host.appendChild(makeAreaCard({
        id: a.id,
        title: a.shortName,
        grade: a.letterGrade,
        meta: a.completedTests + '/' + a.totalTests + ' done (' + a.completionPct + '%)' + scoreSuffix,
        pct: a.completionPct
      }));
    });
  }

  function statusBadgeFor(test) {
    const status = Engine.getTestStatus(test.id, state.results);
    const entry = state.results[test.id];
    if (status === 'completed') {
      if (test.kind === 'psychology') {
        const lbl = entry && entry.band ? ('Done • ' + entry.band.label) : 'Completed';
        return el('span', { className: 'tst-badge tst-badge-done', textContent: lbl });
      }
      const txt = entry && typeof entry.scorePct === 'number'
        ? (entry.scorePct + '% (' + Engine.percentageToLetterGrade(entry.scorePct) + ')')
        : 'Done';
      return el('span', { className: 'tst-badge tst-badge-done', textContent: txt });
    }
    if (status === 'in_progress') {
      return el('span', { className: 'tst-badge tst-badge-progress', textContent: 'In progress' });
    }
    return el('span', { className: 'tst-badge', textContent: 'Not started' });
  }

  function renderSidebar() {
    const listHost = document.getElementById('tst-test-list');
    const countEl = document.getElementById('tst-list-count');
    const emptyEl = document.getElementById('tst-list-empty');
    const metaEl = document.getElementById('tst-toolbar-meta');
    if (!listHost) return;

    const filtered = Engine.filterTests(ALL_TESTS, state, state.results);
    listHost.textContent = '';
    if (countEl) countEl.textContent = filtered.length + ' test' + (filtered.length === 1 ? '' : 's');
    if (metaEl) metaEl.textContent = 'Showing ' + filtered.length + ' of ' + ALL_TESTS.length + ' total tests';
    if (emptyEl) emptyEl.hidden = filtered.length > 0;

    filtered.forEach(function (t) {
      const areaMeta = Catalog.AREAS[t.area];
      listHost.appendChild(el('button', {
        type: 'button',
        role: 'listitem',
        className: 'tst-test-item' + (t.id === state.selectedId ? ' is-selected' : ''),
        onClick: function () { selectTest(t.id); }
      }, [
        el('div', { className: 'tst-test-item-top' }, [
          el('span', { className: 'tst-test-item-title', textContent: t.title }),
          statusBadgeFor(t)
        ]),
        el('div', { className: 'tst-test-item-meta' }, [
          el('span', { className: 'tst-badge tst-badge-area-' + t.area, textContent: areaMeta ? areaMeta.shortName : t.area }),
          el('span', { textContent: t.difficulty }),
          el('span', { textContent: t.estimatedMinutes + ' min' })
        ])
      ]));
    });
  }

  function selectTest(testId) {
    clearActiveTimers();
    state.memory = null;
    state.selectedId = testId;
    renderAll();
  }

  function renderDetailHeader(test) {
    const areaMeta = Catalog.AREAS[test.area];
    return el('div', { className: 'tst-detail-header' }, [
      el('div', null, [
        el('div', { className: 'tst-detail-badges' }, [
          el('span', { className: 'tst-badge tst-badge-area-' + test.area, textContent: areaMeta ? areaMeta.name : test.area }),
          el('span', { className: 'tst-badge', textContent: test.difficulty }),
          el('span', { className: 'tst-badge', textContent: '~' + test.estimatedMinutes + ' min' }),
          el('span', { className: 'tst-badge', textContent: 'Randomized' }),
          statusBadgeFor(test)
        ]),
        el('h2', { className: 'tst-detail-title', textContent: test.title }),
        el('p', { className: 'tst-detail-summary', textContent: test.summary })
      ])
    ]);
  }

  function renderStudyGuide(test) {
    const g = test.studyGuide;
    if (!g) return null;
    const body = el('div', { className: 'tst-study-body' });
    if (g.overview) body.appendChild(el('p', { textContent: g.overview }));

    if (Array.isArray(g.keyConcepts) && g.keyConcepts.length) {
      body.appendChild(el('h4', { textContent: 'Key Concepts' }));
      const ul = el('ul', { className: 'tst-study-list' });
      g.keyConcepts.forEach(function (c) {
        ul.appendChild(el('li', null, [
          el('strong', { textContent: c.term + ': ' }),
          document.createTextNode(c.explanation)
        ]));
      });
      body.appendChild(ul);
    }

    if (Array.isArray(g.workedExamples) && g.workedExamples.length) {
      body.appendChild(el('h4', { textContent: 'Worked Examples & Strategies' }));
      const ul = el('ul', { className: 'tst-study-list' });
      g.workedExamples.forEach(function (ex) {
        ul.appendChild(el('li', { textContent: ex }));
      });
      body.appendChild(ul);
    }

    if (Array.isArray(g.commonPitfalls) && g.commonPitfalls.length) {
      body.appendChild(el('h4', { textContent: 'Common Pitfalls' }));
      const ul = el('ul', { className: 'tst-study-list' });
      g.commonPitfalls.forEach(function (p) {
        ul.appendChild(el('li', { textContent: p }));
      });
      body.appendChild(ul);
    }

    return el('details', { className: 'tst-study-guide' }, [
      el('summary', { textContent: 'Study Guide & Education Material' }),
      body
    ]);
  }

  function renderKnowledgeRunner(host, test) {
    const existing = state.results[test.id];
    const submitted = Boolean(existing && existing.completed);
    const attempt = (!submitted)
      ? ensureKnowledgeAttempt(test, false)
      : {
          testId: test.id,
          questions: (existing.attemptQuestions && existing.attemptQuestions.length)
            ? existing.attemptQuestions
            : test.questions
        };
    const questions = attempt.questions;
    const answers = submitted && existing.answers ? existing.answers : getWorkingDraft(test);
    const detailMap = {};
    if (submitted && Array.isArray(existing.details)) {
      existing.details.forEach(function (d) {
        if (d && typeof d.id === 'string') detailMap[d.id] = d;
      });
    }

    if (submitted) {
      host.appendChild(el('div', {
        className: 'tst-result-banner ' + (existing.passed ? 'is-pass' : 'is-fail')
      }, [
        el('div', null, [
          el('div', { className: 'tst-result-score', textContent: existing.scorePct + '% — Grade ' + Engine.percentageToLetterGrade(existing.scorePct) }),
          el('div', { textContent: existing.correctCount + ' / ' + existing.totalQuestions + ' correct' + (existing.passed ? ' • Passed' : ' • Keep practicing (70% to pass)') })
        ]),
        el('button', {
          type: 'button',
          className: 'tst-btn tst-btn-primary',
          onClick: function () {
            state.draftAnswers[test.id] = {};
            ensureKnowledgeAttempt(test, true);
            delete state.results[test.id];
            persistResults();
            renderAll();
            showToast('Loaded a new randomized set.');
          }
        }, 'Retake (New Random Set)')
      ]));
    } else {
      host.appendChild(el('div', { className: 'tst-runner-actions' }, [
        el('span', { className: 'tst-mem-status', textContent: 'Showing ' + questions.length + ' randomized questions from a bank of ' + test.questions.length + ' (choices shuffled).' }),
        el('button', {
          type: 'button',
          className: 'tst-btn',
          onClick: function () {
            state.draftAnswers[test.id] = {};
            ensureKnowledgeAttempt(test, true);
            delete state.results[test.id];
            persistResults();
            renderAll();
            showToast('Shuffled a new random set.');
          }
        }, 'New Random Set')
      ]));
    }

    const qList = el('div', { className: 'tst-q-list' });
    questions.forEach(function (q, idx) {
      const det = detailMap[q.id];
      const cls = 'tst-q-card' + (submitted && det ? (det.correct ? ' is-correct' : ' is-wrong') : '');
      const card = el('div', { className: cls }, [
        el('p', { className: 'tst-q-prompt', textContent: (idx + 1) + '. ' + q.prompt })
      ]);

      if (q.type === 'choice') {
        const optsWrap = el('div', { className: 'tst-options' });
        q.options.forEach(function (optText, optIdx) {
          const isChecked = answers[q.id] !== undefined && Number(answers[q.id]) === optIdx;
          const radio = el('input', {
            type: 'radio',
            name: 'tst-' + test.id + '-' + q.id,
            value: String(optIdx),
            checked: isChecked,
            disabled: submitted,
            onChange: function () {
              answers[q.id] = optIdx;
              saveDraftProgress(test.id, answers);
            }
          });
          optsWrap.appendChild(el('label', { className: 'tst-option' }, [radio, el('span', { textContent: optText })]));
        });
        card.appendChild(optsWrap);
      } else {
        const inp = el('input', {
          type: 'text',
          className: 'tst-input',
          placeholder: 'Enter numeric answer',
          value: answers[q.id] !== undefined ? String(answers[q.id]) : '',
          disabled: submitted,
          onInput: function (e) {
            answers[q.id] = e.target.value;
          },
          onBlur: function () {
            saveDraftProgress(test.id, answers);
          }
        });
        card.appendChild(inp);
      }

      if (submitted && det) {
        const breakdown = el('div', { className: 'tst-answer-breakdown' }, [
          el('div', { className: 'tst-breakdown-title', textContent: 'Answer Explanations' })
        ]);
        if (det.type === 'choice' && Array.isArray(det.optionBreakdowns)) {
          det.optionBreakdowns.forEach(function (ob) {
            let itemCls = 'tst-opt-explain';
            let tag = 'Option';
            if (ob.isCorrect) {
              itemCls += ' is-correct';
              tag = ob.isSelected ? 'Correct • Your Answer' : 'Correct Answer';
            } else if (ob.isSelected) {
              itemCls += ' is-selected-wrong';
              tag = 'Your Answer (Incorrect)';
            } else {
              tag = 'Why Incorrect';
            }
            breakdown.appendChild(el('div', { className: itemCls }, [
              el('div', { className: 'tst-opt-head' }, [
                el('span', { textContent: ob.text }),
                el('span', { className: 'tst-opt-tag', textContent: tag })
              ]),
              el('div', { textContent: ob.explanation })
            ]));
          });
        } else {
          breakdown.appendChild(el('div', {
            className: 'tst-opt-explain ' + (det.correct ? 'is-correct' : 'is-selected-wrong')
          }, [
            el('div', { className: 'tst-opt-head' }, [
              el('span', { textContent: 'Expected: ' + det.expectedAnswer + ' | Your answer: ' + (det.given === '' ? '(blank)' : det.given) }),
              el('span', { className: 'tst-opt-tag', textContent: det.correct ? 'Correct' : 'Incorrect' })
            ]),
            el('div', { textContent: 'Worked solution: ' + (det.explanation || q.explanation) }),
            det.commonMistake ? el('div', { textContent: 'Common mistake: ' + det.commonMistake }) : null
          ]));
        }
        card.appendChild(breakdown);
      }

      qList.appendChild(card);
    });

    host.appendChild(qList);

    if (!submitted) {
      host.appendChild(el('div', { className: 'tst-runner-actions' }, [
        el('button', {
          type: 'button',
          className: 'tst-btn tst-btn-primary',
          onClick: function () {
            const graded = Engine.gradeKnowledgeTest(test, answers, questions);
            if (!graded.ok) {
              showToast(graded.error || 'Could not grade test.');
              return;
            }
            state.results = Engine.recordResult(state.results, test.id, {
              status: 'completed',
              completed: true,
              kind: 'knowledge',
              correctCount: graded.correctCount,
              totalQuestions: graded.totalQuestions,
              scorePct: graded.scorePct,
              letterGrade: graded.letterGrade,
              passed: graded.passed,
              details: graded.details,
              answers: Object.assign({}, answers),
              attemptQuestions: questions.slice()
            });
            persistResults();
            renderAll();
            showToast('Graded: ' + graded.scorePct + '% (' + graded.letterGrade + ')');
          }
        }, 'Submit & Grade Test'),
        el('button', {
          type: 'button',
          className: 'tst-btn',
          onClick: function () {
            state.draftAnswers[test.id] = {};
            delete state.results[test.id];
            persistResults();
            renderAll();
          }
        }, 'Clear Answers')
      ]));
    }
  }

  function renderPsychologyRunner(host, test) {
    const existing = state.results[test.id];
    const submitted = Boolean(existing && existing.completed);
    const attempt = (!submitted)
      ? ensurePsychologyAttempt(test, false)
      : { testId: test.id, items: (existing.attemptItems && existing.attemptItems.length) ? existing.attemptItems : test.items };
    const responses = submitted && existing.responses ? existing.responses : getWorkingDraft(test);
    const errorEl = el('p', { className: 'tst-error-msg', hidden: true });

    host.appendChild(el('div', { className: 'tst-disclaimer' }, [
      el('strong', { textContent: 'Important Notice: ' }),
      document.createTextNode(test.disclaimer || Catalog.PSYCH_DISCLAIMER)
    ]));

    if (submitted && existing.band) {
      host.appendChild(el('div', { className: 'tst-result-banner is-psych' }, [
        el('div', null, [
          el('div', { className: 'tst-result-score', textContent: existing.band.label + ' (' + existing.totalScore + ' / ' + existing.maxScore + ')' }),
          el('div', { textContent: existing.band.summary })
        ]),
        el('button', {
          type: 'button',
          className: 'tst-btn tst-btn-primary',
          onClick: function () {
            state.draftAnswers[test.id] = {};
            ensurePsychologyAttempt(test, true);
            delete state.results[test.id];
            persistResults();
            renderAll();
          }
        }, 'Retake Screener')
      ]));
    }

    const qList = el('div', { className: 'tst-q-list' });
    attempt.items.forEach(function (item, idx) {
      const row = el('div', { className: 'tst-likert-row' });
      test.scale.forEach(function (sc) {
        const selected = responses[item.id] !== undefined && Number(responses[item.id]) === sc.value;
        row.appendChild(el('button', {
          type: 'button',
          className: 'tst-likert-btn' + (selected ? ' is-selected' : ''),
          disabled: submitted,
          'aria-pressed': String(selected),
          onClick: function () {
            responses[item.id] = sc.value;
            saveDraftProgress(test.id, responses);
            renderDetail();
          }
        }, sc.value + ' · ' + sc.label));
      });
      qList.appendChild(el('div', { className: 'tst-q-card' }, [
        el('p', { className: 'tst-q-prompt', textContent: (idx + 1) + '. ' + item.text }),
        row
      ]));
    });

    host.appendChild(qList);
    host.appendChild(errorEl);

    if (!submitted) {
      host.appendChild(el('div', { className: 'tst-runner-actions' }, [
        el('button', {
          type: 'button',
          className: 'tst-btn tst-btn-primary',
          onClick: function () {
            const scored = Engine.scorePsychologyTest(test, responses);
            if (!scored.ok) {
              errorEl.textContent = scored.error;
              errorEl.hidden = false;
              return;
            }
            errorEl.hidden = true;
            state.results = Engine.recordResult(state.results, test.id, {
              status: 'completed',
              completed: true,
              kind: 'psychology',
              totalScore: scored.totalScore,
              maxScore: scored.maxScore,
              scorePct: scored.scorePct,
              band: scored.band,
              responses: Object.assign({}, responses),
              attemptItems: attempt.items.slice()
            });
            persistResults();
            renderAll();
            showToast('Screener complete: ' + scored.band.label);
          }
        }, 'Score Self-Screener'),
        el('button', {
          type: 'button',
          className: 'tst-btn',
          onClick: function () {
            state.draftAnswers[test.id] = {};
            delete state.results[test.id];
            persistResults();
            renderAll();
          }
        }, 'Clear Responses')
      ]));
    }
  }

  function finishMemoryTest(test, metrics) {
    clearActiveTimers();
    const scored = Engine.scoreMemoryResult(test, metrics);
    if (!scored.ok) {
      showToast(scored.error || 'Could not score memory test.');
      return;
    }
    state.memory = null;
    state.results = Engine.recordResult(state.results, test.id, {
      status: 'completed',
      completed: true,
      kind: 'memory',
      scorePct: scored.scorePct,
      letterGrade: scored.letterGrade,
      passed: scored.passed,
      summary: scored.summary,
      metrics: scored.metrics,
      answerExplanations: scored.answerExplanations
    });
    persistResults();
    renderAll();
    showToast('Memory score: ' + scored.scorePct + '% (' + scored.letterGrade + ')');
  }

  function randomDigitString(len) {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += String(Math.floor(Math.random() * 10));
    }
    return out;
  }

  function renderDigitSpanCommon(host, test, isReverse) {
    const cfg = test.config;
    const m = state.memory;
    const stage = el('div', { className: 'tst-mem-stage' });

    if (!m || m.testId !== test.id) {
      const desc = isReverse
        ? ('Complete ' + cfg.lengths.length + ' rounds (' + cfg.lengths.join(', ') + ' digits). Type each sequence BACKWARD.')
        : ('Complete ' + cfg.lengths.length + ' rounds (' + cfg.lengths.join(', ') + ' digits). Type each sequence in exact order.');
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: desc }));
      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn tst-btn-primary',
        onClick: function () {
          state.memory = {
            testId: test.id,
            phase: 'showing',
            roundIdx: 0,
            currentSeq: '',
            shownChar: '',
            roundsPassed: 0,
            digitsCorrect: 0,
            totalDigits: cfg.lengths.reduce(function (a, b) { return a + b; }, 0),
            rounds: [],
            lastFeedback: ''
          };
          startDigitRound(test);
        }
      }, isReverse ? 'Start Reverse Digit Span' : 'Start Digit Span'));
      host.appendChild(stage);
      return;
    }

    stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Round ' + (m.roundIdx + 1) + ' of ' + cfg.lengths.length + ' — ' + cfg.lengths[m.roundIdx] + ' digits' }));
    if (m.lastFeedback) {
      stage.appendChild(el('p', { className: 'tst-explanation', textContent: m.lastFeedback }));
    }

    if (m.phase === 'showing') {
      stage.appendChild(el('div', { className: 'tst-digit-box', textContent: m.shownChar || '•' }));
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Watch carefully...' }));
    } else {
      const inp = el('input', {
        type: 'text',
        className: 'tst-input',
        inputmode: 'numeric',
        placeholder: (isReverse ? 'Type REVERSED (' : 'Type all ') + cfg.lengths[m.roundIdx] + ' digits' + (isReverse ? ')' : ''),
        value: m.inputValue || '',
        onInput: function (e) { m.inputValue = e.target.value.replace(/\D/g, ''); e.target.value = m.inputValue; }
      });
      stage.appendChild(inp);
      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn tst-btn-primary',
        onClick: function () {
          const guess = String(m.inputValue || '').trim();
          const shown = m.currentSeq;
          const expected = isReverse ? shown.split('').reverse().join('') : shown;
          let matchedDigits = 0;
          for (let i = 0; i < expected.length; i++) {
            if (guess[i] === expected[i]) matchedDigits++;
          }
          m.digitsCorrect += matchedDigits;
          const exact = guess === expected;
          if (exact) m.roundsPassed++;
          m.rounds.push({ shown: shown, expected: expected, given: guess, matched: matchedDigits, exact: exact });
          m.lastFeedback = exact
            ? ('Round ' + (m.roundIdx + 1) + ' exact match (' + expected + ')!')
            : ('Round ' + (m.roundIdx + 1) + ': entered ' + (guess || 'nothing') + ', expected ' + expected + ' (' + matchedDigits + '/' + expected.length + ' digits).');
          m.roundIdx++;
          m.inputValue = '';
          if (m.roundIdx >= cfg.lengths.length) {
            finishMemoryTest(test, {
              roundsPassed: m.roundsPassed,
              totalRounds: cfg.lengths.length,
              digitsCorrect: m.digitsCorrect,
              totalDigits: m.totalDigits,
              rounds: m.rounds
            });
          } else {
            startDigitRound(test);
          }
        }
      }, 'Submit Round'));
      addTimeout(function () { inp.focus(); }, 20);
    }

    host.appendChild(stage);
  }

  function startDigitRound(test) {
    clearActiveTimers();
    const cfg = test.config;
    const m = state.memory;
    const len = cfg.lengths[m.roundIdx];
    m.phase = 'showing';
    m.currentSeq = randomDigitString(len);
    m.shownChar = '';
    renderDetail();

    for (let i = 0; i < len; i++) {
      (function (idx) {
        addTimeout(function () {
          if (!state.memory || state.memory.testId !== test.id) return;
          state.memory.shownChar = state.memory.currentSeq[idx];
          renderDetail();
        }, idx * (cfg.displayMs + cfg.gapMs));
        addTimeout(function () {
          if (!state.memory || state.memory.testId !== test.id) return;
          state.memory.shownChar = '';
          renderDetail();
        }, idx * (cfg.displayMs + cfg.gapMs) + cfg.displayMs);
      })(i);
    }

    addTimeout(function () {
      if (!state.memory || state.memory.testId !== test.id) return;
      state.memory.phase = 'input';
      renderDetail();
    }, len * (cfg.displayMs + cfg.gapMs));
  }

  function pickUniqueIndices(total, count) {
    const pool = [];
    for (let i = 0; i < total; i++) pool.push(i);
    return Engine.shuffleWithRng(pool).slice(0, count);
  }

  function tileCoordLabel(idx, size) {
    return 'R' + (Math.floor(idx / size) + 1) + 'C' + ((idx % size) + 1);
  }

  function renderPatternGrid(host, test) {
    const cfg = test.config;
    const totalCells = cfg.gridSize * cfg.gridSize;
    const m = state.memory;
    const stage = el('div', { className: 'tst-mem-stage' });

    if (!m || m.testId !== test.id) {
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Complete ' + cfg.counts.length + ' random rounds highlighting ' + cfg.counts.join(', ') + ' tiles on a 4×4 grid.' }));
      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn tst-btn-primary',
        onClick: function () {
          state.memory = {
            testId: test.id,
            phase: 'showing',
            roundIdx: 0,
            targets: [],
            selected: [],
            correctTiles: 0,
            totalTiles: cfg.counts.reduce(function (a, b) { return a + b; }, 0),
            wrongClicks: 0,
            rounds: [],
            lastFeedback: ''
          };
          startPatternRound(test, totalCells);
        }
      }, 'Start Pattern Matrix'));
      host.appendChild(stage);
      return;
    }

    const needed = cfg.counts[m.roundIdx];
    stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Round ' + (m.roundIdx + 1) + ' of ' + cfg.counts.length + ' — Memorize ' + needed + ' tiles' }));
    if (m.lastFeedback) {
      stage.appendChild(el('p', { className: 'tst-explanation', textContent: m.lastFeedback }));
    }

    const grid = el('div', { className: 'tst-mem-grid' });
    const targetSet = new Set(m.targets);
    const selectedSet = new Set(m.selected);

    for (let i = 0; i < totalCells; i++) {
      let cls = 'tst-mem-cell';
      if (m.phase === 'showing' && targetSet.has(i)) cls += ' is-target';
      else if (m.phase === 'input' && selectedSet.has(i)) cls += ' is-selected';

      (function (idx) {
        grid.appendChild(el('button', {
          type: 'button',
          className: cls,
          disabled: m.phase !== 'input',
          'aria-label': 'Tile ' + tileCoordLabel(idx, cfg.gridSize),
          onClick: function () {
            if (m.phase !== 'input') return;
            const pos = m.selected.indexOf(idx);
            if (pos >= 0) m.selected.splice(pos, 1);
            else m.selected.push(idx);
            renderDetail();
          }
        }, ''));
      })(i);
    }

    stage.appendChild(grid);

    if (m.phase === 'showing') {
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Memorize the highlighted pattern...' }));
    } else {
      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn tst-btn-primary',
        onClick: function () {
          let hits = 0;
          let wrong = 0;
          m.selected.forEach(function (idx) {
            if (targetSet.has(idx)) hits++;
            else wrong++;
          });
          m.correctTiles += hits;
          m.wrongClicks += wrong;
          m.rounds.push({
            needed: needed,
            hits: hits,
            wrong: wrong,
            targetLabels: m.targets.slice().sort(function (a, b) { return a - b; }).map(function (i) { return tileCoordLabel(i, cfg.gridSize); })
          });
          m.lastFeedback = 'Round ' + (m.roundIdx + 1) + ': ' + hits + '/' + needed + ' target tiles recalled, ' + wrong + ' extra wrong click(s).';
          m.roundIdx++;
          if (m.roundIdx >= cfg.counts.length) {
            finishMemoryTest(test, {
              correctTiles: m.correctTiles,
              totalTiles: m.totalTiles,
              wrongClicks: m.wrongClicks,
              rounds: m.rounds
            });
          } else {
            startPatternRound(test, totalCells);
          }
        }
      }, 'Submit Pattern (' + m.selected.length + ' selected)'));
    }

    host.appendChild(stage);
  }

  function startPatternRound(test, totalCells) {
    clearActiveTimers();
    const cfg = test.config;
    const m = state.memory;
    m.phase = 'showing';
    m.targets = pickUniqueIndices(totalCells, cfg.counts[m.roundIdx]);
    m.selected = [];
    renderDetail();

    addTimeout(function () {
      if (!state.memory || state.memory.testId !== test.id) return;
      state.memory.phase = 'input';
      renderDetail();
    }, cfg.showMs);
  }

  function renderWordRecall(host, test) {
    const cfg = test.config;
    const m = state.memory;
    const stage = el('div', { className: 'tst-mem-stage' });

    if (!m || m.testId !== test.id) {
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Study ' + (cfg.studyCount || 10) + ' random words for ' + cfg.studySeconds + ' seconds, then recall them from a shuffled list.' }));
      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn tst-btn-primary',
        onClick: function () {
          const prep = Engine.prepareMemoryAttempt(test);
          state.memory = {
            testId: test.id,
            phase: 'study',
            secondsLeft: cfg.studySeconds,
            studyWords: prep.studyWords,
            recognitionOptions: prep.recognitionOptions,
            targetsInRecognition: prep.targetsInRecognition,
            checkedWords: {},
            freeRecallText: ''
          };
          clearActiveTimers();
          addInterval(function () {
            if (!state.memory || state.memory.testId !== test.id || state.memory.phase !== 'study') {
              clearActiveTimers();
              return;
            }
            state.memory.secondsLeft--;
            if (state.memory.secondsLeft <= 0) {
              clearActiveTimers();
              state.memory.phase = 'recall';
            }
            renderDetail();
          }, 1000);
          renderDetail();
        }
      }, 'Start Word Study'));
      host.appendChild(stage);
      return;
    }

    if (m.phase === 'study') {
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Memorize these words — ' + m.secondsLeft + 's remaining' }));
      const grid = el('div', { className: 'tst-word-grid' });
      m.studyWords.forEach(function (w) {
        grid.appendChild(el('div', { className: 'tst-word-chip', textContent: w }));
      });
      stage.appendChild(grid);
      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn',
        onClick: function () {
          clearActiveTimers();
          m.phase = 'recall';
          renderDetail();
        }
      }, 'I Am Ready Early'));
    } else {
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Select every word you saw during the study phase.' }));
      const grid = el('div', { className: 'tst-word-grid' });
      m.recognitionOptions.forEach(function (word) {
        const chk = el('input', {
          type: 'checkbox',
          checked: Boolean(m.checkedWords[word]),
          onChange: function (e) { m.checkedWords[word] = e.target.checked; }
        });
        grid.appendChild(el('label', { className: 'tst-word-option' }, [chk, el('span', { textContent: word })]));
      });
      stage.appendChild(grid);

      const freeBox = el('textarea', {
        rows: '2',
        placeholder: 'Optional bonus: type any words you recall separated by spaces or commas',
        value: m.freeRecallText || '',
        onInput: function (e) { m.freeRecallText = e.target.value; }
      });
      stage.appendChild(el('label', { className: 'tst-free-recall' }, [
        el('span', { className: 'tst-field-label', textContent: 'Optional Free Recall (30% weight if provided)' }),
        freeBox
      ]));

      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn tst-btn-primary',
        onClick: function () {
          const targetSet = new Set(m.targetsInRecognition);
          let hits = 0;
          let falseAlarms = 0;
          const wordDetails = m.recognitionOptions.map(function (w) {
            const isTarget = targetSet.has(w);
            const selected = Boolean(m.checkedWords[w]);
            if (selected) {
              if (isTarget) hits++;
              else falseAlarms++;
            }
            return { word: w, isTarget: isTarget, selected: selected };
          });
          const studySet = new Set(m.studyWords);
          const freeTokens = String(m.freeRecallText || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
          const uniqueFree = new Set(freeTokens);
          let freeRecallHits = 0;
          uniqueFree.forEach(function (tok) {
            if (studySet.has(tok)) freeRecallHits++;
          });
          finishMemoryTest(test, {
            hits: hits,
            totalTargets: m.targetsInRecognition.length,
            falseAlarms: falseAlarms,
            usedFreeRecall: freeTokens.length > 0,
            freeRecallHits: freeRecallHits,
            freeRecallTotal: m.studyWords.length,
            wordDetails: wordDetails
          });
        }
      }, 'Submit Word Recall'));
    }

    host.appendChild(stage);
  }

  function renderPairMatch(host, test) {
    const cfg = test.config;
    const m = state.memory;
    const stage = el('div', { className: 'tst-mem-stage' });

    if (!m || m.testId !== test.id) {
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Match 8 randomly selected pairs shuffled on the 4×4 board. Fewer moves earns a higher grade.' }));
      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn tst-btn-primary',
        onClick: function () {
          const prep = Engine.prepareMemoryAttempt(test);
          state.memory = {
            testId: test.id,
            pairs: prep.pairs,
            deck: prep.deck,
            openIndices: [],
            matchedIds: {},
            pairsFound: [],
            moves: 0,
            locked: false
          };
          renderDetail();
        }
      }, 'Start Pair Concentration'));
      host.appendChild(stage);
      return;
    }

    const matchedCount = Object.keys(m.matchedIds).length;
    stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Moves: ' + m.moves + ' • Matched: ' + matchedCount + ' / ' + m.pairs.length }));
    const grid = el('div', { className: 'tst-mem-grid' });

    m.deck.forEach(function (card, idx) {
      const isMatched = Boolean(m.matchedIds[card.pairId]);
      const isOpen = m.openIndices.indexOf(idx) >= 0;
      const cls = 'tst-pair-card' + (isMatched ? ' is-matched' : (isOpen ? ' is-open' : ''));
      grid.appendChild(el('button', {
        type: 'button',
        className: cls,
        disabled: isMatched || m.locked,
        'aria-label': (isMatched || isOpen) ? card.label : 'Hidden card ' + (idx + 1),
        onClick: function () {
          if (m.locked || isMatched || isOpen) return;
          m.openIndices.push(idx);
          if (m.openIndices.length === 2) {
            m.moves++;
            const a = m.deck[m.openIndices[0]];
            const b = m.deck[m.openIndices[1]];
            if (a.pairId === b.pairId) {
              m.matchedIds[a.pairId] = true;
              m.pairsFound.push({ symbol: a.symbol, label: a.label, moveNumber: m.moves });
              m.openIndices = [];
              if (Object.keys(m.matchedIds).length === m.pairs.length) {
                finishMemoryTest(test, {
                  optimalMoves: cfg.optimalMoves || m.pairs.length,
                  moves: m.moves,
                  pairsMatched: m.pairs.length,
                  totalPairs: m.pairs.length,
                  pairsFound: m.pairsFound
                });
                return;
              }
            } else {
              m.locked = true;
              addTimeout(function () {
                if (!state.memory || state.memory.testId !== test.id) return;
                state.memory.openIndices = [];
                state.memory.locked = false;
                renderDetail();
              }, 650);
            }
          }
          renderDetail();
        }
      }, (isMatched || isOpen) ? card.symbol : '?'));
    });

    stage.appendChild(grid);
    host.appendChild(stage);
  }

  function renderSequenceOrder(host, test) {
    const cfg = test.config;
    const m = state.memory;
    const stage = el('div', { className: 'tst-mem-stage' });

    if (!m || m.testId !== test.id) {
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Watch random conceptual items appear one by one across ' + cfg.lengths.length + ' rounds (' + cfg.lengths.join(', ') + ' items), then click them back in exact order.' }));
      stage.appendChild(el('button', {
        type: 'button',
        className: 'tst-btn tst-btn-primary',
        onClick: function () {
          const prep = Engine.prepareMemoryAttempt(test);
          state.memory = {
            testId: test.id,
            phase: 'showing',
            roundIdx: 0,
            planRounds: prep.rounds,
            shownItem: '',
            picked: [],
            roundsPassed: 0,
            positionsCorrect: 0,
            totalPositions: prep.rounds.reduce(function (acc, r) { return acc + r.sequence.length; }, 0),
            rounds: [],
            lastFeedback: ''
          };
          startSequenceRound(test);
        }
      }, 'Start Serial Order Recall'));
      host.appendChild(stage);
      return;
    }

    const roundPlan = m.planRounds[m.roundIdx];
    stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Round ' + (m.roundIdx + 1) + ' of ' + m.planRounds.length + ' — ' + roundPlan.sequence.length + ' items' }));
    if (m.lastFeedback) {
      stage.appendChild(el('p', { className: 'tst-explanation', textContent: m.lastFeedback }));
    }

    if (m.phase === 'showing') {
      stage.appendChild(el('div', { className: 'tst-seq-box', textContent: m.shownItem || '•' }));
      stage.appendChild(el('p', { className: 'tst-mem-status', textContent: 'Remember the exact order...' }));
    } else {
      const pills = el('div', { className: 'tst-seq-pills' });
      m.picked.forEach(function (item, idx) {
        pills.appendChild(el('span', { className: 'tst-badge tst-badge-area-memory', textContent: (idx + 1) + '. ' + item }));
      });
      stage.appendChild(pills);

      const choices = el('div', { className: 'tst-seq-choices' });
      roundPlan.choices.forEach(function (item) {
        const used = m.picked.indexOf(item) >= 0;
        choices.appendChild(el('button', {
          type: 'button',
          className: 'tst-seq-btn',
          disabled: used,
          onClick: function () {
            if (used) return;
            m.picked.push(item);
            renderDetail();
          }
        }, item));
      });
      stage.appendChild(choices);

      stage.appendChild(el('div', { className: 'tst-runner-actions' }, [
        el('button', {
          type: 'button',
          className: 'tst-btn',
          disabled: m.picked.length === 0,
          onClick: function () {
            m.picked.pop();
            renderDetail();
          }
        }, 'Undo Last'),
        el('button', {
          type: 'button',
          className: 'tst-btn tst-btn-primary',
          onClick: function () {
            const expected = roundPlan.sequence;
            const given = m.picked.slice();
            let matched = 0;
            for (let i = 0; i < expected.length; i++) {
              if (given[i] === expected[i]) matched++;
            }
            const exact = given.length === expected.length && matched === expected.length;
            m.positionsCorrect += matched;
            if (exact) m.roundsPassed++;
            m.rounds.push({ expected: expected, given: given, matched: matched, exact: exact });
            m.lastFeedback = exact
              ? ('Round ' + (m.roundIdx + 1) + ' exact order!')
              : ('Round ' + (m.roundIdx + 1) + ': ' + matched + '/' + expected.length + ' exact positions.');
            m.roundIdx++;
            m.picked = [];
            if (m.roundIdx >= m.planRounds.length) {
              finishMemoryTest(test, {
                roundsPassed: m.roundsPassed,
                totalRounds: m.planRounds.length,
                positionsCorrect: m.positionsCorrect,
                totalPositions: m.totalPositions,
                rounds: m.rounds
              });
            } else {
              startSequenceRound(test);
            }
          }
        }, 'Submit Order (' + m.picked.length + '/' + roundPlan.sequence.length + ')')
      ]));
    }

    host.appendChild(stage);
  }

  function startSequenceRound(test) {
    clearActiveTimers();
    const cfg = test.config;
    const m = state.memory;
    const seq = m.planRounds[m.roundIdx].sequence;
    m.phase = 'showing';
    m.shownItem = '';
    renderDetail();

    for (let i = 0; i < seq.length; i++) {
      (function (idx) {
        addTimeout(function () {
          if (!state.memory || state.memory.testId !== test.id) return;
          state.memory.shownItem = seq[idx];
          renderDetail();
        }, idx * (cfg.displayMs + cfg.gapMs));
        addTimeout(function () {
          if (!state.memory || state.memory.testId !== test.id) return;
          state.memory.shownItem = '';
          renderDetail();
        }, idx * (cfg.displayMs + cfg.gapMs) + cfg.displayMs);
      })(i);
    }

    addTimeout(function () {
      if (!state.memory || state.memory.testId !== test.id) return;
      state.memory.phase = 'input';
      renderDetail();
    }, seq.length * (cfg.displayMs + cfg.gapMs));
  }

  function renderMemoryRunner(host, test) {
    const existing = state.results[test.id];
    if (existing && existing.completed && (!state.memory || state.memory.testId !== test.id)) {
      host.appendChild(el('div', {
        className: 'tst-result-banner ' + (existing.passed ? 'is-pass' : 'is-fail')
      }, [
        el('div', null, [
          el('div', { className: 'tst-result-score', textContent: existing.scorePct + '% — Grade ' + Engine.percentageToLetterGrade(existing.scorePct) }),
          el('div', { textContent: existing.summary || 'Completed memory exercise.' })
        ]),
        el('button', {
          type: 'button',
          className: 'tst-btn tst-btn-primary',
          onClick: function () {
            clearActiveTimers();
            state.memory = null;
            delete state.results[test.id];
            persistResults();
            renderAll();
          }
        }, 'Try Again (New Random Set)')
      ]));

      if (Array.isArray(existing.answerExplanations) && existing.answerExplanations.length) {
        const expWrap = el('div', { className: 'tst-mem-explanations' }, [
          el('div', { className: 'tst-breakdown-title', textContent: 'Round & Item Answer Explanations' })
        ]);
        existing.answerExplanations.forEach(function (item) {
          expWrap.appendChild(el('div', {
            className: 'tst-mem-exp-card ' + (item.correct ? 'is-correct' : 'is-wrong')
          }, [
            el('div', { className: 'tst-opt-head' }, [
              el('span', { textContent: item.label }),
              el('span', { className: 'tst-opt-tag', textContent: item.correct ? 'Correct' : 'Review' })
            ]),
            el('div', { textContent: 'Expected: ' + item.expected + ' | Your answer: ' + item.given }),
            el('div', { textContent: item.explanation })
          ]));
        });
        host.appendChild(expWrap);
      }
    }

    if (test.memoryMode === 'digit-span') renderDigitSpanCommon(host, test, false);
    else if (test.memoryMode === 'reverse-digit-span') renderDigitSpanCommon(host, test, true);
    else if (test.memoryMode === 'pattern-grid') renderPatternGrid(host, test);
    else if (test.memoryMode === 'word-recall') renderWordRecall(host, test);
    else if (test.memoryMode === 'pair-match') renderPairMatch(host, test);
    else if (test.memoryMode === 'sequence-order') renderSequenceOrder(host, test);
  }

  function renderDetail() {
    const host = document.getElementById('tst-detail');
    if (!host) return;
    host.textContent = '';

    const test = Engine.getTestById(ALL_TESTS, state.selectedId);
    if (!test) {
      host.appendChild(el('p', { className: 'tst-empty', textContent: 'Select a test from the list to begin.' }));
      return;
    }

    host.appendChild(renderDetailHeader(test));
    const guide = renderStudyGuide(test);
    if (guide) host.appendChild(guide);

    if (test.kind === 'knowledge') renderKnowledgeRunner(host, test);
    else if (test.kind === 'psychology') renderPsychologyRunner(host, test);
    else if (test.kind === 'memory') renderMemoryRunner(host, test);
  }

  function renderAll() {
    renderHeader();
    renderAreas();
    renderSidebar();
    renderDetail();
  }

  function openReportModal() {
    const modal = document.getElementById('tst-report-modal');
    const body = document.getElementById('tst-report-body');
    if (!modal || !body) return;
    body.textContent = '';
    const summary = Engine.getGradingSummary(ALL_TESTS, state.results);

    body.appendChild(el('div', { className: 'tst-report-kpis' }, [
      el('div', { className: 'tst-kpi' }, [
        el('div', { className: 'tst-kpi-label', textContent: 'Tests Completed' }),
        el('div', { className: 'tst-kpi-val', textContent: summary.completedTests + ' / ' + summary.totalTests })
      ]),
      el('div', { className: 'tst-kpi' }, [
        el('div', { className: 'tst-kpi-label', textContent: 'Completion % / Grade' }),
        el('div', { className: 'tst-kpi-val', textContent: summary.completionPct + '% (' + summary.completionGrade + ')' })
      ]),
      el('div', { className: 'tst-kpi' }, [
        el('div', { className: 'tst-kpi-label', textContent: 'Avg Scored Grade' }),
        el('div', { className: 'tst-kpi-val', textContent: summary.averageScorePct !== null ? (summary.averageScorePct + '% (' + summary.averageLetterGrade + ')') : '—' })
      ]),
      el('div', { className: 'tst-kpi' }, [
        el('div', { className: 'tst-kpi-label', textContent: 'Screeners Done' }),
        el('div', { className: 'tst-kpi-val', textContent: String(summary.psychologyCompletedCount) })
      ])
    ]));

    body.appendChild(el('h3', { className: 'tst-report-section-title', textContent: 'By Area' }));
    const areaTbody = el('tbody');
    summary.areas.forEach(function (a) {
      areaTbody.appendChild(el('tr', null, [
        el('td', { textContent: a.name }),
        el('td', { textContent: a.completedTests + ' / ' + a.totalTests }),
        el('td', { textContent: a.completionPct + '%' }),
        el('td', { textContent: a.kind === 'psychology' ? 'Self-check' : (a.averageScorePct !== null ? (a.averageScorePct + '%') : '—') }),
        el('td', { textContent: a.letterGrade })
      ]));
    });
    body.appendChild(el('div', { className: 'tst-table-wrap' }, el('table', { className: 'tst-table' }, [
      el('thead', null, el('tr', null, [
        el('th', { textContent: 'Area' }),
        el('th', { textContent: 'Completed' }),
        el('th', { textContent: 'Completion %' }),
        el('th', { textContent: 'Avg Score' }),
        el('th', { textContent: 'Grade' })
      ])),
      areaTbody
    ])));

    body.appendChild(el('h3', { className: 'tst-report-section-title', textContent: 'All Tests' }));
    const testTbody = el('tbody');
    ALL_TESTS.forEach(function (t) {
      const st = Engine.getTestStatus(t.id, state.results);
      const entry = state.results[t.id];
      const resultText = st !== 'completed'
        ? (st === 'in_progress' ? 'In progress' : 'Not started')
        : (t.kind === 'psychology'
          ? (entry && entry.band ? entry.band.label : 'Completed')
          : (entry && typeof entry.scorePct === 'number' ? (entry.scorePct + '% (' + Engine.percentageToLetterGrade(entry.scorePct) + ')') : 'Completed'));
      testTbody.appendChild(el('tr', null, [
        el('td', { textContent: t.title }),
        el('td', { textContent: Catalog.AREAS[t.area] ? Catalog.AREAS[t.area].shortName : t.area }),
        el('td', { textContent: resultText }),
        el('td', null, el('button', {
          type: 'button',
          className: 'tst-btn',
          onClick: function () {
            modal.hidden = true;
            selectTest(t.id);
          }
        }, 'Open'))
      ]));
    });
    body.appendChild(el('div', { className: 'tst-table-wrap' }, el('table', { className: 'tst-table' }, [
      el('thead', null, el('tr', null, [
        el('th', { textContent: 'Test' }),
        el('th', { textContent: 'Area' }),
        el('th', { textContent: 'Status / Result' }),
        el('th', { textContent: 'Action' })
      ])),
      testTbody
    ])));

    modal.hidden = false;
  }

  function wireControls() {
    const diffSel = document.getElementById('tst-difficulty');
    const statSel = document.getElementById('tst-status');
    const searchInp = document.getElementById('tst-search');
    const btnReport = document.getElementById('tst-btn-report');
    const btnBackup = document.getElementById('tst-btn-backup');
    const btnReset = document.getElementById('tst-btn-reset');
    const reportModal = document.getElementById('tst-report-modal');
    const backupModal = document.getElementById('tst-backup-modal');
    const exportBtn = document.getElementById('tst-export-btn');
    const importText = document.getElementById('tst-import-json');
    const importFile = document.getElementById('tst-import-file');
    const importSubmit = document.getElementById('tst-import-submit');
    const backupStatus = document.getElementById('tst-backup-status');

    if (diffSel) diffSel.addEventListener('change', function () { state.difficulty = diffSel.value; renderSidebar(); });
    if (statSel) statSel.addEventListener('change', function () { state.status = statSel.value; renderSidebar(); });
    if (searchInp) searchInp.addEventListener('input', function () { state.query = searchInp.value; renderSidebar(); });
    if (btnReport) btnReport.addEventListener('click', openReportModal);
    if (btnBackup && backupModal) {
      btnBackup.addEventListener('click', function () {
        if (backupStatus) backupStatus.hidden = true;
        backupModal.hidden = false;
      });
    }
    if (btnReset) {
      btnReset.addEventListener('click', async function () {
        if (!(await window.RCDialog.confirm('Reset all local test progress and grades?', { title: 'Reset Progress', okText: 'Reset', danger: true }))) return;
        clearActiveTimers();
        state.memory = null;
        state.draftAnswers = {};
        state.attempts = {};
        state.results = {};
        Engine.clearResults();
        renderAll();
        showToast('Progress cleared.');
      });
    }

    ['tst-report-close', 'tst-report-backdrop'].forEach(function (id) {
      const node = document.getElementById(id);
      if (node && reportModal) node.addEventListener('click', function () { reportModal.hidden = true; });
    });
    ['tst-backup-close', 'tst-backup-backdrop'].forEach(function (id) {
      const node = document.getElementById(id);
      if (node && backupModal) node.addEventListener('click', function () { backupModal.hidden = true; });
    });

    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        const json = Engine.exportResultsJson(state.results);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'testing-results.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      });
    }

    if (importFile && importText) {
      importFile.addEventListener('change', function () {
        const file = importFile.files && importFile.files[0];
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
          if (backupStatus) {
            backupStatus.textContent = 'Import file exceeds 2 MB limit.';
            backupStatus.hidden = false;
          }
          importFile.value = '';
          return;
        }
        const reader = new FileReader();
        reader.onload = function () { importText.value = String(reader.result || ''); };
        reader.onerror = function () {
          if (backupStatus) {
            backupStatus.textContent = 'Failed to read selected file.';
            backupStatus.hidden = false;
          }
        };
        reader.readAsText(file);
      });
    }

    if (importSubmit && importText && backupStatus) {
      importSubmit.addEventListener('click', function () {
        const parsed = Engine.importResultsJson(importText.value);
        if (!parsed.ok) {
          backupStatus.textContent = parsed.error;
          backupStatus.hidden = false;
          return;
        }
        state.results = parsed.results;
        state.draftAnswers = {};
        state.attempts = {};
        persistResults();
        renderAll();
        backupStatus.textContent = 'Imported ' + Object.keys(state.results).length + ' test record(s).';
        backupStatus.hidden = false;
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (reportModal) reportModal.hidden = true;
        if (backupModal) backupModal.hidden = true;
      }
    });
  }

  window.TestingApp = Object.freeze({
    getAllTests: function () { return ALL_TESTS.slice(); },
    getResults: function () { return Object.assign({}, state.results); },
    focusTest: function (id) {
      if (Engine.getTestById(ALL_TESTS, id)) {
        selectTest(id);
        return true;
      }
      return false;
    },
    submitTestResult: function (id, entry) {
      if (!Engine.getTestById(ALL_TESTS, id)) return false;
      state.results = Engine.recordResult(state.results, id, entry);
      persistResults();
      renderAll();
      return true;
    }
  });

  wireControls();
  renderAll();

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('carnsi:auth-changed', function () {
      state.results = Engine.loadResults();
      renderAll();
    });
  }
})();
