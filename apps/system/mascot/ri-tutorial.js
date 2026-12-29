/* ==========================================================================
   apps/system/mascot/ri-tutorial.js
   Interactive "Professor Ri" blackboard tutorial modal.
   Reads apps/<slug>/tutorialimplementationplan.md, parses structured pieces,
   and renders Professor Ri (glasses, mortarboard teacher cap, chalk pointer)
   beside a slate blackboard with radiating chalk text explaining how each
   piece of the system works, plus real software company architecture examples.
   Pure DOM creation (document.createElement + textContent, zero innerHTML).
   ========================================================================== */
(function (root) {
  'use strict';

  var modalEl = null;
  var backdropEl = null;
  var titleEl = null;
  var badgeEl = null;
  var canvasEl = null;
  var canvasCtx = null;
  var navEl = null;
  var contentEl = null;
  var prevBtn = null;
  var nextBtn = null;
  var counterEl = null;

  var activeState = {
    open: false,
    slug: null,
    appTitle: null,
    plan: null,
    slideIndex: 0, // 0 = overview, 1..N = piece index
    loading: false,
    error: null,
    animPhase: 0,
    rafId: null,
    lastTime: 0
  };

  function stripMarkdownInline(str) {
    return String(str || '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();
  }

  function parseBulletCompanies(block) {
    var lines = String(block || '').split(/\r?\n/);
    var items = [];
    var current = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var m = line.match(/^[-*]\s+\*\*([^*]+)\*\*\s*[:\u2014\u2013-]?\s*(.*)$/);
      if (m) {
        if (current) items.push(current);
        current = {
          company: m[1].replace(/[:\u2014\u2013-]+$/, '').trim(),
          detail: stripMarkdownInline(m[2])
        };
      } else if (line.match(/^[-*]\s+(.+)$/)) {
        if (current) items.push(current);
        var rest = line.replace(/^[-*]\s+/, '').trim();
        var colonIdx = rest.indexOf(':');
        if (colonIdx > 0 && colonIdx < 48) {
          current = {
            company: stripMarkdownInline(rest.slice(0, colonIdx)),
            detail: stripMarkdownInline(rest.slice(colonIdx + 1))
          };
        } else {
          current = { company: 'Industry Example', detail: stripMarkdownInline(rest) };
        }
      } else if (current) {
        current.detail = (current.detail ? current.detail + ' ' : '') + stripMarkdownInline(line);
      }
    }
    if (current) items.push(current);
    return items;
  }

  function splitLessonAndDiagram(block) {
    var text = String(block || '');
    var codeMatch = text.match(/```[^\n]*\r?\n([\s\S]*?)```/);
    var diagram = '';
    var prose = text;
    if (codeMatch) {
      diagram = codeMatch[1].replace(/\s+$/, '');
      prose = (text.slice(0, codeMatch.index) + '\n' + text.slice(codeMatch.index + codeMatch[0].length)).trim();
    }
    prose = prose
      .split(/\r?\n/)
      .map(function (l) { return l.trim(); })
      .filter(Boolean)
      .join(' ');
    return {
      blackboardText: stripMarkdownInline(prose),
      blackboardDiagram: diagram
    };
  }

  function parsePlanMarkdown(md) {
    var raw = String(md || '').replace(/^\uFEFF/, '');
    var titleMatch = raw.match(/^#\s+(.+)$/m);
    var title = titleMatch ? stripMarkdownInline(titleMatch[1]) : 'Application Tutorial';

    function extractH2(headingPattern) {
      var idxRe = new RegExp('^##\\s+' + headingPattern + '\\s*$', 'im');
      var im = idxRe.exec(raw);
      if (!im) return '';
      var after = raw.slice(im.index + im[0].length);
      var nextH2 = after.search(/^##\s+/m);
      return (nextH2 === -1 ? after : after.slice(0, nextH2)).trim();
    }

    var appSummary = stripMarkdownInline(extractH2('Application Summary').replace(/\r?\n+/g, ' '));
    var mascotNote = stripMarkdownInline(extractH2('Mascot Presentation[^\\r\\n]*').replace(/\r?\n+/g, ' '));
    var piecesSection = extractH2('Application Pieces');
    var pieces = [];

    if (piecesSection) {
      var pieceHeaderRe = /^###\s+Piece\s+(\d+)\s*[:\u2014\u2013-]\s*(.+)$/gim;
      var matches = [];
      var pm;
      while ((pm = pieceHeaderRe.exec(piecesSection)) !== null) {
        matches.push({
          index: Number(pm[1]),
          name: stripMarkdownInline(pm[2]),
          start: pm.index,
          bodyStart: pm.index + pm[0].length
        });
      }
      for (var i = 0; i < matches.length; i++) {
        var cur = matches[i];
        var bodyEnd = i + 1 < matches.length ? matches[i + 1].start : piecesSection.length;
        var body = piecesSection.slice(cur.bodyStart, bodyEnd);

        var extractH4 = function (pattern) {
          var h4Re = new RegExp('^####\\s+' + pattern + '[^\\r\\n]*$', 'im');
          var hm = h4Re.exec(body);
          if (!hm) return '';
          var rest = body.slice(hm.index + hm[0].length);
          var nextH4 = rest.search(/^####\s+/m);
          return (nextH4 === -1 ? rest : rest.slice(0, nextH4)).trim();
        };

        var summaryRaw = extractH4('Summary');
        var lessonRaw = extractH4('Professor Ri');
        var examplesRaw = extractH4('Software Company');

        var lessonParsed = splitLessonAndDiagram(lessonRaw);
        pieces.push({
          index: cur.index,
          name: cur.name,
          summary: stripMarkdownInline(summaryRaw.replace(/\r?\n+/g, ' ')),
          blackboardText: lessonParsed.blackboardText,
          blackboardDiagram: lessonParsed.blackboardDiagram,
          companyExamples: parseBulletCompanies(examplesRaw)
        });
      }
    }

    return {
      title: title,
      appSummary: appSummary,
      mascotNote: mascotNote,
      pieces: pieces
    };
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    var words = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
    var lines = [];
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (!word) continue;
      var test = line ? (line + ' ' + word) : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
        if (maxLines && lines.length >= maxLines) {
          lines[lines.length - 1] = lines[lines.length - 1].replace(/[.,;:\s]*$/, '') + '...';
          return lines;
        }
      } else {
        line = test;
      }
    }
    if (line && (!maxLines || lines.length < maxLines)) {
      lines.push(line);
    }
    return lines;
  }

  function drawProfessorScene(ctx, opts) {
    if (!ctx) return;
    var o = opts || {};
    var w = o.width || 560;
    var h = o.height || 220;
    var phase = Number(o.phase) || 0;
    var heading = String(o.heading || 'Professor Ri');
    var lines = Array.isArray(o.lines) ? o.lines : [];
    var diagramLines = Array.isArray(o.diagramLines) ? o.diagramLines : [];
    var sublabel = String(o.sublabel || '');

    // Classroom wall background
    ctx.fillStyle = '#181426';
    ctx.fillRect(0, 0, w, h);

    // Subtle pixel floor trim
    ctx.fillStyle = '#2a223f';
    ctx.fillRect(0, h - 22, w, 22);
    ctx.fillStyle = '#3b3058';
    ctx.fillRect(0, h - 22, w, 2);

    // --- Slate Blackboard (right side) ---
    var bx = 148;
    var by = 14;
    var bw = w - bx - 14;
    var bh = h - 38;

    // Outer wooden frame
    ctx.fillStyle = '#5a351c';
    ctx.fillRect(bx - 6, by - 6, bw + 12, bh + 12);
    ctx.fillStyle = '#8b5732';
    ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
    ctx.fillStyle = '#3f2411';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);

    // Slate green chalkboard surface with subtle dust sheen
    ctx.fillStyle = '#1b3b2b';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.fillRect(bx + 10, by + 18, bw - 28, bh - 42);
    ctx.fillRect(bx + 30, by + 40, bw - 80, 14);

    // Chalk ledge + chalk sticks + felt eraser
    ctx.fillStyle = '#6f4324';
    ctx.fillRect(bx - 8, by + bh + 4, bw + 16, 8);
    ctx.fillStyle = '#4c2c16';
    ctx.fillRect(bx - 8, by + bh + 10, bw + 16, 2);
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(bx + 18, by + bh + 1, 22, 4);
    ctx.fillStyle = '#f6df8c';
    ctx.fillRect(bx + 46, by + bh + 1, 14, 4);
    // Eraser
    ctx.fillStyle = '#2d2d34';
    ctx.fillRect(bx + bw - 54, by + bh - 4, 28, 6);
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(bx + bw - 54, by + bh + 2, 28, 3);

    // Radiating chalk dashed rays going from Professor Ri into the blackboard
    var pulse = 0.55 + 0.35 * Math.sin(phase * 3.0);
    ctx.save();
    ctx.strokeStyle = 'rgba(246, 223, 140, ' + pulse.toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    var rayOriginX = 114;
    var rayOriginY = 92;
    ctx.beginPath();
    ctx.moveTo(rayOriginX, rayOriginY - 12);
    ctx.lineTo(bx + 8, by + 26);
    ctx.moveTo(rayOriginX + 4, rayOriginY);
    ctx.lineTo(bx + 8, by + 62);
    ctx.moveTo(rayOriginX, rayOriginY + 12);
    ctx.lineTo(bx + 8, by + 98);
    ctx.stroke();
    ctx.restore();

    // Chalk typography on the blackboard
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx + 6, by + 6, bw - 12, bh - 12);
    ctx.clip();

    if (sublabel) {
      ctx.fillStyle = '#9fe2bf';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.fillText(sublabel.toUpperCase(), bx + 14, by + 20);
    }

    ctx.fillStyle = '#f9e79f';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    var headingLines = wrapCanvasText(ctx, heading, bw - 28, 2);
    var cursorY = by + (sublabel ? 38 : 26);
    for (var hi = 0; hi < headingLines.length; hi++) {
      ctx.fillText(headingLines[hi], bx + 14, cursorY);
      cursorY += 16;
    }

    // Chalk underline
    ctx.fillStyle = 'rgba(244, 244, 248, 0.45)';
    ctx.fillRect(bx + 14, cursorY - 10, Math.min(bw - 28, 220), 2);
    cursorY += 4;

    ctx.fillStyle = '#eef5f0';
    ctx.font = '11px "JetBrains Mono", monospace';
    for (var li = 0; li < lines.length && cursorY < by + bh - 18; li++) {
      var wrapped = wrapCanvasText(ctx, lines[li], bw - 30, 3);
      for (var wi = 0; wi < wrapped.length && cursorY < by + bh - 14; wi++) {
        ctx.fillText(wrapped[wi], bx + 14, cursorY);
        cursorY += 14;
      }
      cursorY += 2;
    }

    if (diagramLines.length > 0 && cursorY < by + bh - 18) {
      ctx.fillStyle = '#b9f6ca';
      ctx.font = '10px "JetBrains Mono", monospace';
      var diagStart = Math.max(cursorY + 2, by + bh - 14 - Math.min(4, diagramLines.length) * 12);
      for (var di = 0; di < diagramLines.length && di < 4; di++) {
        ctx.fillText(diagramLines[di].slice(0, 56), bx + 14, diagStart + di * 12);
      }
    }
    ctx.restore();

    // --- Professor Ri (left side, pixel-art scale = 4) ---
    var s = 4;
    var rx = 24;
    var ry = 60 + Math.round(Math.sin(phase * 2.2) * 1.5);

    // Draw base Ri sprite if available, otherwise draw crisp pixel fallback
    var sprites = root.RCRiSprites;
    if (sprites && sprites.ANIMATIONS && sprites.ANIMATIONS.idle && sprites.PALETTE) {
      var frame = sprites.ANIMATIONS.idle[0];
      var pal = sprites.PALETTE;
      for (var row = 0; row < frame.length; row++) {
        var rline = frame[row];
        for (var col = 0; col < rline.length; col++) {
          var ch = rline.charAt(col);
          var color = pal[ch];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(rx + col * s, ry + row * s, s, s);
        }
      }
    } else {
      // Fallback purple hexagon head + tuxedo body
      ctx.fillStyle = '#2a1745';
      ctx.fillRect(rx + 24, ry + 4, 48, 44);
      ctx.fillStyle = '#6b3fa0';
      ctx.fillRect(rx + 28, ry + 8, 40, 36);
      ctx.fillStyle = '#15151c';
      ctx.fillRect(rx + 28, ry + 52, 40, 56);
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(rx + 42, ry + 58, 12, 8);
    }

    // Teacher mortarboard cap on top of Ri's purple hexagon head
    var capY = ry - 6;
    // Skullcap base
    ctx.fillStyle = '#14141c';
    ctx.fillRect(rx + 30, capY + 6, 36, 10);
    ctx.fillStyle = '#282838';
    ctx.fillRect(rx + 34, capY + 6, 28, 4);
    // Flat mortarboard diamond / top plate
    ctx.fillStyle = '#0e0e15';
    ctx.beginPath();
    ctx.moveTo(rx + 48, capY - 8);
    ctx.lineTo(rx + 92, capY + 4);
    ctx.lineTo(rx + 48, capY + 14);
    ctx.lineTo(rx + 4, capY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3c3c52';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Center button
    ctx.fillStyle = '#f1c40f';
    ctx.fillRect(rx + 45, capY + 1, 6, 4);
    // Hanging gold tassel (with subtle sway)
    var tasselSway = Math.round(Math.sin(phase * 2.5) * 2);
    ctx.fillStyle = '#f1c40f';
    ctx.fillRect(rx + 48, capY + 3, 28, 2);
    ctx.fillRect(rx + 74, capY + 5, 3, 18);
    ctx.fillRect(rx + 72 + tasselSway, capY + 23, 7, 8);

    // Pixel-art teacher glasses over Ri's eyes (rows 5..6 of sprite)
    var gy = ry + 19;
    ctx.fillStyle = '#121218';
    // Bridge
    ctx.fillRect(rx + 42, gy + 3, 12, 3);
    // Left lens frame + glint
    ctx.fillRect(rx + 24, gy, 20, 12);
    ctx.fillStyle = '#a6e3ff';
    ctx.fillRect(rx + 27, gy + 2, 14, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx + 29, gy + 3, 4, 2);
    // Right lens frame + glint
    ctx.fillStyle = '#121218';
    ctx.fillRect(rx + 52, gy, 20, 12);
    ctx.fillStyle = '#a6e3ff';
    ctx.fillRect(rx + 55, gy + 2, 14, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx + 57, gy + 3, 4, 2);
    // Subtle dark pupils visible behind glasses
    ctx.fillStyle = '#1b1b26';
    ctx.fillRect(rx + 34, gy + 5, 4, 4);
    ctx.fillRect(rx + 60, gy + 5, 4, 4);
    // Side arms of glasses
    ctx.fillStyle = '#121218';
    ctx.fillRect(rx + 18, gy + 2, 6, 3);
    ctx.fillRect(rx + 72, gy + 2, 6, 3);

    // Animated wooden chalk pointer aimed at the blackboard
    var tipLift = Math.round(Math.sin(phase * 3.0) * 6);
    ctx.strokeStyle = '#d4a373';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(rx + 74, ry + 78);
    ctx.lineTo(bx + 10, by + 62 + tipLift);
    ctx.stroke();
    ctx.strokeStyle = '#f4f4f8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx + 5, by + 60 + tipLift);
    ctx.lineTo(bx + 12, by + 63 + tipLift);
    ctx.stroke();

    // Small nameplate under Professor Ri
    ctx.fillStyle = '#6b3fa0';
    ctx.fillRect(20, h - 19, 108, 15);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillText('PROFESSOR RI', 36, h - 8);
  }

  function prefersReducedMotion() {
    try {
      return Boolean(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_e) {
      return false;
    }
  }

  function getSceneData() {
    var plan = activeState.plan;
    var appLabel = activeState.appTitle || activeState.slug || 'Application';
    if (activeState.loading) {
      return {
        sublabel: 'Loading Lesson',
        heading: appLabel,
        lines: ['Opening tutorialimplementationplan.md...'],
        diagramLines: []
      };
    }
    if (activeState.error || !plan) {
      return {
        sublabel: 'Offline / Local Note',
        heading: appLabel,
        lines: [
          'Professor Ri could not fetch the markdown over this protocol.',
          'Open apps/' + (activeState.slug || '<app>') + '/tutorialimplementationplan.md directly to read every lesson.'
        ],
        diagramLines: []
      };
    }
    if (activeState.slideIndex === 0) {
      var overviewLines = [];
      if (plan.appSummary) overviewLines.push(plan.appSummary);
      if (plan.pieces.length > 0) {
        overviewLines.push('Lessons inside: ' + plan.pieces.length + ' system pieces.');
      }
      return {
        sublabel: 'Class Overview',
        heading: plan.title,
        lines: overviewLines,
        diagramLines: plan.pieces.slice(0, 4).map(function (p) {
          return p.index + '. ' + p.name;
        })
      };
    }
    var piece = plan.pieces[activeState.slideIndex - 1];
    if (!piece) {
      return { sublabel: 'Lesson', heading: appLabel, lines: [], diagramLines: [] };
    }
    return {
      sublabel: 'Piece ' + piece.index + ' of ' + plan.pieces.length,
      heading: piece.name,
      lines: [piece.blackboardText || piece.summary],
      diagramLines: piece.blackboardDiagram ? piece.blackboardDiagram.split(/\r?\n/) : []
    };
  }

  function renderCanvasFrame() {
    if (!canvasCtx || !canvasEl) return;
    var scene = getSceneData();
    drawProfessorScene(canvasCtx, {
      width: canvasEl.width,
      height: canvasEl.height,
      phase: activeState.animPhase,
      sublabel: scene.sublabel,
      heading: scene.heading,
      lines: scene.lines,
      diagramLines: scene.diagramLines
    });
  }

  function stepAnimation(ts) {
    if (!activeState.open) {
      activeState.rafId = null;
      return;
    }
    if (!activeState.lastTime) activeState.lastTime = ts;
    var dt = Math.min(0.05, Math.max(0, (ts - activeState.lastTime) / 1000));
    activeState.lastTime = ts;
    if (!prefersReducedMotion()) {
      activeState.animPhase += dt;
    }
    renderCanvasFrame();
    activeState.rafId = root.requestAnimationFrame(stepAnimation);
  }

  function startAnimation() {
    if (activeState.rafId !== null) return;
    activeState.lastTime = 0;
    renderCanvasFrame();
    if (!prefersReducedMotion() && typeof root.requestAnimationFrame === 'function') {
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
    }
  }

  function stopAnimation() {
    if (activeState.rafId !== null && typeof root.cancelAnimationFrame === 'function') {
      root.cancelAnimationFrame(activeState.rafId);
    }
    activeState.rafId = null;
  }

  function clearEl(el) {
    while (el && el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function makeCard(headingText, bodyText, extraClass) {
    var card = document.createElement('section');
    card.className = 'ri-tutorial-card' + (extraClass ? ' ' + extraClass : '');
    var h = document.createElement('h3');
    h.className = 'ri-tutorial-card-title';
    h.textContent = headingText;
    card.appendChild(h);
    if (bodyText) {
      var p = document.createElement('p');
      p.className = 'ri-tutorial-card-body';
      p.textContent = bodyText;
      card.appendChild(p);
    }
    return card;
  }

  function renderUI() {
    if (!modalEl) return;
    var appLabel = activeState.appTitle || activeState.slug || 'Application';
    var planPath = 'apps/' + (activeState.slug || 'app') + '/tutorialimplementationplan.md';
    titleEl.textContent = 'Professor Ri — ' + appLabel + ' Tutorial';
    badgeEl.textContent = planPath;

    clearEl(navEl);
    clearEl(contentEl);

    var plan = activeState.plan;
    var totalSlides = plan ? (1 + plan.pieces.length) : 1;
    if (activeState.slideIndex >= totalSlides) activeState.slideIndex = 0;

    prevBtn.disabled = activeState.slideIndex <= 0 || !plan;
    nextBtn.disabled = activeState.slideIndex >= totalSlides - 1 || !plan;
    counterEl.textContent = plan ? ((activeState.slideIndex + 1) + ' / ' + totalSlides) : '—';

    if (plan) {
      var overviewBtn = document.createElement('button');
      overviewBtn.type = 'button';
      overviewBtn.className = 'ri-tutorial-pill' + (activeState.slideIndex === 0 ? ' is-active' : '');
      overviewBtn.textContent = 'Overview';
      overviewBtn.addEventListener('click', function () {
        activeState.slideIndex = 0;
        renderUI();
      });
      navEl.appendChild(overviewBtn);

      plan.pieces.forEach(function (piece, idx) {
        var pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'ri-tutorial-pill' + (activeState.slideIndex === idx + 1 ? ' is-active' : '');
        pill.textContent = piece.index + '. ' + piece.name;
        pill.addEventListener('click', function () {
          activeState.slideIndex = idx + 1;
          renderUI();
        });
        navEl.appendChild(pill);
      });
    }

    if (activeState.loading) {
      contentEl.appendChild(makeCard('Preparing Blackboard', 'Loading ' + planPath + '...'));
    } else if (activeState.error || !plan) {
      contentEl.appendChild(makeCard(
        'Plan File Available Locally',
        'Could not fetch ' + planPath + ' (' + (activeState.error || 'unavailable') + '). When viewing over file://, browsers restrict local fetch(); open ' + planPath + ' directly or serve the site over HTTP.'
      ));
    } else if (activeState.slideIndex === 0) {
      contentEl.appendChild(makeCard('Application Summary', plan.appSummary || 'Interactive walkthrough of ' + appLabel + '.'));
      if (plan.mascotNote) {
        contentEl.appendChild(makeCard('How Professor Ri Guides You', plan.mascotNote));
      }
      if (plan.pieces.length > 0) {
        var listCard = makeCard('Pieces Covered in This Tutorial', '');
        var ul = document.createElement('ul');
        ul.className = 'ri-tutorial-list';
        plan.pieces.forEach(function (piece, idx) {
          var li = document.createElement('li');
          var jump = document.createElement('button');
          jump.type = 'button';
          jump.className = 'ri-tutorial-link';
          jump.textContent = 'Piece ' + piece.index + ': ' + piece.name;
          jump.addEventListener('click', function () {
            activeState.slideIndex = idx + 1;
            renderUI();
          });
          li.appendChild(jump);
          if (piece.summary) {
            var span = document.createElement('span');
            span.textContent = ' — ' + piece.summary;
            li.appendChild(span);
          }
          ul.appendChild(li);
        });
        listCard.appendChild(ul);
        contentEl.appendChild(listCard);
      }
    } else {
      var curPiece = plan.pieces[activeState.slideIndex - 1];
      if (curPiece) {
        contentEl.appendChild(makeCard('What This Piece Does', curPiece.summary));
        var lessonCard = makeCard('How the System Works (Blackboard Lesson)', curPiece.blackboardText, 'is-blackboard');
        if (curPiece.blackboardDiagram) {
          var pre = document.createElement('pre');
          pre.className = 'ri-tutorial-diagram';
          pre.textContent = curPiece.blackboardDiagram;
          lessonCard.appendChild(pre);
        }
        contentEl.appendChild(lessonCard);

        var examplesCard = makeCard('Software Company Infrastructure & Architecture Examples', '', 'is-examples');
        var exList = document.createElement('ul');
        exList.className = 'ri-tutorial-list';
        curPiece.companyExamples.forEach(function (ex) {
          var li = document.createElement('li');
          var strong = document.createElement('strong');
          strong.textContent = ex.company + ': ';
          li.appendChild(strong);
          li.appendChild(document.createTextNode(ex.detail));
          exList.appendChild(li);
        });
        examplesCard.appendChild(exList);
        contentEl.appendChild(examplesCard);
      }
    }

    renderCanvasFrame();
  }

  function ensureUI() {
    if (modalEl) return;

    backdropEl = document.createElement('div');
    backdropEl.id = 'ri-tutorial-backdrop';
    backdropEl.className = 'ri-tutorial-backdrop';
    backdropEl.hidden = true;
    backdropEl.addEventListener('click', close);

    modalEl = document.createElement('div');
    modalEl.id = 'ri-tutorial-modal';
    modalEl.className = 'ri-tutorial-modal';
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalEl.setAttribute('aria-label', 'Professor Ri Tutorial');
    modalEl.hidden = true;

    var header = document.createElement('header');
    header.className = 'ri-tutorial-header';

    var headerLeft = document.createElement('div');
    headerLeft.className = 'ri-tutorial-header-left';
    titleEl = document.createElement('h2');
    titleEl.className = 'ri-tutorial-title';
    badgeEl = document.createElement('code');
    badgeEl.className = 'ri-tutorial-badge';
    headerLeft.appendChild(titleEl);
    headerLeft.appendChild(badgeEl);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ri-tutorial-close';
    closeBtn.setAttribute('aria-label', 'Close tutorial');
    closeBtn.textContent = 'X';
    closeBtn.addEventListener('click', close);

    header.appendChild(headerLeft);
    header.appendChild(closeBtn);

    var stage = document.createElement('div');
    stage.className = 'ri-tutorial-stage';
    canvasEl = document.createElement('canvas');
    canvasEl.className = 'ri-tutorial-canvas';
    canvasEl.width = 560;
    canvasEl.height = 220;
    canvasEl.setAttribute('aria-label', 'Professor Ri teaching at a blackboard wearing glasses and a teacher cap');
    canvasCtx = canvasEl.getContext ? canvasEl.getContext('2d') : null;
    stage.appendChild(canvasEl);

    var controls = document.createElement('div');
    controls.className = 'ri-tutorial-controls';
    prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'ri-tutorial-nav-btn';
    prevBtn.textContent = 'Prev';
    prevBtn.addEventListener('click', function () {
      if (activeState.slideIndex > 0) {
        activeState.slideIndex -= 1;
        renderUI();
      }
    });

    counterEl = document.createElement('span');
    counterEl.className = 'ri-tutorial-counter';

    nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'ri-tutorial-nav-btn';
    nextBtn.textContent = 'Next';
    nextBtn.addEventListener('click', function () {
      var maxIdx = activeState.plan ? activeState.plan.pieces.length : 0;
      if (activeState.slideIndex < maxIdx) {
        activeState.slideIndex += 1;
        renderUI();
      }
    });

    controls.appendChild(prevBtn);
    controls.appendChild(counterEl);
    controls.appendChild(nextBtn);

    navEl = document.createElement('nav');
    navEl.className = 'ri-tutorial-pills';
    navEl.setAttribute('aria-label', 'Tutorial pieces');

    contentEl = document.createElement('div');
    contentEl.className = 'ri-tutorial-content';

    modalEl.appendChild(header);
    modalEl.appendChild(stage);
    modalEl.appendChild(controls);
    modalEl.appendChild(navEl);
    modalEl.appendChild(contentEl);

    document.body.appendChild(backdropEl);
    document.body.appendChild(modalEl);

    root.addEventListener('keydown', function (ev) {
      if (!activeState.open) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        close();
      } else if (ev.key === 'ArrowRight' && activeState.plan) {
        var maxIdx = activeState.plan.pieces.length;
        if (activeState.slideIndex < maxIdx) {
          ev.preventDefault();
          activeState.slideIndex += 1;
          renderUI();
        }
      } else if (ev.key === 'ArrowLeft' && activeState.plan) {
        if (activeState.slideIndex > 0) {
          ev.preventDefault();
          activeState.slideIndex -= 1;
          renderUI();
        }
      }
    });
  }

  function open(slug, appTitle) {
    if (!slug || typeof document === 'undefined') return;
    ensureUI();

    activeState.open = true;
    activeState.slug = String(slug);
    activeState.appTitle = appTitle ? String(appTitle) : String(slug);
    activeState.plan = null;
    activeState.slideIndex = 0;
    activeState.loading = true;
    activeState.error = null;

    backdropEl.hidden = false;
    modalEl.hidden = false;
    renderUI();
    startAnimation();

    var url = './' + encodeURIComponent(activeState.slug) + '/tutorialimplementationplan.md';
    var reqSlug = activeState.slug;

    if (typeof root.fetch !== 'function') {
      activeState.loading = false;
      activeState.error = 'fetch unavailable';
      renderUI();
      return;
    }

    root.fetch(url, { cache: 'no-store' })
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.text();
      })
      .then(function (md) {
        if (!activeState.open || activeState.slug !== reqSlug) return;
        activeState.plan = parsePlanMarkdown(md);
        activeState.loading = false;
        activeState.error = null;
        renderUI();
      })
      .catch(function (err) {
        if (!activeState.open || activeState.slug !== reqSlug) return;
        activeState.loading = false;
        activeState.error = err && err.message ? err.message : 'fetch failed';
        renderUI();
      });
  }

  function close() {
    activeState.open = false;
    stopAnimation();
    if (backdropEl) backdropEl.hidden = true;
    if (modalEl) modalEl.hidden = true;
  }

  function isOpen() {
    return Boolean(activeState.open);
  }

  var RiTutorial = Object.freeze({
    parsePlanMarkdown: parsePlanMarkdown,
    drawProfessorScene: drawProfessorScene,
    open: open,
    close: close,
    isOpen: isOpen
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiTutorial;
  }
  if (root) {
    root.RCRiTutorial = RiTutorial;
  }
})(typeof window !== 'undefined' ? window : globalThis);
