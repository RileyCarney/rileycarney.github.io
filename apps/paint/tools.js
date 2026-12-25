/* ==========================================================================
   apps/paint/tools.js — Drawing algorithms, brush/eraser, shapes & flood fill
   Zero external dependencies. UMD: window.PaintTools / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PaintTools = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Iterative scanline flood fill directly on an RGBA Uint8ClampedArray.
   * No recursion (safe on 4K images).
   * @returns {{ changed: boolean, dirtyRect: {x:number,y:number,w:number,h:number}|null }}
   */
  function floodFillImageData(data, width, height, startX, startY, fillRgba, tolerance) {
    const sx = Math.floor(startX);
    const sy = Math.floor(startY);
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) {
      return { changed: false, dirtyRect: null };
    }

    const tol = typeof tolerance === 'number' && Number.isFinite(tolerance)
      ? Math.min(255, Math.max(0, tolerance))
      : 0;

    const fr = fillRgba.r & 255;
    const fg = fillRgba.g & 255;
    const fb = fillRgba.b & 255;
    const fa = (typeof fillRgba.a === 'number' ? fillRgba.a : 255) & 255;

    const startIdx = (sy * width + sx) * 4;
    const tr = data[startIdx];
    const tg = data[startIdx + 1];
    const tb = data[startIdx + 2];
    const ta = data[startIdx + 3];

    if (tr === fr && tg === fg && tb === fb && ta === fa && tol === 0) {
      return { changed: false, dirtyRect: null };
    }

    const matches = function (idx) {
      const dr = Math.abs(data[idx] - tr);
      if (dr > tol) return false;
      const dg = Math.abs(data[idx + 1] - tg);
      if (dg > tol) return false;
      const db = Math.abs(data[idx + 2] - tb);
      if (db > tol) return false;
      const da = Math.abs(data[idx + 3] - ta);
      return da <= tol;
    };

    const visited = new Uint8Array(width * height);
    const stack = [sx, sy];

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let changed = false;

    while (stack.length > 0) {
      const y = stack.pop();
      let x = stack.pop();

      const rowOffset = y * width;
      if (visited[rowOffset + x]) continue;

      let pIdx = (rowOffset + x) * 4;
      if (!matches(pIdx)) continue;

      // Move left to span start
      let left = x;
      while (left > 0 && !visited[rowOffset + left - 1] && matches((rowOffset + left - 1) * 4)) {
        left -= 1;
      }

      // Move right filling pixels and tracking spans above/below
      let right = x;
      let spanAbove = false;
      let spanBelow = false;

      const blendPixel = (curIdx) => {
        if (fa >= 255) {
          if (data[curIdx] !== fr || data[curIdx + 1] !== fg || data[curIdx + 2] !== fb || data[curIdx + 3] !== 255) {
            data[curIdx] = fr;
            data[curIdx + 1] = fg;
            data[curIdx + 2] = fb;
            data[curIdx + 3] = 255;
            changed = true;
          }
          return;
        }
        const sa = fa / 255;
        const da = data[curIdx + 3] / 255;
        const outA = sa + da * (1 - sa);
        const nr = outA > 0 ? Math.round((fr * sa + data[curIdx] * da * (1 - sa)) / outA) : 0;
        const ng = outA > 0 ? Math.round((fg * sa + data[curIdx + 1] * da * (1 - sa)) / outA) : 0;
        const nb = outA > 0 ? Math.round((fb * sa + data[curIdx + 2] * da * (1 - sa)) / outA) : 0;
        const na = Math.round(outA * 255);
        if (data[curIdx] !== nr || data[curIdx + 1] !== ng || data[curIdx + 2] !== nb || data[curIdx + 3] !== na) {
          data[curIdx] = nr;
          data[curIdx + 1] = ng;
          data[curIdx + 2] = nb;
          data[curIdx + 3] = na;
          changed = true;
        }
      };

      while (right < width && !visited[rowOffset + right]) {
        const curPos = rowOffset + right;
        const curIdx = curPos * 4;
        if (!matches(curIdx)) break;

        visited[curPos] = 1;
        blendPixel(curIdx);

        if (right < minX) minX = right;
        if (right > maxX) maxX = right;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        if (y > 0) {
          const upPos = curPos - width;
          const upMatch = !visited[upPos] && matches(upPos * 4);
          if (upMatch && !spanAbove) {
            stack.push(right, y - 1);
            spanAbove = true;
          } else if (!upMatch && spanAbove) {
            spanAbove = false;
          }
        }

        if (y < height - 1) {
          const downPos = curPos + width;
          const downMatch = !visited[downPos] && matches(downPos * 4);
          if (downMatch && !spanBelow) {
            stack.push(right, y + 1);
            spanBelow = true;
          } else if (!downMatch && spanBelow) {
            spanBelow = false;
          }
        }

        right += 1;
      }

      // Also scan left side from x-1 down to left for above/below spans
      spanAbove = false;
      spanBelow = false;
      for (let lx = x - 1; lx >= left; lx--) {
        const curPos = rowOffset + lx;
        const curIdx = curPos * 4;
        visited[curPos] = 1;
        blendPixel(curIdx);
        if (lx < minX) minX = lx;
        if (lx > maxX) maxX = lx;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        if (y > 0) {
          const upPos = curPos - width;
          const upMatch = !visited[upPos] && matches(upPos * 4);
          if (upMatch && !spanAbove) {
            stack.push(lx, y - 1);
            spanAbove = true;
          } else if (!upMatch && spanAbove) {
            spanAbove = false;
          }
        }

        if (y < height - 1) {
          const downPos = curPos + width;
          const downMatch = !visited[downPos] && matches(downPos * 4);
          if (downMatch && !spanBelow) {
            stack.push(lx, y + 1);
            spanBelow = true;
          } else if (!downMatch && spanBelow) {
            spanBelow = false;
          }
        }
      }
    }

    if (!changed || maxX < minX || maxY < minY) {
      return { changed: false, dirtyRect: null };
    }

    return {
      changed: true,
      dirtyRect: {
        x: minX,
        y: minY,
        w: maxX - minX + 1,
        h: maxY - minY + 1
      }
    };
  }

  /**
   * Interpolate evenly spaced points between p0 and p1 for smooth brush stamping.
   */
  function interpolatePoints(p0, p1, spacing) {
    const step = typeof spacing === 'number' && Number.isFinite(spacing) && spacing > 0.25
      ? spacing
      : 1;
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy);
    const pr0 = typeof p0.pressure === 'number' ? p0.pressure : 1;
    const pr1 = typeof p1.pressure === 'number' ? p1.pressure : 1;

    if (dist < step) {
      return [{ x: p1.x, y: p1.y, pressure: pr1 }];
    }

    const count = Math.ceil(dist / step);
    const pts = [];
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      pts.push({
        x: p0.x + dx * t,
        y: p0.y + dy * t,
        pressure: pr0 + (pr1 - pr0) * t
      });
    }
    return pts;
  }

  /**
   * Constrain a line segment to 45-degree angle increments.
   */
  function constrainLine(x0, y0, x1, y1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) return { x: x1, y: y1 };
    const angle = Math.atan2(dy, dx);
    const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    return {
      x: x0 + Math.cos(snapped) * dist,
      y: y0 + Math.sin(snapped) * dist
    };
  }

  /**
   * Constrain a rectangle/ellipse drag to a square/circle preserving quadrant.
   */
  function constrainRect(x0, y0, x1, y1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      x: x0 + (dx < 0 ? -size : size),
      y: y0 + (dy < 0 ? -size : size)
    };
  }

  // Brush tip cache (browser only)
  const tipCache = new Map();
  const MAX_TIP_CACHE = 24;

  function getBrushTipCanvas(size, hardness, hexColor, isEraser) {
    const roundedSize = Math.max(1, Math.round(size));
    const h = Math.min(1, Math.max(0, typeof hardness === 'number' ? hardness : 1));
    const key = roundedSize + '|' + h.toFixed(2) + '|' + (isEraser ? 'eraser' : hexColor);
    if (tipCache.has(key)) return tipCache.get(key);

    const pad = 2;
    const dim = roundedSize + pad * 2;
    const c = document.createElement('canvas');
    c.width = dim;
    c.height = dim;
    const ctx = c.getContext('2d');
    const cx = dim / 2;
    const cy = dim / 2;
    const r = roundedSize / 2;

    if (h >= 0.99 || r <= 1) {
      ctx.fillStyle = isEraser ? '#000000' : hexColor;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(0.5, r), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(cx, cy, r * h, cx, cy, r);
      const col = isEraser ? { r: 0, g: 0, b: 0 } : hexToRgbSimple(hexColor);
      grad.addColorStop(0, 'rgba(' + col.r + ',' + col.g + ',' + col.b + ',1)');
      grad.addColorStop(1, 'rgba(' + col.r + ',' + col.g + ',' + col.b + ',0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, dim, dim);
    }

    if (tipCache.size >= MAX_TIP_CACHE) {
      const firstKey = tipCache.keys().next().value;
      tipCache.delete(firstKey);
    }
    tipCache.set(key, c);
    return c;
  }

  function hexToRgbSimple(hex) {
    const clean = String(hex || '#000000').replace(/^#/, '');
    if (clean.length === 3) {
      return {
        r: parseInt(clean[0] + clean[0], 16) || 0,
        g: parseInt(clean[1] + clean[1], 16) || 0,
        b: parseInt(clean[2] + clean[2], 16) || 0
      };
    }
    return {
      r: parseInt(clean.slice(0, 2), 16) || 0,
      g: parseInt(clean.slice(2, 4), 16) || 0,
      b: parseInt(clean.slice(4, 6), 16) || 0
    };
  }

  function stampPoint(ctx, x, y, opts) {
    const size = Math.max(1, opts.size * (opts.usePressure ? Math.max(0.15, opts.pressure || 1) : 1));
    const tip = getBrushTipCanvas(size, opts.hardness, opts.color, opts.isEraser);
    const alpha = Math.min(1, Math.max(0.01, (opts.opacity || 1) * (opts.usePressure ? Math.max(0.2, opts.pressure || 1) : 1)));
    ctx.save();
    ctx.globalCompositeOperation = opts.isEraser ? 'destination-out' : 'source-over';
    ctx.globalAlpha = alpha;
    ctx.drawImage(tip, x - tip.width / 2, y - tip.height / 2);
    ctx.restore();
    const half = Math.ceil(size / 2) + 3;
    return {
      x: Math.floor(x - half),
      y: Math.floor(y - half),
      w: half * 2,
      h: half * 2
    };
  }

  function drawShape(ctx, shapeType, x0, y0, x1, y1, opts) {
    const o = opts || {};
    ctx.save();
    ctx.globalAlpha = typeof o.opacity === 'number' ? Math.min(1, Math.max(0, o.opacity)) : 1;
    ctx.lineWidth = Math.max(1, o.lineWidth || 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = o.strokeColor || '#ffffff';
    ctx.fillStyle = o.fillColor || o.strokeColor || '#ffffff';

    const mode = o.mode || 'stroke'; // 'stroke' | 'fill' | 'both'
    const rx = Math.min(x0, x1);
    const ry = Math.min(y0, y1);
    const rw = Math.abs(x1 - x0);
    const rh = Math.abs(y1 - y0);

    ctx.beginPath();
    if (shapeType === 'line') {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    } else if (shapeType === 'rect') {
      ctx.rect(rx, ry, rw, rh);
      if (mode === 'fill' || mode === 'both') ctx.fill();
      if (mode === 'stroke' || mode === 'both') ctx.stroke();
    } else if (shapeType === 'ellipse') {
      ctx.ellipse(rx + rw / 2, ry + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
      if (mode === 'fill' || mode === 'both') ctx.fill();
      if (mode === 'stroke' || mode === 'both') ctx.stroke();
    }
    ctx.restore();

    const pad = Math.ceil((o.lineWidth || 2) / 2) + 4;
    return {
      x: Math.floor(rx - pad),
      y: Math.floor(ry - pad),
      w: Math.ceil(rw + pad * 2),
      h: Math.ceil(rh + pad * 2)
    };
  }

  function mergeDirtyRects(a, b, maxW, maxH) {
    if (!a) return clampRect(b, maxW, maxH);
    if (!b) return clampRect(a, maxW, maxH);
    const x1 = Math.min(a.x, b.x);
    const y1 = Math.min(a.y, b.y);
    const x2 = Math.max(a.x + a.w, b.x + b.w);
    const y2 = Math.max(a.y + a.h, b.y + b.h);
    return clampRect({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, maxW, maxH);
  }

  function clampRect(r, maxW, maxH) {
    if (!r) return null;
    const x = Math.max(0, Math.floor(r.x));
    const y = Math.max(0, Math.floor(r.y));
    const x2 = Math.min(maxW, Math.ceil(r.x + r.w));
    const y2 = Math.min(maxH, Math.ceil(r.y + r.h));
    if (x2 <= x || y2 <= y) return null;
    return { x: x, y: y, w: x2 - x, h: y2 - y };
  }

  return {
    floodFillImageData: floodFillImageData,
    interpolatePoints: interpolatePoints,
    constrainLine: constrainLine,
    constrainRect: constrainRect,
    stampPoint: stampPoint,
    drawShape: drawShape,
    mergeDirtyRects: mergeDirtyRects,
    clampRect: clampRect
  };
});
