/* ==========================================================================
   apps/testing/testing-engine.js
   Pure client-side engine for:
   - Randomizing question subsets, choice options, psychology items, and memory pools
   - Grading knowledge tests with per-option answer explanations
   - Scoring psychological self-screeners
   - Evaluating all 6 memory modes with round/item-by-item explanations
   - Computing completion % grading summaries and persisting results locally
   Zero external dependencies. UMD: window.TestingEngine / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TestingEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const RESULTS_STORAGE_KEY = 'rc_testing_results_v1';
  const ALLOWED_AREAS = Object.freeze(['mathematics', 'ai', 'it', 'psychology', 'memory']);
  const ALLOWED_AREA_SET = new Set(ALLOWED_AREAS);

  function getDefaultCatalog() {
    if (root && root.TestingCatalog) return root.TestingCatalog;
    if (typeof require === 'function') {
      try {
        return require('./tests-data.js');
      } catch (_e) { /* ignore */ }
    }
    return { AREA_IDS: ALLOWED_AREAS, AREAS: {}, TESTS: [] };
  }

  function isValidArea(area) {
    return typeof area === 'string' && ALLOWED_AREA_SET.has(area.trim().toLowerCase());
  }

  function getTestById(tests, id) {
    const list = Array.isArray(tests) ? tests : [];
    const target = String(id || '');
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === target) return list[i];
    }
    return null;
  }

  function getTestStatus(testId, resultsMap) {
    const entry = resultsMap && resultsMap[testId];
    if (!entry) return 'not_started';
    if (entry.completed === true || entry.status === 'completed') return 'completed';
    if (entry.status === 'in_progress') return 'in_progress';
    return 'not_started';
  }

  function filterTests(tests, filters, resultsMap) {
    const list = Array.isArray(tests) ? tests : [];
    const f = filters && typeof filters === 'object' ? filters : {};
    const area = f.area && f.area !== 'all' ? String(f.area).trim().toLowerCase() : '';
    const diff = f.difficulty && f.difficulty !== 'all' ? String(f.difficulty).trim().toLowerCase() : '';
    const statusFilter = f.status && f.status !== 'all' ? String(f.status).trim().toLowerCase() : '';
    const q = f.query ? String(f.query).trim().toLowerCase() : '';
    const results = resultsMap && typeof resultsMap === 'object' ? resultsMap : {};

    return list.filter(function (t) {
      if (!t || !isValidArea(t.area)) return false;
      if (area && t.area.toLowerCase() !== area) return false;
      if (diff && String(t.difficulty || '').toLowerCase() !== diff) return false;
      if (statusFilter && getTestStatus(t.id, results) !== statusFilter) return false;
      if (q) {
        const hay = [
          t.id,
          t.title,
          t.area,
          t.difficulty,
          t.summary,
          Array.isArray(t.tags) ? t.tags.join(' ') : ''
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function shuffleWithRng(arr, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const copy = Array.isArray(arr) ? arr.slice() : [];
    for (let i = copy.length - 1; i > 0; i--) {
      const r = rand();
      const j = Math.floor(Math.max(0, Math.min(0.999999, r)) * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function prepareKnowledgeAttempt(test, rng) {
    if (!test || test.kind !== 'knowledge' || !Array.isArray(test.questions)) {
      return { testId: test ? test.id : '', questions: [] };
    }
    const shuffledBank = shuffleWithRng(test.questions, rng);
    const desired = Math.min(
      test.questionsPerAttempt || Math.min(6, shuffledBank.length),
      shuffledBank.length
    );
    const picked = shuffledBank.slice(0, desired).map(function (q) {
      if (q.type !== 'choice' || !Array.isArray(q.options)) {
        return Object.assign({}, q);
      }
      const indices = q.options.map(function (_opt, idx) { return idx; });
      const perm = shuffleWithRng(indices, rng);
      const newOptions = perm.map(function (oldIdx) { return q.options[oldIdx]; });
      const newExplanations = Array.isArray(q.optionExplanations)
        ? perm.map(function (oldIdx) { return q.optionExplanations[oldIdx] || ''; })
        : newOptions.map(function () { return ''; });
      const newCorrectIndex = perm.indexOf(q.correctIndex);
      return Object.assign({}, q, {
        options: newOptions,
        optionExplanations: newExplanations,
        correctIndex: newCorrectIndex
      });
    });

    return {
      testId: test.id,
      questions: picked
    };
  }

  function preparePsychologyAttempt(test, rng) {
    if (!test || test.kind !== 'psychology' || !Array.isArray(test.items)) {
      return { testId: test ? test.id : '', items: [] };
    }
    return {
      testId: test.id,
      items: shuffleWithRng(test.items, rng)
    };
  }

  function prepareMemoryAttempt(test, rng) {
    if (!test || test.kind !== 'memory') return null;
    const cfg = test.config || {};

    if (test.memoryMode === 'word-recall') {
      const pool = shuffleWithRng(cfg.wordPool || [], rng);
      const studyCount = Math.min(cfg.studyCount || 10, pool.length);
      const studyWords = pool.slice(0, studyCount);
      const remainder = pool.slice(studyCount);
      const recTargetCount = Math.min(cfg.recognitionTargets || 9, studyWords.length);
      const recDistractorCount = Math.min(cfg.recognitionDistractors || 3, remainder.length);
      const targetsInRecognition = shuffleWithRng(studyWords, rng).slice(0, recTargetCount);
      const distractors = remainder.slice(0, recDistractorCount);
      const recognitionOptions = shuffleWithRng(targetsInRecognition.concat(distractors), rng);
      return {
        testId: test.id,
        mode: 'word-recall',
        studyWords: studyWords,
        recognitionOptions: recognitionOptions,
        targetsInRecognition: targetsInRecognition,
        distractors: distractors
      };
    }

    if (test.memoryMode === 'pair-match') {
      const pool = shuffleWithRng(cfg.symbolPool || [], rng);
      const pairCount = Math.min(cfg.pairCount || 8, pool.length);
      const chosen = pool.slice(0, pairCount);
      const deck = [];
      chosen.forEach(function (p) {
        deck.push({ pairId: p.id, symbol: p.symbol, label: p.label });
        deck.push({ pairId: p.id, symbol: p.symbol, label: p.label });
      });
      return {
        testId: test.id,
        mode: 'pair-match',
        pairs: chosen,
        deck: shuffleWithRng(deck, rng)
      };
    }

    if (test.memoryMode === 'sequence-order') {
      const lengths = Array.isArray(cfg.lengths) ? cfg.lengths : [4, 4, 5, 6, 7];
      const pool = Array.isArray(cfg.itemPool) ? cfg.itemPool : [];
      const rounds = lengths.map(function (len) {
        const picked = shuffleWithRng(pool, rng).slice(0, Math.min(len, pool.length));
        return {
          sequence: picked,
          choices: shuffleWithRng(picked, rng)
        };
      });
      return {
        testId: test.id,
        mode: 'sequence-order',
        rounds: rounds
      };
    }

    return {
      testId: test.id,
      mode: test.memoryMode
    };
  }

  function percentageToLetterGrade(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return '—';
    const v = Math.max(0, Math.min(100, pct));
    if (v >= 90) return 'A';
    if (v >= 80) return 'B';
    if (v >= 70) return 'C';
    if (v >= 60) return 'D';
    return 'F';
  }

  function gradeKnowledgeTest(test, answersMap, attemptQuestions) {
    if (!test || test.kind !== 'knowledge' || !Array.isArray(test.questions)) {
      return { ok: false, error: 'Invalid knowledge test.' };
    }
    const questions = Array.isArray(attemptQuestions) && attemptQuestions.length
      ? attemptQuestions
      : test.questions;
    const answers = answersMap && typeof answersMap === 'object' ? answersMap : {};
    let correctCount = 0;

    const details = questions.map(function (q) {
      const raw = Object.prototype.hasOwnProperty.call(answers, q.id) ? answers[q.id] : undefined;
      let isCorrect = false;
      let given = raw;
      let expectedAnswer = '';
      let optionBreakdowns = null;

      if (q.type === 'choice') {
        const num = (raw === '' || raw === null || raw === undefined) ? NaN : Number(raw);
        const selIdx = Number.isInteger(num) ? num : null;
        if (selIdx !== null && selIdx === q.correctIndex) {
          isCorrect = true;
        }
        given = selIdx;
        expectedAnswer = q.options && q.options[q.correctIndex] !== undefined
          ? String(q.options[q.correctIndex])
          : '';
        optionBreakdowns = (q.options || []).map(function (optText, idx) {
          const isOptCorrect = idx === q.correctIndex;
          const isOptSelected = selIdx === idx;
          const customExpl = Array.isArray(q.optionExplanations) && q.optionExplanations[idx]
            ? q.optionExplanations[idx]
            : (isOptCorrect ? 'Correct answer: ' + (q.explanation || '') : 'Incorrect option.');
          return {
            index: idx,
            text: optText,
            explanation: customExpl,
            isCorrect: isOptCorrect,
            isSelected: isOptSelected
          };
        });
      } else if (q.type === 'input') {
        const cleaned = String(raw === null || raw === undefined ? '' : raw).trim();
        const parsed = cleaned === '' ? NaN : Number(cleaned);
        const tol = typeof q.tolerance === 'number' ? q.tolerance : 0.001;
        if (Number.isFinite(parsed) && Math.abs(parsed - q.numericAnswer) <= tol) {
          isCorrect = true;
        }
        given = cleaned;
        expectedAnswer = String(q.numericAnswer);
      }

      if (isCorrect) correctCount++;
      return {
        id: q.id,
        prompt: q.prompt || '',
        type: q.type,
        correct: isCorrect,
        given: given,
        expectedAnswer: expectedAnswer,
        explanation: q.explanation || '',
        commonMistake: q.commonMistake || '',
        optionBreakdowns: optionBreakdowns
      };
    });

    const totalQuestions = questions.length;
    const scorePct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    return {
      ok: true,
      testId: test.id,
      kind: 'knowledge',
      completed: true,
      correctCount: correctCount,
      totalQuestions: totalQuestions,
      scorePct: scorePct,
      letterGrade: percentageToLetterGrade(scorePct),
      passed: scorePct >= 70,
      details: details
    };
  }

  function scorePsychologyTest(test, responsesMap) {
    if (!test || test.kind !== 'psychology' || !Array.isArray(test.items) || !Array.isArray(test.scale)) {
      return { ok: false, error: 'Invalid psychological screener.' };
    }
    const responses = responsesMap && typeof responsesMap === 'object' ? responsesMap : {};
    const validValues = test.scale.map(function (s) { return s.value; });
    const minVal = Math.min.apply(null, validValues);
    const maxVal = Math.max.apply(null, validValues);
    const validSet = new Set(validValues);

    let totalScore = 0;
    const missing = [];
    for (let i = 0; i < test.items.length; i++) {
      const item = test.items[i];
      const raw = Object.prototype.hasOwnProperty.call(responses, item.id) ? responses[item.id] : undefined;
      if (raw === '' || raw === null || raw === undefined) {
        missing.push(item.id);
        continue;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || !validSet.has(num) || num < minVal || num > maxVal) {
        return { ok: false, error: 'Out-of-range response for item ' + item.id + '.' };
      }
      totalScore += num;
    }

    if (missing.length > 0) {
      return {
        ok: false,
        error: 'Please answer all items before submitting (' + missing.length + ' remaining).',
        missing: missing
      };
    }

    const maxScore = test.items.length * maxVal;
    const scorePct = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
    const bands = Array.isArray(test.bands) ? test.bands : [];
    let matchedBand = bands.length > 0 ? bands[bands.length - 1] : { label: 'Completed', summary: '' };
    for (let j = 0; j < bands.length; j++) {
      if (totalScore >= bands[j].min && totalScore <= bands[j].max) {
        matchedBand = bands[j];
        break;
      }
    }

    return {
      ok: true,
      testId: test.id,
      kind: 'psychology',
      completed: true,
      totalScore: totalScore,
      maxScore: maxScore,
      scorePct: scorePct,
      band: {
        label: matchedBand.label,
        summary: matchedBand.summary,
        min: matchedBand.min,
        max: matchedBand.max
      },
      disclaimer: test.disclaimer || ''
    };
  }

  function clampPct(n) {
    if (!Number.isFinite(n)) return 0;
    return Math.round(Math.max(0, Math.min(100, n)));
  }

  function scoreMemoryResult(test, metrics) {
    if (!test || test.kind !== 'memory') {
      return { ok: false, error: 'Invalid memory test.' };
    }
    const m = metrics && typeof metrics === 'object' ? metrics : {};
    const mode = test.memoryMode || '';
    let scorePct = 0;
    let summary = '';
    const answerExplanations = [];

    if (mode === 'digit-span' || mode === 'reverse-digit-span') {
      const isReverse = mode === 'reverse-digit-span';
      const roundsPassed = Math.max(0, Number(m.roundsPassed) || 0);
      const totalRounds = Math.max(1, Number(m.totalRounds) || ((test.config && test.config.lengths && test.config.lengths.length) || 5));
      const digitsCorrect = Math.max(0, Number(m.digitsCorrect) || 0);
      const totalDigits = Math.max(1, Number(m.totalDigits) || 25);
      const roundScore = (Math.min(roundsPassed, totalRounds) / totalRounds) * 50;
      const digitScore = (Math.min(digitsCorrect, totalDigits) / totalDigits) * 50;
      scorePct = clampPct(roundScore + digitScore);
      summary = 'Passed ' + Math.min(roundsPassed, totalRounds) + '/' + totalRounds + ' rounds (' +
        Math.min(digitsCorrect, totalDigits) + '/' + totalDigits + ' digits in exact ' +
        (isReverse ? 'reverse' : 'forward') + ' position).';

      if (Array.isArray(m.rounds) && m.rounds.length) {
        m.rounds.forEach(function (r, idx) {
          answerExplanations.push({
            label: 'Round ' + (idx + 1) + ' (' + String(r.expected || '').length + ' digits)',
            expected: isReverse ? (r.expected + ' (from ' + r.shown + ')') : r.expected,
            given: r.given || '(empty)',
            correct: Boolean(r.exact),
            explanation: r.exact
              ? 'Exact match! ' + (isReverse ? 'You held and mentally inverted all digits accurately.' : 'All digits were retained in exact serial position.')
              : ('Matched ' + (r.matched || 0) + '/' + String(r.expected || '').length + ' positions. ' +
                (isReverse
                  ? 'In reverse span, try anchoring the last two digits immediately and visualizing the number right-to-left.'
                  : 'Group longer sequences into 3–4 digit chunks to extend working memory capacity.'))
          });
        });
      } else {
        answerExplanations.push({
          label: isReverse ? 'Reverse Working Memory' : 'Forward Working Memory',
          expected: totalDigits + ' digits across ' + totalRounds + ' rounds',
          given: digitsCorrect + ' digits exact (' + roundsPassed + ' full rounds)',
          correct: scorePct >= 70,
          explanation: isReverse
            ? 'Reverse digit span scores both phonological storage and executive manipulation (50% full rounds, 50% exact positional digits).'
            : 'Forward digit span scores phonological working memory capacity (50% full rounds, 50% exact positional digits).'
        });
      }
    } else if (mode === 'pattern-grid') {
      const correctTiles = Math.max(0, Number(m.correctTiles) || 0);
      const totalTiles = Math.max(1, Number(m.totalTiles) || 25);
      const wrongClicks = Math.max(0, Number(m.wrongClicks) || 0);
      const raw = ((Math.min(correctTiles, totalTiles) / totalTiles) * 100) - (wrongClicks * 4);
      scorePct = clampPct(raw);
      summary = 'Recalled ' + Math.min(correctTiles, totalTiles) + '/' + totalTiles +
        ' tiles with ' + wrongClicks + ' wrong click' + (wrongClicks === 1 ? '' : 's') + '.';

      if (Array.isArray(m.rounds) && m.rounds.length) {
        m.rounds.forEach(function (r, idx) {
          const exact = r.hits === r.needed && r.wrong === 0;
          answerExplanations.push({
            label: 'Round ' + (idx + 1) + ' (' + r.needed + ' tiles)',
            expected: 'Tiles ' + (Array.isArray(r.targetLabels) ? r.targetLabels.join(', ') : r.needed),
            given: r.hits + ' hit(s), ' + r.wrong + ' wrong click(s)',
            correct: exact,
            explanation: exact
              ? 'All target tiles recalled with zero false alarms — strong visuospatial sketchpad fidelity.'
              : ('Missed ' + Math.max(0, r.needed - r.hits) + ' tile(s) and added ' + r.wrong + ' wrong click(s) (−4% per wrong click). Grouping tiles into shapes or quadrants lowers spatial load.')
          });
        });
      } else {
        answerExplanations.push({
          label: 'Spatial Matrix Accuracy',
          expected: totalTiles + ' target tiles, 0 wrong clicks',
          given: correctTiles + ' recalled, ' + wrongClicks + ' wrong',
          correct: scorePct >= 70,
          explanation: 'Each recalled tile contributes positively while every extra wrong click subtracts 4 points to discourage guessing.'
        });
      }
    } else if (mode === 'word-recall') {
      const hits = Math.max(0, Number(m.hits) || 0);
      const totalTargets = Math.max(1, Number(m.totalTargets) || 9);
      const falseAlarms = Math.max(0, Number(m.falseAlarms) || 0);
      const recRaw = ((Math.min(hits, totalTargets) - falseAlarms * 0.5) / totalTargets) * 100;
      const freeHits = m.freeRecallHits !== undefined ? Math.max(0, Number(m.freeRecallHits) || 0) : null;
      const freeTotal = m.freeRecallTotal !== undefined ? Math.max(1, Number(m.freeRecallTotal) || 10) : 10;
      if (freeHits !== null && m.usedFreeRecall) {
        const freeRaw = (Math.min(freeHits, freeTotal) / freeTotal) * 100;
        scorePct = clampPct(recRaw * 0.7 + freeRaw * 0.3);
        summary = 'Recognition: ' + hits + '/' + totalTargets + ' hits, ' + falseAlarms +
          ' false alarms. Free recall: ' + freeHits + '/' + freeTotal + '.';
      } else {
        scorePct = clampPct(recRaw);
        summary = 'Recognized ' + hits + '/' + totalTargets + ' target words with ' +
          falseAlarms + ' false alarm' + (falseAlarms === 1 ? '' : 's') + '.';
      }

      if (Array.isArray(m.wordDetails) && m.wordDetails.length) {
        m.wordDetails.forEach(function (w) {
          let expl = '';
          if (w.isTarget && w.selected) expl = 'Hit: Correctly recognized from the study list.';
          else if (w.isTarget && !w.selected) expl = 'Miss: This word was shown during study. Linking words into a vivid story helps prevent omissions.';
          else if (!w.isTarget && w.selected) expl = 'False alarm: This distractor was NOT in the study list (penalized −0.5 hits to measure true discrimination).';
          else expl = 'Correct rejection: Properly skipped this distractor word.';
          answerExplanations.push({
            label: w.word,
            expected: w.isTarget ? 'Studied' : 'Distractor (not studied)',
            given: w.selected ? 'Selected' : 'Not selected',
            correct: w.isTarget === w.selected,
            explanation: expl
          });
        });
      } else {
        answerExplanations.push({
          label: 'Recognition Signal Detection',
          expected: totalTargets + ' target words, 0 false alarms',
          given: hits + ' hits, ' + falseAlarms + ' false alarms',
          correct: scorePct >= 70,
          explanation: 'Recognition uses (hits − 0.5 × false alarms) / targets. Free recall adds 30% weight when entered.'
        });
      }
    } else if (mode === 'pair-match') {
      const optimalMoves = Math.max(1, Number(m.optimalMoves) || ((test.config && test.config.optimalMoves) || 8));
      const moves = Math.max(optimalMoves, Number(m.moves) || optimalMoves);
      const pairsMatched = Math.max(0, Number(m.pairsMatched) || 0);
      const totalPairs = Math.max(1, Number(m.totalPairs) || optimalMoves);
      const completionFactor = Math.min(pairsMatched, totalPairs) / totalPairs;
      const extraMoves = Math.max(0, moves - optimalMoves);
      const effPct = pairsMatched >= totalPairs ? Math.max(20, 100 - extraMoves * 4) : (completionFactor * 60);
      scorePct = clampPct(effPct);
      summary = 'Matched ' + Math.min(pairsMatched, totalPairs) + '/' + totalPairs +
        ' pairs in ' + moves + ' moves (optimal: ' + optimalMoves + ').';

      answerExplanations.push({
        label: 'Move Efficiency Breakdown',
        expected: optimalMoves + ' moves (perfect zero-error minimum)',
        given: moves + ' moves (+' + extraMoves + ' extra)',
        correct: scorePct >= 70,
        explanation: 'Every extra move beyond ' + optimalMoves + ' deducts 4 percentage points (floor 20% when all pairs are matched). Sweeping unseen cards systematically and mentally tagging coordinates ("R2C3 Star") reduces redundant flips.'
      });
      if (Array.isArray(m.pairsFound) && m.pairsFound.length) {
        m.pairsFound.forEach(function (p) {
          answerExplanations.push({
            label: p.symbol + ' ' + p.label,
            expected: 'Matched pair',
            given: 'Matched on move ' + p.moveNumber,
            correct: true,
            explanation: 'Visual-spatial binding paired both ' + p.label + ' cards successfully.'
          });
        });
      }
    } else if (mode === 'sequence-order') {
      const roundsPassed = Math.max(0, Number(m.roundsPassed) || 0);
      const totalRounds = Math.max(1, Number(m.totalRounds) || ((test.config && test.config.lengths && test.config.lengths.length) || 5));
      const positionsCorrect = Math.max(0, Number(m.positionsCorrect) || 0);
      const totalPositions = Math.max(1, Number(m.totalPositions) || 26);
      scorePct = clampPct((Math.min(roundsPassed, totalRounds) / totalRounds) * 50 + (Math.min(positionsCorrect, totalPositions) / totalPositions) * 50);
      summary = 'Exact order on ' + Math.min(roundsPassed, totalRounds) + '/' + totalRounds + ' rounds (' +
        Math.min(positionsCorrect, totalPositions) + '/' + totalPositions + ' items in exact position).';

      if (Array.isArray(m.rounds) && m.rounds.length) {
        m.rounds.forEach(function (r, idx) {
          answerExplanations.push({
            label: 'Round ' + (idx + 1) + ' (' + r.expected.length + ' items)',
            expected: r.expected.join(' → '),
            given: (r.given && r.given.length) ? r.given.join(' → ') : '(empty)',
            correct: Boolean(r.exact),
            explanation: r.exact
              ? 'Exact temporal order preserved across all items!'
              : ('Matched ' + r.matched + '/' + r.expected.length + ' exact positions. Linking consecutive items with a quick visual action reduces transposition swaps.')
          });
        });
      } else {
        answerExplanations.push({
          label: 'Serial Order Recall',
          expected: totalPositions + ' exact positions across ' + totalRounds + ' rounds',
          given: positionsCorrect + ' exact positions (' + roundsPassed + ' perfect rounds)',
          correct: scorePct >= 70,
          explanation: 'Serial order scores 50% perfect full rounds and 50% exact positional matches.'
        });
      }
    } else {
      return { ok: false, error: 'Unsupported memory mode: ' + mode };
    }

    return {
      ok: true,
      testId: test.id,
      kind: 'memory',
      completed: true,
      scorePct: scorePct,
      letterGrade: percentageToLetterGrade(scorePct),
      passed: scorePct >= 70,
      summary: summary,
      metrics: Object.assign({}, m),
      answerExplanations: answerExplanations
    };
  }

  function getGradingSummary(tests, resultsMap) {
    const catalog = getDefaultCatalog();
    const list = Array.isArray(tests) ? tests : [];
    const results = resultsMap && typeof resultsMap === 'object' ? resultsMap : {};

    let completedTests = 0;
    let inProgressTests = 0;
    let scoredCompletedCount = 0;
    let scoredPctSum = 0;
    let psychologyCompletedCount = 0;

    list.forEach(function (t) {
      if (!t) return;
      const status = getTestStatus(t.id, results);
      if (status === 'completed') {
        completedTests++;
        const entry = results[t.id];
        if (t.kind === 'psychology') {
          psychologyCompletedCount++;
        } else if (entry && typeof entry.scorePct === 'number' && Number.isFinite(entry.scorePct)) {
          scoredCompletedCount++;
          scoredPctSum += entry.scorePct;
        }
      } else if (status === 'in_progress') {
        inProgressTests++;
      }
    });

    const totalTests = list.length;
    const notStartedTests = Math.max(0, totalTests - completedTests - inProgressTests);
    const completionPct = totalTests > 0 ? Math.round((completedTests / totalTests) * 100) : 0;
    const completionGrade = completedTests > 0 ? percentageToLetterGrade(completionPct) : '—';
    const averageScorePct = scoredCompletedCount > 0 ? Math.round(scoredPctSum / scoredCompletedCount) : null;
    const averageLetterGrade = averageScorePct !== null ? percentageToLetterGrade(averageScorePct) : '—';

    const areas = ALLOWED_AREAS.map(function (areaId) {
      const meta = (catalog.AREAS && catalog.AREAS[areaId]) || {
        id: areaId,
        name: areaId.toUpperCase(),
        shortName: areaId.toUpperCase(),
        kind: 'knowledge'
      };
      const matching = list.filter(function (t) { return t && t.area === areaId; });
      let areaCompleted = 0;
      let areaScoreCount = 0;
      let areaScoreSum = 0;

      matching.forEach(function (t) {
        if (getTestStatus(t.id, results) === 'completed') {
          areaCompleted++;
          const entry = results[t.id];
          if (t.kind !== 'psychology' && entry && typeof entry.scorePct === 'number' && Number.isFinite(entry.scorePct)) {
            areaScoreCount++;
            areaScoreSum += entry.scorePct;
          }
        }
      });

      const areaTotal = matching.length;
      const areaCompletionPct = areaTotal > 0 ? Math.round((areaCompleted / areaTotal) * 100) : 0;
      const areaAvgPct = areaScoreCount > 0 ? Math.round(areaScoreSum / areaScoreCount) : null;
      const areaGrade = meta.kind === 'psychology'
        ? (areaCompleted > 0 ? percentageToLetterGrade(areaCompletionPct) : '—')
        : (areaAvgPct !== null ? percentageToLetterGrade(areaAvgPct) : '—');

      return {
        id: meta.id,
        name: meta.name,
        shortName: meta.shortName || meta.name,
        kind: meta.kind,
        description: meta.description || '',
        totalTests: areaTotal,
        completedTests: areaCompleted,
        completionPct: areaCompletionPct,
        averageScorePct: areaAvgPct,
        letterGrade: areaGrade
      };
    });

    return {
      totalTests: totalTests,
      completedTests: completedTests,
      inProgressTests: inProgressTests,
      notStartedTests: notStartedTests,
      completionPct: completionPct,
      completionGrade: completionGrade,
      scoredCompletedCount: scoredCompletedCount,
      averageScorePct: averageScorePct,
      averageLetterGrade: averageLetterGrade,
      psychologyCompletedCount: psychologyCompletedCount,
      areas: areas
    };
  }

  function resolveStorage(storage) {
    if (storage && typeof storage.getItem === 'function') return storage;
    try {
      if (root && root.localStorage && typeof root.localStorage.getItem === 'function') {
        return root.localStorage;
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  function loadResults(storage) {
    const ls = resolveStorage(storage);
    if (!ls) return {};
    try {
      const raw = ls.getItem(RESULTS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function saveResults(resultsMap, storage) {
    const ls = resolveStorage(storage);
    if (!ls) return false;
    try {
      const safe = (resultsMap && typeof resultsMap === 'object' && !Array.isArray(resultsMap)) ? resultsMap : {};
      ls.setItem(RESULTS_STORAGE_KEY, JSON.stringify(safe));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function recordResult(resultsMap, testId, entry) {
    const next = Object.assign({}, (resultsMap && typeof resultsMap === 'object') ? resultsMap : {});
    if (!testId || !entry || typeof entry !== 'object') return next;
    next[testId] = Object.assign({}, entry, { updatedAt: entry.updatedAt || new Date().toISOString() });
    return next;
  }

  function clearResults(storage) {
    const ls = resolveStorage(storage);
    if (!ls) return false;
    try {
      if (typeof ls.removeItem === 'function') ls.removeItem(RESULTS_STORAGE_KEY);
      else ls.setItem(RESULTS_STORAGE_KEY, '{}');
      return true;
    } catch (_e) {
      return false;
    }
  }

  function exportResultsJson(resultsMap) {
    const payload = {
      type: 'carnsi-testing-results',
      version: 1,
      exportedAt: new Date().toISOString(),
      results: (resultsMap && typeof resultsMap === 'object' && !Array.isArray(resultsMap)) ? resultsMap : {}
    };
    return JSON.stringify(payload, null, 2);
  }

  function importResultsJson(jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(String(jsonText || ''));
    } catch (_e) {
      return { ok: false, error: 'Invalid JSON syntax.' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'JSON root must be an object.' };
    }
    const candidate = (parsed.type === 'carnsi-testing-results' && parsed.results && typeof parsed.results === 'object' && !Array.isArray(parsed.results))
      ? parsed.results
      : null;
    if (!candidate) {
      return { ok: false, error: 'Expected {"type": "carnsi-testing-results", "results": {...}}.' };
    }
    const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    const clean = Object.create(null);
    Object.keys(candidate).forEach(function (key) {
      if (UNSAFE_KEYS.has(key)) return;
      const entry = candidate[key];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
      const sanitized = Object.assign(Object.create(null), entry);
      if (Array.isArray(entry.details)) {
        sanitized.details = entry.details.filter(function (d) {
          return d && typeof d === 'object' && !Array.isArray(d) && typeof d.id === 'string';
        });
      }
      clean[key] = sanitized;
    });
    return { ok: true, results: clean };
  }

  return Object.freeze({
    RESULTS_STORAGE_KEY,
    ALLOWED_AREAS,
    isValidArea,
    getTestById,
    getTestStatus,
    filterTests,
    shuffleWithRng,
    prepareKnowledgeAttempt,
    preparePsychologyAttempt,
    prepareMemoryAttempt,
    percentageToLetterGrade,
    gradeKnowledgeTest,
    scorePsychologyTest,
    scoreMemoryResult,
    getGradingSummary,
    loadResults,
    saveResults,
    recordResult,
    clearResults,
    exportResultsJson,
    importResultsJson
  });
});
