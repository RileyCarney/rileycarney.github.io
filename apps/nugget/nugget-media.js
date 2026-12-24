/* ==========================================================================
   apps/nugget/nugget-media.js
   CSP-safe inline SVG diagrams and Python / PowerShell code examples for
   every Nuggetpedia article.
   ========================================================================== */
(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, text) {
    var node = document.createElementNS(NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    if (text != null) node.textContent = text;
    return node;
  }

  function svgRoot(w, h, label) {
    var s = el('svg', {
      viewBox: '0 0 ' + w + ' ' + h,
      width: w,
      height: h,
      role: 'img',
      'aria-label': label
    });
    s.appendChild(el('rect', { x: 0, y: 0, width: w, height: h, fill: '#ffffff', stroke: '#d8dde3' }));
    return s;
  }

  function box(svg, x, y, w, h, fill, stroke, label, textColor, fontSize) {
    svg.appendChild(el('rect', { x: x, y: y, width: w, height: h, rx: 3, fill: fill, stroke: stroke || '#72777d', 'stroke-width': 1.2 }));
    if (label != null) {
      svg.appendChild(el('text', {
        x: x + w / 2,
        y: y + h / 2 + 4,
        'text-anchor': 'middle',
        fill: textColor || '#202122',
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
        'font-size': fontSize || 12,
        'font-weight': '600'
      }, label));
    }
  }

  function label(svg, x, y, text, opts) {
    var o = opts || {};
    svg.appendChild(el('text', {
      x: x,
      y: y,
      'text-anchor': o.anchor || 'middle',
      fill: o.fill || '#202122',
      'font-family': o.mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : 'sans-serif',
      'font-size': o.size || 11,
      'font-weight': o.bold ? '700' : '400'
    }, text));
  }

  function line(svg, x1, y1, x2, y2, stroke, width, dash) {
    var attrs = { x1: x1, y1: y1, x2: x2, y2: y2, stroke: stroke || '#54595d', 'stroke-width': width || 1.5 };
    if (dash) attrs['stroke-dasharray'] = dash;
    svg.appendChild(el('line', attrs));
  }

  function arrow(svg, x1, y1, x2, y2, stroke) {
    var col = stroke || '#3366cc';
    line(svg, x1, y1, x2, y2, col, 1.8);
    var ang = Math.atan2(y2 - y1, x2 - x1);
    var px = x2 - 7 * Math.cos(ang - 0.45);
    var py = y2 - 7 * Math.sin(ang - 0.45);
    var qx = x2 - 7 * Math.cos(ang + 0.45);
    var qy = y2 - 7 * Math.sin(ang + 0.45);
    svg.appendChild(el('polygon', {
      points: x2 + ',' + y2 + ' ' + px.toFixed(1) + ',' + py.toFixed(1) + ' ' + qx.toFixed(1) + ',' + qy.toFixed(1),
      fill: col
    }));
  }

  /* ---- Diagrams for all 20 nuggets ---- */
  var DIAGRAMS = {
    'first-computer-bug': {
      caption: 'Relay #70 contacts blocked by a moth, turning a closed circuit (1) into an open circuit (0).',
      build: function () {
        var s = svgRoot(420, 125, 'Relay switch blocked by a moth');
        line(s, 30, 62, 130, 62, '#222', 2.5);
        line(s, 290, 62, 390, 62, '#222', 2.5);
        box(s, 130, 42, 42, 40, '#eaecf0', '#54595d', 'C1');
        box(s, 248, 42, 42, 40, '#eaecf0', '#54595d', 'C2');
        s.appendChild(el('ellipse', { cx: 210, cy: 62, rx: 14, ry: 7, fill: '#b38b59', stroke: '#5c4020' }));
        s.appendChild(el('ellipse', { cx: 196, cy: 52, rx: 12, ry: 7, fill: '#e8d5b7', stroke: '#8c6d46', transform: 'rotate(-25 196 52)' }));
        s.appendChild(el('ellipse', { cx: 224, cy: 52, rx: 12, ry: 7, fill: '#e8d5b7', stroke: '#8c6d46', transform: 'rotate(25 224 52)' }));
        label(s, 210, 24, 'Moth trapped between Relay #70 contacts', { bold: true, size: 12 });
        label(s, 80, 52, 'Input (+V)', { mono: true, size: 10 });
        label(s, 340, 52, 'Output = 0 (open)', { mono: true, size: 10, fill: '#b32424' });
        label(s, 210, 108, 'Harvard Mark II Logbook — Sept 9, 1947', { fill: '#54595d', size: 10 });
        return s;
      }
    },
    'ada-lovelace-algorithm': {
      caption: 'Note G breaks the Bernoulli computation into reusable variable columns and a repeating loop.',
      build: function () {
        var s = svgRoot(420, 120, 'Note G algorithm flow');
        box(s, 18, 38, 86, 40, '#eaf3ff', '#3366cc', 'Set V1..V3', '#202122', 11);
        box(s, 126, 38, 86, 40, '#fef6e7', '#ac6600', 'Loop k=1..n', '#202122', 11);
        box(s, 234, 38, 86, 40, '#eef9f1', '#14866d', 'Combine B_k', '#202122', 11);
        box(s, 340, 38, 62, 40, '#f3efff', '#6b47b8', 'Output', '#202122', 11);
        arrow(s, 104, 58, 125, 58);
        arrow(s, 212, 58, 233, 58);
        arrow(s, 320, 58, 339, 58);
        s.appendChild(el('path', { d: 'M169 78 Q169 102 145 102 Q126 102 126 78', fill: 'none', stroke: '#ac6600', 'stroke-width': 1.5, 'stroke-dasharray': '3,2' }));
        label(s, 210, 22, 'Ada Lovelace Note G — Analytical Engine Pipeline', { bold: true, size: 12 });
        label(s, 169, 112, 'Repeat for each term', { size: 10, fill: '#ac6600' });
        return s;
      }
    },
    'utf8-design': {
      caption: 'UTF-8 encodes length in the leading bits so decoders stay self-synchronizing and ASCII remains unchanged.',
      build: function () {
        var s = svgRoot(420, 140, 'UTF-8 byte layout');
        label(s, 210, 20, 'UTF-8 Self-Synchronizing Byte Prefixes', { bold: true, size: 12 });
        var rows = [
          ['1 byte', ['0xxxxxxx'], '#eef9f1', '#14866d'],
          ['2 bytes', ['110xxxxx', '10xxxxxx'], '#eaf3ff', '#3366cc'],
          ['3 bytes', ['1110xxxx', '10xxxxxx', '10xxxxxx'], '#fef6e7', '#ac6600'],
          ['4 bytes', ['11110xxx', '10xxxxxx', '10xxxxxx', '10xxxxxx'], '#f3efff', '#6b47b8']
        ];
        rows.forEach(function (r, idx) {
          var y = 32 + idx * 25;
          label(s, 38, y + 14, r[0], { bold: true, size: 10 });
          r[1].forEach(function (bits, bIdx) {
            box(s, 72 + bIdx * 84, y, 80, 20, r[2], r[3], bits, '#202122', 10);
          });
        });
        return s;
      }
    },
    'apollo-core-memory': {
      caption: 'Each ferrite ring stores 1 bit via magnetic direction; sense wires pass through (1) or bypass (0) each core.',
      build: function () {
        var s = svgRoot(420, 130, 'Apollo rope core memory weave');
        label(s, 210, 20, 'Core Rope Memory (Read-Only Weave)', { bold: true, size: 12 });
        for (var i = 0; i < 4; i++) {
          var cx = 92 + i * 78;
          s.appendChild(el('circle', { cx: cx, cy: 68, r: 18, fill: '#eaecf0', stroke: '#333', 'stroke-width': 5 }));
          var bit = (i === 0 || i === 2) ? '1' : '0';
          label(s, cx, 108, 'Bit = ' + bit, { mono: true, size: 10, fill: bit === '1' ? '#14866d' : '#54595d' });
          if (bit === '1') {
            line(s, cx - 28, 68, cx + 28, 68, '#b32424', 2);
          } else {
            line(s, cx - 28, 42, cx + 28, 42, '#3366cc', 2);
          }
        }
        label(s, 210, 123, 'Red wire through core = 1  •  Blue wire bypassing core = 0', { size: 10, fill: '#54595d' });
        return s;
      }
    },
    'http-418-teapot': {
      caption: 'RFC 2324 defines status 418 for HTCPCP servers asked to brew coffee with a teapot.',
      build: function () {
        var s = svgRoot(420, 118, 'HTTP 418 request response flow');
        box(s, 24, 38, 96, 46, '#eaf3ff', '#3366cc', 'Client');
        box(s, 300, 38, 96, 46, '#fef6e7', '#ac6600', 'Teapot');
        arrow(s, 120, 48, 298, 48, '#3366cc');
        label(s, 210, 42, 'BREW /pot HTCPCP/1.0', { mono: true, size: 10 });
        arrow(s, 300, 74, 122, 74, '#b32424');
        label(s, 210, 92, '418 I\'m a teapot', { mono: true, size: 11, fill: '#b32424', bold: true });
        label(s, 210, 20, 'HTCPCP Request / Response Flow', { bold: true, size: 12 });
        return s;
      }
    },
    'birthday-paradox': {
      caption: 'Because pairs grow quadratically as n(n−1)/2, just 23 people produce 253 pairs and pass 50%.',
      build: function () {
        var s = svgRoot(420, 140, 'Birthday paradox probability bars');
        label(s, 210, 20, 'Probability of a Shared Birthday by Group Size', { bold: true, size: 12 });
        var data = [
          ['n=10', 12, '#99c2ff'],
          ['n=20', 41, '#66a3ff'],
          ['n=23', 51, '#14866d'],
          ['n=30', 71, '#3366cc'],
          ['n=50', 97, '#6b47b8']
        ];
        line(s, 52, 75, 385, 75, '#b32424', 1, '4,3');
        label(s, 392, 78, '50%', { size: 9, fill: '#b32424', anchor: 'start' });
        data.forEach(function (d, i) {
          var bx = 66 + i * 62;
          var bh = Math.round(d[1] * 0.8);
          s.appendChild(el('rect', { x: bx, y: 115 - bh, width: 38, height: bh, fill: d[2], stroke: '#54595d' }));
          label(s, bx + 19, 110 - bh, d[1] + '%', { mono: true, size: 10, bold: true });
          label(s, bx + 19, 130, d[0], { mono: true, size: 10 });
        });
        return s;
      }
    },
    'zero-point-nine-repeating': {
      caption: 'Subtracting x from 10x cancels the infinite repeating tail, leaving 9x = 9.',
      build: function () {
        var s = svgRoot(420, 122, '0.999... equals 1 proof');
        label(s, 210, 22, 'Algebraic Cancellation of the Infinite Tail', { bold: true, size: 12 });
        box(s, 58, 34, 304, 24, '#eaf3ff', '#3366cc', '10x = 9.999999...', '#202122', 12);
        box(s, 58, 62, 304, 24, '#fef6e7', '#ac6600', '− x = 0.999999...', '#202122', 12);
        box(s, 58, 90, 304, 24, '#eef9f1', '#14866d', '9x = 9  ⇒  x = 1', '#14866d', 12);
        return s;
      }
    },
    'konigsberg-bridges': {
      caption: 'All four landmasses have an odd degree (3 or 5). An Eulerian walk allows at most two odd vertices.',
      build: function () {
        var s = svgRoot(420, 145, 'Seven Bridges of Konigsberg graph');
        label(s, 210, 20, 'Graph Reduction (Every Node Has Odd Degree)', { bold: true, size: 12 });
        line(s, 110, 78, 210, 42, '#3366cc', 2);
        line(s, 110, 78, 210, 114, '#3366cc', 2);
        line(s, 210, 42, 310, 78, '#3366cc', 2);
        line(s, 210, 114, 310, 78, '#3366cc', 2);
        line(s, 110, 78, 310, 78, '#3366cc', 2);
        s.appendChild(el('path', { d: 'M110 78 Q160 54 210 42', fill: 'none', stroke: '#3366cc', 'stroke-width': 2 }));
        s.appendChild(el('path', { d: 'M110 78 Q160 102 210 114', fill: 'none', stroke: '#3366cc', 'stroke-width': 2 }));
        var nodes = [
          [110, 78, 'A (deg 5)'],
          [210, 42, 'B (deg 3)'],
          [210, 114, 'C (deg 3)'],
          [310, 78, 'D (deg 3)']
        ];
        nodes.forEach(function (n) {
          s.appendChild(el('circle', { cx: n[0], cy: n[1], r: 16, fill: '#fde8e8', stroke: '#b32424', 'stroke-width': 2 }));
          label(s, n[0], n[1] + 4, n[2].split(' ')[0], { bold: true, size: 11 });
          label(s, n[0], n[1] + (n[1] === 42 ? -20 : 28), n[2], { mono: true, size: 9, fill: '#b32424' });
        });
        return s;
      }
    },
    'gauss-sum-trick': {
      caption: 'Pairing opposite ends creates 50 identical sums of 101: 50 × 101 = 5,050.',
      build: function () {
        var s = svgRoot(420, 128, 'Gauss sum pairing');
        label(s, 210, 22, 'Pairing Opposite Ends: n(n + 1) / 2', { bold: true, size: 12 });
        var nums = ['1', '2', '3', '...', '98', '99', '100'];
        nums.forEach(function (v, i) {
          box(s, 36 + i * 50, 72, 42, 26, '#eaf3ff', '#3366cc', v, '#202122', 11);
        });
        s.appendChild(el('path', { d: 'M57 72 Q210 24 357 72', fill: 'none', stroke: '#14866d', 'stroke-width': 1.8 }));
        s.appendChild(el('path', { d: 'M107 72 Q210 38 307 72', fill: 'none', stroke: '#ac6600', 'stroke-width': 1.5 }));
        label(s, 210, 44, 'Each pair = 101', { bold: true, size: 11, fill: '#14866d' });
        label(s, 210, 114, '50 pairs × 101 = 5,050', { mono: true, size: 11, bold: true });
        return s;
      }
    },
    'hilbert-hotel': {
      caption: 'Shifting every guest from room n to room n+1 frees room 1 even though the hotel is full.',
      build: function () {
        var s = svgRoot(420, 120, 'Hilbert Hotel room shift');
        label(s, 210, 22, 'Shift Rule: n → n + 1', { bold: true, size: 12 });
        for (var i = 1; i <= 5; i++) {
          var x = 24 + (i - 1) * 76;
          box(s, x, 48, 56, 36, i === 1 ? '#eef9f1' : '#eaecf0', i === 1 ? '#14866d' : '#54595d', 'Room ' + i, '#202122', 10);
          if (i < 5) arrow(s, x + 56, 66, x + 75, 66, '#ac6600');
        }
        label(s, 52, 102, 'FREE!', { bold: true, size: 11, fill: '#14866d' });
        label(s, 260, 102, 'All previous guests shifted right by 1… ∞', { size: 10, fill: '#54595d' });
        return s;
      }
    },
    'monty-hall-problem': {
      caption: 'Staying wins only when your initial pick was the car (1/3). Switching wins whenever you first picked a goat (2/3).',
      build: function () {
        var s = svgRoot(420, 126, 'Monty Hall probabilities');
        label(s, 210, 22, 'Winning Probability After Host Reveals a Goat', { bold: true, size: 12 });
        box(s, 24, 48, 110, 44, '#fde8e8', '#b32424', 'Pick: 1/3');
        box(s, 174, 34, 216, 30, '#fef6e7', '#ac6600', 'Stay  →  1/3 (33.3%)', '#202122', 11);
        box(s, 174, 76, 216, 30, '#eef9f1', '#14866d', 'Switch → 2/3 (66.7%)', '#14866d', 11);
        arrow(s, 134, 62, 173, 49, '#ac6600');
        arrow(s, 134, 78, 173, 91, '#14866d');
        return s;
      }
    },
    'mutilated-chessboard': {
      caption: 'Removing two opposite corners leaves 32 dark and 30 light squares, so 31 dominoes (1 dark + 1 light each) cannot fit.',
      build: function () {
        var s = svgRoot(420, 132, 'Mutilated chessboard color imbalance');
        label(s, 210, 20, 'Opposite Corners Share the Same Color', { bold: true, size: 12 });
        for (var r = 0; r < 4; r++) {
          for (var c = 0; c < 4; c++) {
            var x = 70 + c * 22;
            var y = 32 + r * 22;
            var removed = (r === 0 && c === 0) || (r === 3 && c === 3);
            var dark = (r + c) % 2 === 1;
            s.appendChild(el('rect', {
              x: x, y: y, width: 22, height: 22,
              fill: removed ? '#ffffff' : (dark ? '#444' : '#e6e6e6'),
              stroke: removed ? '#b32424' : '#888',
              'stroke-dasharray': removed ? '2,2' : ''
            }));
          }
        }
        box(s, 205, 42, 180, 28, '#eaecf0', '#54595d', '32 Dark squares remaining', '#202122', 11);
        box(s, 205, 78, 180, 28, '#fde8e8', '#b32424', '30 Light squares remaining', '#b32424', 11);
        return s;
      }
    },
    'two-fuses-45-min': {
      caption: 'Lighting both ends of Fuse A and one end of Fuse B marks 30 min; lighting the other end of B finishes at 45 min.',
      build: function () {
        var s = svgRoot(420, 128, 'Two fuses 45-minute timeline');
        label(s, 210, 20, 'Burn Both Ends to Halve the Time', { bold: true, size: 12 });
        label(s, 44, 52, 'Fuse A', { bold: true, size: 10 });
        box(s, 82, 38, 180, 20, '#fef6e7', '#ac6600', '🔥 →  30 min (both ends)  ← 🔥', '#202122', 10);
        label(s, 44, 86, 'Fuse B', { bold: true, size: 10 });
        box(s, 82, 72, 180, 20, '#eaf3ff', '#3366cc', '🔥 → 30 min spent', '#202122', 10);
        box(s, 266, 72, 92, 20, '#eef9f1', '#14866d', '🔥 15m 🔥', '#14866d', 10);
        label(s, 222, 112, 'Total elapsed time = 30 + 15 = 45 minutes', { bold: true, size: 11 });
        return s;
      }
    },
    'prisoners-hats-parity': {
      caption: 'The back prisoner announces the parity (odd/even) of red hats ahead, letting every next prisoner deduce their own.',
      build: function () {
        var s = svgRoot(420, 126, 'Prisoners hats parity chain');
        label(s, 210, 20, 'XOR Parity Passed Forward Along the Line', { bold: true, size: 12 });
        var cols = ['#d33', '#36c', '#d33', '#36c'];
        var labels = ['P4 sees\n1 red (ODD)', 'P3', 'P2', 'P1'];
        cols.forEach(function (c, i) {
          var cx = 74 + i * 90;
          s.appendChild(el('circle', { cx: cx, cy: 68, r: 16, fill: '#f8f9fa', stroke: '#333' }));
          s.appendChild(el('polygon', { points: (cx - 14) + ',54 ' + (cx + 14) + ',54 ' + cx + ',34', fill: c, stroke: '#222' }));
          label(s, cx, 72, labels[i].split(' ')[0], { bold: true, size: 10 });
          if (i < 3) arrow(s, cx + 18, 68, cx + 70, 68, '#14866d');
        });
        label(s, 210, 108, 'Each prisoner compares announced parity with hats seen ahead', { size: 10, fill: '#54595d' });
        return s;
      }
    },
    'three-light-switches': {
      caption: 'Heat adds a second observable bit, separating all three bulbs in a single visit.',
      build: function () {
        var s = svgRoot(420, 128, 'Three switches state matrix');
        label(s, 210, 20, 'Using Light + Heat as 2 Bits of State', { bold: true, size: 12 });
        box(s, 28, 38, 114, 70, '#fef6e7', '#ac6600', 'Switch 1', '#202122', 11);
        label(s, 85, 92, 'OFF & WARM', { mono: true, size: 10, fill: '#ac6600' });
        box(s, 153, 38, 114, 70, '#eef9f1', '#14866d', 'Switch 2', '#202122', 11);
        label(s, 210, 92, 'ON (LIT)', { mono: true, size: 10, fill: '#14866d' });
        box(s, 278, 38, 114, 70, '#eaecf0', '#54595d', 'Switch 3', '#202122', 11);
        label(s, 335, 92, 'OFF & COLD', { mono: true, size: 10, fill: '#54595d' });
        return s;
      }
    },
    'binary-search': {
      caption: 'Each comparison eliminates half of the remaining sorted range, finding a target in O(log n) steps.',
      build: function () {
        var s = svgRoot(420, 128, 'Binary search halving array');
        label(s, 210, 20, 'Halving the Sorted Search Space (target = 23)', { bold: true, size: 12 });
        var vals = ['2', '5', '8', '12', '16', '23', '38', '56', '72'];
        vals.forEach(function (v, i) {
          var fill = i < 4 ? '#eaecf0' : (i === 5 ? '#eef9f1' : '#eaf3ff');
          var stroke = i === 5 ? '#14866d' : (i < 4 ? '#a2a9b1' : '#3366cc');
          box(s, 24 + i * 42, 46, 36, 30, fill, stroke, v, i < 4 ? '#72777d' : '#202122', 11);
        });
        label(s, 42, 96, 'low', { mono: true, size: 10, fill: '#72777d' });
        label(s, 192, 96, 'mid=16', { mono: true, size: 10, fill: '#b32424' });
        label(s, 252, 112, 'found!', { mono: true, size: 10, fill: '#14866d', bold: true });
        label(s, 378, 96, 'high', { mono: true, size: 10, fill: '#3366cc' });
        return s;
      }
    },
    'dijkstras-algorithm': {
      caption: 'Dijkstra always expands the unvisited node with the smallest known distance from the source.',
      build: function () {
        var s = svgRoot(420, 136, 'Dijkstra shortest path graph');
        label(s, 210, 20, 'Shortest Path Highlighted (S → A → C → T = 7)', { bold: true, size: 12 });
        line(s, 64, 74, 160, 46, '#14866d', 3);
        line(s, 64, 74, 160, 108, '#a2a9b1', 1.5);
        line(s, 160, 46, 260, 74, '#14866d', 3);
        line(s, 160, 108, 260, 74, '#a2a9b1', 1.5);
        line(s, 260, 74, 356, 74, '#14866d', 3);
        label(s, 108, 48, '2', { mono: true, size: 11, fill: '#14866d', bold: true });
        label(s, 108, 104, '6', { mono: true, size: 11, fill: '#54595d' });
        label(s, 214, 48, '2', { mono: true, size: 11, fill: '#14866d', bold: true });
        label(s, 214, 104, '4', { mono: true, size: 11, fill: '#54595d' });
        label(s, 308, 64, '3', { mono: true, size: 11, fill: '#14866d', bold: true });
        [[64, 74, 'S'], [160, 46, 'A'], [160, 108, 'B'], [260, 74, 'C'], [356, 74, 'T']].forEach(function (n) {
          s.appendChild(el('circle', { cx: n[0], cy: n[1], r: 15, fill: n[2] === 'B' ? '#eaecf0' : '#eef9f1', stroke: n[2] === 'B' ? '#72777d' : '#14866d', 'stroke-width': 2 }));
          label(s, n[0], n[1] + 4, n[2], { bold: true, size: 11 });
        });
        return s;
      }
    },
    'euclidean-algorithm': {
      caption: 'Repeatedly replacing (a, b) with (b, a mod b) shrinks the problem until the remainder hits 0.',
      build: function () {
        var s = svgRoot(420, 120, 'Euclidean algorithm steps');
        label(s, 210, 22, 'GCD(48, 18) Remainder Reduction', { bold: true, size: 12 });
        box(s, 22, 46, 86, 38, '#eaf3ff', '#3366cc', '48, 18', '#202122', 11);
        box(s, 130, 46, 86, 38, '#fef6e7', '#ac6600', '18, 12', '#202122', 11);
        box(s, 238, 46, 86, 38, '#f3efff', '#6b47b8', '12, 6', '#202122', 11);
        box(s, 344, 46, 56, 38, '#eef9f1', '#14866d', '6, 0', '#14866d', 11);
        arrow(s, 108, 65, 129, 65);
        arrow(s, 216, 65, 237, 65);
        arrow(s, 324, 65, 343, 65);
        label(s, 210, 106, 'When remainder = 0, answer is 6', { mono: true, size: 11, fill: '#14866d', bold: true });
        return s;
      }
    },
    'quicksort': {
      caption: 'Quicksort picks a pivot, partitions smaller items left and larger right, and recurses on each half.',
      build: function () {
        var s = svgRoot(420, 132, 'Quicksort partition tree');
        label(s, 210, 20, 'Partition Around Pivot (pivot = 5)', { bold: true, size: 12 });
        box(s, 140, 32, 140, 26, '#eaecf0', '#54595d', '[8, 2, 5, 1, 9]', '#202122', 11);
        arrow(s, 185, 58, 100, 82, '#3366cc');
        arrow(s, 210, 58, 210, 82, '#14866d');
        arrow(s, 235, 58, 320, 82, '#ac6600');
        box(s, 42, 84, 110, 28, '#eaf3ff', '#3366cc', '[2, 1] (< 5)', '#202122', 11);
        box(s, 178, 84, 64, 28, '#eef9f1', '#14866d', '5', '#14866d', 12);
        box(s, 268, 84, 110, 28, '#fef6e7', '#ac6600', '[8, 9] (> 5)', '#202122', 11);
        return s;
      }
    },
    'a-star-search': {
      caption: 'A* orders frontier nodes by f(n) = g(n) + h(n) — path cost so far plus estimated distance to goal.',
      build: function () {
        var s = svgRoot(420, 132, 'A* grid search');
        label(s, 210, 20, 'A* Frontier Scored by f = g + h', { bold: true, size: 12 });
        var cols = 6, rows = 3;
        for (var r = 0; r < rows; r++) {
          for (var c = 0; c < cols; c++) {
            var x = 114 + c * 32;
            var y = 32 + r * 30;
            var isStart = r === 1 && c === 0;
            var isGoal = r === 1 && c === 5;
            var isWall = (r === 0 || r === 1) && c === 2;
            var isPath = (r === 2 && (c >= 1 && c <= 4));
            var fill = isStart ? '#3366cc' : isGoal ? '#14866d' : isWall ? '#444' : isPath ? '#d9f2e6' : '#f8f9fa';
            box(s, x, y, 30, 28, fill, '#a2a9b1', isStart ? 'S' : (isGoal ? 'G' : ''), isStart || isGoal ? '#fff' : '#202122', 11);
          }
        }
        return s;
      }
    }
  };

  /* ---- Python & PowerShell examples for programming / algorithm nuggets ---- */
  var CODE_EXAMPLES = {
    'binary-search': {
      python:
        'def binary_search(arr, target):\n' +
        '    lo, hi = 0, len(arr) - 1\n' +
        '    while lo <= hi:\n' +
        '        mid = lo + (hi - lo) // 2\n' +
        '        if arr[mid] == target:\n' +
        '            return mid\n' +
        '        if arr[mid] < target:\n' +
        '            lo = mid + 1\n' +
        '        else:\n' +
        '            hi = mid - 1\n' +
        '    return -1',
      powershell:
        'function Invoke-BinarySearch {\n' +
        '    param([int[]]$Arr, [int]$Target)\n' +
        '    $lo = 0; $hi = $Arr.Length - 1\n' +
        '    while ($lo -le $hi) {\n' +
        '        $mid = $lo + [math]::Floor(($hi - $lo) / 2)\n' +
        '        if ($Arr[$mid] -eq $Target) { return $mid }\n' +
        '        if ($Arr[$mid] -lt $Target) { $lo = $mid + 1 }\n' +
        '        else { $hi = $mid - 1 }\n' +
        '    }\n' +
        '    return -1\n' +
        '}'
    },
    'dijkstras-algorithm': {
      python:
        'import heapq\n\n' +
        'def dijkstra(graph, start):\n' +
        '    dist = {start: 0}\n' +
        '    heap = [(0, start)]\n' +
        '    while heap:\n' +
        '        d, u = heapq.heappop(heap)\n' +
        '        if d > dist.get(u, float("inf")):\n' +
        '            continue\n' +
        '        for v, w in graph.get(u, []):\n' +
        '            if d + w < dist.get(v, float("inf")):\n' +
        '                dist[v] = d + w\n' +
        '                heapq.heappush(heap, (d + w, v))\n' +
        '    return dist',
      powershell:
        'function Get-DijkstraDistances {\n' +
        '    param([hashtable]$Graph, [string]$Start)\n' +
        '    $dist = @{ $Start = 0 }\n' +
        '    $queue = [System.Collections.Generic.List[object]]::new()\n' +
        '    $queue.Add(@{ Node = $Start; Cost = 0 })\n' +
        '    while ($queue.Count -gt 0) {\n' +
        '        $cur = ($queue | Sort-Object Cost | Select-Object -First 1)\n' +
        '        $null = $queue.Remove($cur)\n' +
        '        foreach ($edge in $Graph[$cur.Node]) {\n' +
        '            $nextCost = $cur.Cost + $edge.Weight\n' +
        '            if (-not $dist.ContainsKey($edge.To) -or $nextCost -lt $dist[$edge.To]) {\n' +
        '                $dist[$edge.To] = $nextCost\n' +
        '                $queue.Add(@{ Node = $edge.To; Cost = $nextCost })\n' +
        '            }\n' +
        '        }\n' +
        '    }\n' +
        '    return $dist\n' +
        '}'
    },
    'euclidean-algorithm': {
      python:
        'def gcd(a, b):\n' +
        '    while b != 0:\n' +
        '        a, b = b, a % b\n' +
        '    return abs(a)\n\n' +
        'print(gcd(48, 18))  # 6',
      powershell:
        'function Get-Gcd {\n' +
        '    param([int]$A, [int]$B)\n' +
        '    while ($B -ne 0) {\n' +
        '        $t = $B\n' +
        '        $B = $A % $B\n' +
        '        $A = $t\n' +
        '    }\n' +
        '    return [math]::Abs($A)\n' +
        '}\n' +
        'Get-Gcd 48 18  # 6'
    },
    'quicksort': {
      python:
        'def quicksort(arr):\n' +
        '    if len(arr) <= 1:\n' +
        '        return arr\n' +
        '    pivot = arr[len(arr) // 2]\n' +
        '    left = [x for x in arr if x < pivot]\n' +
        '    mid = [x for x in arr if x == pivot]\n' +
        '    right = [x for x in arr if x > pivot]\n' +
        '    return quicksort(left) + mid + quicksort(right)',
      powershell:
        'function Invoke-Quicksort {\n' +
        '    param([int[]]$Arr)\n' +
        '    if ($Arr.Length -le 1) { return $Arr }\n' +
        '    $pivot = $Arr[[math]::Floor($Arr.Length / 2)]\n' +
        '    $left  = @($Arr | Where-Object { $_ -lt $pivot })\n' +
        '    $mid   = @($Arr | Where-Object { $_ -eq $pivot })\n' +
        '    $right = @($Arr | Where-Object { $_ -gt $pivot })\n' +
        '    return (Invoke-Quicksort $left) + $mid + (Invoke-Quicksort $right)\n' +
        '}'
    },
    'a-star-search': {
      python:
        'import heapq\n\n' +
        'def astar(graph, start, goal, h):\n' +
        '    open_set = [(h(start), start)]\n' +
        '    g = {start: 0}\n' +
        '    while open_set:\n' +
        '        _, cur = heapq.heappop(open_set)\n' +
        '        if cur == goal:\n' +
        '            return g[cur]\n' +
        '        for nxt, cost in graph.get(cur, []):\n' +
        '            tent = g[cur] + cost\n' +
        '            if tent < g.get(nxt, float("inf")):\n' +
        '                g[nxt] = tent\n' +
        '                heapq.heappush(open_set, (tent + h(nxt), nxt))\n' +
        '    return None',
      powershell:
        'function Invoke-AStar {\n' +
        '    param([hashtable]$Graph, [string]$Start, [string]$Goal, [scriptblock]$H)\n' +
        '    $g = @{ $Start = 0 }\n' +
        '    $open = [System.Collections.Generic.List[object]]::new()\n' +
        '    $open.Add(@{ Node = $Start; F = (& $H $Start) })\n' +
        '    while ($open.Count -gt 0) {\n' +
        '        $cur = ($open | Sort-Object F | Select-Object -First 1)\n' +
        '        $null = $open.Remove($cur)\n' +
        '        if ($cur.Node -eq $Goal) { return $g[$Goal] }\n' +
        '        foreach ($e in $Graph[$cur.Node]) {\n' +
        '            $tent = $g[$cur.Node] + $e.Cost\n' +
        '            if (-not $g.ContainsKey($e.To) -or $tent -lt $g[$e.To]) {\n' +
        '                $g[$e.To] = $tent\n' +
        '                $open.Add(@{ Node = $e.To; F = $tent + (& $H $e.To) })\n' +
        '            }\n' +
        '        }\n' +
        '    }\n' +
        '}'
    },
    'ada-lovelace-algorithm': {
      python:
        'from fractions import Fraction\n\n' +
        'def bernoulli(n):\n' +
        '    A = [Fraction(0)] * (n + 1)\n' +
        '    for m in range(n + 1):\n' +
        '        A[m] = Fraction(1, m + 1)\n' +
        '        for j in range(m, 0, -1):\n' +
        '            A[j - 1] = j * (A[j - 1] - A[j])\n' +
        '    return A[0]',
      powershell:
        'function Get-BernoulliApprox {\n' +
        '    param([int]$N)\n' +
        '    $a = New-Object double[] ($N + 1)\n' +
        '    for ($m = 0; $m -le $N; $m++) {\n' +
        '        $a[$m] = 1.0 / ($m + 1)\n' +
        '        for ($j = $m; $j -ge 1; $j--) {\n' +
        '            $a[$j - 1] = $j * ($a[$j - 1] - $a[$j])\n' +
        '        }\n' +
        '    }\n' +
        '    return $a[0]\n' +
        '}'
    },
    'utf8-design': {
      python:
        'text = "Aé🚀"\n' +
        'for ch in text:\n' +
        '    raw = ch.encode("utf-8")\n' +
        '    bits = " ".join(f"{b:08b}" for b in raw)\n' +
        '    print(f"{ch}  U+{ord(ch):04X}  ->  {bits}")',
      powershell:
        'foreach ($ch in @("A", "é", "🚀")) {\n' +
        '    $bytes = [System.Text.Encoding]::UTF8.GetBytes($ch)\n' +
        '    $bits = ($bytes | ForEach-Object { [Convert]::ToString($_, 2).PadLeft(8, "0") }) -join " "\n' +
        '    "$ch -> $bits"\n' +
        '}'
    },
    'http-418-teapot': {
      python:
        'from http.server import BaseHTTPRequestHandler, HTTPServer\n\n' +
        'class Teapot(BaseHTTPRequestHandler):\n' +
        '    def do_GET(self):\n' +
        '        self.send_response(418, "I\'m a teapot")\n' +
        '        self.end_headers()\n' +
        '        self.wfile.write(b"Short and stout")\n',
      powershell:
        'try {\n' +
        '    Invoke-WebRequest -Uri "https://httpbin.org/status/418" -ErrorAction Stop\n' +
        '} catch {\n' +
        '    $code = [int]$_.Exception.Response.StatusCode\n' +
        '    "HTTP $code - I\'m a teapot"\n' +
        '}'
    },
    'birthday-paradox': {
      python:
        'def shared_birthday_prob(n):\n' +
        '    p_unique = 1.0\n' +
        '    for i in range(n):\n' +
        '        p_unique *= (365 - i) / 365\n' +
        '    return 1.0 - p_unique\n\n' +
        'print(f"{shared_birthday_prob(23):.1%}")  # 50.7%',
      powershell:
        'function Get-SharedBirthdayProb {\n' +
        '    param([int]$N)\n' +
        '    $pUnique = 1.0\n' +
        '    for ($i = 0; $i -lt $N; $i++) {\n' +
        '        $pUnique *= (365 - $i) / 365.0\n' +
        '    }\n' +
        '    return [math]::Round((1.0 - $pUnique) * 100, 1)\n' +
        '}\n' +
        '"$(Get-SharedBirthdayProb 23)%"  # 50.7%'
    },
    'gauss-sum-trick': {
      python:
        'def gauss_sum(n):\n' +
        '    return n * (n + 1) // 2\n\n' +
        'print(gauss_sum(100))  # 5050',
      powershell:
        'function Get-GaussSum {\n' +
        '    param([int]$N)\n' +
        '    return ($N * ($N + 1)) / 2\n' +
        '}\n' +
        'Get-GaussSum 100  # 5050'
    },
    'monty-hall-problem': {
      python:
        'import random\n\n' +
        'trials = 10000\n' +
        'switch_wins = sum(\n' +
        '    random.randrange(3) != random.randrange(3)\n' +
        '    for _ in range(trials)\n' +
        ')\n' +
        'print(f"Switch win rate: {switch_wins / trials:.1%}")',
      powershell:
        '$trials = 10000; $switchWins = 0\n' +
        'for ($i = 0; $i -lt $trials; $i++) {\n' +
        '    if ((Get-Random -Maximum 3) -ne (Get-Random -Maximum 3)) { $switchWins++ }\n' +
        '}\n' +
        '"Switch win rate: $([math]::Round(100 * $switchWins / $trials, 1))%"'
    },
    'prisoners-hats-parity': {
      python:
        'def solve_hats(hats):\n' +
        '    parity = sum(hats[1:]) % 2  # announced by P0\n' +
        '    guesses = [parity]\n' +
        '    for i in range(1, len(hats)):\n' +
        '        ahead = sum(hats[i + 1:]) % 2\n' +
        '        guesses.append((parity ^ ahead) % 2)\n' +
        '        parity ^= guesses[-1]\n' +
        '    return guesses',
      powershell:
        'function Get-HatParity {\n' +
        '    param([int[]]$HatsAhead)\n' +
        '    $sum = ($HatsAhead | Measure-Object -Sum).Sum\n' +
        '    return $sum % 2  # 0 = even, 1 = odd\n' +
        '}\n' +
        'Get-HatParity @(1, 0, 1, 1)  # 1 (odd)'
    }
  };

  root.RCNuggetMedia = Object.freeze({
    getDiagram: function (id) {
      return DIAGRAMS[id] || null;
    },
    getCodeExamples: function (id) {
      return CODE_EXAMPLES[id] || null;
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
