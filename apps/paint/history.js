/* ==========================================================================
   apps/paint/history.js — Dirty-rect & structural undo/redo with budget cap
   Zero external dependencies. UMD: window.PaintHistory / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PaintHistory = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_MAX_BUDGET = 200 * 1024 * 1024; // 200 MB

  function computeEntryBytes(entry) {
    if (typeof entry.bytes === 'number' && Number.isFinite(entry.bytes) && entry.bytes >= 0) {
      return entry.bytes;
    }
    if (entry.type === 'pixel') {
      let bytes = 0;
      if (entry.before && entry.before.data && typeof entry.before.data.byteLength === 'number') {
        bytes += entry.before.data.byteLength;
      }
      if (entry.after && entry.after.data && typeof entry.after.data.byteLength === 'number') {
        bytes += entry.after.data.byteLength;
      }
      if (bytes === 0 && entry.rect) {
        bytes = Math.max(0, entry.rect.w) * Math.max(0, entry.rect.h) * 4 * 2;
      }
      return bytes;
    }
    return 0;
  }

  class PaintHistory {
    constructor(maxBudgetBytes, options) {
      this.maxBudgetBytes = typeof maxBudgetBytes === 'number' && maxBudgetBytes > 0
        ? maxBudgetBytes
        : DEFAULT_MAX_BUDGET;
      this.applyPixel = options && typeof options.applyPixel === 'function' ? options.applyPixel : null;
      this.undoStack = [];
      this.redoStack = [];
      this.stackBytes = 0;
      this.layerMemoryBytes = 0;
    }

    setLayerMemoryBytes(bytes) {
      this.layerMemoryBytes = typeof bytes === 'number' && Number.isFinite(bytes) && bytes >= 0
        ? bytes
        : 0;
      this._evictIfNeeded();
    }

    _evictIfNeeded() {
      while (this.undoStack.length > 1 && this.stackBytes + this.layerMemoryBytes > this.maxBudgetBytes) {
        const dropped = this.undoStack.shift();
        this.stackBytes -= dropped.bytes;
        if (this.stackBytes < 0) this.stackBytes = 0;
      }
    }

    _clearRedo() {
      for (let i = 0; i < this.redoStack.length; i++) {
        this.stackBytes -= this.redoStack[i].bytes;
      }
      if (this.stackBytes < 0) this.stackBytes = 0;
      this.redoStack = [];
    }

    push(entry) {
      if (!entry) return;
      this._clearRedo();
      const stored = Object.assign({}, entry, {
        bytes: computeEntryBytes(entry)
      });
      this.undoStack.push(stored);
      this.stackBytes += stored.bytes;
      this._evictIfNeeded();
    }

    canUndo() {
      return this.undoStack.length > 0;
    }

    canRedo() {
      return this.redoStack.length > 0;
    }

    undo(applyPixelOverride) {
      if (!this.canUndo()) return null;
      const entry = this.undoStack.pop();
      this.redoStack.push(entry);
      if (entry.type === 'pixel') {
        const fn = applyPixelOverride || this.applyPixel;
        if (typeof fn === 'function') {
          fn(entry.layerId, entry.rect, entry.before);
        }
      } else if (entry.type === 'structural' && typeof entry.undo === 'function') {
        entry.undo();
      }
      return entry;
    }

    redo(applyPixelOverride) {
      if (!this.canRedo()) return null;
      const entry = this.redoStack.pop();
      this.undoStack.push(entry);
      if (entry.type === 'pixel') {
        const fn = applyPixelOverride || this.applyPixel;
        if (typeof fn === 'function') {
          fn(entry.layerId, entry.rect, entry.after);
        }
      } else if (entry.type === 'structural' && typeof entry.redo === 'function') {
        entry.redo();
      }
      return entry;
    }

    clear() {
      this.undoStack = [];
      this.redoStack = [];
      this.stackBytes = 0;
    }

    getMemoryBytes() {
      return this.stackBytes + this.layerMemoryBytes;
    }

    getStats() {
      return {
        undoCount: this.undoStack.length,
        redoCount: this.redoStack.length,
        stackBytes: this.stackBytes,
        layerMemoryBytes: this.layerMemoryBytes,
        totalBytes: this.stackBytes + this.layerMemoryBytes,
        maxBudgetBytes: this.maxBudgetBytes
      };
    }
  }

  return {
    DEFAULT_MAX_BUDGET: DEFAULT_MAX_BUDGET,
    PaintHistory: PaintHistory
  };
});
