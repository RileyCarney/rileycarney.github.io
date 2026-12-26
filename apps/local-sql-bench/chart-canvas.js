(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ChartCanvas = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const PALETTE = {
    bg: '#fdf8f0',
    surface2: '#f5ebd9',
    ink: '#1d3557',
    muted: '#457b9d',
    accent: '#e63946',
    grid: 'rgba(29, 53, 87, 0.14)'
  };

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(n) {
    if (!Number.isFinite(n)) return '0';
    if (Math.abs(n) >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (Math.abs(n) >= 1000) return (n / 1000).toFixed(1) + 'k';
    if (Math.abs(n) >= 10) return String(Math.round(n * 10) / 10);
    return String(Math.round(n * 100) / 100);
  }

  function truncateLabel(str, maxLen) {
    const s = String(str == null ? '' : str);
    const lim = maxLen || 14;
    return s.length > lim ? s.slice(0, lim - 1) + '…' : s;
  }

  function aggregateSeries(result, options) {
    const opts = options || {};
    const columns = result.columns || [];
    const rows = result.rows || [];
    const xCol = opts.xCol || columns[0];
    const yCol = opts.yCol || columns[1] || columns[0];
    const chartType = opts.type || 'bar';
    const agg = opts.agg || 'sum';
    const maxCategories = opts.maxCategories || 20;

    const xIdx = columns.indexOf(xCol);
    const yIdx = columns.indexOf(yCol);
    if (xIdx === -1 || rows.length === 0) {
      return { type: chartType, xLabel: xCol || '', yLabel: yCol || '', points: [] };
    }

    if (chartType === 'scatter') {
      const points = [];
      for (let i = 0; i < rows.length && points.length < 500; i++) {
        const xv = Number(rows[i][xIdx]);
        const yv = yIdx !== -1 ? Number(rows[i][yIdx]) : NaN;
        if (Number.isFinite(xv) && Number.isFinite(yv)) {
          points.push({ x: xv, y: yv, label: String(rows[i][xIdx]) });
        }
      }
      return { type: 'scatter', xLabel: xCol, yLabel: yCol, points };
    }

    if (chartType === 'histogram') {
      const nums = [];
      for (let i = 0; i < rows.length; i++) {
        const n = Number(rows[i][yIdx !== -1 ? yIdx : xIdx]);
        if (Number.isFinite(n)) nums.push(n);
      }
      if (nums.length === 0) return { type: 'histogram', xLabel: yCol, yLabel: 'Count', points: [] };
      const bins = Math.max(2, Math.min(opts.bins || 10, 25));
      let min = nums[0];
      let max = nums[0];
      for (let i = 1; i < nums.length; i++) {
        if (nums[i] < min) min = nums[i];
        if (nums[i] > max) max = nums[i];
      }
      if (min === max) {
        return {
          type: 'histogram',
          xLabel: yCol,
          yLabel: 'Count',
          points: [{ label: formatNumber(min), value: nums.length }]
        };
      }
      const width = (max - min) / bins;
      const counts = new Array(bins).fill(0);
      for (let i = 0; i < nums.length; i++) {
        let idx = Math.floor((nums[i] - min) / width);
        if (idx >= bins) idx = bins - 1;
        counts[idx]++;
      }
      return {
        type: 'histogram',
        xLabel: yCol,
        yLabel: 'Count',
        points: counts.map((c, i) => ({
          label: formatNumber(min + i * width),
          value: c,
          range: formatNumber(min + i * width) + '–' + formatNumber(min + (i + 1) * width)
        }))
      };
    }

    if (agg === 'none') {
      const points = rows.slice(0, maxCategories).map((r) => ({
        label: String(r[xIdx] == null ? '(null)' : r[xIdx]),
        value: Number(yIdx !== -1 ? r[yIdx] : 1) || 0
      }));
      return { type: chartType, xLabel: xCol, yLabel: yCol, points };
    }

    const buckets = new Map();
    for (let i = 0; i < rows.length; i++) {
      const rawX = rows[i][xIdx];
      const key = rawX === null || rawX === undefined ? '(null)' : String(rawX);
      let b = buckets.get(key);
      if (!b) {
        b = { count: 0, sum: 0, min: Infinity, max: -Infinity, numCount: 0 };
        buckets.set(key, b);
      }
      b.count++;
      if (yIdx !== -1) {
        const yv = Number(rows[i][yIdx]);
        if (Number.isFinite(yv)) {
          b.sum += yv;
          b.numCount++;
          if (yv < b.min) b.min = yv;
          if (yv > b.max) b.max = yv;
        }
      }
    }

    const points = Array.from(buckets.entries()).map(([label, b]) => {
      let value = b.count;
      if (agg === 'sum') value = b.numCount > 0 ? b.sum : 0;
      else if (agg === 'avg') value = b.numCount > 0 ? b.sum / b.numCount : 0;
      else if (agg === 'min') value = b.numCount > 0 ? b.min : 0;
      else if (agg === 'max') value = b.numCount > 0 ? b.max : 0;
      return { label, value: Math.round(value * 100) / 100 };
    });

    if (chartType === 'bar') {
      points.sort((a, b) => b.value - a.value);
    }
    const finalPoints = points.slice(0, maxCategories);
    return {
      type: chartType,
      xLabel: xCol,
      yLabel: agg === 'count' ? 'COUNT(*)' : agg.toUpperCase() + '(' + yCol + ')',
      points: finalPoints
    };
  }

  function renderChartSvg(spec, opts) {
    const options = opts || {};
    const width = options.width || 720;
    const height = options.height || 300;
    const pad = { top: 28, right: 24, bottom: 54, left: 60 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const points = (spec && spec.points) || [];
    const type = (spec && spec.type) || 'bar';

    const parts = [];
    parts.push(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" role="img" aria-label="' + escapeXml((spec.yLabel || 'Chart') + ' by ' + (spec.xLabel || 'Category')) + '">'
    );
    parts.push('<rect x="0" y="0" width="' + width + '" height="' + height + '" fill="' + PALETTE.bg + '" />');

    if (points.length === 0) {
      parts.push('<text x="' + (width / 2) + '" y="' + (height / 2) + '" text-anchor="middle" fill="' + PALETTE.muted + '" font-family="IBM Plex Mono, monospace" font-size="13">No numeric/chartable data for selected columns</text>');
      parts.push('</svg>');
      return parts.join('');
    }

    // Axes lines
    parts.push('<line x1="' + pad.left + '" y1="' + pad.top + '" x2="' + pad.left + '" y2="' + (pad.top + plotH) + '" stroke="' + PALETTE.ink + '" stroke-width="1.5" />');
    parts.push('<line x1="' + pad.left + '" y1="' + (pad.top + plotH) + '" x2="' + (pad.left + plotW) + '" y2="' + (pad.top + plotH) + '" stroke="' + PALETTE.ink + '" stroke-width="1.5" />');

    // Axis titles
    parts.push('<text x="' + (pad.left + plotW / 2) + '" y="' + (height - 10) + '" text-anchor="middle" fill="' + PALETTE.ink + '" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="600">' + escapeXml(spec.xLabel || '') + '</text>');
    parts.push('<text x="' + (pad.left - 44) + '" y="' + (pad.top + plotH / 2) + '" text-anchor="middle" fill="' + PALETTE.ink + '" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="600" transform="rotate(-90 ' + (pad.left - 44) + ' ' + (pad.top + plotH / 2) + ')">' + escapeXml(spec.yLabel || '') + '</text>');

    if (type === 'scatter') {
      let minX = points[0].x, maxX = points[0].x;
      let minY = points[0].y, maxY = points[0].y;
      for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const dx = maxX === minX ? 1 : maxX - minX;
      const dy = maxY === minY ? 1 : maxY - minY;
      for (let t = 0; t <= 4; t++) {
        const gy = pad.top + plotH - (t / 4) * plotH;
        const val = minY + (t / 4) * dy;
        parts.push('<line x1="' + pad.left + '" y1="' + gy.toFixed(1) + '" x2="' + (pad.left + plotW) + '" y2="' + gy.toFixed(1) + '" stroke="' + PALETTE.grid + '" />');
        parts.push('<text x="' + (pad.left - 6) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="' + PALETTE.muted + '" font-family="IBM Plex Mono, monospace" font-size="10">' + escapeXml(formatNumber(val)) + '</text>');
      }
      for (const p of points) {
        const cx = pad.left + ((p.x - minX) / dx) * plotW;
        const cy = pad.top + plotH - ((p.y - minY) / dy) * plotH;
        parts.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.5" fill="' + PALETTE.accent + '" fill-opacity="0.82" stroke="' + PALETTE.ink + '" stroke-width="1"><title>' + escapeXml(p.x + ', ' + p.y) + '</title></circle>');
      }
      parts.push('</svg>');
      return parts.join('');
    }

    let maxVal = 0;
    for (const p of points) {
      if (p.value > maxVal) maxVal = p.value;
    }
    if (maxVal === 0) maxVal = 1;

    // Horizontal gridlines & Y ticks
    for (let t = 0; t <= 4; t++) {
      const gy = pad.top + plotH - (t / 4) * plotH;
      const val = (t / 4) * maxVal;
      parts.push('<line x1="' + pad.left + '" y1="' + gy.toFixed(1) + '" x2="' + (pad.left + plotW) + '" y2="' + gy.toFixed(1) + '" stroke="' + PALETTE.grid + '" />');
      parts.push('<text x="' + (pad.left - 6) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="' + PALETTE.muted + '" font-family="IBM Plex Mono, monospace" font-size="10">' + escapeXml(formatNumber(val)) + '</text>');
    }

    if (type === 'line') {
      const step = points.length > 1 ? plotW / (points.length - 1) : 0;
      const pathPts = [];
      points.forEach((p, idx) => {
        const x = points.length === 1 ? pad.left + plotW / 2 : pad.left + idx * step;
        const y = pad.top + plotH - (Math.max(0, p.value) / maxVal) * plotH;
        pathPts.push((idx === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1));
      });
      parts.push('<path d="' + pathPts.join(' ') + '" fill="none" stroke="' + PALETTE.accent + '" stroke-width="2.5" />');
      const labelStep = Math.max(1, Math.ceil(points.length / 8));
      points.forEach((p, idx) => {
        const x = points.length === 1 ? pad.left + plotW / 2 : pad.left + idx * step;
        const y = pad.top + plotH - (Math.max(0, p.value) / maxVal) * plotH;
        parts.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.5" fill="' + PALETTE.ink + '"><title>' + escapeXml(p.label + ': ' + p.value) + '</title></circle>');
        if (idx % labelStep === 0 || idx === points.length - 1) {
          parts.push('<text x="' + x.toFixed(1) + '" y="' + (pad.top + plotH + 16) + '" text-anchor="middle" fill="' + PALETTE.muted + '" font-family="IBM Plex Mono, monospace" font-size="10">' + escapeXml(truncateLabel(p.label, 12)) + '</text>');
        }
      });
    } else {
      // Bar / Histogram
      const slotW = plotW / points.length;
      const gap = type === 'histogram' ? 2 : Math.max(4, slotW * 0.22);
      const barW = Math.max(4, slotW - gap);
      const labelStep = Math.max(1, Math.ceil(points.length / 10));
      points.forEach((p, idx) => {
        const bh = (Math.max(0, p.value) / maxVal) * plotH;
        const x = pad.left + idx * slotW + gap / 2;
        const y = pad.top + plotH - bh;
        const fill = type === 'histogram' ? PALETTE.ink : (idx % 2 === 0 ? PALETTE.ink : PALETTE.accent);
        parts.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" fill="' + fill + '"><title>' + escapeXml((p.range || p.label) + ': ' + p.value) + '</title></rect>');
        if (idx % labelStep === 0) {
          parts.push('<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (pad.top + plotH + 16) + '" text-anchor="middle" fill="' + PALETTE.muted + '" font-family="IBM Plex Mono, monospace" font-size="10">' + escapeXml(truncateLabel(p.label, 10)) + '</text>');
        }
      });
    }

    parts.push('</svg>');
    return parts.join('');
  }

  function renderChartCanvas(canvas, spec) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    const ctx = canvas.getContext('2d');
    const width = canvas.width || 720;
    const height = canvas.height || 300;
    const pad = { top: 28, right: 24, bottom: 54, left: 60 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const points = (spec && spec.points) || [];
    const type = (spec && spec.type) || 'bar';

    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, width, height);

    if (points.length === 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '13px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('No chartable data for selected columns', width / 2, height / 2);
      return canvas;
    }

    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.stroke();

    ctx.fillStyle = PALETTE.ink;
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(spec.xLabel || '', pad.left + plotW / 2, height - 12);

    ctx.save();
    ctx.translate(16, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(spec.yLabel || '', 0, 0);
    ctx.restore();

    if (type === 'scatter') {
      let minX = points[0].x, maxX = points[0].x;
      let minY = points[0].y, maxY = points[0].y;
      for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const dx = maxX === minX ? 1 : maxX - minX;
      const dy = maxY === minY ? 1 : maxY - minY;
      ctx.fillStyle = PALETTE.accent;
      ctx.strokeStyle = PALETTE.ink;
      for (const p of points) {
        const cx = pad.left + ((p.x - minX) / dx) * plotW;
        const cy = pad.top + plotH - ((p.y - minY) / dy) * plotH;
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      return canvas;
    }

    let maxVal = 0;
    for (const p of points) if (p.value > maxVal) maxVal = p.value;
    if (maxVal === 0) maxVal = 1;

    ctx.font = '10px "IBM Plex Mono", monospace';
    for (let t = 0; t <= 4; t++) {
      const gy = pad.top + plotH - (t / 4) * plotH;
      ctx.strokeStyle = PALETTE.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, gy);
      ctx.lineTo(pad.left + plotW, gy);
      ctx.stroke();
      ctx.fillStyle = PALETTE.muted;
      ctx.textAlign = 'right';
      ctx.fillText(formatNumber((t / 4) * maxVal), pad.left - 6, gy + 4);
    }

    if (type === 'line') {
      const step = points.length > 1 ? plotW / (points.length - 1) : 0;
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      points.forEach((p, idx) => {
        const x = points.length === 1 ? pad.left + plotW / 2 : pad.left + idx * step;
        const y = pad.top + plotH - (Math.max(0, p.value) / maxVal) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.fillStyle = PALETTE.ink;
      points.forEach((p, idx) => {
        const x = points.length === 1 ? pad.left + plotW / 2 : pad.left + idx * step;
        const y = pad.top + plotH - (Math.max(0, p.value) / maxVal) * plotH;
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      const slotW = plotW / points.length;
      const gap = type === 'histogram' ? 2 : Math.max(4, slotW * 0.22);
      const barW = Math.max(4, slotW - gap);
      const labelStep = Math.max(1, Math.ceil(points.length / 10));
      points.forEach((p, idx) => {
        const bh = (Math.max(0, p.value) / maxVal) * plotH;
        const x = pad.left + idx * slotW + gap / 2;
        const y = pad.top + plotH - bh;
        ctx.fillStyle = type === 'histogram' ? PALETTE.ink : (idx % 2 === 0 ? PALETTE.ink : PALETTE.accent);
        ctx.fillRect(x, y, barW, bh);
        if (idx % labelStep === 0) {
          ctx.fillStyle = PALETTE.muted;
          ctx.textAlign = 'center';
          ctx.fillText(truncateLabel(p.label, 10), x + barW / 2, pad.top + plotH + 16);
        }
      });
    }
    return canvas;
  }

  return {
    PALETTE,
    escapeXml,
    formatNumber,
    aggregateSeries,
    renderChartSvg,
    renderChartCanvas
  };
});
