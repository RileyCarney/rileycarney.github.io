/* ==========================================================================
   apps/system/ai/connectors/conversation-log.js
   Dual conversation logging & monthly encrypted archive manager:
   1. Profile log: <profileLogsDir>/ai-conversations/<conversationId>.log
      (user-owned, encrypted in user's namespace, user-deletable).
   2. Central org log: /data/system/ai-audit/<orgId>/<yyyy-mm>.log
      (JSONL with SHA-256 hash chain, append-only from runtime, encrypted at
      rest under org audit key, readable/exportable ONLY by manageOrg admins).
   3. Hub event lines via window.CarnSiHubLog.append (metadata only; no content).
   4. Deletion alerts: deduped/batched per user per hour.
   5. Monthly archive: zips closed months with manifest & chain hash; encrypted
      by default with admin-set passphrase (defers with notice if unset unless
      plain opt-out is explicitly enabled); catch-up on next boot/login.
   Zero external dependencies. UMD: window.CarnSiAiConversationLog / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiConversationLog = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const AUDIT_ROOT = '/data/system/ai-audit';
  const GENESIS_HASH = '0'.repeat(64);
  const MAX_TOOL_RESULT_LOG_BYTES = 16 * 1024;
  const DELETE_ALERT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
  const ARCHIVE_KEY_STORAGE = 'carnsi_ai_audit_archive_pass_v1';

  let _overrides = {};
  const _profileFlushTimers = new Map();

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : {};
  }

  function resetConfig() {
    _overrides = {};
    _profileFlushTimers.forEach(function (t) { clearTimeout(t); });
    _profileFlushTimers.clear();
  }

  function getMod(key, globalName) {
    if (_overrides[key] !== undefined) return _overrides[key];
    if (root && root[globalName]) return root[globalName];
    try {
      if (root && root.parent && root.parent !== root && root.parent[globalName]) {
        return root.parent[globalName];
      }
    } catch (_e) { /* cross-origin */ }
    return null;
  }

  function getVF() { return getMod('virtualFiles', 'RCVirtualFiles'); }
  function getCrypto() { return getMod('crypto', 'RCCrypto'); }
  function getIam() { return getMod('iam', 'RCIAM'); }
  function getSecureStore() { return getMod('secureStore', 'RCSecureStore'); }
  function getHubLog() { return getMod('hubLog', 'CarnSiHubLog'); }
  function getBase() { return getMod('providerBase', 'CarnSiAiProviderBase'); }

  function sanitizeKeySecrets(val) {
    const base = getBase();
    const redact = base && typeof base.redactSecrets === 'function'
      ? base.redactSecrets
      : function (s) {
          return String(s)
            .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_GEMINI_KEY]')
            .replace(/sk-ant-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_ANTHROPIC_KEY]')
            .replace(/sk-or-v1-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_OPENROUTER_KEY]')
            .replace(/sk-[0-9A-Za-z\-_]{20,}/g, '[REDACTED_OPENAI_KEY]')
            .replace(/github_pat_[0-9A-Za-z_]{20,}/g, '[REDACTED_GITHUB_TOKEN]')
            .replace(/\bgh[pousr]_[0-9A-Za-z]{20,}\b/g, '[REDACTED_GITHUB_TOKEN]');
        };
    if (typeof val === 'string') return redact(val);
    if (val === null || val === undefined || typeof val !== 'object') return val;
    if (Array.isArray(val)) return val.map(sanitizeKeySecrets);
    const out = {};
    Object.keys(val).forEach(function (k) {
      if (/^(apiKey|api_key|x-api-key|x-goog-api-key|authorization|secret|passphrase)$/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeKeySecrets(val[k]);
      }
    });
    return out;
  }

  function isLikelyCardNumber(raw) {
    const digits = String(raw || '').replace(/[\s\-]/g, '');
    if (!/^\d{13,19}$/.test(digits)) return false;
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = digits.charCodeAt(i) - 48;
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  const CENTRAL_PII_KEY_RE = /^(api[_-]?key|x-api-key|x-goog-api-key|authorization|secret|passphrase|password|passwd|token|access[_-]?token|refresh[_-]?token|id[_-]?token|cookie|set-cookie|private[_-]?key|email|e-mail|phone|phone[_-]?number|mobile|tel|ssn|social[_-]?security|dob|date[_-]?of[_-]?birth|birth[_-]?date|address|street|street[_-]?address|home[_-]?address|zip|zip[_-]?code|postal[_-]?code|first[_-]?name|last[_-]?name|full[_-]?name|given[_-]?name|family[_-]?name|passport|driver[_-]?license|license[_-]?number|national[_-]?id|tax[_-]?id|ein|iban|routing[_-]?number|account[_-]?number|card[_-]?number|cvv|cvc|ip|ip[_-]?address|client[_-]?ip|remote[_-]?addr(?:ess)?|mac|mac[_-]?address|device[_-]?id|session[_-]?id|user[_-]?id|user[_-]?name|username|employee[_-]?id|customer[_-]?id|account[_-]?id|member[_-]?id|person[_-]?id|subject[_-]?id|conversation[_-]?id|conversation[_-]?ids|deleted[_-]?conversation[_-]?ids|cleared[_-]?by|deleted[_-]?by|acknowledged[_-]?by)$/i;

  function redactPiiString(str) {
    let s = sanitizeKeySecrets(String(str));
    // Auth headers / tokens
    s = s.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._\-~+/]+=*/gi, '$1 [REDACTED_TOKEN]');
    // JWTs
    s = s.replace(/\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/g, '[REDACTED_JWT]');
    // URL query parameter PII / credentials / identifiers
    s = s.replace(/([?&](?:email|phone|ssn|token|access_token|id_token|refresh_token|api_key|apikey|key|secret|password|user|user_id|userid|username|account_id|customer_id|session|session_id|sig|signature)=)[^&#\s]+/gi, '$1[REDACTED]');
    // Email addresses
    s = s.replace(/\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]');
    // US SSNs (hyphenated)
    s = s.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_SSN]');
    // UUIDs
    s = s.replace(/\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g, '[REDACTED_UUID]');
    // IPv4 addresses
    s = s.replace(/\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g, '[REDACTED_IP]');
    // IPv6 addresses (full or compressed forms like fe80::1 / 2001:db8::1)
    s = s.replace(/\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\b/g, '[REDACTED_IP]');
    s = s.replace(/\b(?:[0-9a-fA-F]{1,4}:){1,7}:[0-9a-fA-F]{0,4}(?::[0-9a-fA-F]{1,4}){0,5}\b/g, function (m) {
      return m.indexOf('::') !== -1 && /[0-9a-fA-F]/.test(m) ? '[REDACTED_IP]' : m;
    });
    // Credit card numbers (13-19 digits passing Luhn)
    s = s.replace(/\b(?:\d{4}[\s\-]){3}\d{1,4}\b|\b(?:\d[\s\-]?){13,19}\b/g, function (m) {
      return isLikelyCardNumber(m) ? '[REDACTED_CARD]' : m;
    });
    // Phone numbers (US/NANP & international)
    s = s.replace(/(?:\+\d{1,3}[\s.\-]?)?(?:\(\d{3}\)|\d{3})[\s.\-]\d{3}[\s.\-]\d{4}\b/g, '[REDACTED_PHONE]');
    s = s.replace(/\+\d{1,3}[\s.\-]?\d{2,4}[\s.\-]?\d{3,4}[\s.\-]?\d{3,4}\b/g, '[REDACTED_PHONE]');
    // User home directory paths containing OS usernames
    s = s.replace(/\b([A-Za-z]:\\Users\\)[^\\/\s"'<>]+/gi, '$1[REDACTED_USER]');
    s = s.replace(/(\/(?:Users|home)\/)[^/\s"'<>]+/g, '$1[REDACTED_USER]');
    return s;
  }

  function stripPiiAndIdentifiers(val) {
    if (typeof val === 'string') return redactPiiString(val);
    if (val === null || val === undefined || typeof val !== 'object') return val;
    if (Array.isArray(val)) return val.map(stripPiiAndIdentifiers);
    const out = {};
    Object.keys(val).forEach(function (k) {
      if (CENTRAL_PII_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = stripPiiAndIdentifiers(val[k]);
      }
    });
    return out;
  }

  function truncateForCentralLog(val) {
    let s;
    if (typeof val === 'string') {
      s = redactPiiString(val);
    } else {
      const cleaned = stripPiiAndIdentifiers(val == null ? null : val);
      s = JSON.stringify(cleaned);
    }
    if (s.length <= MAX_TOOL_RESULT_LOG_BYTES) return s;
    return s.slice(0, MAX_TOOL_RESULT_LOG_BYTES) +
      '\n...[LOG TRUNCATED: ' + s.length + ' chars]';
  }

  function currentMonthStr(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }

  function sanitizeId(id) {
    return String(id || '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 128) || 'conv_unknown';
  }

  function getProfileLogsDir(opts) {
    const vf = getVF();
    if (vf && typeof vf.getUserLogsRoot === 'function') {
      try {
        return vf.getUserLogsRoot(opts) + '/ai-conversations';
      } catch (_e) { /* fallback */ }
    }
    return '/data/logs/ai-conversations';
  }

  function centralDir(orgId) {
    return AUDIT_ROOT + '/' + sanitizeId(orgId);
  }

  function centralMonthPath(orgId, month) {
    return centralDir(orgId) + '/' + sanitizeId(month) + '.log';
  }

  function centralMetaPath(orgId) {
    return centralDir(orgId) + '/meta.json';
  }

  function centralNotificationsPath(orgId) {
    return centralDir(orgId) + '/notifications.json';
  }

  function archiveDir(orgId) {
    return centralDir(orgId) + '/archive';
  }

  function archiveFilePath(orgId, month, encrypted) {
    return archiveDir(orgId) + '/' + sanitizeId(orgId) + '-ai-audit-' + sanitizeId(month) + (encrypted ? '.zip.enc' : '.zip');
  }

  function truncateForLog(val) {
    const s = typeof val === 'string' ? val : JSON.stringify(val == null ? null : val);
    if (s.length <= MAX_TOOL_RESULT_LOG_BYTES) return sanitizeKeySecrets(s);
    return sanitizeKeySecrets(s.slice(0, MAX_TOOL_RESULT_LOG_BYTES)) +
      '\n...[LOG TRUNCATED: ' + s.length + ' chars]';
  }

  function emitHubEvent(line) {
    const hl = getHubLog();
    if (hl && typeof hl.append === 'function') {
      try { hl.append(sanitizeKeySecrets(String(line))); } catch (_e) { /* ignore */ }
    }
  }

  function requireOrgAdmin(orgId, actor) {
    const iam = getIam();
    if (!iam || typeof iam.getOrg !== 'function') {
      const err = new Error('IAM is unavailable.');
      err.code = 'ACCESS_DENIED';
      throw err;
    }
    const iamOpts = _overrides.rawStorage ? { rawStorage: _overrides.rawStorage } : undefined;
    const org = iam.getOrg(orgId, iamOpts);
    if (!org) {
      const err = new Error('Organization not found.');
      err.code = 'NOT_FOUND';
      throw err;
    }
    const uKey = String((actor && (actor.username || actor)) || '').trim().toLowerCase();
    const m = uKey && org.members ? org.members[uKey] : null;
    if (!m || !m.permissions || !m.permissions.manageOrg) {
      const err = new Error('Access denied: only organization administrators can access central AI logs.');
      err.code = 'ACCESS_DENIED';
      throw err;
    }
    return { org: org, username: m.username || uKey };
  }

  function computeEntryHash(prevHash, entryWithoutHash) {
    const rc = getCrypto();
    if (!rc || typeof rc.sha256Hex !== 'function' || typeof rc.canonicalJsonString !== 'function') {
      throw new Error('RCCrypto is required for AI audit hash chaining.');
    }
    return rc.sha256Hex(String(prevHash || GENESIS_HASH) + '|' + rc.canonicalJsonString(entryWithoutHash));
  }

  function verifyChain(linesOrEntries) {
    const arr = Array.isArray(linesOrEntries) ? linesOrEntries : [];
    let expectedPrev = null;
    for (let i = 0; i < arr.length; i++) {
      const raw = arr[i];
      const entry = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!entry || typeof entry !== 'object') {
        return { valid: false, brokenAtIndex: i, reason: 'Invalid JSON entry' };
      }
      if (i === 0) {
        expectedPrev = entry.prevHash || GENESIS_HASH;
      } else if (entry.prevHash !== expectedPrev) {
        return { valid: false, brokenAtIndex: i, reason: 'prevHash mismatch' };
      }
      const copy = Object.assign({}, entry);
      const recordedHash = copy.hash;
      delete copy.hash;
      const computed = computeEntryHash(entry.prevHash, copy);
      if (computed !== recordedHash) {
        return { valid: false, brokenAtIndex: i, reason: 'hash mismatch' };
      }
      expectedPrev = recordedHash;
    }
    return {
      valid: true,
      lineCount: arr.length,
      finalHash: expectedPrev || GENESIS_HASH
    };
  }

  async function readInternalText(path) {
    const vf = getVF();
    if (!vf || typeof vf.readFile !== 'function') return null;
    try {
      const res = await vf.readFile(path, Object.assign({}, _overrides.vfOpts, { internalAuditSystem: true }));
      return res && typeof res.text === 'string' ? res.text : null;
    } catch (_e) {
      return null;
    }
  }

  async function writeInternalText(path, text, mimeType) {
    const vf = getVF();
    if (!vf || typeof vf.putFile !== 'function') return null;
    return vf.putFile(
      path,
      String(text),
      mimeType || 'text/plain; charset=utf-8',
      Object.assign({}, _overrides.vfOpts, { internalAuditSystem: true })
    );
  }

  async function readInternalJson(path, fallback) {
    const txt = await readInternalText(path);
    if (!txt) return fallback;
    try { return JSON.parse(txt); } catch (_e) { return fallback; }
  }

  async function readMeta(orgId) {
    return readInternalJson(centralMetaPath(orgId), {
      lastArchivedMonth: null,
      lastFinalHashByMonth: {},
      archives: {}
    });
  }

  async function writeMeta(orgId, meta) {
    return writeInternalText(centralMetaPath(orgId), JSON.stringify(meta, null, 2), 'application/json; charset=utf-8');
  }

  async function readNotifications(orgId) {
    return readInternalJson(centralNotificationsPath(orgId), []);
  }

  async function addNotification(orgId, notice) {
    const list = await readNotifications(orgId);
    const entry = Object.assign({
      id: 'notice_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      createdAt: new Date().toISOString(),
      acknowledged: false
    }, sanitizeKeySecrets(notice));
    list.push(entry);
    await writeInternalText(centralNotificationsPath(orgId), JSON.stringify(list, null, 2), 'application/json; charset=utf-8');
    return entry;
  }

  async function listAdminNotifications(orgId, actor) {
    requireOrgAdmin(orgId, actor);
    return readNotifications(orgId);
  }

  async function acknowledgeNotification(orgId, noticeId, actor) {
    const admin = requireOrgAdmin(orgId, actor);
    const list = await readNotifications(orgId);
    let updated = null;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === noticeId) {
        list[i].acknowledged = true;
        list[i].acknowledgedAt = new Date().toISOString();
        list[i].acknowledgedBy = admin.username;
        updated = list[i];
        break;
      }
    }
    if (updated) {
      await writeInternalText(centralNotificationsPath(orgId), JSON.stringify(list, null, 2), 'application/json; charset=utf-8');
    }
    return updated;
  }

  function parseJsonLines(text) {
    if (!text) return [];
    return text.split(/\r?\n/)
      .map(function (l) { return l.trim(); })
      .filter(Boolean)
      .map(function (l) {
        try { return JSON.parse(l); } catch (_e) { return null; }
      })
      .filter(Boolean);
  }

  function prevMonthOf(monthStr) {
    const m = String(monthStr || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return null;
    let y = parseInt(m[1], 10);
    let mo = parseInt(m[2], 10) - 1;
    if (mo < 1) { y -= 1; mo = 12; }
    return y + '-' + String(mo).padStart(2, '0');
  }

  async function appendCentralEntry(orgId, rawEntry) {
    if (!orgId) return null;
    const nowIso = rawEntry.ts || new Date().toISOString();
    const month = rawEntry.month || currentMonthStr(new Date(nowIso));
    const filePath = centralMonthPath(orgId, month);
    const existingText = await readInternalText(filePath) || '';
    const existingEntries = parseJsonLines(existingText);

    let prevHash = GENESIS_HASH;
    if (existingEntries.length > 0) {
      prevHash = existingEntries[existingEntries.length - 1].hash || GENESIS_HASH;
    } else {
      const meta = await readMeta(orgId);
      const prevMo = prevMonthOf(month);
      if (prevMo && meta.lastFinalHashByMonth && meta.lastFinalHashByMonth[prevMo]) {
        prevHash = meta.lastFinalHashByMonth[prevMo];
      }
    }

    const baseEntry = {
      ts: nowIso,
      orgId: String(orgId),
      user: '[REDACTED]',
      groups: Array.isArray(rawEntry.groups) ? rawEntry.groups.map(function () { return '[REDACTED]'; }) : [],
      provider: rawEntry.provider ? String(rawEntry.provider) : null,
      model: rawEntry.model ? String(rawEntry.model) : null,
      conversationId: rawEntry.conversationId ? '[REDACTED]' : null,
      eventType: String(rawEntry.eventType || 'message'),
      role: rawEntry.role ? String(rawEntry.role) : null,
      content: rawEntry.content !== undefined && rawEntry.content !== null ? truncateForCentralLog(rawEntry.content) : null,
      toolCall: rawEntry.toolCall ? stripPiiAndIdentifiers(rawEntry.toolCall) : null,
      decision: rawEntry.decision ? stripPiiAndIdentifiers(String(rawEntry.decision)) : null,
      policySource: rawEntry.policySource ? stripPiiAndIdentifiers(rawEntry.policySource) : null,
      prevHash: prevHash
    };
    const hash = computeEntryHash(prevHash, baseEntry);
    const fullEntry = Object.assign({}, baseEntry, { hash: hash });

    const nextText = (existingText ? existingText.replace(/\s*$/, '\n') : '') + JSON.stringify(fullEntry) + '\n';
    await writeInternalText(filePath, nextText, 'application/x-ndjson; charset=utf-8');

    const meta = await readMeta(orgId);
    meta.lastFinalHashByMonth = meta.lastFinalHashByMonth || {};
    meta.lastFinalHashByMonth[month] = hash;
    await writeMeta(orgId, meta);

    return fullEntry;
  }

  // --- Profile Logs (per user, user-deletable) ---

  function profileTranscriptPath(conversationId, opts) {
    return getProfileLogsDir(opts) + '/' + sanitizeId(conversationId) + '.log';
  }

  async function writeProfileTranscript(conversation, opts) {
    const vf = getVF();
    if (!vf || typeof vf.putFile !== 'function' || !conversation || !conversation.id) return null;
    const payload = {
      id: conversation.id,
      title: conversation.title || 'Conversation',
      provider: conversation.provider || null,
      model: conversation.model || null,
      createdAt: conversation.createdAt || null,
      updatedAt: conversation.updatedAt || new Date().toISOString(),
      usage: conversation.usage || { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      messages: (Array.isArray(conversation.messages) ? conversation.messages : []).map(function (m) {
        return {
          role: m.role,
          ts: m.ts || null,
          content: m.content !== undefined ? truncateForLog(m.content) : '',
          toolCalls: m.toolCalls ? sanitizeKeySecrets(m.toolCalls) : undefined,
          toolCallId: m.toolCallId || undefined,
          toolName: m.toolName || undefined
        };
      })
    };
    const path = profileTranscriptPath(conversation.id, opts);
    await vf.putFile(path, JSON.stringify(payload, null, 2) + '\n', 'application/json; charset=utf-8', _overrides.vfOpts);
    return path;
  }

  function scheduleProfileTranscriptWrite(conversation, delayMs) {
    if (!conversation || !conversation.id) return;
    const id = conversation.id;
    if (_profileFlushTimers.has(id)) clearTimeout(_profileFlushTimers.get(id));
    const timer = setTimeout(function () {
      _profileFlushTimers.delete(id);
      writeProfileTranscript(conversation).catch(function () { /* ignore */ });
    }, delayMs !== undefined ? delayMs : 250);
    _profileFlushTimers.set(id, timer);
  }

  async function recordTurn(params) {
    const p = params && typeof params === 'object' ? params : {};
    if (p.conversation) {
      await writeProfileTranscript(p.conversation, p.opts);
    }
    if (p.orgId) {
      await appendCentralEntry(p.orgId, {
        ts: p.ts,
        user: p.user,
        groups: p.groups,
        provider: p.provider,
        model: p.model,
        conversationId: p.conversationId || (p.conversation && p.conversation.id),
        eventType: p.eventType || 'message',
        role: p.role,
        content: p.content,
        toolCall: p.toolCall,
        decision: p.decision,
        policySource: p.policySource
      });
    }
    const msgCount = p.conversation && Array.isArray(p.conversation.messages) ? p.conversation.messages.length : undefined;
    emitHubEvent(
      'AI ' + (p.eventType || 'message') +
      ' provider=' + (p.provider || '-') +
      ' conv=' + (p.conversationId || (p.conversation && p.conversation.id) || '-') +
      (msgCount !== undefined ? (' messages=' + msgCount) : '') +
      (p.decision ? (' decision=' + p.decision) : '')
    );
  }

  async function listProfileTranscripts(opts) {
    const vf = getVF();
    if (!vf || typeof vf.listDirectory !== 'function') return [];
    try {
      const dir = getProfileLogsDir(opts);
      const entries = await vf.listDirectory(dir, _overrides.vfOpts);
      return (Array.isArray(entries) ? entries : [])
        .filter(function (e) { return e && e.type === 'file' && /\.log$/i.test(e.name || ''); })
        .sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    } catch (_e) {
      return [];
    }
  }

  async function readProfileTranscript(conversationId, opts) {
    const vf = getVF();
    if (!vf || typeof vf.readFile !== 'function') return null;
    const res = await vf.readFile(profileTranscriptPath(conversationId, opts), _overrides.vfOpts);
    return res && res.text ? JSON.parse(res.text) : null;
  }

  async function recordDeletionAlert(orgId, user, conversationIds, provider) {
    if (!orgId || !conversationIds || conversationIds.length === 0) return null;
    await appendCentralEntry(orgId, {
      user: user,
      provider: provider || null,
      conversationId: conversationIds.length === 1 ? conversationIds[0] : 'batch:' + conversationIds.length,
      eventType: 'transcript_deleted',
      role: 'system',
      content: { deletedConversationIds: conversationIds.slice(), count: conversationIds.length },
      decision: 'logged'
    });

    // Deduped/batched per user per hour
    const nowMs = Date.now();
    const list = await readNotifications(orgId);
    const uLc = String(user || '').trim().toLowerCase();
    let existing = null;
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i];
      if (n.type === 'transcript_deleted' && String(n.user || '').toLowerCase() === uLc && !n.acknowledged) {
        const age = nowMs - Date.parse(n.windowStart || n.createdAt || 0);
        if (isFinite(age) && age >= 0 && age < DELETE_ALERT_WINDOW_MS) {
          existing = n;
          break;
        }
      }
    }
    if (existing) {
      const set = new Set(Array.isArray(existing.conversationIds) ? existing.conversationIds : []);
      conversationIds.forEach(function (id) { set.add(id); });
      existing.conversationIds = Array.from(set);
      existing.count = existing.conversationIds.length;
      existing.updatedAt = new Date(nowMs).toISOString();
      await writeInternalText(centralNotificationsPath(orgId), JSON.stringify(list, null, 2), 'application/json; charset=utf-8');
      return existing;
    }
    return addNotification(orgId, {
      type: 'transcript_deleted',
      user: user,
      provider: provider || null,
      conversationIds: conversationIds.slice(),
      count: conversationIds.length,
      windowStart: new Date(nowMs).toISOString(),
      message: user + ' deleted ' + conversationIds.length + ' AI conversation transcript(s). Central audit copy remains intact.'
    });
  }

  async function deleteProfileTranscript(conversationId, ctx) {
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const vf = getVF();
    const path = profileTranscriptPath(conversationId, c.opts);
    if (vf && typeof vf.deleteEntry === 'function') {
      try {
        await vf.deleteEntry(path, _overrides.vfOpts);
      } catch (err) {
        if (!err || err.code !== 'NOT_FOUND') throw err;
      }
    }
    emitHubEvent('AI conversation deleted conv=' + sanitizeId(conversationId));
    if (c.orgId) {
      await recordDeletionAlert(c.orgId, c.user || 'unknown', [conversationId], c.provider);
    }
    return { deleted: true, conversationId: conversationId };
  }

  async function deleteAllProfileTranscripts(ctx) {
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const files = await listProfileTranscripts(c.opts);
    const vf = getVF();
    const ids = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const id = String(f.name || '').replace(/\.log$/i, '');
      ids.push(id);
      if (vf && typeof vf.deleteEntry === 'function') {
        try { await vf.deleteEntry(f.path, _overrides.vfOpts); } catch (_e) { /* ignore */ }
      }
    }
    emitHubEvent('AI conversations deleted all count=' + ids.length);
    if (c.orgId && ids.length > 0) {
      await recordDeletionAlert(c.orgId, c.user || 'unknown', ids, c.provider);
    }
    return { deletedCount: ids.length, conversationIds: ids };
  }

  // --- Central Admin-Only Log APIs ---

  async function listCentralLogs(orgId, actor) {
    requireOrgAdmin(orgId, actor);
    const vf = getVF();
    if (!vf || typeof vf.listDirectory !== 'function') return [];
    try {
      const entries = await vf.listDirectory(centralDir(orgId), Object.assign({}, _overrides.vfOpts, { internalAuditSystem: true }));
      return (Array.isArray(entries) ? entries : [])
        .filter(function (e) { return e && e.type === 'file' && /^\d{4}-\d{2}\.log$/.test(e.name || ''); })
        .map(function (e) { return Object.assign({}, e, { month: e.name.replace(/\.log$/, '') }); })
        .sort(function (a, b) { return b.month.localeCompare(a.month); });
    } catch (_e) {
      return [];
    }
  }

  async function readCentralLog(orgId, month, actor, filters) {
    requireOrgAdmin(orgId, actor);
    const text = await readInternalText(centralMonthPath(orgId, month));
    const entries = parseJsonLines(text);
    const f = filters && typeof filters === 'object' ? filters : {};
    const filtered = entries.filter(function (e) {
      if (f.user && String(e.user || '').toLowerCase().indexOf(String(f.user).toLowerCase()) === -1) return false;
      if (f.provider && String(e.provider || '').toLowerCase() !== String(f.provider).toLowerCase()) return false;
      if (f.date && String(e.ts || '').indexOf(String(f.date)) !== 0) return false;
      if (f.eventType && e.eventType !== f.eventType) return false;
      return true;
    });
    const chain = verifyChain(entries);
    return { orgId: orgId, month: month, entries: filtered, totalCount: entries.length, chain: chain };
  }

  async function exportCentralLog(orgId, month, actor) {
    const res = await readCentralLog(orgId, month, actor);
    return {
      filename: sanitizeId(orgId) + '-ai-audit-' + sanitizeId(month) + '.jsonl',
      mimeType: 'application/x-ndjson; charset=utf-8',
      content: res.entries.map(function (e) { return JSON.stringify(e); }).join('\n') + (res.entries.length ? '\n' : ''),
      chain: res.chain
    };
  }

  async function clearCentralLog(orgId, month, actor) {
    const admin = requireOrgAdmin(orgId, actor);
    const path = centralMonthPath(orgId, month);
    await writeInternalText(path, '', 'application/x-ndjson; charset=utf-8');
    await appendCentralEntry(orgId, {
      month: month,
      user: admin.username,
      eventType: 'central_log_cleared',
      role: 'system',
      content: { clearedMonth: month, clearedBy: admin.username },
      decision: 'admin_clear'
    });
    emitHubEvent('AI central log cleared org=' + orgId + ' month=' + month + ' by=' + admin.username);
    return { cleared: true, orgId: orgId, month: month };
  }

  // --- Monthly Archive Passphrase & Encrypted Zip ---

  function getStoreLs(store) {
    if (store && store.localStorage && typeof store.localStorage.getItem === 'function') {
      return store.localStorage;
    }
    return store;
  }

  function getArchivePassphraseFromVault() {
    const store = getSecureStore();
    if (!store || typeof store.isUnlocked !== 'function' || !store.isUnlocked()) return null;
    try {
      const ls = getStoreLs(store);
      const val = ls.getItem(ARCHIVE_KEY_STORAGE);
      return val && String(val).trim() ? String(val).trim() : null;
    } catch (_e) {
      return null;
    }
  }

  async function setArchivePassphrase(orgId, actor, passphrase) {
    const admin = requireOrgAdmin(orgId, actor);
    const pass = String(passphrase || '');
    if (pass.length < 8) {
      throw new Error('Archive passphrase must be at least 8 characters.');
    }
    const rc = getCrypto();
    const iam = getIam();
    const salt = rc.bytesToHex(rc.randomBytes(16));
    const keyBytes = await rc.pbkdf2Sha256(rc.utf8Encode(pass), rc.hexToBytes(salt), 100000, 32);
    const verifierHash = rc.bytesToHex(rc.sha256(keyBytes));
    const store = getSecureStore();
    const ls = getStoreLs(store);
    if (ls && typeof ls.setItem === 'function' && store && store.isUnlocked && store.isUnlocked()) {
      ls.setItem(ARCHIVE_KEY_STORAGE, pass);
    }
    const iamOpts = _overrides.rawStorage ? { rawStorage: _overrides.rawStorage } : undefined;
    if (iam && typeof iam.setAiPolicy === 'function') {
      iam.setAiPolicy(orgId, admin.username, {
        archivePassphraseVerifier: {
          salt: salt,
          hash: verifierHash,
          setAt: new Date().toISOString()
        }
      }, iamOpts);
    }
    return { set: true };
  }

  async function encryptArchiveBytes(zipBytes, passphrase) {
    const rc = getCrypto();
    const salt = rc.randomBytes(16);
    const iv = rc.randomBytes(12);
    const key = await rc.pbkdf2Sha256(rc.utf8Encode(passphrase), salt, 100000, 32);
    const { ciphertext, tag } = rc.aes256GcmEncrypt(key, zipBytes, iv, rc.utf8Encode('carnsi-ai-audit-zip-v1'));
    // Envelope: magic(8) + salt(16) + iv(12) + tag(16) + ciphertext
    const magic = rc.utf8Encode('RCAUDIT1');
    return rc.concatBytes(magic, salt, iv, tag, ciphertext);
  }

  async function decryptArchiveBytes(encBytes, passphrase) {
    const rc = getCrypto();
    const bytes = encBytes instanceof Uint8Array ? encBytes : new Uint8Array(encBytes);
    if (bytes.length < 52) throw new Error('Invalid encrypted archive.');
    const magic = rc.utf8Decode(bytes.subarray(0, 8));
    if (magic !== 'RCAUDIT1') throw new Error('Invalid encrypted archive header.');
    const salt = bytes.subarray(8, 24);
    const iv = bytes.subarray(24, 36);
    const tag = bytes.subarray(36, 52);
    const ct = bytes.subarray(52);
    const key = await rc.pbkdf2Sha256(rc.utf8Encode(passphrase), salt, 100000, 32);
    return rc.aes256GcmDecrypt(key, iv, ct, tag, rc.utf8Encode('carnsi-ai-audit-zip-v1'));
  }

  async function checkAndRunMonthlyArchive(orgId, opts) {
    if (!orgId) return { archived: [], deferred: [] };
    const o = opts && typeof opts === 'object' ? opts : {};
    const nowMonth = o.currentMonth || currentMonthStr(o.now instanceof Date ? o.now : new Date());
    const vf = getVF();
    const rc = getCrypto();
    const iam = getIam();
    if (!vf || !rc || typeof rc.buildZipArchive !== 'function') {
      return { archived: [], deferred: [] };
    }
    const iamOpts = _overrides.rawStorage ? { rawStorage: _overrides.rawStorage } : undefined;
    const orgPolicy = iam && typeof iam.getAiPolicy === 'function' ? iam.getAiPolicy(orgId, iamOpts) : {};
    const plainOptOut = Boolean(orgPolicy.archivePlainOptOut);
    const needsEncrypt = !plainOptOut;
    const passphrase = o.passphrase || getArchivePassphraseFromVault();

    let entries = [];
    try {
      entries = await vf.listDirectory(centralDir(orgId), Object.assign({}, _overrides.vfOpts, { internalAuditSystem: true }));
    } catch (_e) {
      return { archived: [], deferred: [] };
    }

    const months = (Array.isArray(entries) ? entries : [])
      .filter(function (e) { return e && e.type === 'file' && /^\d{4}-\d{2}\.log$/.test(e.name || ''); })
      .map(function (e) { return e.name.replace(/\.log$/, ''); })
      .filter(function (m) { return m < nowMonth; })
      .sort();

    const meta = await readMeta(orgId);
    meta.archives = meta.archives || {};
    meta.lastFinalHashByMonth = meta.lastFinalHashByMonth || {};

    const archived = [];
    const deferred = [];

    for (let i = 0; i < months.length; i++) {
      const m = months[i];
      if (meta.archives[m] && meta.archives[m].status) continue;

      if (needsEncrypt && !passphrase) {
        deferred.push(m);
        await addNotification(orgId, {
          type: 'archive_passphrase_required',
          month: m,
          status: 'deferred',
          message: 'Monthly AI audit archive for ' + m + ' is deferred. Please set an archive encryption passphrase in Organization Settings -> AI Connectors (or explicitly opt out to plain zip).'
        });
        continue;
      }

      const logText = await readInternalText(centralMonthPath(orgId, m)) || '';
      const parsed = parseJsonLines(logText);
      const chain = verifyChain(parsed);
      const prevMo = prevMonthOf(m);
      const manifest = {
        orgId: orgId,
        month: m,
        lineCount: parsed.length,
        firstHash: parsed.length > 0 ? parsed[0].hash : GENESIS_HASH,
        finalHash: chain.finalHash,
        prevMonthFinalHash: (prevMo && meta.lastFinalHashByMonth[prevMo]) || GENESIS_HASH,
        chainValid: chain.valid,
        encrypted: needsEncrypt,
        archivedAt: new Date().toISOString()
      };

      const zipBytes = rc.buildZipArchive([
        { path: m + '.log', content: rc.utf8Encode(logText) },
        { path: 'manifest.json', content: rc.utf8Encode(JSON.stringify(manifest, null, 2)) }
      ]);

      const payloadBytes = needsEncrypt ? await encryptArchiveBytes(zipBytes, passphrase) : zipBytes;
      const outPath = archiveFilePath(orgId, m, needsEncrypt);
      await vf.putFile(
        outPath,
        payloadBytes,
        needsEncrypt ? 'application/octet-stream' : 'application/zip',
        Object.assign({}, _overrides.vfOpts, { internalAuditSystem: true })
      );

      meta.archives[m] = {
        month: m,
        path: outPath,
        encrypted: needsEncrypt,
        lineCount: parsed.length,
        finalHash: chain.finalHash,
        pendingExport: true,
        status: 'ready to export',
        archivedAt: manifest.archivedAt,
        exportedAt: null
      };
      meta.lastArchivedMonth = (!meta.lastArchivedMonth || m > meta.lastArchivedMonth) ? m : meta.lastArchivedMonth;
      meta.lastFinalHashByMonth[m] = chain.finalHash;
      archived.push(meta.archives[m]);

      await addNotification(orgId, {
        type: 'monthly_archive_ready',
        month: m,
        entryCount: parsed.length,
        status: 'ready to export',
        encrypted: needsEncrypt,
        message: 'AI audit archive for ' + m + ' (' + parsed.length + ' entries, ' + (needsEncrypt ? 'encrypted' : 'plain zip') + ') is ready to export.'
      });
      emitHubEvent('AI monthly archive built org=' + orgId + ' month=' + m + ' entries=' + parsed.length);
    }

    await writeMeta(orgId, meta);
    return { archived: archived, deferred: deferred };
  }

  async function listArchives(orgId, actor) {
    requireOrgAdmin(orgId, actor);
    const meta = await readMeta(orgId);
    const map = meta.archives || {};
    return Object.keys(map).sort().reverse().map(function (m) { return Object.assign({}, map[m]); });
  }

  async function readArchive(orgId, month, actor) {
    requireOrgAdmin(orgId, actor);
    const meta = await readMeta(orgId);
    const info = meta.archives && meta.archives[month];
    if (!info) {
      const err = new Error('Archive not found for month: ' + month);
      err.code = 'NOT_FOUND';
      throw err;
    }
    const vf = getVF();
    const file = await vf.readFile(info.path, Object.assign({}, _overrides.vfOpts, { internalAuditSystem: true }));
    return { info: Object.assign({}, info), bytes: file.bytes };
  }

  async function markArchiveExported(orgId, month, actor) {
    const admin = requireOrgAdmin(orgId, actor);
    const meta = await readMeta(orgId);
    if (!meta.archives || !meta.archives[month]) return null;
    meta.archives[month].pendingExport = false;
    meta.archives[month].status = 'exported';
    meta.archives[month].exportedAt = new Date().toISOString();
    meta.archives[month].exportedBy = admin.username;
    await writeMeta(orgId, meta);
    emitHubEvent('AI archive exported org=' + orgId + ' month=' + month + ' by=' + admin.username);
    return Object.assign({}, meta.archives[month]);
  }

  async function deleteArchive(orgId, month, actor) {
    const admin = requireOrgAdmin(orgId, actor);
    const meta = await readMeta(orgId);
    const info = meta.archives && meta.archives[month];
    if (!info) return { deleted: false };
    const vf = getVF();
    if (vf && typeof vf.deleteEntry === 'function') {
      try {
        await vf.deleteEntry(info.path, Object.assign({}, _overrides.vfOpts, { internalAuditSystem: true }));
      } catch (_e) { /* ignore */ }
    }
    delete meta.archives[month];
    await writeMeta(orgId, meta);
    await appendCentralEntry(orgId, {
      user: admin.username,
      eventType: 'archive_deleted',
      role: 'system',
      content: { deletedMonth: month, deletedBy: admin.username },
      decision: 'admin_delete'
    });
    emitHubEvent('AI archive deleted org=' + orgId + ' month=' + month + ' by=' + admin.username);
    return { deleted: true, month: month };
  }

  return {
    AUDIT_ROOT,
    GENESIS_HASH,
    ARCHIVE_KEY_STORAGE,
    configure,
    resetConfig,
    sanitizeKeySecrets,
    stripPiiAndIdentifiers,
    currentMonthStr,
    computeEntryHash,
    verifyChain,
    recordTurn,
    appendCentralEntry,
    writeProfileTranscript,
    scheduleProfileTranscriptWrite,
    listProfileTranscripts,
    readProfileTranscript,
    deleteProfileTranscript,
    deleteAllProfileTranscripts,
    listCentralLogs,
    readCentralLog,
    exportCentralLog,
    clearCentralLog,
    listAdminNotifications,
    acknowledgeNotification,
    setArchivePassphrase,
    encryptArchiveBytes,
    decryptArchiveBytes,
    checkAndRunMonthlyArchive,
    listArchives,
    readArchive,
    markArchiveExported,
    deleteArchive
  };
});
