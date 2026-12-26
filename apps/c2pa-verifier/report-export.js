/*!
 * report-export.js — Concise JSON & Markdown verification report exporter (UMD)
 * Guarantees ZERO embedded image bytes and safe Markdown / formula escaping.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.C2PA_EXPORT = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  function escapeMarkdown(value) {
    const s = String(value === null || value === undefined ? '' : value);
    return s
      .replace(/\r?\n/g, ' ')
      .replace(/([\\`*_{}[\]()#+\-.!|<>])/g, '\\$1');
  }

  function guardFormulaCell(value) {
    const s = String(value === null || value === undefined ? '' : value);
    if (/^[=+\-@\t\r]/.test(s)) return "'" + s;
    return s;
  }

  function stripBinaryFields(val, depth) {
    const d = depth || 0;
    if (d > 20) return '[max-depth]';
    if (val === null || val === undefined) return val;
    if (typeof val === 'boolean' || typeof val === 'number' || typeof val === 'string') return val;
    if (val instanceof Uint8Array || (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(val))) {
      return { _omittedBinaryBytes: val.byteLength };
    }
    if (Array.isArray(val)) return val.map(function (v) { return stripBinaryFields(v, d + 1); });
    if (typeof val === 'object') {
      const out = {};
      const keys = Object.keys(val);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === 'cleanBytes' || k === 'jumbfBytes' || k === 'rawTbsBytes' || k === 'derBytes' || k === 'spkiBytes' || k === 'bytes' || k === 'payload' || k === 'previewUrl') {
          continue;
        }
        out[k] = stripBinaryFields(val[k], d + 1);
      }
      return out;
    }
    return String(val);
  }

  function buildJsonReport(report, metadata, fileMeta) {
    const payload = {
      generator: 'carn.si Content Credentials & Provenance Inspector (100% client-side)',
      exportedAt: new Date().toISOString(),
      file: fileMeta ? {
        name: fileMeta.name || 'unnamed',
        size: fileMeta.size || (report && report.fileSize) || 0,
        type: fileMeta.type || '',
      } : null,
      report: stripBinaryFields(report || {}),
      legacyMetadata: metadata ? stripBinaryFields({
        hasExif: metadata.hasExif,
        hasGps: metadata.hasGps,
        hasThumbnail: metadata.hasThumbnail,
        hasXmp: metadata.hasXmp,
        hasIptc: metadata.hasIptc,
        hasComments: metadata.hasComments,
        digitalSourceTypes: metadata.digitalSourceTypes,
        exif: metadata.exif,
        gps: metadata.gps,
        xmpFields: metadata.xmp ? metadata.xmp.fields : null,
      }) : null,
    };
    return JSON.stringify(payload, null, 2);
  }

  function buildMarkdownReport(report, metadata, fileMeta) {
    const r = report || {};
    const lines = [];
    lines.push('# Content Credentials (C2PA) Verification Report');
    lines.push('');
    lines.push('> Generated locally by `carn.si/apps/c2pa-verifier/` — zero files uploaded, zero image bytes embedded.');
    lines.push('');
    lines.push('## Summary');
    lines.push('');
    if (fileMeta && fileMeta.name) {
      lines.push('- **File:** ' + escapeMarkdown(guardFormulaCell(fileMeta.name)));
    }
    lines.push('- **Format:** ' + escapeMarkdown(String(r.format || 'unknown').toUpperCase()));
    lines.push('- **Size:** ' + escapeMarkdown(String(r.fileSize || 0)) + ' bytes');
    lines.push('- **Verdict:** **' + escapeMarkdown(r.verdictLabel || r.verdict || 'UNKNOWN') + '**');
    lines.push('- **Verdict Detail:** ' + escapeMarkdown(r.verdictSummary || ''));
    lines.push('- **Verified At:** ' + escapeMarkdown(r.verifiedAt || new Date().toISOString()));
    if (r.algorithm) {
      lines.push('- **Signature Algorithm:** ' + escapeMarkdown(r.algorithm));
    }
    if (r.trust && r.trust.snapshotDate) {
      lines.push('- **Trust Snapshot Date:** ' + escapeMarkdown(r.trust.snapshotDate));
    }
    if (r.trust && r.trust.offlineNote) {
      lines.push('- **Trust Check Mode:** ' + escapeMarkdown(r.trust.offlineNote));
    }
    lines.push('');

    if (r.hashCheck) {
      lines.push('## Hard-Binding Hash Check');
      lines.push('');
      lines.push('- **Algorithm:** ' + escapeMarkdown(r.hashCheck.alg));
      lines.push('- **Result:** ' + (r.hashCheck.match ? 'MATCH' : 'MISMATCH'));
      lines.push('- **Expected:** `' + escapeMarkdown(r.hashCheck.expectedHex) + '`');
      lines.push('- **Computed:** `' + escapeMarkdown(r.hashCheck.actualHex) + '`');
      lines.push('- **Excluded Ranges:** ' + escapeMarkdown(String((r.hashCheck.mergedExclusions || []).length)));
      lines.push('');
    }

    if (r.timeline) {
      lines.push('## Provenance Timeline');
      lines.push('');
      if (r.timeline.claimGenerator) {
        lines.push('- **Claim Generator:** ' + escapeMarkdown(guardFormulaCell(r.timeline.claimGenerator)));
      }
      if (r.timeline.signer) {
        lines.push('- **Signer:** ' + escapeMarkdown(guardFormulaCell(r.timeline.signer.subjectCN || 'Unknown')));
      }
      if (r.timeline.aiDisclosures && r.timeline.aiDisclosures.length > 0) {
        lines.push('- **AI Disclosures:** ' + r.timeline.aiDisclosures.map(function (d) {
          return escapeMarkdown(guardFormulaCell(d.sourceType || 'AI'));
        }).join(', '));
      }
      if (r.timeline.actions && r.timeline.actions.length > 0) {
        lines.push('');
        lines.push('| Action | Agent | Source Type |');
        lines.push('| --- | --- | --- |');
        for (let i = 0; i < r.timeline.actions.length; i++) {
          const a = r.timeline.actions[i];
          lines.push('| ' + escapeMarkdown(guardFormulaCell(a.action)) + ' | ' + escapeMarkdown(guardFormulaCell(a.softwareAgent || '-')) + ' | ' + escapeMarkdown(guardFormulaCell(a.digitalSourceType || '-')) + ' |');
        }
      }
      lines.push('');
    }

    if (Array.isArray(r.certificates) && r.certificates.length > 0) {
      lines.push('## Certificate Chain');
      lines.push('');
      for (let i = 0; i < r.certificates.length; i++) {
        const c = r.certificates[i];
        lines.push(
          '- **#' + i + '** ' + escapeMarkdown(guardFormulaCell(c.subjectCN)) +
          ' (Issuer: ' + escapeMarkdown(guardFormulaCell(c.issuerCN)) +
          ', Valid: ' + escapeMarkdown(c.notBefore || '?') + ' to ' + escapeMarkdown(c.notAfter || '?') +
          (c.expired ? ', EXPIRED' : '') +
          (c.isSelfSigned ? ', Self-Signed' : '') +
          ')'
        );
      }
      lines.push('');
    }

    if (metadata) {
      lines.push('## Legacy Metadata Summary');
      lines.push('');
      lines.push('- **EXIF:** ' + (metadata.hasExif ? 'Present' : 'None'));
      lines.push('- **GPS Coordinates:** ' + (metadata.hasGps ? 'Present' : 'None'));
      lines.push('- **Embedded EXIF Thumbnail:** ' + (metadata.hasThumbnail ? 'Present' : 'None'));
      lines.push('- **XMP:** ' + (metadata.hasXmp ? 'Present' : 'None'));
      lines.push('- **IPTC:** ' + (metadata.hasIptc ? 'Present' : 'None'));
      if (metadata.digitalSourceTypes && metadata.digitalSourceTypes.length > 0) {
        lines.push('- **IPTC DigitalSourceType:** ' + metadata.digitalSourceTypes.map(function (t) {
          return escapeMarkdown(guardFormulaCell(t));
        }).join(', '));
      }
      lines.push('');
    }

    if (Array.isArray(r.warnings) && r.warnings.length > 0) {
      lines.push('## Warnings');
      lines.push('');
      for (let i = 0; i < r.warnings.length; i++) {
        lines.push('- ' + escapeMarkdown(guardFormulaCell(r.warnings[i])));
      }
      lines.push('');
    }

    if (Array.isArray(r.errors) && r.errors.length > 0) {
      lines.push('## Errors');
      lines.push('');
      for (let i = 0; i < r.errors.length; i++) {
        lines.push('- ' + escapeMarkdown(guardFormulaCell(r.errors[i])));
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  return {
    escapeMarkdown,
    guardFormulaCell,
    stripBinaryFields,
    buildJsonReport,
    buildMarkdownReport,
  };
});
